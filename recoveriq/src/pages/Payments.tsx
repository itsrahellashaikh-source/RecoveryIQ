import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { jsPDF } from 'jspdf';
import {
  CreditCard, CheckCircle, XCircle, Clock, AlertTriangle, Eye,
  ShieldCheck, FileText, Download, Printer, Link2, Copy, Check, X, FlaskConical,
} from 'lucide-react';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner, SimulatedBadge } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { formatCurrencyFull, formatDate } from '../utils/formatters';
import { api } from '../services/api';
import { getStoredSession } from '../services/authService';
import type { RecoveryCase } from '../types';

interface BackendPayment {
  transaction_id?: string;
  transaction_reference?: string;
  account_id: string;
  borrower_id?: string;
  amount: number;
  currency?: string;
  created_at?: string;
  paid_at?: string;
  status: string;
  verified?: boolean;
  is_simulated?: boolean;
  provider_event_id?: string | null;
}

interface DigitalReceipt {
  brand: string;
  receipt_number: string;
  account_id: string;
  borrower_id: string;
  amount: number;
  currency: string;
  payment_date: string | null;
  razorpay_payment_id: string;
  razorpay_order_id: string;
  transaction_id: string;
  status: string;
  verified: boolean;
  provider?: string;
  is_simulated?: boolean;
}

interface RazorpayHandlerResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayFailedResponse {
  error?: {
    code?: string;
    description?: string;
    reason?: string;
    metadata?: {
      order_id?: string;
      payment_id?: string;
    };
  };
}

