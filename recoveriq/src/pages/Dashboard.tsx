import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FileWarning, IndianRupee, TrendingUp, BarChart2, AlertTriangle, Clock,
  CheckCircle, XCircle, Handshake, ArrowRight, BrainCircuit
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { KPICard } from '../components/ui/KPICard';
import { StatusBadge, RiskBadge } from '../components/ui/StatusBadge';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { useKPI } from '../hooks/useKPI';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { useAgents } from '../hooks/useAgents';
import { formatCurrency, formatPercent, getDPDBucket } from '../utils/formatters';
import { api } from '../services/api';

const COLORS = { cyan: '#42D9FF', violet: '#8C72FF', teal: '#32D6A0', amber: '#F59E0B', red: '#EF4444', orange: '#F97316' };

const PIE_COLORS = ['#32D6A0', '#42D9FF', '#8C72FF', '#F59E0B', '#EF4444'];

export function Dashboard() {
  const navigate = useNavigate();
  const { kpi, loading: kpiLoading } = useKPI();
  const { cases, loading: casesLoading } = useRecoveryCases();
  const { agents } = useAgents();
  const [recoveryTrendData, setRecoveryTrendData] = useState<Array<{ month: string; date?: string; recovered: number; outstanding: number; recoveryRate: number | null; eventCount: number; dataSource: string }>>([]);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [trendRange, setTrendRange] = useState('1y');
  const [trendPeriod, setTrendPeriod] = useState<'daily' | 'weekly' | 'monthly'>('monthly');
  const [showRecovered, setShowRecovered] = useState(true);
  const [showOutstanding, setShowOutstanding] = useState(true);
  const [showRecoveryRate, setShowRecoveryRate] = useState(true);
  const [trendDateFrom, setTrendDateFrom] = useState('');
  const [trendDateTo, setTrendDateTo] = useState('');

  useEffect(() => {
    api.getRecoveryOverTime({
      period: trendPeriod,
      date_from: trendRange === 'custom' ? trendDateFrom || undefined : undefined,
      date_to: trendRange === 'custom' ? trendDateTo || undefined : undefined,
    })
      .then(value => setRecoveryTrendData((value as Array<{ name: string; date?: string; recovered_amount: number; outstanding_amount: number; recovery_rate?: number | null; recovery_event_count?: number; data_source?: string }>).map(item => ({
        month: item.name,
        date: item.date,
        recovered: item.recovered_amount,
        outstanding: item.outstanding_amount,
        recoveryRate: item.recovery_rate ?? null,
        eventCount: item.recovery_event_count || 0,
        dataSource: item.data_source || 'backend',
      }))))
      .catch(error => setTrendError(error instanceof Error ? error.message : 'Recovery trend unavailable'));
  }, [trendDateFrom, trendDateTo, trendPeriod, trendRange]);

  const trendFilteredData = useMemo(() => {
    if (!recoveryTrendData.length) return [];
    const latest = new Date();
    const start = new Date(latest);
    if (trendRange === 'custom') {
      return recoveryTrendData.filter(item => {
        const month = item.month.slice(0, 7);
        return (!trendDateFrom || month >= trendDateFrom.slice(0, 7)) &&
          (!trendDateTo || month <= trendDateTo.slice(0, 7));
      });
    }
    if (trendRange === '7d') start.setDate(start.getDate() - 7);
    else if (trendRange === '30d') start.setDate(start.getDate() - 30);
    else if (trendRange === '3m') start.setMonth(start.getMonth() - 3);
    else if (trendRange === '6m') start.setMonth(start.getMonth() - 6);
    else start.setFullYear(start.getFullYear() - 1);
    const startKey = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}`;
    return recoveryTrendData.filter(item => item.month >= startKey);
  }, [recoveryTrendData, trendDateFrom, trendDateTo, trendRange]);

  const trendInsights = useMemo(() => {
    if (trendFilteredData.length < 2) return null;
    const sortedByRecovery = [...trendFilteredData].sort((a, b) => b.recovered - a.recovered);
    const first = trendFilteredData[0];
    const last = trendFilteredData[trendFilteredData.length - 1];
    const totalRecovered = trendFilteredData.reduce((sum, item) => sum + item.recovered, 0);
    const totalEvents = trendFilteredData.reduce((sum, item) => sum + item.eventCount, 0);
    return {
      best: sortedByRecovery[0],
      lowest: sortedByRecovery[sortedByRecovery.length - 1],
      growth: first.recovered ? ((last.recovered - first.recovered) / first.recovered) * 100 : null,
      outstandingChange: last.outstanding - first.outstanding,
      rateChange: first.recoveryRate !== null && last.recoveryRate !== null ? last.recoveryRate - first.recoveryRate : null,
      averageDaily: trendFilteredData.length ? totalRecovered / (trendFilteredData.length * 30) : null,
      totalEvents,
    };
  }, [trendFilteredData]);

  const statusDist = useMemo(() => {
    if (!cases.length) return [];
    const groups: Record<string, number> = {};
    cases.forEach(c => { groups[c.recovery_status] = (groups[c.recovery_status] || 0) + 1; });
    return Object.entries(groups).map(([name, value]) => ({ name, value }));
  }, [cases]);

  const dpdBuckets = useMemo(() => {
    if (!cases.length) return [];
    const buckets: Record<string, { count: number; outstanding: number }> = {};
    cases.forEach(c => {
      const b = getDPDBucket(c.days_past_due);
      if (!buckets[b]) buckets[b] = { count: 0, outstanding: 0 };
      buckets[b].count += 1;
      buckets[b].outstanding += c.outstanding_amount;
    });
    const order = ['Current', '1-30 DPD', '31-60 DPD', '61-90 DPD', '91-180 DPD', '180+ DPD'];
    return order.filter(k => buckets[k]).map(k => ({ bucket: k, count: buckets[k].count, outstanding: buckets[k].outstanding / 100000 }));
  }, [cases]);

  const agentPerf = useMemo(() => {
    return agents.slice(0, 8).map(a => ({
      name: a.name?.split(' ')[0] || a.agent_id,
      cases: a.assigned_cases.length,
    }));
  }, [agents]);

  const priorityQueue = useMemo(() => {
    return cases
      .filter(c => c.recovery_status === 'Escalated' || (c.risk_category === 'Critical'))
      .sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0))
      .slice(0, 5);
  }, [cases]);

  const recentActivity = useMemo(() => {
    return cases
      .filter(c => c.recovery_status === 'Resolved' || c.recovery_status === 'Promise to Pay')
      .sort((a, b) => new Date(b.last_payment_date).getTime() - new Date(a.last_payment_date).getTime())
      .slice(0, 5);
  }, [cases]);

  if (kpiLoading || casesLoading) return <LoadingState message="Loading command center..." />;

  const totalLoan = cases.reduce((s, c) => s + c.loan_amount, 0);

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display">Executive Command Center</h1>
          <p className="text-sm text-slate-500 mt-0.5">Recovery Intelligence Overview — 150 Synthetic Demo Accounts</p>
        </div>
        <DemoBanner />
      </div>

      {/* KPI Grid */}
      {kpi && (
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-4">
          <KPICard
            title="Overdue Accounts"
            value={kpi.total_overdue_accounts.toString()}
            subtitle="Active recovery cases"
            icon={<FileWarning size={18} />}
            trend="down"
            trendLabel="Vs last month"
            accentColor={COLORS.amber}
            onClick={() => navigate('/cases')}
          />
          <KPICard
            title="Outstanding Portfolio"
            value={formatCurrency(kpi.outstanding_portfolio)}
            subtitle={`Total: ₹${(totalLoan / 10000000).toFixed(1)}Cr`}
            icon={<IndianRupee size={18} />}
            accentColor={COLORS.red}
            onClick={() => navigate('/cases')}
          />
          <KPICard
            title="Recovered Amount (Dataset)"
            value={formatCurrency(kpi.verified_recovered)}
            subtitle="Demo recorded only"
            icon={<TrendingUp size={18} />}
            trend="up"
            trendLabel="Synthetic"
            accentColor={COLORS.teal}
          />
          <KPICard
            title="Recovery Rate"
            value={formatPercent(kpi.recovery_rate)}
            subtitle="Of total loan portfolio"
            icon={<BarChart2 size={18} />}
            accentColor={COLORS.cyan}
          />
          <KPICard
            title="High-Risk Accounts"
            value={kpi.high_risk_accounts.toString()}
            subtitle="High + Critical risk"
            icon={<AlertTriangle size={18} />}
            trend="down"
            trendLabel="Demo scoring"
            accentColor={COLORS.orange}
            onClick={() => navigate('/risk-analysis')}
          />
          <KPICard
            title="Avg Days Past Due"
            value={kpi.avg_days_past_due.toString()}
            subtitle="Across all accounts"
            icon={<Clock size={18} />}
            accentColor={COLORS.violet}
          />
        </div>
      )}

      {/* Status Summary Row */}
      {kpi && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          {[
            { label: 'Resolved', count: kpi.resolved_count, icon: CheckCircle, color: '#32D6A0' },
            { label: 'Partially Recovered', count: kpi.partially_recovered_count, icon: TrendingUp, color: '#42D9FF' },
            { label: 'Promise to Pay', count: kpi.promise_to_pay_count, icon: Handshake, color: '#8C72FF' },
            { label: 'Overdue', count: kpi.overdue_count, icon: Clock, color: '#F59E0B' },
            { label: 'Escalated', count: kpi.escalated_count, icon: XCircle, color: '#EF4444' },
          ].map(s => {
            const Icon = s.icon;
            return (
              <div key={s.label} className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4 flex items-center gap-3 hover:border-[#253D61]/70 cursor-pointer transition-colors" onClick={() => navigate('/cases')}>
                <Icon size={18} style={{ color: s.color }} className="shrink-0" />
                <div>
                  <div className="text-lg font-bold text-white font-display">{s.count}</div>
                  <div className="text-[10px] text-slate-500">{s.label}</div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Charts Row 1 */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Recovery Trend */}
        <Card className="xl:col-span-2">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>Recovery Performance Trend</CardTitle>
              <div className="flex flex-wrap items-center gap-2">
                <select value={trendRange} onChange={event => setTrendRange(event.target.value)} className="px-2 py-1 bg-[#07111F] border border-[#253D61]/40 rounded text-[10px] text-slate-300">
                  <option value="7d">Last 7 Days</option><option value="30d">Last 30 Days</option><option value="3m">Last 3 Months</option><option value="6m">Last 6 Months</option><option value="1y">Last 1 Year</option>
                  <option value="custom">Custom Range</option>
                </select>
                {trendRange === 'custom' && (
                  <>
                    <input type="date" aria-label="Trend date from" value={trendDateFrom} onChange={event => setTrendDateFrom(event.target.value)} className="px-2 py-1 bg-[#07111F] border border-[#253D61]/40 rounded text-[10px] text-slate-300" />
                    <input type="date" aria-label="Trend date to" value={trendDateTo} onChange={event => setTrendDateTo(event.target.value)} className="px-2 py-1 bg-[#07111F] border border-[#253D61]/40 rounded text-[10px] text-slate-300" />
                  </>
                )}
                <select value={trendPeriod} onChange={event => setTrendPeriod(event.target.value as 'daily' | 'weekly' | 'monthly')} className="px-2 py-1 bg-[#07111F] border border-[#253D61]/40 rounded text-[10px] text-slate-300">
                  <option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
                </select>
                <span className="text-[10px] text-slate-500 bg-slate-700/30 px-2 py-1 rounded">{recoveryTrendData.length ? (recoveryTrendData[0]?.dataSource === 'SYNTHETIC_DEMO' ? 'Synthetic Demo History' : 'Actual Payment Data') : 'Unavailable'}</span>
              </div>
            </div>
          </CardHeader>
          <CardBody>
            <div className="flex flex-wrap gap-3 mb-3">
              <button onClick={() => setShowRecovered(value => !value)} className={`text-[10px] ${showRecovered ? 'text-teal-400' : 'text-slate-600'} `}>Recovered</button>
              <button onClick={() => setShowOutstanding(value => !value)} className={`text-[10px] ${showOutstanding ? 'text-red-400' : 'text-slate-600'} `}>Outstanding</button>
              <button onClick={() => setShowRecoveryRate(value => !value)} className={`text-[10px] ${showRecoveryRate ? 'text-cyan-400' : 'text-slate-600'} `}>Recovery Rate</button>
            </div>
            {trendError ? (
              <div className="h-[200px] flex items-center justify-center text-xs text-slate-500">{trendError}</div>
            ) : trendFilteredData.length === 0 ? (
              <div className="h-[200px] flex items-center justify-center text-xs text-slate-500 text-center">
                No dated recovery history is available for the selected range.
              </div>
            ) : (
            <ResponsiveContainer width="100%" height={200}>
              <AreaChart data={trendFilteredData} onClick={() => navigate('/cases')}>
                <defs>
                  <linearGradient id="recovGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={COLORS.teal} stopOpacity={0.3}/>
                    <stop offset="95%" stopColor={COLORS.teal} stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="outstandGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={COLORS.red} stopOpacity={0.2}/>
                    <stop offset="95%" stopColor={COLORS.red} stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#253D6120" />
                <XAxis dataKey="month" tick={{ fill: '#64748B', fontSize: 11 }} />
                <YAxis tick={{ fill: '#64748B', fontSize: 11 }} tickFormatter={v => `₹${(v/100000).toFixed(0)}L`} />
                <Tooltip
                  formatter={(value, name) => name === 'Recovery Rate'
                    ? `${Number(value ?? 0).toFixed(2)}%`
                    : formatCurrency(Number(value ?? 0))}
                  labelFormatter={(_, payload) => payload?.[0]?.payload?.date ? `Date: ${payload[0].payload.date}` : ''}
                  contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 12 }}
                />
                {showRecovered && <Area type="monotone" dataKey="recovered" stroke={COLORS.teal} fill="url(#recovGrad)" strokeWidth={2} name="Recovered" />}
                {showOutstanding && <Area type="monotone" dataKey="outstanding" stroke={COLORS.red} fill="url(#outstandGrad)" strokeWidth={2} name="Outstanding" />}
                {showRecoveryRate && <Area type="monotone" dataKey="recoveryRate" stroke={COLORS.cyan} fillOpacity={0} strokeWidth={1.5} name="Recovery Rate" />}
              </AreaChart>
            </ResponsiveContainer>
            )}
            {trendFilteredData.length > 0 && (
              <div className="mt-3 grid grid-cols-2 md:grid-cols-4 gap-2">
                {trendFilteredData.slice(-4).map(item => (
                  <button key={item.month} onClick={() => navigate('/cases')} className="text-left p-2 rounded border border-[#253D61]/30 hover:border-cyan-400/30">
                    <div className="text-[10px] text-slate-400">{item.month}</div>
                    <div className="text-xs text-teal-400">{formatCurrency(item.recovered)}</div>
                    <div className="text-[9px] text-slate-600">{item.eventCount} events • {item.recoveryRate === null ? 'Rate unavailable' : `${item.recoveryRate.toFixed(2)}%`}</div>
                  </button>
                ))}
              </div>
            )}
          </CardBody>
        </Card>

        {/* Status Distribution */}
        <Card>
          <CardHeader><CardTitle>Portfolio Status Distribution</CardTitle></CardHeader>
          <CardBody>
            <ResponsiveContainer width="100%" height={200}>
              <PieChart>
                <Pie data={statusDist} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} innerRadius={40}
                  onClick={(entry) => navigate(`/cases?status=${encodeURIComponent(String(entry.name || ''))}`)}>
                  {statusDist.map((_, i) => <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 12 }} />
                <Legend iconSize={8} formatter={(v) => <span style={{ color: '#94A3B8', fontSize: 11 }}>{v}</span>} />
              </PieChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>
      </div>

      {trendInsights && (
        <Card>
          <CardHeader><CardTitle>Executive Recovery Insights</CardTitle></CardHeader>
          <CardBody>
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-3">
              {[
                ['Best Period', trendInsights.best.month],
                ['Lowest Period', trendInsights.lowest.month],
                ['Recovery Growth', trendInsights.growth === null ? 'Unavailable' : formatPercent(trendInsights.growth)],
                ['Outstanding Change', formatCurrency(trendInsights.outstandingChange)],
                ['Rate Change', trendInsights.rateChange === null ? 'Unavailable' : `${trendInsights.rateChange >= 0 ? '+' : ''}${trendInsights.rateChange.toFixed(2)} pp`],
                ['Avg / 30 Days', trendInsights.averageDaily === null ? 'Unavailable' : formatCurrency(trendInsights.averageDaily)],
                ['Recovery Events', trendInsights.totalEvents.toString()],
              ].map(([label, value]) => (
                <div key={label} className="p-3 rounded-lg border border-[#253D61]/30 bg-[#07111F]">
                  <div className="text-sm font-bold text-slate-200">{value}</div>
                  <div className="text-[9px] text-slate-500 uppercase mt-1">{label}</div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      )}

      {/* Charts Row 2 */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* DPD Buckets */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>DPD Ageing Buckets</CardTitle>
              <span className="text-[10px] text-slate-500">Outstanding in Lakhs (₹)</span>
            </div>
          </CardHeader>
          <CardBody>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={dpdBuckets} barSize={28}>
                <CartesianGrid strokeDasharray="3 3" stroke="#253D6120" vertical={false} />
                <XAxis dataKey="bucket" tick={{ fill: '#64748B', fontSize: 10 }} />
                <YAxis tick={{ fill: '#64748B', fontSize: 10 }} />
                <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 12 }} formatter={(v) => [`₹${Number(v ?? 0).toFixed(1)}L`, 'Outstanding']} />
                <Bar dataKey="outstanding" fill={COLORS.cyan} radius={[4, 4, 0, 0]} name="Outstanding (L)" />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>

        {/* Agent Performance */}
        <Card>
          <CardHeader>          <CardTitle>Assigned Cases by Agent (Performance Data Unavailable)</CardTitle></CardHeader>
          <CardBody>
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={agentPerf} layout="vertical" barSize={14}>
                <CartesianGrid strokeDasharray="3 3" stroke="#253D6120" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748B', fontSize: 10 }} />
                <YAxis type="category" dataKey="name" tick={{ fill: '#94A3B8', fontSize: 10 }} width={50} />
                <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 12 }} />
                <Bar dataKey="cases" fill={COLORS.cyan} radius={[0, 4, 4, 0]} name="Assigned Cases" />
              </BarChart>
            </ResponsiveContainer>
          </CardBody>
        </Card>
      </div>

      {/* Bottom Row */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Priority Queue */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Priority Recovery Queue</CardTitle>
              <button onClick={() => navigate('/cases')} className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
                View All <ArrowRight size={12} />
              </button>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <div className="divide-y divide-[#253D61]/20">
              {priorityQueue.map(c => (
                <div key={c.account_id} className="flex items-center gap-3 px-5 py-3 hover:bg-[#15263A]/40 cursor-pointer transition-colors" onClick={() => navigate(`/cases/${c.account_id}`)}>               
                  <div className="w-8 h-8 rounded-lg bg-red-400/10 flex items-center justify-center shrink-0">
                    <AlertTriangle size={14} className="text-red-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate">{c.account_id}</div>
                    <div className="text-[10px] text-slate-500">{c.city}, {c.state} • DPD: {c.days_past_due}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-semibold text-white">{formatCurrency(c.outstanding_amount)}</div>
                    <RiskBadge category={c.risk_category || 'Medium'} />
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>

        {/* Recent Activity */}
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Recent Case Activity</CardTitle>
              <button onClick={() => navigate('/audit-logs')} className="text-xs text-cyan-400 hover:text-cyan-300 flex items-center gap-1">
                Audit Log <ArrowRight size={12} />
              </button>
            </div>
          </CardHeader>
          <CardBody className="p-0">
            <div className="divide-y divide-[#253D61]/20">
              {recentActivity.map(c => (
                <div key={c.account_id} className="flex items-center gap-3 px-5 py-3 hover:bg-[#15263A]/40 cursor-pointer transition-colors" onClick={() => navigate(`/cases/${c.account_id}`)}>               
                  <div className="w-8 h-8 rounded-lg bg-teal-400/10 flex items-center justify-center shrink-0">
                    <CheckCircle size={14} className="text-teal-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-slate-200 truncate">{c.account_id}</div>
                    <div className="text-[10px] text-slate-500">{c.assigned_agent_id} • Last payment: {c.last_payment_date}</div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className="text-xs font-semibold text-teal-400">{formatCurrency(c.recovered_amount)}</div>
                    <StatusBadge status={c.recovery_status} />
                  </div>
                </div>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Recovery Recommendations */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BrainCircuit size={16} className="text-cyan-400" />
            <CardTitle>AI Recovery Recommendations</CardTitle>
            <span className="text-[10px] text-slate-500 ml-2">(Rule-based demo — no trained model)</span>
          </div>
        </CardHeader>
        <CardBody>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-4 bg-red-400/5 border border-red-400/15 rounded-lg">
              <div className="text-xs font-semibold text-red-400 mb-1">25 Escalated Cases</div>
              <div className="text-xs text-slate-400">Prioritize legal notice dispatch and Level-1 Manager review for all escalated accounts with DPD &gt; 90.</div>
            </div>
            <div className="p-4 bg-amber-400/5 border border-amber-400/15 rounded-lg">
              <div className="text-xs font-semibold text-amber-400 mb-1">21 Promise-to-Pay</div>
              <div className="text-xs text-slate-400">Follow up on all active promises. 21 accounts have commitments pending. Check for broken promises.</div>
            </div>
            <div className="p-4 bg-cyan-400/5 border border-cyan-400/15 rounded-lg">
              <div className="text-xs font-semibold text-cyan-400 mb-1">Channel Optimization</div>
              <div className="text-xs text-slate-400">Phone Call is the dominant preferred channel (40%+). Prioritize call-based recovery outreach for maximum contact rate.</div>
            </div>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
