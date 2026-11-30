import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { BrainCircuit, ArrowRight, Info } from 'lucide-react';
import {
  ScatterChart, Scatter, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell
} from 'recharts';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { RiskBadge, StatusBadge } from '../components/ui/StatusBadge';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { api } from '../services/api';
import { formatCurrency, getRiskBarColor } from '../utils/formatters';
import type { RecoveryCase, RiskCategory } from '../types';
import { createCsvFile, registerCurrentViewExporter } from '../utils/fileExport';

const RISK_COLORS = { Low: '#32D6A0', Medium: '#F59E0B', High: '#F97316', Critical: '#EF4444' };

export function RiskAnalysis() {
  const navigate = useNavigate();
  const { cases, loading } = useRecoveryCases();
  const [selectedCase, setSelectedCase] = useState<RecoveryCase | null>(null);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [selectedAssessment, setSelectedAssessment] = useState<{ factors?: Array<{ factor: string; value: string | number; impact: string }>; strategy?: { recommended_strategy?: string; reason?: string } } | null>(null);
  const [riskError, setRiskError] = useState<string | null>(null);

  useEffect(() => {
    if (!selectedCase) {
      setSelectedAssessment(null);
      return;
    }
    Promise.all([
      api.getCaseRisk(selectedCase.account_id),
      api.getCaseStrategy(selectedCase.account_id),
    ]).then(([assessment, strategy]) => {
      setSelectedAssessment({
        ...(assessment as object),
        strategy: strategy as { recommended_strategy?: string; reason?: string },
      });
    }).catch(error => setRiskError(error instanceof Error ? error.message : 'Unable to load backend risk assessment'));
  }, [selectedCase]);

  const riskDist = useMemo(() => {
    const counts: Record<string, number> = { Low: 0, Medium: 0, High: 0, Critical: 0 };
    cases.forEach(c => { if (c.risk_category) counts[c.risk_category]++; });
    return Object.entries(counts).map(([name, value]) => ({ name, value }));
  }, [cases]);

  const scatterData = useMemo(() => cases.map(c => ({
    x: c.days_past_due,
    y: c.risk_score || 0,
    category: c.risk_category,
    id: c.account_id,
  })), [cases]);

  const topRisk = useMemo(() => {
    return [...cases]
      .filter(c => !categoryFilter || c.risk_category === categoryFilter)
      .sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0))
      .slice(0, 20);
  }, [cases, categoryFilter]);
  const exportRiskCases = useCallback(() => createCsvFile(
    topRisk as unknown as Array<Record<string, unknown>>,
    'RecoverIQ_Risk_Analysis.csv',
    ['account_id', 'risk_score', 'risk_category', 'days_past_due', 'missed_emi_count', 'recovery_status'],
  ), [topRisk]);

  useEffect(() => {
    if (loading) return;
    return registerCurrentViewExporter(exportRiskCases);
  }, [exportRiskCases, loading]);

  const factorAgg = useMemo(() => [
    { factor: 'DPD > 90 days', count: cases.filter(c => c.days_past_due > 90).length },
    { factor: 'Missed EMIs ≥ 5', count: cases.filter(c => c.missed_emi_count >= 5).length },
    { factor: 'Broken Promises > 0', count: cases.filter(c => c.broken_promises > 0).length },
    { factor: 'Repeated Delinquency', count: cases.filter(c => c.repayment_history === 'Repeated delinquency').length },
    { factor: 'Outstanding > 80%', count: cases.filter(c => c.outstanding_amount / c.loan_amount > 0.8).length },
  ], [cases]);

  if (loading) return <LoadingState message="Computing risk intelligence..." />;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BrainCircuit size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">AI Risk Intelligence</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Rule-based scoring — no trained ML model in demo phase</p>
        </div>
        <DemoBanner />
      </div>

      {/* Disclaimer */}
      <div className="flex items-start gap-2 p-3 bg-cyan-400/5 border border-cyan-400/15 rounded-lg">
        <Info size={14} className="text-cyan-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-400">Risk scores are computed from available dataset fields (DPD, missed EMIs, broken promises, repayment history, outstanding ratio). These are illustrative scores for demo purposes only.</p>
      </div>

      {/* Risk Distribution Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {riskDist.map(r => (
          <div
            key={r.name}
            className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4 cursor-pointer hover:border-[#253D61]/70 transition-colors"
            style={{ borderColor: categoryFilter === r.name ? RISK_COLORS[r.name as RiskCategory] + '50' : undefined }}
            onClick={() => setCategoryFilter(categoryFilter === r.name ? '' : r.name)}
          >
            <div className="flex items-center justify-between mb-2">
              <RiskBadge category={r.name} />
              {categoryFilter === r.name && <span className="text-[9px] text-cyan-400">Active</span>}
            </div>
            <div className="text-3xl font-black font-display" style={{ color: RISK_COLORS[r.name as RiskCategory] }}>{r.value}</div>
            <div className="text-xs text-slate-500 mt-1">accounts</div>
            <div className="w-full h-1 bg-[#07111F] rounded-full mt-3 overflow-hidden">
              <div className="h-full rounded-full" style={{ width: `${(r.value / cases.length) * 100}%`, backgroundColor: RISK_COLORS[r.name as RiskCategory] }} />
            </div>
            <div className="text-[10px] text-slate-600 mt-1">{((r.value / cases.length) * 100).toFixed(1)}% of portfolio</div>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* DPD vs Risk Scatter */}
        <Card className="xl:col-span-2">
          <CardHeader><CardTitle>DPD vs Risk Score Distribution</CardTitle></CardHeader>
          <CardBody>
            <ResponsiveContainer width="100%" height={260}>
              <ScatterChart margin={{ top: 5, right: 20, bottom: 20, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#253D6120" />
                <XAxis dataKey="x" name="DPD" type="number" tick={{ fill: '#64748B', fontSize: 10 }} label={{ value: 'Days Past Due', position: 'insideBottom', offset: -10, fill: '#64748B', fontSize: 11 }} />
                <YAxis dataKey="y" name="Risk Score" type="number" tick={{ fill: '#64748B', fontSize: 10 }} />
                <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 11 }} formatter={(v, n) => [v ?? 0, n === 'x' ? 'DPD' : 'Risk Score']} />
                {(['Low', 'Medium', 'High', 'Critical'] as RiskCategory[]).map(cat => (
                  <Scatter key={cat} name={cat} data={scatterData.filter(d => d.category === cat)} fill={RISK_COLORS[cat]} fillOpacity={0.7} r={4} />
                ))}
              </ScatterChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>

        {/* Risk Factors */}
        <Card>
          <CardHeader><CardTitle>Risk Factor Prevalence</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-4">
              {factorAgg.map(f => (
                <div key={f.factor}>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs text-slate-400">{f.factor}</span>
                    <span className="text-xs font-bold text-white">{f.count}</span>
                  </div>
                  <div className="w-full h-1.5 bg-[#07111F] rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400" style={{ width: `${(f.count / cases.length) * 100}%` }} />
                  </div>
                  <div className="text-[9px] text-slate-600 mt-0.5">{((f.count / cases.length) * 100).toFixed(1)}% of accounts</div>
                </div>
              ))}
            </div>

            {/* Score breakdown chart */}
            <div className="mt-6">
              <div className="text-xs text-slate-500 mb-3">Score Distribution (bar chart)</div>
              <ResponsiveContainer width="100%" height={120}>
                <BarChart data={riskDist} barSize={28}>
                  <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 10 }} />
                  <YAxis tick={{ fill: '#64748B', fontSize: 10 }} />
                  <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 11 }} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]} name="Accounts">
                    {riskDist.map((entry, i) => (
                      <Cell key={i} fill={RISK_COLORS[entry.name as RiskCategory]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Priority Ranking Table + Explainer */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Priority Account Ranking {categoryFilter && `— ${categoryFilter} Risk`}</CardTitle>
              {categoryFilter && (
                <button onClick={() => setCategoryFilter('')} className="text-xs text-cyan-400 hover:text-cyan-300">Clear filter</button>
              )}
            </div>
          </CardHeader>
          <Table>
            <Thead>
              <tr>
                <Th>#</Th>
                <Th>Account ID</Th>
                <Th>Risk Score</Th>
                <Th>DPD</Th>
                <Th>Outstanding</Th>
                <Th>Status</Th>
                <Th>Action</Th>
              </tr>
            </Thead>
            <Tbody>
              {topRisk.map((c, i) => (
                <Tr key={c.account_id} onClick={() => setSelectedCase(c)}>
                  <Td><span className="text-xs text-slate-600">{i + 1}</span></Td>
                  <Td><span className="font-mono text-xs text-cyan-400">{c.account_id}</span></Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <div className="w-16 h-1.5 bg-[#07111F] rounded-full overflow-hidden">
                        <div className="h-full rounded-full" style={{ width: `${c.risk_score}%`, backgroundColor: getRiskBarColor(c.risk_category || 'Medium') }} />
                      </div>
                      <span className="text-xs font-bold text-white">{c.risk_score}</span>
                      <RiskBadge category={c.risk_category || 'Medium'} />
                    </div>
                  </Td>
                  <Td><span className={`text-xs font-semibold ${c.days_past_due > 90 ? 'text-red-400' : c.days_past_due > 30 ? 'text-amber-400' : 'text-teal-400'}`}>{c.days_past_due}d</span></Td>
                  <Td><span className="font-semibold text-white">{formatCurrency(c.outstanding_amount)}</span></Td>
                  <Td><StatusBadge status={c.recovery_status} /></Td>
                  <Td>
                    <button onClick={e => { e.stopPropagation(); navigate(`/cases/${c.account_id}`); }} className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
                      View <ArrowRight size={10} />
                    </button>
                  </Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </Card>

        {/* Score Explainer */}
        <div>
          {selectedCase ? (
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle>Score Explanation</CardTitle>
                  <button onClick={() => setSelectedCase(null)} className="text-xs text-slate-500 hover:text-slate-300">✕ Close</button>
                </div>
              </CardHeader>
              <CardBody>
                <div className="text-center mb-4">
                  <div className="text-4xl font-black font-display" style={{ color: getRiskBarColor(selectedCase.risk_category || 'Medium') }}>{selectedCase.risk_score}</div>
                  <div className="text-xs text-slate-500 font-mono">{selectedCase.account_id}</div>
                  <RiskBadge category={selectedCase.risk_category || 'Medium'} className="mt-1" />
                </div>
                <div className="space-y-2">
                  {(selectedAssessment?.factors || []).map((f, i) => (
                    <div key={i} className="p-2 bg-[#07111F] rounded-lg">
                      <div className="flex items-center justify-between mb-0.5">
                        <span className="text-[10px] text-slate-500">{f.factor}</span>
                        <span className={`text-[9px] font-bold uppercase ${f.impact === 'High' ? 'text-red-400' : f.impact === 'Medium' ? 'text-amber-400' : 'text-teal-400'}`}>{f.impact}</span>
                      </div>
                      <div className="text-xs text-slate-300">{f.value}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-4 p-3 bg-cyan-400/5 border border-cyan-400/15 rounded-lg">
                  <div className="text-[10px] text-slate-500 mb-1">Recommended Action</div>
                  <div className="text-xs text-slate-300 leading-relaxed">
                    {selectedAssessment?.strategy ? `${selectedAssessment.strategy.recommended_strategy || 'Unavailable'} — ${selectedAssessment.strategy.reason || ''}` : riskError || 'Strategy unavailable'}
                  </div>
                </div>
                <button onClick={() => navigate(`/cases/${selectedCase.account_id}`)} className="w-full mt-3 py-2 bg-cyan-400/10 border border-cyan-400/20 rounded-lg text-xs text-cyan-400 hover:bg-cyan-400/20 transition-colors">
                  Open Full Case
                </button>
              </CardBody>
            </Card>
          ) : (
            <Card>
              <CardBody>
                <div className="text-center py-8">
                  <BrainCircuit size={32} className="text-slate-700 mx-auto mb-3" />
                  <div className="text-sm text-slate-500">Select an account from the table to view its risk score explanation.</div>
                </div>
              </CardBody>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