interface RazorpayInstance {
  open: () => void;
  on: (event: string, handler: (response: RazorpayFailedResponse) => void) => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

async function ensureRazorpayLoaded(): Promise<NonNullable<Window['Razorpay']>> {
  if (window.Razorpay) return window.Razorpay;
  await new Promise<void>((resolve, reject) => {
    const existing = document.querySelector('script[src="https://checkout.razorpay.com/v1/checkout.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Razorpay Checkout script.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error('Failed to load Razorpay Checkout script.'));
    document.head.appendChild(script);
  });
  if (!window.Razorpay) throw new Error('Razorpay Checkout SDK is unavailable.');
  return window.Razorpay;
}

function makeIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `rzp_${crypto.randomUUID()}`;
  }
  return `rzp_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function formatDateTime(value?: string | null): string {
  if (!value) return 'N/A';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function downloadReceiptPdf(receipt: DigitalReceipt): void {
  const isDemo = Boolean(receipt.is_simulated || receipt.provider === 'Demo');
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  doc.setFillColor(11, 23, 38);
  doc.rect(0, 0, 595, 105, 'F');
  doc.setTextColor(66, 217, 255);
  doc.setFontSize(20);
  doc.text(receipt.brand || 'RecoverIQ', 44, 48);
  doc.setTextColor(226, 232, 240);
  doc.setFontSize(11);
  doc.text(
    isDemo ? 'Demo Payment Receipt (Simulated — No Real Money)' : 'Official Digital Payment Receipt',
    44,
    70,
  );
  doc.setTextColor(isDemo ? 245 : 50, isDemo ? 158 : 214, isDemo ? 11 : 160);
  doc.text(
    `Status: ${receipt.status}${receipt.verified ? (isDemo ? ' (Demo Simulated)' : ' (Verified)') : ''}`,
    360,
    48,
  );

  doc.setTextColor(30, 41, 59);
  doc.setFontSize(11);
  const rows: Array<[string, string]> = [
    ['Receipt Number', receipt.receipt_number],
    ['Payment Provider', isDemo ? 'Demo (Simulated)' : 'Razorpay'],
    ['Recovery Account Reference', receipt.account_id],
    ['Borrower ID', receipt.borrower_id],
    ['Payment Amount', `${receipt.currency} ${receipt.amount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`],
    ['Payment Date & Time', formatDateTime(receipt.payment_date)],
    [isDemo ? 'Demo Payment Reference' : 'Razorpay Payment Reference', receipt.razorpay_payment_id || 'N/A'],
    [isDemo ? 'Demo Order Reference' : 'Razorpay Order Reference', receipt.razorpay_order_id || 'N/A'],
    ['Transaction ID', receipt.transaction_id || 'N/A'],
    ['Payment Status', `${receipt.status}${receipt.verified ? (isDemo ? ' · Demo Simulated' : ' · Signature Verified') : ''}`],
  ];

  let y = 145;
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold');
    doc.text(label, 44, y);
    doc.setFont('helvetica', 'normal');
    doc.text(String(value), 240, y);
    doc.setDrawColor(226, 232, 240);
    doc.line(44, y + 10, 551, y + 10);
    y += 32;
  }

  doc.setFontSize(9);
  doc.setTextColor(isDemo ? 180 : 100, isDemo ? 83 : 116, isDemo ? 9 : 139);
  doc.text(
    isDemo
      ? 'DEMO PAYMENT — NO REAL MONEY TRANSFERRED · Generated for demonstration only'
      : 'Generated by RecoverIQ Payment Operations · Razorpay Gateway Verified',
    44,
    y + 20,
  );
  doc.save(`RecoverIQ_Receipt_${receipt.receipt_number}.pdf`);
}

export function Payments() {
  const [searchParams] = useSearchParams();
  const { cases: loadedCases, loading } = useRecoveryCases();
  const [caseOverrides, setCaseOverrides] = useState<Record<string, Partial<RecoveryCase>>>({});
  const [payments, setPayments] = useState<BackendPayment[]>([]);
  const [paymentLoading, setPaymentLoading] = useState(true);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<BackendPayment | null>(null);
  const [activeReceipt, setActiveReceipt] = useState<DigitalReceipt | null>(null);
  const [receiptLoading, setReceiptLoading] = useState(false);

  const [selectedAccountId, setSelectedAccountId] = useState<string>(searchParams.get('account_id') || '');
  const [paymentOption, setPaymentOption] = useState<'emi' | 'full_outstanding' | 'custom'>('emi');
  const [customAmount, setCustomAmount] = useState<string>('');
  const [paying, setPaying] = useState(false);
  const [creatingLink, setCreatingLink] = useState(false);
  const [demoAllowed, setDemoAllowed] = useState(false);
  const [demoMode, setDemoMode] = useState(false);
  const [demoModalOpen, setDemoModalOpen] = useState(false);
  const [demoSubmitting, setDemoSubmitting] = useState(false);
  const [generatedLink, setGeneratedLink] = useState<{ url: string; amount: number; id: string } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [checkoutBanner, setCheckoutBanner] = useState<{
    type: 'success' | 'error' | 'warning' | 'info';
    message: string;
    receipt?: DigitalReceipt;
  } | null>(null);

  const idempotencyKeyRef = useRef<string>(makeIdempotencyKey());
  const session = getStoredSession();

  const cases = useMemo(
    () => loadedCases.map(item => ({ ...item, ...caseOverrides[item.account_id] })),
    [loadedCases, caseOverrides],
  );

  const payableCases = useMemo(
    () => cases.filter(c => Number(c.outstanding_amount || 0) > 0 && c.recovery_status !== 'Resolved'),
    [cases],
  );

  useEffect(() => {
    if (!payableCases.length) return;
    const requested = searchParams.get('account_id');
    if (requested && payableCases.some(c => c.account_id === requested)) {
      setSelectedAccountId(requested);
    } else if (!selectedAccountId || !payableCases.some(c => c.account_id === selectedAccountId)) {
      setSelectedAccountId(payableCases[0].account_id);
    }
  }, [payableCases, searchParams, selectedAccountId]);

  useEffect(() => {
    idempotencyKeyRef.current = makeIdempotencyKey();
    setGeneratedLink(null);
  }, [selectedAccountId, paymentOption, customAmount]);

  const loadPayments = useCallback(() => {
    setPaymentLoading(true);
    return api.getPayments()
      .then(records => {
        setPayments(records as unknown as BackendPayment[]);
        setPaymentError(null);
      })
      .catch(error => setPaymentError(error instanceof Error ? error.message : 'Unable to load payments'))
      .finally(() => setPaymentLoading(false));
  }, []);

  useEffect(() => {
    void loadPayments();
    api.getDemoPaymentConfig()
      .then(cfg => {
        const allowInBuild = !import.meta.env.PROD || import.meta.env.VITE_ENABLE_DEMO_PAYMENTS === 'true';
        setDemoAllowed(Boolean(cfg.demo_payments_enabled) && allowInBuild);
      })
      .catch(() => setDemoAllowed(false));
  }, [loadPayments]);

  const handleOpenReceipt = useCallback(async (reference: string) => {
    if (!reference) return;
    setReceiptLoading(true);
    try {
      const receipt = await api.getPaymentReceipt(reference);
      setActiveReceipt(receipt);
    } catch (error) {
      setCheckoutBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to load digital receipt.',
      });
    } finally {
      setReceiptLoading(false);
    }
  }, []);

  useEffect(() => {
    const requestedReceipt = searchParams.get('receipt');
    if (requestedReceipt) {
      void handleOpenReceipt(requestedReceipt);
    }
  }, [handleOpenReceipt, searchParams]);

  const selectedCase = useMemo(
    () => payableCases.find(c => c.account_id === selectedAccountId) || null,
    [payableCases, selectedAccountId],
  );

  const previewAmount = useMemo(() => {
    if (!selectedCase) return 0;
    const outstanding = Number(selectedCase.outstanding_amount || 0);
    const emi = Number(selectedCase.emi_amount || 0);
    if (paymentOption === 'emi') return emi > 0 ? Math.min(emi, outstanding) : outstanding;
    if (paymentOption === 'full_outstanding') return outstanding;
    const parsed = Number(customAmount);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  }, [selectedCase, paymentOption, customAmount]);

  const validateCustomAmount = (): boolean => {
    if (!selectedCase || paymentOption !== 'custom') return true;
    const parsed = Number(customAmount);
    if (!Number.isFinite(parsed) || parsed < 1 || parsed > selectedCase.outstanding_amount) {
      setCheckoutBanner({
        type: 'error',
        message: `Enter a valid custom amount between INR 1 and ${formatCurrencyFull(selectedCase.outstanding_amount)}.`,
      });
      return false;
    }
    return true;
  };

  const handleGeneratePaymentLink = async () => {
    if (creatingLink || paying || !selectedCase) return;
    if (!validateCustomAmount()) return;

    setCreatingLink(true);
    setCheckoutBanner({ type: 'info', message: 'Generating secure Razorpay payment link…' });
    try {
      const res = await api.createRazorpayPaymentLink({
        account_id: selectedCase.account_id,
        payment_option: paymentOption,
        custom_amount: paymentOption === 'custom' ? Number(customAmount) : undefined,
        currency: 'INR',
        idempotency_key: `${idempotencyKeyRef.current}_link`,
        customer_name: session?.user.name,
        customer_email: session?.user.email,
        customer_contact: session?.user.phone,
      });
      idempotencyKeyRef.current = makeIdempotencyKey();
      await loadPayments();
      if (res.short_url) {
        setGeneratedLink({ url: res.short_url, amount: res.amount, id: res.payment_link_id });
        setCheckoutBanner({
          type: 'info',
          message: `Payment link ${res.payment_link_id} created (${formatCurrencyFull(res.amount)}). Share this secure link with the borrower — case balance updates only after confirmed payment.`,
        });
      }
    } catch (error) {
      setCheckoutBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to generate Razorpay payment link.',
      });
    } finally {
      setCreatingLink(false);
    }
  };

  const handleSimulateDemoOutcome = async (outcome: 'Successful' | 'Failed' | 'Cancelled') => {
    if (demoSubmitting || !selectedCase) return;
    setDemoSubmitting(true);
    setCheckoutBanner({
      type: 'info',
      message: outcome === 'Successful'
        ? 'Recording simulated demo payment and generating digital receipt…'
        : `Recording simulated ${outcome.toLowerCase()} demo payment…`,
    });

    try {
      const result = await api.processDemoPayment({
        account_id: selectedCase.account_id,
        payment_option: paymentOption,
        custom_amount: paymentOption === 'custom' ? Number(customAmount) : undefined,
        currency: 'INR',
        idempotency_key: idempotencyKeyRef.current,
        outcome,
        reason: outcome === 'Cancelled'
          ? 'Demo payment cancelled by user'
          : outcome === 'Failed'
            ? 'Simulated demo payment failure'
            : undefined,
      });
      idempotencyKeyRef.current = makeIdempotencyKey();
      setDemoModalOpen(false);

      if (outcome === 'Successful') {
        const updatedCase = await api.getCaseById(selectedCase.account_id).catch(() => undefined);
        if (updatedCase) {
          setCaseOverrides(prev => ({ ...prev, [selectedCase.account_id]: updatedCase }));
        }
        await loadPayments();
        if (result.receipt) {
          setActiveReceipt(result.receipt);
        }
        setCheckoutBanner({
          type: 'success',
          message: result.already_verified
            ? `Demo payment was already recorded for ${selectedCase.account_id}. No duplicate balance update occurred.`
            : `DEMO PAYMENT — NO REAL MONEY TRANSFERRED. Simulated ${formatCurrencyFull(Number(result.transaction?.amount ?? previewAmount))} for ${selectedCase.account_id} and updated case balance.`,
          receipt: result.receipt || undefined,
        });
      } else {
        await loadPayments();
        setCheckoutBanner({
          type: outcome === 'Cancelled' ? 'warning' : 'error',
          message: `DEMO PAYMENT (${outcome.toUpperCase()}) — NO REAL MONEY TRANSFERRED. Case balance was not modified and no receipt was issued.`,
        });
      }
    } catch (error) {
      setDemoModalOpen(false);
      setCheckoutBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to process demo payment.',
      });
    } finally {
      setDemoSubmitting(false);
    }
  };

  const handlePayNow = async () => {
    if (paying || creatingLink || demoSubmitting || !selectedCase) return;
    if (!validateCustomAmount()) return;

    if (demoMode && demoAllowed) {
      setCheckoutBanner(null);
      setDemoModalOpen(true);
      return;
    }

    setPaying(true);
    setCheckoutBanner({ type: 'info', message: 'Creating Razorpay order…' });

    let activeOrderId: string | null = null;
    try {
      const RazorpayCheckout = await ensureRazorpayLoaded();
      const order = await api.createRazorpayOrder({
        account_id: selectedCase.account_id,
        payment_option: paymentOption,
        custom_amount: paymentOption === 'custom' ? Number(customAmount) : undefined,
        currency: 'INR',
        idempotency_key: idempotencyKeyRef.current,
      });
      activeOrderId = order.order_id;
      setCheckoutBanner({ type: 'info', message: `Order ${order.order_id} is pending payment completion.` });

      let settled = false;
      const rzp = new RazorpayCheckout({
        key: order.key_id,
        amount: order.amount_paise,
        currency: order.currency,
        name: 'RecoverIQ',
        description: `Loan Recovery Payment · ${order.account_id}`,
        order_id: order.order_id,
        prefill: {
          name: session?.user.name || '',
          email: session?.user.email || '',
          contact: session?.user.phone || '',
        },
        notes: {
          account_id: order.account_id,
          borrower_id: order.borrower_id,
        },
        theme: { color: '#42D9FF' },
        handler: async (response: RazorpayHandlerResponse) => {
          settled = true;
          try {
            setCheckoutBanner({ type: 'info', message: 'Verifying Razorpay payment signature with server…' });
            const verification = await api.verifyRazorpayPayment({
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            idempotencyKeyRef.current = makeIdempotencyKey();
            const updatedCase = await api.getCaseById(selectedCase.account_id).catch(() => undefined);
            if (updatedCase) {
              setCaseOverrides(prev => ({ ...prev, [selectedCase.account_id]: updatedCase }));
            }
            await loadPayments();
            if (verification.receipt) {
              setActiveReceipt(verification.receipt);
            }
            setCheckoutBanner({
              type: 'success',
              message: verification.already_verified
                ? `Payment ${response.razorpay_payment_id} was already verified for order ${response.razorpay_order_id}.`
                : `Payment verified (${response.razorpay_payment_id}). ${formatCurrencyFull(order.amount)} recorded for ${order.account_id}.`,
              receipt: verification.receipt,
            });
          } catch (verifyError) {
            setCheckoutBanner({
              type: 'error',
              message: verifyError instanceof Error
                ? `Payment verification failed: ${verifyError.message}`
                : 'Payment signature verification failed.',
            });
            await loadPayments();
          } finally {
            setPaying(false);
          }
        },
        modal: {
          ondismiss: async () => {
            if (settled) return;
            settled = true;
            try {
              if (activeOrderId) {
                await api.reportRazorpayFailure({
                  razorpay_order_id: activeOrderId,
                  status: 'Cancelled',
                  reason: 'Checkout modal dismissed by user',
                });
              }
            } catch {
              // Keep UI responsive even if cancel reporting fails
            } finally {
              idempotencyKeyRef.current = makeIdempotencyKey();
              await loadPayments();
              setCheckoutBanner({
                type: 'warning',
                message: `Payment was cancelled for order ${activeOrderId || ''}. No amount was captured and case balance was not changed.`,
              });
              setPaying(false);
            }
          },
        },
      });

      rzp.on('payment.failed', async (failed: RazorpayFailedResponse) => {
        if (settled) return;
        settled = true;
        const reason = failed.error?.description || failed.error?.reason || 'Payment failed';
        const orderId = failed.error?.metadata?.order_id || activeOrderId;
        const paymentId = failed.error?.metadata?.payment_id;
        try {
          if (orderId) {
            await api.reportRazorpayFailure({
              razorpay_order_id: orderId,
              status: 'Failed',
              reason,
              razorpay_payment_id: paymentId,
            });
          }
        } catch {
          // Non-fatal
        } finally {
          idempotencyKeyRef.current = makeIdempotencyKey();
          await loadPayments();
          setCheckoutBanner({
            type: 'error',
            message: `Payment failed: ${reason}. Case balance was not modified.`,
          });
          setPaying(false);
        }
      });

      rzp.open();
    } catch (error) {
      setCheckoutBanner({
        type: 'error',
        message: error instanceof Error ? error.message : 'Unable to initiate Razorpay payment.',
      });
      setPaying(false);
    }
  };

  const totalVerified = payments.filter(p => p.status === 'Successful' && p.verified).reduce((s, p) => s + p.amount, 0);
  const totalPending = payments.filter(p => p.status === 'Pending').reduce((s, p) => s + p.amount, 0);
  const totalSimulated = payments.filter(p => p.is_simulated).reduce((s, p) => s + p.amount, 0);

  const statusIcon: Record<string, typeof CheckCircle> = {
    Successful: CheckCircle,
    Pending: Clock,
    Failed: XCircle,
    Cancelled: XCircle,
    Reversed: AlertTriangle,
    Refunded: AlertTriangle,
  };
  const statusColor: Record<string, string> = {
    Successful: 'text-teal-400',
    Pending: 'text-amber-400',
    Failed: 'text-red-400',
    Cancelled: 'text-slate-400',
    Reversed: 'text-violet-400',
    Refunded: 'text-violet-400',
  };

  if (loading || paymentLoading) return <LoadingState message="Loading payments..." />;
  if (paymentError) return <div className="p-6 text-sm text-red-400">{paymentError}</div>;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <CreditCard size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Payment Operations</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Collect recovery payments via Razorpay Checkout, generate payment links, and issue digital receipts</p>
        </div>
        <DemoBanner />
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Verified Payments', value: formatCurrencyFull(totalVerified), count: payments.filter(p => p.status === 'Successful' && p.verified).length, color: '#32D6A0', icon: CheckCircle },
          { label: 'Pending', value: formatCurrencyFull(totalPending), count: payments.filter(p => p.status === 'Pending').length, color: '#F59E0B', icon: Clock },
          { label: 'Simulated', value: formatCurrencyFull(totalSimulated), count: payments.filter(p => p.is_simulated).length, color: '#8C72FF', icon: AlertTriangle },
          { label: 'Total Records', value: payments.length.toString(), count: null, color: '#42D9FF', icon: CreditCard },
        ].map(m => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
              <Icon size={16} style={{ color: m.color }} className="mb-2" />
              <div className="text-xl font-bold text-white font-display">{m.value}</div>
              {m.count !== null && <div className="text-xs text-slate-500 mt-1">{m.count} payments</div>}
              <div className="text-[10px] text-slate-600">{m.label}</div>
            </div>
          );
        })}
      </div>

      {/* Razorpay Checkout Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              {demoMode && demoAllowed ? (
                <FlaskConical size={16} className="text-amber-400" />
              ) : (
                <ShieldCheck size={16} className="text-cyan-400" />
              )}
              <CardTitle>
                {demoMode && demoAllowed
                  ? 'Collect Recovery Payment (Demo Payment Mode)'
                  : 'Collect Recovery Payment (Razorpay Checkout)'}
              </CardTitle>
            </div>
            <div className="flex items-center gap-3">
              {demoAllowed && (
                <label className="inline-flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-medium text-amber-200 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={demoMode}
                    onChange={e => {
                      setDemoMode(e.target.checked);
                      setDemoModalOpen(false);
                      setCheckoutBanner(null);
                    }}
                    disabled={paying || creatingLink || demoSubmitting}
                    className="h-3.5 w-3.5 accent-amber-400 cursor-pointer"
                  />
                  <span>Demo Payment Mode</span>
                </label>
              )}
              <span className="text-[11px] text-slate-400">
                {demoMode && demoAllowed ? 'Simulated INR demo flow' : 'Server-verified INR checkout'}
              </span>
            </div>
          </div>
        </CardHeader>
        <CardBody className="space-y-4">
          {demoMode && demoAllowed && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3.5 py-2.5 text-xs text-amber-200"
            >
              <div className="flex items-center gap-2 font-semibold">
                <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                <span>DEMO PAYMENT — NO REAL MONEY TRANSFERRED</span>
              </div>
              <span className="text-amber-300/80">
                Uses Supabase tables and receipt generation without contacting Razorpay.
              </span>
            </div>
          )}
          {payableCases.length === 0 ? (
            <div className="text-xs text-slate-500">
              No active overdue recovery cases with a remaining outstanding balance were found in the database.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 items-end">
              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Recovery Account</label>
                <select
                  value={selectedAccountId}
                  onChange={e => setSelectedAccountId(e.target.value)}
                  disabled={paying || creatingLink}
                  className="w-full rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white"
                >
                  {payableCases.map(c => (
                    <option key={c.account_id} value={c.account_id}>
                      {c.account_id} · {c.borrower_id} (Due {formatCurrencyFull(c.outstanding_amount)})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-slate-400 mb-1.5">Payment Option</label>
                <select
                  value={paymentOption}
                  onChange={e => setPaymentOption(e.target.value as 'emi' | 'full_outstanding' | 'custom')}
                  disabled={paying || creatingLink}
                  className="w-full rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white"
                >
                  <option value="emi">EMI Due ({selectedCase ? formatCurrencyFull(Math.min(selectedCase.emi_amount || selectedCase.outstanding_amount, selectedCase.outstanding_amount)) : 'INR 0'})</option>
                  <option value="full_outstanding">Full Outstanding ({selectedCase ? formatCurrencyFull(selectedCase.outstanding_amount) : 'INR 0'})</option>
                  <option value="custom">Custom Partial Amount</option>
                </select>
              </div>

              {paymentOption === 'custom' ? (
                <div>
                  <label className="block text-xs text-slate-400 mb-1.5">Custom Amount (INR)</label>
                  <input
                    type="number"
                    min={1}
                    max={selectedCase?.outstanding_amount || undefined}
                    step="0.01"
                    value={customAmount}
                    onChange={e => setCustomAmount(e.target.value)}
                    disabled={paying || creatingLink}
                    placeholder="Enter INR amount"
                    className="w-full rounded-lg border border-[#253D61]/60 bg-[#07111F] px-3 py-2 text-sm text-white"
                  />
                </div>
              ) : (
                <div className="rounded-lg border border-[#253D61]/40 bg-[#07111F] px-3 py-2">
                  <div className="text-[10px] uppercase tracking-wide text-slate-500">Payable Amount</div>
                  <div className="text-sm font-semibold text-white">{formatCurrencyFull(previewAmount)}</div>
                </div>
              )}

              <div>
                <button
                  type="button"
                  onClick={handlePayNow}
                  disabled={paying || creatingLink || demoSubmitting || !selectedCase || previewAmount < 1}
                  className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer ${
                    demoMode && demoAllowed
                      ? 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                      : 'bg-cyan-400 text-slate-950 hover:bg-cyan-300'
                  }`}
                >
                  {paying || demoSubmitting
                    ? 'Processing…'
                    : demoMode && demoAllowed
                      ? `Pay Now · Demo (${formatCurrencyFull(previewAmount)})`
                      : `Pay Now (${formatCurrencyFull(previewAmount)})`}
                </button>
              </div>

