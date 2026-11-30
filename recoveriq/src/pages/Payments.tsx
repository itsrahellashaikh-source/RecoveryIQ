import { useEffect, useState } from 'react';
import { CreditCard, CheckCircle, XCircle, Clock, AlertTriangle, Eye } from 'lucide-react';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner, SimulatedBadge } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { formatCurrencyFull, formatDate } from '../utils/formatters';
import { api } from '../services/api';

interface BackendPayment {
  transaction_id?: string;
  transaction_reference?: string;
  account_id: string;
  borrower_id?: string;
  amount: number;
  created_at?: string;
  status: string;
  verified?: boolean;
  is_simulated?: boolean;
}

export function Payments() {
  const { loading } = useRecoveryCases();
  const [payments, setPayments] = useState<BackendPayment[]>([]);
  const [paymentLoading, setPaymentLoading] = useState(true);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [selectedPayment, setSelectedPayment] = useState<BackendPayment | null>(null);

  useEffect(() => {
    setPaymentLoading(true);
    api.getPayments()
      .then(records => setPayments(records as unknown as BackendPayment[]))
      .catch(error => setPaymentError(error instanceof Error ? error.message : 'Unable to load payments'))
      .finally(() => setPaymentLoading(false));
  }, []);

  const totalVerified = payments.filter(p => p.status === 'Successful' && p.verified).reduce((s, p) => s + p.amount, 0);
  const totalPending = payments.filter(p => p.status === 'Pending').reduce((s, p) => s + p.amount, 0);
  const totalSimulated = payments.filter(p => p.is_simulated).reduce((s, p) => s + p.amount, 0);

  const statusIcon: Record<string, typeof CheckCircle> = { Successful: CheckCircle, Pending: Clock, Failed: XCircle, Reversed: AlertTriangle, Refunded: AlertTriangle };
  const statusColor: Record<string, string> = { Successful: 'text-teal-400', Pending: 'text-amber-400', Failed: 'text-red-400', Reversed: 'text-violet-400', Refunded: 'text-violet-400' };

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
          <p className="text-sm text-slate-500 mt-0.5">Demo payment records — not connected to a live payment gateway</p>
        </div>
        <DemoBanner />
      </div>

      {/* Important disclaimer */}
      <div className="p-3 bg-red-400/5 border border-red-400/15 rounded-lg">
        <p className="text-xs text-red-400/80">
          ⚠ All payment records on this page are from synthetic demo data. Simulated payments are clearly labelled.
          No real financial transactions have occurred. Payment gateway integration required for production use.
        </p>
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

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Payment Table */}
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>Payment Log (Demo Records)</CardTitle></CardHeader>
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
                <Tr><Td colSpan={7}><span className="block py-6 text-center text-xs text-slate-500">No payment transaction records exist in the recovery dataset. Aggregate recovered amounts are not payment events.</span></Td></Tr>
              ) : payments.map(p => {
                const Icon = statusIcon[p.status] || AlertTriangle;
                return (
                  <Tr key={p.transaction_reference || p.transaction_id} onClick={() => setSelectedPayment(p)}>
                    <Td><span className="font-mono text-xs text-slate-400">{p.transaction_reference || p.transaction_id || 'N/A'}</span></Td>
                    <Td><span className="font-mono text-xs text-cyan-400">{p.account_id}</span></Td>
                    <Td><span className="font-semibold text-white">{formatCurrencyFull(p.amount)}</span></Td>
                    <Td><span className="text-xs text-slate-400">{p.created_at ? formatDate(p.created_at) : 'N/A'}</span></Td>
                    <Td><span className="text-xs text-slate-400">{p.is_simulated ? 'Sandbox' : 'Verified provider'}</span></Td>
                    <Td>
                      <div className="flex items-center gap-1">
                        <Icon size={12} className={statusColor[p.status] || 'text-slate-400'} />
                        <span className={`text-xs font-semibold ${statusColor[p.status] || 'text-slate-400'}`}>{p.status}</span>
                        {p.is_simulated && <SimulatedBadge />}
                      </div>
                    </Td>
                    <Td>
                      <button onClick={() => setSelectedPayment(p)} className="p-1.5 rounded-lg bg-cyan-400/10 text-cyan-400 hover:bg-cyan-400/20">
                        <Eye size={12} />
                      </button>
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
                  { label: 'Payment ID', value: selectedPayment.transaction_id || selectedPayment.transaction_reference || 'N/A' },
                  { label: 'Account ID', value: selectedPayment.account_id },
                  { label: 'Borrower ID', value: selectedPayment.borrower_id || 'N/A' },
                  { label: 'Amount', value: formatCurrencyFull(selectedPayment.amount) },
                  { label: 'Date', value: selectedPayment.created_at ? formatDate(selectedPayment.created_at) : 'N/A' },
                  { label: 'Provider Type', value: selectedPayment.is_simulated ? 'Sandbox' : 'Provider record' },
                  { label: 'Status', value: selectedPayment.status },
                  { label: 'Reference', value: selectedPayment.transaction_reference || 'N/A' },
                ].map(({ label, value }) => (
                  <div key={label}>
                    <div className="text-[10px] text-slate-500 uppercase tracking-wide">{label}</div>
                    <div className="text-sm text-slate-200 font-medium font-mono">{value}</div>
                  </div>
                ))}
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
    </div>
  );
}
