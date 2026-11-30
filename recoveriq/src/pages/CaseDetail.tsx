import { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, MapPin, Phone, Calendar, AlertTriangle, CheckCircle, TrendingUp, User } from 'lucide-react';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { StatusBadge, RiskBadge } from '../components/ui/StatusBadge';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { useCaseById } from '../hooks/useRecoveryCases';
import { api } from '../services/api';
import { formatCurrencyFull, formatDate, getDPDBucket, getRiskBarColor } from '../utils/formatters';
import type { RiskCategory } from '../types';

const TABS = ['Overview', 'History', 'Payments', 'Notes', 'Audit Trail'];

export function CaseDetail() {
  const { caseId } = useParams<{ caseId: string }>();
  const navigate = useNavigate();
  const { caseData: c, loading } = useCaseById(caseId);
  const [activeTab, setActiveTab] = useState('Overview');
  const [backendRisk, setBackendRisk] = useState<{ score?: number; category?: string; factors?: Array<{ factor: string; value: string; impact: string }> } | null>(null);
  const [backendStrategy, setBackendStrategy] = useState<{ recommended_strategy?: string; reason?: string } | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId) return;
    Promise.all([api.getCaseRisk(caseId), api.getCaseStrategy(caseId)])
      .then(([risk, strategy]) => {
        setBackendRisk(risk as typeof backendRisk);
        setBackendStrategy(strategy as typeof backendStrategy);
      })
      .catch(error => setDetailError(error instanceof Error ? error.message : 'Backend risk unavailable'));
  }, [caseId]);

  if (loading) return <LoadingState message="Loading case details..." />;
  if (!c) return (
    <div className="p-6 text-center">
      <div className="text-slate-400">Case not found: {caseId}</div>
      <button onClick={() => navigate('/cases')} className="mt-4 text-cyan-400 text-sm">← Back to Cases</button>
    </div>
  );

  const riskFactors = backendRisk?.factors || [];
  const recommendation = backendStrategy
    ? `${backendStrategy.recommended_strategy || 'Unavailable'} — ${backendStrategy.reason || ''}`
    : detailError || 'Strategy unavailable';
  const recoveryPct = c.loan_amount > 0 ? (c.recovered_amount / c.loan_amount) * 100 : 0;
  const resolvedRiskCategory = (backendRisk?.category || c.risk_category || 'Medium') as RiskCategory;
  const resolvedRiskScore = backendRisk?.score ?? c.risk_score ?? 0;
  const riskColor = getRiskBarColor(resolvedRiskCategory);

  return (
    <div className="p-6 space-y-6 max-w-[1400px]">
      {/* Header */}
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/cases')} className="p-2 rounded-lg bg-[#101F31] border border-[#253D61]/40 text-slate-400 hover:text-slate-200 transition-colors">
            <ArrowLeft size={16} />
          </button>
          <div>
            <h1 className="text-xl font-bold text-white font-display font-mono">{c.account_id}</h1>
            <p className="text-sm text-slate-500">{c.borrower_id} • {c.city}, {c.state} {c.pincode}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <StatusBadge status={c.recovery_status} />
          <RiskBadge category={resolvedRiskCategory} />
          <DemoBanner />
        </div>
      </div>

      {/* Key metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Loan Amount', value: formatCurrencyFull(c.loan_amount), icon: TrendingUp, color: '#42D9FF' },
          { label: 'Outstanding', value: formatCurrencyFull(c.outstanding_amount), icon: AlertTriangle, color: '#EF4444' },
          { label: 'EMI Amount', value: formatCurrencyFull(c.emi_amount), icon: Calendar, color: '#8C72FF' },
          { label: 'Recovered (Demo)', value: formatCurrencyFull(c.recovered_amount), icon: CheckCircle, color: '#32D6A0' },
        ].map(m => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
              <div className="flex items-center gap-2 mb-2">
                <Icon size={14} style={{ color: m.color }} />
                <span className="text-xs text-slate-500">{m.label}</span>
              </div>
              <div className="text-lg font-bold text-white font-display">{m.value}</div>
            </div>
          );
        })}
      </div>

      {/* Recovery Progress */}
      <Card className="p-4">
        <div className="flex items-center justify-between mb-2">
          <span className="text-xs font-semibold text-slate-300">Recovery Progress (Demo)</span>
          <span className="text-xs text-slate-500">{recoveryPct.toFixed(1)}% of loan amount</span>
        </div>
        <div className="w-full h-2 bg-[#07111F] rounded-full overflow-hidden">
          <div className="h-full bg-gradient-to-r from-cyan-400 to-teal-400 rounded-full" style={{ width: `${Math.min(recoveryPct, 100)}%` }} />
        </div>
      </Card>

      {/* Tabs */}
      <div className="flex border-b border-[#253D61]/40 gap-1 overflow-x-auto">
        {TABS.map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2.5 text-xs font-medium transition-colors border-b-2 whitespace-nowrap ${
              activeTab === tab ? 'text-cyan-400 border-cyan-400' : 'text-slate-500 border-transparent hover:text-slate-300'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Overview Tab */}
      {activeTab === 'Overview' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2 space-y-6">
            <Card>
              <CardHeader><CardTitle>Borrower & Loan Overview</CardTitle></CardHeader>
              <CardBody>
                <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
                  {[
                    { label: 'Account ID', value: c.account_id },
                    { label: 'Borrower ID', value: c.borrower_id },
                    { label: 'Days Past Due', value: `${c.days_past_due}d (${getDPDBucket(c.days_past_due)})` },
                    { label: 'Missed EMIs', value: c.missed_emi_count.toString() },
                    { label: 'Last Payment', value: formatDate(c.last_payment_date) },
                    { label: 'Preferred Channel', value: c.preferred_contact_channel },
                    { label: 'City', value: c.city },
                    { label: 'State', value: c.state },
                    { label: 'Pincode', value: c.pincode },
                    { label: 'Assigned Agent', value: c.assigned_agent_id },
                    { label: 'Recovery Status', value: c.recovery_status },
                    { label: 'Record Type', value: c.record_type },
                  ].map(({ label, value }) => (
                    <div key={label}>
                      <div className="text-[10px] text-slate-500 uppercase tracking-wide mb-0.5">{label}</div>
                      <div className="text-sm text-slate-200 font-medium">{value}</div>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader><CardTitle>Repayment Pattern</CardTitle></CardHeader>
              <CardBody>
                <div className="p-3 bg-[#07111F] rounded-lg border border-[#253D61]/30 mb-4">
                  <div className="text-xs text-slate-300">{c.repayment_history}</div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Previous Promises</div>
                    <div className="text-2xl font-bold text-white">{c.previous_promises}</div>
                  </div>
                  <div>
                    <div className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Broken Promises</div>
                    <div className={`text-2xl font-bold ${c.broken_promises > 0 ? 'text-red-400' : 'text-teal-400'}`}>{c.broken_promises}</div>
                  </div>
                </div>
                {c.previous_promises > 0 && (
                  <div className="mt-3">
                    <div className="text-[10px] text-slate-500 mb-1">Promise fulfilment rate</div>
                    <div className="w-full h-1.5 bg-[#07111F] rounded-full overflow-hidden">
                      <div className="h-full rounded-full" style={{
                        width: `${((c.previous_promises - c.broken_promises) / c.previous_promises) * 100}%`,
                        backgroundColor: c.broken_promises === c.previous_promises ? '#EF4444' : '#32D6A0',
                      }} />
                    </div>
                    <div className="text-[10px] text-slate-600 mt-0.5">{c.previous_promises - c.broken_promises} of {c.previous_promises} fulfilled</div>
                  </div>
                )}
              </CardBody>
            </Card>
          </div>

          <div className="space-y-6">
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Risk Score</CardTitle>
                  <span className="text-[10px] text-slate-600">Rule-based demo</span>
                </div>
              </CardHeader>
              <CardBody>
                <div className="text-center mb-4">
                  <div className="text-5xl font-black font-display" style={{ color: riskColor }}>{resolvedRiskScore}</div>
                  <div className="text-xs text-slate-500 mt-1">/ 100</div>
                  <RiskBadge category={resolvedRiskCategory} className="mt-2" />
                </div>
                <div className="w-full h-2 bg-[#07111F] rounded-full overflow-hidden mb-4">
                  <div className="h-full rounded-full" style={{ width: `${resolvedRiskScore}%`, backgroundColor: riskColor }} />
                </div>
                <div className="space-y-2">
                  {riskFactors.map((f, i) => (
                    <div key={i} className="flex items-start justify-between gap-2">
                      <div className="flex-1">
                        <div className="text-[10px] text-slate-500">{f.factor}</div>
                        <div className="text-xs text-slate-300">{f.value}</div>
                      </div>
                      <span className={`text-[9px] font-semibold uppercase px-1.5 py-0.5 rounded border ${
                        f.impact === 'High' ? 'text-red-400 border-red-400/20 bg-red-400/10' :
                        f.impact === 'Medium' ? 'text-amber-400 border-amber-400/20 bg-amber-400/10' :
                        'text-teal-400 border-teal-400/20 bg-teal-400/10'
                      }`}>{f.impact}</span>
                    </div>
                  ))}
                </div>
              </CardBody>
            </Card>

            <Card>
              <CardHeader><CardTitle>Recommended Action</CardTitle></CardHeader>
              <CardBody>
                <div className="p-3 bg-cyan-400/5 border border-cyan-400/15 rounded-lg mb-3">
                  <div className="text-xs text-slate-300 leading-relaxed">{recommendation}</div>
                </div>
                <div className="space-y-2">
                  <div className="flex items-center gap-2"><Phone size={12} className="text-slate-500" /><span className="text-xs text-slate-500">Preferred: {c.preferred_contact_channel}</span></div>
                  <div className="flex items-center gap-2"><MapPin size={12} className="text-slate-500" /><span className="text-xs text-slate-500">{c.city}, {c.state}</span></div>
                  <div className="flex items-center gap-2"><User size={12} className="text-slate-500" /><span className="text-xs text-slate-500">{c.assigned_agent_id}</span></div>
                </div>
              </CardBody>
            </Card>
          </div>
        </div>
      )}

      {activeTab === 'History' && (
        <Card>
          <CardHeader><CardTitle>Recovery Timeline</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-4">
              {[
                { label: 'Last Payment Recorded', date: formatDate(c.last_payment_date), desc: `Repayment pattern: ${c.repayment_history}`, color: 'bg-teal-400', icon: CheckCircle },
                { label: `${c.missed_emi_count} EMI(s) Missed`, date: 'On record', desc: `Account shows ${c.missed_emi_count} missed EMI payment(s).`, color: 'bg-amber-400', icon: AlertTriangle },
                ...(c.broken_promises > 0 ? [{ label: 'Broken Promises', date: 'On record', desc: `${c.broken_promises} of ${c.previous_promises} promise(s) were broken.`, color: 'bg-red-400', icon: AlertTriangle }] : []),
                { label: `Status: ${c.recovery_status}`, date: 'Current', desc: `Case is currently in ${c.recovery_status} state. Assigned to ${c.assigned_agent_id}.`, color: 'bg-cyan-400', icon: TrendingUp },
              ].map((e, i, arr) => {
                return (
                  <div key={i} className="flex gap-4">
                    <div className="flex flex-col items-center">
                      <div className={`w-3 h-3 rounded-full ${e.color} shrink-0 mt-0.5`} />
                      {i < arr.length - 1 && <div className="w-px flex-1 bg-[#253D61]/40 mt-1" />}
                    </div>
                    <div className="pb-4 flex-1">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-sm font-medium text-slate-200">{e.label}</span>
                        <span className="text-[10px] text-slate-600">{e.date}</span>
                      </div>
                      <p className="text-xs text-slate-500">{e.desc}</p>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="mt-4 p-3 bg-amber-400/5 border border-amber-400/15 rounded-lg">
              <p className="text-xs text-amber-400/80">Note: Detailed event timestamps are not available in the current dataset. This timeline is derived from available fields only.</p>
            </div>
          </CardBody>
        </Card>
      )}

      {activeTab === 'Payments' && (
        <Card>
          <CardHeader><CardTitle>Payment Summary</CardTitle></CardHeader>
          <CardBody>
            <div className="grid grid-cols-2 gap-4 mb-4">
              <div className="p-3 bg-[#07111F] rounded-lg">
                <div className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Recovered (Demo Record)</div>
                <div className="text-xl font-bold text-teal-400">{formatCurrencyFull(c.recovered_amount)}</div>
                <div className="text-[10px] text-slate-600 mt-0.5">From dataset — demo value</div>
              </div>
              <div className="p-3 bg-[#07111F] rounded-lg">
                <div className="text-[10px] text-slate-500 uppercase tracking-wide mb-1">Still Outstanding</div>
                <div className="text-xl font-bold text-red-400">{formatCurrencyFull(c.outstanding_amount)}</div>
              </div>
            </div>
            <div className="p-3 bg-slate-700/20 border border-[#253D61]/30 rounded-lg">
              <p className="text-xs text-slate-500">Detailed transaction history requires payment gateway integration. The recovered_amount field in this dataset records a demo total — not individual verified transactions. Visit the Payments page for the payment log.</p>
            </div>
            <button onClick={() => navigate('/payments')} className="mt-3 text-xs text-cyan-400 hover:text-cyan-300">
              View Payments → 
            </button>
          </CardBody>
        </Card>
      )}

      {activeTab === 'Notes' && (
        <Card>
          <CardHeader><CardTitle>Borrower Notes</CardTitle></CardHeader>
          <CardBody>
            <p className="text-xs text-slate-500">No borrower notes recorded for this case in the demo dataset. Add notes via the Borrower Notes page.</p>
            <button onClick={() => navigate('/borrower-notes')} className="mt-3 text-xs text-cyan-400 hover:text-cyan-300">
              Go to Borrower Notes →
            </button>
          </CardBody>
        </Card>
      )}

      {activeTab === 'Audit Trail' && (
        <Card>
          <CardHeader><CardTitle>Case Audit Trail</CardTitle></CardHeader>
          <CardBody>
            <p className="text-xs text-slate-500">Case-level audit trail requires backend integration. View system-wide audit logs on the Audit Logs page.</p>
            <button onClick={() => navigate('/audit-logs')} className="mt-3 text-xs text-cyan-400 hover:text-cyan-300">
              View Audit Logs →
            </button>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