              <div>
                <button
                  type="button"
                  onClick={handleGeneratePaymentLink}
                  disabled={(demoMode && demoAllowed) || paying || creatingLink || demoSubmitting || !selectedCase || previewAmount < 1}
                  title={demoMode && demoAllowed ? 'Switch off Demo Payment Mode to create live Razorpay payment links' : undefined}
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-cyan-400/30 bg-cyan-400/10 px-3 py-2.5 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Link2 size={14} />
                  {creatingLink
                    ? 'Creating Link…'
                    : demoMode && demoAllowed
                      ? 'Link Disabled in Demo'
                      : 'Generate Payment Link'}
                </button>
              </div>
            </div>
          )}

          {generatedLink && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-cyan-400/30 bg-[#07111F] p-3 text-xs">
              <div className="min-w-0">
                <div className="text-slate-400">Secure Razorpay Payment Link ({formatCurrencyFull(generatedLink.amount)})</div>
                <a href={generatedLink.url} target="_blank" rel="noreferrer" className="text-cyan-300 underline break-all font-mono">
                  {generatedLink.url}
                </a>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(generatedLink.url);
                  setCopiedLink(true);
                  window.setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#253D61] px-3 py-1.5 text-slate-200 hover:bg-[#15263A] cursor-pointer"
              >
                {copiedLink ? <Check size={13} className="text-teal-400" /> : <Copy size={13} />}
                {copiedLink ? 'Copied' : 'Copy Link'}
              </button>
            </div>
          )}

          {checkoutBanner && (
            <div
              role="status"
              className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border p-3 text-xs ${
                checkoutBanner.type === 'success'
                  ? 'border-teal-400/30 bg-teal-400/10 text-teal-300'
                  : checkoutBanner.type === 'error'
                    ? 'border-red-400/30 bg-red-400/10 text-red-300'
                    : checkoutBanner.type === 'warning'
                      ? 'border-amber-400/30 bg-amber-400/10 text-amber-300'
                      : 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300'
              }`}
            >
              <span>{checkoutBanner.message}</span>
              {checkoutBanner.receipt && (
                <button
                  type="button"
                  onClick={() => setActiveReceipt(checkoutBanner.receipt || null)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-teal-400 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-teal-300 cursor-pointer"
                >
                  <FileText size={13} /> View Digital Receipt
                </button>
              )}
            </div>
          )}
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Payment Table */}
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Payment Log</CardTitle></CardHeader>
          <Table>
            <Thead>
              <tr>
                <Th>Payment ID</Th>
                <Th>Account ID</Th>
                <Th>Amount</Th>
                <Th>Date</Th>
                <Th>Channel</Th>
                <Th>Status</Th>
                <Th>Action</Th>
              </tr>
            </Thead>
            <Tbody>
              {payments.length === 0 ? (
                <Tr><Td colSpan={7}><span className="block py-6 text-center text-xs text-slate-500">No payment transactions recorded yet. Use Pay Now above to collect a Razorpay payment.</span></Td></Tr>
              ) : payments.map(p => {
                const Icon = statusIcon[p.status] || AlertTriangle;
                const ref = p.transaction_reference || p.transaction_id || '';
                const canReceipt = p.status === 'Successful' && Boolean(p.verified);
                return (
                  <Tr key={ref} onClick={() => setSelectedPayment(p)}>
                    <Td><span className="font-mono text-xs text-slate-400">{p.provider_event_id || p.transaction_reference || p.transaction_id || 'N/A'}</span></Td>
                    <Td><span className="font-mono text-xs text-cyan-400">{p.account_id}</span></Td>
                    <Td><span className="font-semibold text-white">{formatCurrencyFull(p.amount)}</span></Td>
                    <Td><span className="text-xs text-slate-400">{p.created_at ? formatDate(p.created_at) : 'N/A'}</span></Td>
                    <Td><span className="text-xs text-slate-400">{p.is_simulated ? 'Demo' : 'Razorpay'}</span></Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        <Icon size={12} className={statusColor[p.status] || 'text-slate-400'} />
                        <span className={`text-xs font-semibold ${statusColor[p.status] || 'text-slate-400'}`}>{p.status}</span>
                        {p.is_simulated && <SimulatedBadge />}
                      </div>
                    </Td>
                    <Td>
                      <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                        <button onClick={() => setSelectedPayment(p)} title="Inspect transaction" className="p-1.5 rounded-lg bg-cyan-400/10 text-cyan-400 hover:bg-cyan-400/20 cursor-pointer">
                          <Eye size={12} />
                        </button>
                        {canReceipt && (
                          <button
                            onClick={() => void handleOpenReceipt(ref)}
                            disabled={receiptLoading}
                            title="View digital receipt"
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-teal-400/10 text-teal-300 hover:bg-teal-400/20 text-[11px] font-medium cursor-pointer"
                          >
                            <FileText size={11} /> Receipt
                          </button>
                        )}
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Card>

        {/* Transaction Detail Drawer */}
        <Card>
          <CardHeader><CardTitle>Transaction Detail</CardTitle></CardHeader>
          <CardBody>
            {selectedPayment ? (
              <div className="space-y-4">
                {selectedPayment.is_simulated && (
                  <div className="p-2 bg-violet-400/10 border border-violet-400/20 rounded-lg">
                    <div className="flex items-center gap-1.5">
                      <SimulatedBadge />
                      <span className="text-xs text-violet-400">This is a simulated transaction</span>
                    </div>
                  </div>
                )}
                {[
                  { label: 'Payment ID', value: selectedPayment.provider_event_id || selectedPayment.transaction_id || selectedPayment.transaction_reference || 'N/A' },
                  { label: 'Order / Link Reference', value: selectedPayment.transaction_reference || 'N/A' },
                  { label: 'Account ID', value: selectedPayment.account_id },
                  { label: 'Borrower ID', value: selectedPayment.borrower_id || 'N/A' },
                  { label: 'Amount', value: formatCurrencyFull(selectedPayment.amount) },
                  { label: 'Date & Time', value: formatDateTime(selectedPayment.paid_at || selectedPayment.created_at) },
                  { label: 'Provider Type', value: selectedPayment.is_simulated ? 'Demo (Simulated)' : 'Razorpay' },
                  {
                    label: 'Verified',
                    value: selectedPayment.verified
                      ? (selectedPayment.is_simulated ? 'Yes (Demo Simulated)' : 'Yes (Signature Verified)')
                      : 'No',
                  },
                  { label: 'Status', value: selectedPayment.status },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <div className="text-[10px] text-slate-500 uppercase tracking-wide">{label}</div>
                    <div className="text-sm text-slate-200 font-medium font-mono break-all">{value}</div>
                  </div>
                ))}
                {selectedPayment.status === 'Successful' && selectedPayment.verified && (
                  <button
                    type="button"
                    onClick={() => void handleOpenReceipt(selectedPayment.transaction_reference || selectedPayment.transaction_id || '')}
                    disabled={receiptLoading}
                    className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-teal-300 transition-colors cursor-pointer"
                  >
                    <FileText size={14} /> {receiptLoading ? 'Loading Receipt…' : 'View / Download Digital Receipt'}
                  </button>
                )}
              </div>
            ) : (
              <div className="text-center py-8">
                <CreditCard size={32} className="text-slate-700 mx-auto mb-3" />
                <div className="text-sm text-slate-500">Select a payment to view details</div>
              </div>
            )}
          </CardBody>
        </Card>
      </div>

      {/* Simulated Demo Payment Modal */}
      {demoModalOpen && selectedCase && demoAllowed && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="demo-payment-title">
          <div className="w-full max-w-md rounded-2xl border border-amber-400/40 bg-[#0B1726] shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-6 py-4 border-b border-[#253D61]/50 bg-[#081321]">
              <div className="flex items-center gap-2">
                <FlaskConical size={18} className="text-amber-400" />
                <div>
                  <div id="demo-payment-title" className="text-sm font-bold text-white font-display">Demo Payment Simulator</div>
                  <div className="text-[11px] text-amber-300">Provider: Demo (Simulated)</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleSimulateDemoOutcome('Cancelled')}
                disabled={demoSubmitting}
                aria-label="Close demo payment modal"
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer disabled:opacity-50"
              >
                <X size={16} />
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div role="alert" className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/15 px-3 py-2.5 text-xs font-semibold text-amber-200">
                <AlertTriangle size={15} className="text-amber-400 shrink-0" />
                <span>DEMO PAYMENT — NO REAL MONEY TRANSFERRED</span>
              </div>

              <div className="rounded-xl border border-[#253D61]/40 bg-[#07111F] p-4 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Recovery Account</span>
                  <span className="font-mono font-semibold text-cyan-300">{selectedCase.account_id}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Borrower ID</span>
                  <span className="font-mono text-slate-200">{selectedCase.borrower_id}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">Remaining Outstanding</span>
                  <span className="text-slate-200">{formatCurrencyFull(selectedCase.outstanding_amount)}</span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#253D61]/40">
                  <span className="text-slate-300 font-medium">Simulated Payment Amount</span>
                  <span className="text-base font-bold text-white font-display">{formatCurrencyFull(previewAmount)}</span>
                </div>
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                Choose an outcome to test the end-to-end payment workflow. Failed or cancelled outcomes leave the recovery case balance unchanged and will not issue a receipt.
              </p>

              <div className="space-y-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => void handleSimulateDemoOutcome('Successful')}
                  disabled={demoSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-teal-400 px-4 py-2.5 text-xs font-semibold text-slate-950 hover:bg-teal-300 disabled:opacity-50 cursor-pointer"
                >
                  <CheckCircle size={14} />
                  {demoSubmitting ? 'Processing Demo Payment…' : 'Simulate Successful Payment'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSimulateDemoOutcome('Failed')}
                  disabled={demoSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-red-400/40 bg-red-400/15 px-4 py-2.5 text-xs font-semibold text-red-300 hover:bg-red-400/25 disabled:opacity-50 cursor-pointer"
                >
                  <XCircle size={14} />
                  Simulate Failed Payment
                </button>
                <button
                  type="button"
                  onClick={() => void handleSimulateDemoOutcome('Cancelled')}
                  disabled={demoSubmitting}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-[#253D61] bg-[#101F31] px-4 py-2.5 text-xs font-semibold text-slate-300 hover:bg-[#15263A] disabled:opacity-50 cursor-pointer"
                >
                  Cancel Payment
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Digital Payment Receipt Modal */}
      {activeReceipt && (() => {
        const isDemoReceipt = Boolean(activeReceipt.is_simulated || activeReceipt.provider === 'Demo');
        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="digital-receipt-title">
            <div className="w-full max-w-lg rounded-2xl border border-[#253D61]/80 bg-[#0B1726] shadow-2xl overflow-hidden">
              <div className="flex items-center justify-between px-6 py-4 border-b border-[#253D61]/50 bg-[#081321]">
                <div>
                  <div className="text-base font-bold text-cyan-400 font-display">{activeReceipt.brand || 'RecoverIQ'}</div>
                  <h2 id="digital-receipt-title" className="text-xs text-slate-400">
                    {isDemoReceipt ? 'Demo Payment Receipt (Simulated)' : 'Digital Payment Receipt'}
                  </h2>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    isDemoReceipt
                      ? 'border-amber-400/30 bg-amber-400/10 text-amber-300'
                      : 'border-teal-400/30 bg-teal-400/10 text-teal-300'
                  }`}>
                    <CheckCircle size={12} /> {activeReceipt.status} · {isDemoReceipt ? 'Demo Simulated' : 'Verified'}
                  </span>
                  <button
                    type="button"
                    onClick={() => setActiveReceipt(null)}
                    aria-label="Close digital receipt"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>
              </div>

              <div className="p-6 space-y-4">
                {isDemoReceipt && (
                  <div role="alert" className="flex items-center gap-2 rounded-lg border border-amber-400/40 bg-amber-400/10 px-3 py-2 text-xs font-semibold text-amber-200">
                    <AlertTriangle size={14} className="text-amber-400 shrink-0" />
                    <span>DEMO PAYMENT — NO REAL MONEY TRANSFERRED</span>
                  </div>
                )}
                <div className="rounded-xl border border-[#253D61]/40 bg-[#07111F] p-4 flex items-center justify-between">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Amount Paid</div>
                    <div className="text-2xl font-bold text-white font-display">{formatCurrencyFull(activeReceipt.amount)}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-[10px] uppercase tracking-wider text-slate-500">Receipt Number</div>
                    <div className="text-sm font-mono font-semibold text-cyan-300">{activeReceipt.receipt_number}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {[
                    { label: 'Recovery Account Reference', value: activeReceipt.account_id },
                    { label: 'Payment Provider', value: isDemoReceipt ? 'Demo (Simulated)' : 'Razorpay' },
                    { label: 'Borrower ID', value: activeReceipt.borrower_id },
                    { label: 'Payment Date & Time', value: formatDateTime(activeReceipt.payment_date) },
                    {
                      label: isDemoReceipt ? 'Demo Payment Reference' : 'Razorpay Payment Reference',
                      value: activeReceipt.razorpay_payment_id || 'N/A',
                    },
                    {
                      label: isDemoReceipt ? 'Demo Order Reference' : 'Razorpay Order Reference',
                      value: activeReceipt.razorpay_order_id || 'N/A',
                    },
                  ].map(item => (
                    <div key={item.label} className="rounded-lg border border-[#253D61]/30 bg-[#101F31]/60 p-3">
                      <div className="text-[10px] uppercase tracking-wide text-slate-500">{item.label}</div>
                      <div className="mt-1 text-slate-200 font-mono break-all">{item.value}</div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-[#253D61]/40">
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#253D61] px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-[#15263A] cursor-pointer"
                  >
                    <Printer size={13} /> Print Receipt
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadReceiptPdf(activeReceipt)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-cyan-300 cursor-pointer"
                  >
                    <Download size={13} /> Download PDF Receipt
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
