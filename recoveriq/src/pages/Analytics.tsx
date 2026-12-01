import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle, BarChart3, Briefcase, CalendarClock, CheckCircle2,
  CircleAlert, CircleDollarSign, Download, Gauge, Handshake, Percent,
  Search, ShieldAlert, TrendingUp, Wallet, RotateCcw,
} from 'lucide-react';
import {
  AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend
} from 'recharts';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { useAgents } from '../hooks/useAgents';
import { api } from '../services/api';
import type { RecoveryCase } from '../types';
import {
  buildAnalyticsData,
  filterCasesByExactDateRange,
  filterCasesByPaymentDateRange,
  getAnalyticsPeriodKey,
  type AnalyticsPeriod,
  type AnalyticsRange,
} from '../utils/analyticsData';
import { createTabularExport, downloadBlob, registerCurrentViewExporter } from '../utils/fileExport';
import { formatCurrency, getDPDBucket } from '../utils/formatters';
import '../styles/analytics.css';

const COLORS = { cyan: '#42D9FF', violet: '#8C72FF', teal: '#32D6A0', amber: '#F59E0B', red: '#EF4444' };
const STATUS_COLORS = ['#32D6A0', '#42D9FF', '#8C72FF', '#F59E0B', '#EF4444'];
const METRIC_ICONS = [
  Briefcase, Wallet, CircleDollarSign, Percent, AlertTriangle,
  ShieldAlert, CalendarClock, Gauge, TrendingUp, Briefcase,
  CheckCircle2, Handshake, CircleAlert,
];

export function Analytics() {
  const navigate = useNavigate();
  const { cases, loading: casesLoading } = useRecoveryCases();
  const { agents, loading: agentsLoading } = useAgents();
  const [dateRange, setDateRange] = useState<AnalyticsRange>('3m');
  const [period, setPeriod] = useState<AnalyticsPeriod>('monthly');
  const [trendMetric, setTrendMetric] = useState<'amount' | 'count' | 'rate'>('amount');
  const [customRange, setCustomRange] = useState(false);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [comparison, setComparison] = useState<'none' | 'previous' | 'year'>('none');
  const [statusFilter, setStatusFilter] = useState('');
  const [riskFilter, setRiskFilter] = useState('');
  const [dpdFilter, setDpdFilter] = useState('');
  const [territoryFilter, setTerritoryFilter] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [channelFilter, setChannelFilter] = useState('');
  const [caseSearch, setCaseSearch] = useState('');
  const [loanMin, setLoanMin] = useState('');
  const [loanMax, setLoanMax] = useState('');
  const [outstandingMin, setOutstandingMin] = useState('');
  const [outstandingMax, setOutstandingMax] = useState('');
  const [recordSearch, setRecordSearch] = useState('');
  const [recordSort, setRecordSort] = useState<'outstanding' | 'dpd'>('outstanding');
  const [drilldown, setDrilldown] = useState<{ title: string; cases: RecoveryCase[] } | null>(null);
  const [page, setPage] = useState(1);
  const [modelStatus, setModelStatus] = useState<Record<string, unknown> | null>(null);
  const [modelMetrics, setModelMetrics] = useState<Record<string, unknown> | null>(null);
  const [promisePerformance, setPromisePerformance] = useState<Record<string, unknown> | null>(null);
  const [exportFormat, setExportFormat] = useState<'csv' | 'xlsx'>('csv');
  const [exportScope, setExportScope] = useState<'records' | 'dashboard' | 'risk' | 'agents' | 'territory' | 'dpd' | 'promises'>('records');
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportFailed, setExportFailed] = useState(false);
  const rangeData = useMemo(() => filterCasesByPaymentDateRange(cases, dateRange), [cases, dateRange]);
  const selectedData = useMemo(() => {
    if (!customRange) return rangeData;
    if (!customFrom || !customTo || customFrom > customTo) return { cases: [], from: customFrom || null, to: customTo || null };
    return {
      cases: filterCasesByExactDateRange(cases, customFrom, customTo),
      from: customFrom,
      to: customTo,
    };
  }, [cases, customFrom, customRange, customTo, rangeData]);

  const territories = useMemo(() => [...new Set(cases.flatMap(record => [
    ...(record.city ? [`City: ${record.city}`] : []),
    ...(record.state ? [`State: ${record.state}`] : []),
  ]))].sort(), [cases]);
  const filterNonDateCases = useCallback((records: RecoveryCase[]) => records.filter(record => {
    const loan = Number(record.loan_amount || 0);
    const outstanding = Number(record.outstanding_amount || 0);
    const territory = territoryFilter.startsWith('City: ')
      ? record.city === territoryFilter.slice(6)
      : territoryFilter.startsWith('State: ')
        ? record.state === territoryFilter.slice(7)
        : true;
    return (!statusFilter || record.recovery_status === statusFilter)
      && (!riskFilter || record.risk_category === riskFilter)
      && (!dpdFilter || getDPDBucket(record.days_past_due) === dpdFilter)
      && territory
      && (!agentFilter || record.assigned_agent_id === agentFilter)
      && (!channelFilter || record.preferred_contact_channel === channelFilter)
      && (!caseSearch || [
        record.account_id, record.borrower_id, record.city, record.state, record.assigned_agent_id,
      ].some(value => String(value || '').toLowerCase().includes(caseSearch.trim().toLowerCase())))
      && (loanMin === '' || loan >= Number(loanMin))
      && (loanMax === '' || loan <= Number(loanMax))
      && (outstandingMin === '' || outstanding >= Number(outstandingMin))
      && (outstandingMax === '' || outstanding <= Number(outstandingMax));
  }), [agentFilter, caseSearch, channelFilter, dpdFilter, loanMax, loanMin, outstandingMax, outstandingMin, riskFilter, statusFilter, territoryFilter]);

  const filteredCases = useMemo(
    () => filterNonDateCases(selectedData.cases),
    [filterNonDateCases, selectedData.cases],
  );
  const comparisonCases = useMemo(() => {
    if (comparison === 'none' || !selectedData.from || !selectedData.to) return [];
    const from = new Date(`${selectedData.from}T00:00:00Z`);
    const to = new Date(`${selectedData.to}T00:00:00Z`);
    if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return [];
    if (comparison === 'year') {
      from.setUTCFullYear(from.getUTCFullYear() - 1);
      to.setUTCFullYear(to.getUTCFullYear() - 1);
    } else {
      const duration = to.getTime() - from.getTime() + 86400000;
      to.setTime(from.getTime() - 86400000);
      from.setTime(from.getTime() - duration);
    }
    return filterNonDateCases(filterCasesByExactDateRange(
      cases,
      from.toISOString().slice(0, 10),
      to.toISOString().slice(0, 10),
    ));
  }, [cases, comparison, filterNonDateCases, selectedData.from, selectedData.to]);
  const chartData = useMemo(
    () => buildAnalyticsData(filteredCases, agents, period),
    [agents, filteredCases, period],
  );
  const exportRows = useMemo((): Array<Record<string, unknown>> => {
    if (exportScope === 'risk') return chartData.riskDetails.map(item => ({
      risk_category: item.name,
      account_count: item.value ?? 0,
      portfolio_share_pct: Number(item.portfolioShare.toFixed(2)),
      outstanding_amount: item.outstanding,
      recovered_amount: item.recovered,
      recovery_rate_pct: item.recoveryRate === null ? 'Unavailable' : Number(item.recoveryRate.toFixed(2)),
      average_dpd: item.averageDpd === null ? 'Unavailable' : Number(item.averageDpd.toFixed(2)),
    }));
    if (exportScope === 'agents') return chartData.agentTotals.map(item => ({
      agent_id: item.agentId,
      assigned_case_count: item.cases,
      resolved_case_count: item.resolved,
      case_aggregate_recovered_k: Number(item.recovered.toFixed(2)),
      outstanding_amount: item.outstanding,
      average_dpd: Number(item.averageDpd.toFixed(2)),
    }));
    if (exportScope === 'territory') return chartData.territories.map(item => ({
      territory: item.name,
      account_count: item.count,
      outstanding_amount: item.outstanding,
      recovered_amount: item.recovered,
      recovery_rate_pct: item.recoveryRate === null ? 'Unavailable' : Number(item.recoveryRate.toFixed(2)),
      resolved_cases: item.resolved,
      high_or_critical_risk_cases: item.highRisk,
    }));
    if (exportScope === 'dpd') return chartData.dpd.map(item => ({
      dpd_bucket: item.bucket,
      account_count: item.count,
      outstanding_amount: item.outstanding,
      recovered_amount: item.recovered,
      average_outstanding: Number(item.averageOutstanding.toFixed(2)),
      portfolio_share_pct: Number(item.portfolioShare.toFixed(2)),
      recovery_rate_pct: item.recoveryRate === null ? 'Unavailable' : Number(item.recoveryRate.toFixed(2)),
      high_or_critical_risk_count: item.riskDistribution.high,
    }));
    if (exportScope === 'promises') return [{
      case_level_previous_promise_counter: chartData.promiseSummary.records,
      case_level_broken_promise_counter: chartData.promiseSummary.broken,
      current_promise_to_pay_case_count: chartData.promiseSummary.pendingCases,
      fulfilment_rate: 'Unavailable: individual promise/payment linkage not provided',
      source: chartData.promiseSummary.source,
    }];
    if (exportScope === 'dashboard') return [{
      generated_at: '',
      reporting_period_from: selectedData.from || 'Unavailable',
      reporting_period_to: selectedData.to || 'Unavailable',
      aggregation_period: period,
      filtered_case_count: filteredCases.length,
      total_loan_portfolio: chartData.summary.totalLoan,
      total_outstanding: chartData.summary.totalOutstanding,
      case_aggregate_recovered: chartData.summary.totalRecovered,
      aggregate_recovery_rate_pct: chartData.summary.recoveryRate === null ? 'Unavailable' : Number(chartData.summary.recoveryRate.toFixed(2)),
      overdue_accounts: chartData.summary.overdueAccounts,
      high_risk_accounts: chartData.summary.highRiskAccounts,
      average_dpd: chartData.summary.averageDpd === null ? 'Unavailable' : Number(chartData.summary.averageDpd.toFixed(2)),
      source_note: 'Case-level aggregates; not dated transaction totals.',
    }];
    return filteredCases.map(record => ({ ...record }));
  }, [chartData, exportScope, filteredCases, period, selectedData.from, selectedData.to]);
  const exportHeaders = useMemo<Record<typeof exportScope, string[]>>(() => ({
    records: ['account_id', 'borrower_id', 'loan_amount', 'outstanding_amount', 'days_past_due', 'recovery_status', 'recovered_amount', 'risk_category', 'assigned_agent_id', 'city', 'state', 'preferred_contact_channel', 'last_payment_date', 'record_type'],
    dashboard: ['generated_at', 'reporting_period_from', 'reporting_period_to', 'aggregation_period', 'filtered_case_count', 'total_loan_portfolio', 'total_outstanding', 'case_aggregate_recovered', 'aggregate_recovery_rate_pct', 'overdue_accounts', 'high_risk_accounts', 'average_dpd', 'source_note'],
    risk: ['risk_category', 'account_count', 'portfolio_share_pct', 'outstanding_amount', 'recovered_amount', 'recovery_rate_pct', 'average_dpd'],
    agents: ['agent_id', 'assigned_case_count', 'resolved_case_count', 'case_aggregate_recovered_k', 'outstanding_amount', 'average_dpd'],
    territory: ['territory', 'account_count', 'outstanding_amount', 'recovered_amount', 'recovery_rate_pct', 'resolved_cases', 'high_or_critical_risk_cases'],
    dpd: ['dpd_bucket', 'account_count', 'outstanding_amount', 'recovered_amount', 'average_outstanding', 'portfolio_share_pct', 'recovery_rate_pct', 'high_or_critical_risk_count'],
    promises: ['case_level_previous_promise_counter', 'case_level_broken_promise_counter', 'current_promise_to_pay_case_count', 'fulfilment_rate', 'source'],
  }), []);
  const exportAnalytics = useCallback(
    () => createTabularExport(
      exportScope === 'dashboard'
        ? exportRows.map(record => ({ ...record, generated_at: new Date().toISOString() }))
        : exportRows,
      `RecoverIQ_Analytics_${exportScope}_${customRange ? 'custom' : dateRange}`,
      exportFormat,
      exportHeaders[exportScope],
      `RecoverIQ Analytics ${exportScope}`,
    ),
    [customRange, dateRange, exportFormat, exportHeaders, exportRows, exportScope],
  );
  const visibleDrilldown = useMemo(() => {
    if (!drilldown) return [];
    const query = recordSearch.trim().toLowerCase();
    return drilldown.cases.filter(record => !query || [
      record.account_id, record.borrower_id, record.city, record.state, record.assigned_agent_id,
    ].some(value => String(value || '').toLowerCase().includes(query)))
      .sort((a, b) => recordSort === 'dpd'
        ? b.days_past_due - a.days_past_due
        : b.outstanding_amount - a.outstanding_amount);
  }, [drilldown, recordSearch, recordSort]);
  const pageSize = 10;
  const visibleRecords = visibleDrilldown.slice((page - 1) * pageSize, page * pageSize);

  useEffect(() => {
    let active = true;
    api.getModelStatus()
      .then(result => { if (active) setModelStatus(result as Record<string, unknown>); })
      .catch(() => { if (active) setModelStatus(null); });
    api.getModelMetrics()
      .then(result => { if (active) setModelMetrics(result as Record<string, unknown>); })
      .catch(() => { if (active) setModelMetrics(null); });
    api.getPromisePerformance()
      .then(result => { if (active) setPromisePerformance(result as Record<string, unknown>); })
      .catch(() => { if (active) setPromisePerformance(null); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (casesLoading || agentsLoading) return;
    return registerCurrentViewExporter(exportAnalytics);
  }, [agentsLoading, casesLoading, exportAnalytics]);

  if (casesLoading || agentsLoading) return <LoadingState message="Loading analytics..." />;

  const clearFilters = () => {
    setDateRange('3m');
    setCustomRange(false);
    setCustomFrom('');
    setCustomTo('');
    setPeriod('monthly');
    setTrendMetric('amount');
    setComparison('none');
    setStatusFilter('');
    setRiskFilter('');
    setDpdFilter('');
    setTerritoryFilter('');
    setAgentFilter('');
    setChannelFilter('');
    setCaseSearch('');
    setLoanMin('');
    setLoanMax('');
    setOutstandingMin('');
    setOutstandingMax('');
    setDrilldown(null);
    setRecordSearch('');
  };
  const currentSummary = chartData.summary;
  const previousSummary = buildAnalyticsData(comparisonCases, agents, period).summary;
  const changeLabel = (current: number, previous: number) => previous > 0
    ? `${((current - previous) / previous * 100).toFixed(1)}% vs ${comparison === 'year' ? 'year ago' : 'previous period'}`
    : comparison === 'none' ? 'No comparison selected' : 'Comparison unavailable';
  const openRecords = (title: string, records: RecoveryCase[]) => {
    setRecordSearch('');
    setPage(1);
    setDrilldown({ title, cases: records });
  };
  const hasFilters = customRange || dateRange !== '3m' || comparison !== 'none'
    || Boolean(statusFilter || riskFilter || dpdFilter || territoryFilter || agentFilter || channelFilter
      || caseSearch || loanMin || loanMax || outstandingMin || outstandingMax);
  const metricCards = [
    { title: 'Total Loan Portfolio', value: formatCurrency(currentSummary.totalLoan), change: changeLabel(currentSummary.totalLoan, previousSummary.totalLoan), detail: 'Sum of case-level original loan amounts.', records: filteredCases },
    { title: 'Total Outstanding', value: formatCurrency(currentSummary.totalOutstanding), change: changeLabel(currentSummary.totalOutstanding, previousSummary.totalOutstanding), detail: 'Current outstanding balance in the filtered case records.', records: filteredCases.filter(record => record.outstanding_amount > 0) },
    { title: 'Total Recovered', value: formatCurrency(currentSummary.totalRecovered), change: changeLabel(currentSummary.totalRecovered, previousSummary.totalRecovered), detail: 'Case-level cumulative recovered amounts; not dated collections.', records: filteredCases.filter(record => record.recovered_amount > 0) },
    { title: 'Recovery Rate', value: currentSummary.recoveryRate === null ? 'Unavailable' : `${currentSummary.recoveryRate.toFixed(1)}%`, change: comparison === 'none' ? 'No comparison selected' : currentSummary.recoveryRate !== null && previousSummary.recoveryRate !== null ? `${(currentSummary.recoveryRate - previousSummary.recoveryRate).toFixed(1)} pts` : 'Comparison unavailable', detail: 'Aggregate recovered amount divided by original loan portfolio.', records: filteredCases },
    { title: 'Overdue Accounts', value: String(currentSummary.overdueAccounts), change: changeLabel(currentSummary.overdueAccounts, previousSummary.overdueAccounts), detail: 'Cases with positive days past due.', records: filteredCases.filter(record => record.days_past_due > 0) },
    { title: 'High-Risk Accounts', value: String(currentSummary.highRiskAccounts), change: changeLabel(currentSummary.highRiskAccounts, previousSummary.highRiskAccounts), detail: 'Cases carrying High or Critical risk classifications in the available case data.', records: filteredCases.filter(record => record.risk_category === 'High' || record.risk_category === 'Critical') },
    { title: 'Average DPD', value: currentSummary.averageDpd === null ? 'Unavailable' : `${currentSummary.averageDpd.toFixed(1)} days`, change: comparison === 'none' ? 'No comparison selected' : currentSummary.averageDpd !== null && previousSummary.averageDpd !== null ? `${(currentSummary.averageDpd - previousSummary.averageDpd).toFixed(1)} days` : 'Comparison unavailable', detail: 'Arithmetic mean of case days past due.', records: filteredCases },
    { title: 'Collection Efficiency', value: currentSummary.collectionEfficiency === null ? 'Unavailable' : `${currentSummary.collectionEfficiency.toFixed(1)}%`, change: 'Aggregate balance ratio', detail: 'Case aggregate recovered ÷ (recovered + outstanding); not a period collection efficiency metric.', records: filteredCases },
    { title: 'Average Recovery Amount', value: currentSummary.averageRecovery === null ? 'Unavailable' : formatCurrency(currentSummary.averageRecovery), change: 'All filtered accounts', detail: 'Case-level recovered amount divided by the number of filtered cases.', records: filteredCases.filter(record => record.recovered_amount > 0) },
    { title: 'Active Recovery Cases', value: String(currentSummary.activeCases), change: changeLabel(currentSummary.activeCases, previousSummary.activeCases), detail: 'Filtered cases whose current recovery status is not Resolved.', records: filteredCases.filter(record => record.recovery_status !== 'Resolved') },
    { title: 'Accounts Resolved', value: String(currentSummary.resolvedCases), change: changeLabel(currentSummary.resolvedCases, previousSummary.resolvedCases), detail: 'Current case status is Resolved; no resolution timestamp is available.', records: filteredCases.filter(record => record.recovery_status === 'Resolved') },
    { title: 'Promise-to-Pay Cases', value: String(chartData.promiseSummary.pendingCases), change: 'Current case status', detail: 'Cases currently labelled Promise to Pay. Individual promise records are not included.', records: filteredCases.filter(record => record.recovery_status === 'Promise to Pay') },
    { title: 'Broken Promise Counter', value: String(chartData.promiseSummary.broken), change: 'Case-level aggregate', detail: 'Sum of broken_promises counters on filtered recovery cases; not a count of dated promise records.', records: filteredCases.filter(record => record.broken_promises > 0) },
  ];

  return (
    <div className="analytics-page p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <BarChart3 size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Analytics</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            {filteredCases.length} of {cases.length} cases match the active filters · date range uses last payment date
            {selectedData.from && selectedData.to ? ` · ${selectedData.from} to ${selectedData.to}` : ''}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex gap-1">
            {['1m', '3m', '6m', '1y'].map(r => (
              <button key={r} onClick={() => { setCustomRange(false); setDateRange(r as AnalyticsRange); }} aria-pressed={!customRange && dateRange === r}
                className={`px-2 py-1 text-xs rounded border transition-colors ${!customRange && dateRange === r ? 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30' : 'text-slate-500 border-[#253D61]/30 hover:text-slate-300'}`}>
                {r}
              </button>
            ))}
          </div>
          <select aria-label="Export format" value={exportFormat} onChange={event => setExportFormat(event.target.value as 'csv' | 'xlsx')} className="rounded border border-[#253D61]/50 bg-[#101F31] px-2 py-1 text-xs text-slate-300">
            <option value="csv">CSV</option><option value="xlsx">Excel</option>
          </select>
          <select aria-label="Export analytics report" value={exportScope} onChange={event => setExportScope(event.target.value as typeof exportScope)} className="rounded border border-[#253D61]/50 bg-[#101F31] px-2 py-1 text-xs text-slate-300">
            <option value="records">Filtered Records</option><option value="dashboard">Dashboard Summary</option>
            <option value="risk">Risk Analysis</option><option value="agents">Agent Summary</option>
            <option value="territory">Territory Analysis</option><option value="dpd">DPD Analysis</option>
            <option value="promises">Promise Summary</option>
          </select>
          <button
            onClick={async () => {
              try {
                setExportFailed(false);
                const file = await exportAnalytics();
                downloadBlob(file.blob, file.filename);
                setExportMessage(`Exported ${exportScope} analytics as ${exportFormat.toUpperCase()}.`);
              } catch (error) {
                setExportFailed(true);
                setExportMessage(error instanceof Error ? error.message : 'Unable to export analytics');
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-400 hover:text-slate-200 transition-colors">
            <Download size={12} /> Export
          </button>
          <DemoBanner />
        </div>
      </div>
      {exportMessage && <p role={exportFailed ? 'alert' : 'status'} className={`text-xs ${exportFailed ? 'text-red-400' : 'text-teal-400'}`}>{exportMessage}</p>}

      <Card className="analytics-filters p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-semibold text-slate-300">Analytics Filters</div>
          <div className="flex items-center gap-2">
            <label className="text-[10px] text-slate-500">Period
              <select value={period} onChange={event => setPeriod(event.target.value as AnalyticsPeriod)} className="ml-1 rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
                {['daily', 'weekly', 'monthly', 'quarterly', 'yearly'].map(value => <option key={value} value={value}>{value[0].toUpperCase() + value.slice(1)}</option>)}
              </select>
            </label>
            <label className="text-[10px] text-slate-500">Compare
              <select value={comparison} onChange={event => setComparison(event.target.value as typeof comparison)} className="ml-1 rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
                <option value="none">None</option><option value="previous">Previous period</option><option value="year">Year over year</option>
              </select>
            </label>
            <button type="button" onClick={() => openRecords('All filtered recovery records', filteredCases)} className="rounded border border-cyan-400/20 px-2 py-1 text-[10px] text-cyan-300 hover:bg-cyan-400/10">View Records</button>
            <button type="button" onClick={clearFilters} disabled={!hasFilters} className="inline-flex items-center gap-1 rounded border border-[#253D61]/40 px-2 py-1 text-[10px] text-slate-400 hover:text-white disabled:opacity-40"><RotateCcw size={11} /> Reset</button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-[180px] flex-1">
            <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
            <input aria-label="Search analytics records" value={caseSearch} onChange={event => setCaseSearch(event.target.value)} placeholder="Search account, borrower, city, agent" className="w-full rounded border border-[#253D61]/50 bg-[#07111F] py-1.5 pl-8 pr-2 text-xs text-slate-300 placeholder:text-slate-600" />
          </div>
          <label className="inline-flex items-center gap-1 text-[10px] text-slate-400"><input type="checkbox" checked={customRange} onChange={event => setCustomRange(event.target.checked)} /> Custom date</label>
          {customRange && <>
            <input aria-label="Custom date from" type="date" value={customFrom} onChange={event => setCustomFrom(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300" />
            <input aria-label="Custom date to" type="date" value={customTo} onChange={event => setCustomTo(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300" />
          </>}
          <select aria-label="Recovery status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
            <option value="">All statuses</option>{['Resolved', 'Escalated', 'Partially Recovered', 'Promise to Pay', 'Overdue'].map(value => <option key={value}>{value}</option>)}
          </select>
          <select aria-label="Risk category" value={riskFilter} onChange={event => setRiskFilter(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
            <option value="">All risk levels</option>{['Low', 'Medium', 'High', 'Critical'].map(value => <option key={value}>{value}</option>)}
          </select>
          <select aria-label="DPD bucket" value={dpdFilter} onChange={event => setDpdFilter(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
            <option value="">All DPD buckets</option>{['Current', '1-30 DPD', '31-60 DPD', '61-90 DPD', '91-180 DPD', '180+ DPD'].map(value => <option key={value}>{value}</option>)}
          </select>
          <select aria-label="Territory" value={territoryFilter} onChange={event => setTerritoryFilter(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
            <option value="">All territories</option>{territories.map(value => <option key={value}>{value}</option>)}
          </select>
          <select aria-label="Field agent" value={agentFilter} onChange={event => setAgentFilter(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
            <option value="">All agents</option>{agents.map(agent => <option key={agent.agent_id} value={agent.agent_id}>{agent.name || agent.agent_id}</option>)}
          </select>
          <select aria-label="Preferred contact channel" value={channelFilter} onChange={event => setChannelFilter(event.target.value)} className="rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300">
            <option value="">All contact channels</option>{['Phone Call', 'SMS', 'WhatsApp', 'Email'].map(value => <option key={value}>{value}</option>)}
          </select>
          <input aria-label="Minimum loan amount" inputMode="numeric" placeholder="Loan min" value={loanMin} onChange={event => setLoanMin(event.target.value.replace(/[^\d]/g, ''))} className="w-24 rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300 placeholder:text-slate-600" />
          <input aria-label="Maximum loan amount" inputMode="numeric" placeholder="Loan max" value={loanMax} onChange={event => setLoanMax(event.target.value.replace(/[^\d]/g, ''))} className="w-24 rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300 placeholder:text-slate-600" />
          <input aria-label="Minimum outstanding amount" inputMode="numeric" placeholder="Outstanding min" value={outstandingMin} onChange={event => setOutstandingMin(event.target.value.replace(/[^\d]/g, ''))} className="w-28 rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300 placeholder:text-slate-600" />
          <input aria-label="Maximum outstanding amount" inputMode="numeric" placeholder="Outstanding max" value={outstandingMax} onChange={event => setOutstandingMax(event.target.value.replace(/[^\d]/g, ''))} className="w-28 rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-1 text-xs text-slate-300 placeholder:text-slate-600" />
          <select aria-label="Non-payment reason filter unavailable" disabled title="A structured non-payment reason is not included in the recovery cases dataset." className="rounded border border-[#253D61]/30 bg-[#07111F] px-2 py-1 text-xs text-slate-600">
            <option>Non-payment reason unavailable</option>
          </select>
        </div>
        {(customRange && customFrom && customTo && customFrom > customTo) && <p role="alert" className="text-xs text-red-400">Start date must be on or before end date.</p>}
        <p className="text-[10px] text-slate-500">
          Active period: {selectedData.from || 'date unavailable'} – {selectedData.to || 'date unavailable'} · dates represent last-payment dates, not recovery transaction dates.
          {comparison !== 'none' && ` Comparison: ${comparison === 'year' ? 'same period last year' : 'immediately preceding period'}.`}
        </p>
        <p className="text-[10px] text-slate-600">
          Active filters: {[statusFilter, riskFilter, dpdFilter, territoryFilter, agentFilter, channelFilter, caseSearch && `search: ${caseSearch}`, loanMin && `loan ≥ ${loanMin}`, loanMax && `loan ≤ ${loanMax}`, outstandingMin && `outstanding ≥ ${outstandingMin}`, outstandingMax && `outstanding ≤ ${outstandingMax}`].filter(Boolean).join(' · ') || 'None'}
        </p>
      </Card>

      <div className="analytics-chart-stack">
      {/* Recovery Trend */}
      <Card className="analytics-chart-card analytics-trend-card">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>Case Recovery by Last Payment {period[0].toUpperCase() + period.slice(1)}</CardTitle>
            <div className="flex items-center gap-1">
              {([
                ['amount', 'Amount'],
                ['count', 'Accounts'],
                ['rate', 'Recovery %'],
              ] as const).map(([value, label]) => (
                <button key={value} type="button" onClick={() => setTrendMetric(value)} aria-pressed={trendMetric === value}
                  className={`px-2 py-1 text-[10px] rounded border ${trendMetric === value ? 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300' : 'border-[#253D61]/30 text-slate-500'}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>
          <p className="text-[10px] text-slate-500 mt-1">
            Case-level recovered and outstanding amounts grouped by last-payment date, not dated transaction totals.
            {selectedData.from && selectedData.to ? ` Period: ${selectedData.from} to ${selectedData.to}.` : ''}
          </p>
        </CardHeader>
        <CardBody>
          {chartData.trend.length === 0 ? (
            <div className="h-[112px] flex flex-col items-center justify-center gap-1 text-center">
              <BarChart3 size={18} className="text-slate-600" />
              <p className="text-xs text-slate-400">No valid last payment dates are available for this range.</p>
              <p className="text-[10px] text-slate-600">The remaining charts summarize available cases without inventing a time trend.</p>
            </div>
          ) : <ResponsiveContainer width="100%" height={220} minWidth={0} minHeight={220}>
            <AreaChart
              data={chartData.trend}
              onClick={event => {
                const label = event?.activeLabel;
                if (typeof label !== 'string') return;
                const matching = filteredCases.filter(record => {
                  const date = /^\d{4}-\d{2}-\d{2}$/.test(record.last_payment_date)
                    ? new Date(`${record.last_payment_date}T00:00:00Z`)
                    : null;
                  return date && getAnalyticsPeriodKey(date, period) === label;
                });
                openRecords(`${label} last-payment-date cases`, matching);
              }}
            >
              <defs>
                <linearGradient id="recovGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.teal} stopOpacity={0.3} />
                  <stop offset="95%" stopColor={COLORS.teal} stopOpacity={0} />
                </linearGradient>
                <linearGradient id="outGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={COLORS.red} stopOpacity={0.2} />
                  <stop offset="95%" stopColor={COLORS.red} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(100, 130, 165, 0.2)" />
              <XAxis dataKey="month" tick={{ fill: '#64748B', fontSize: 11 }} />
              <YAxis tick={{ fill: '#64748B', fontSize: 11 }} tickFormatter={v => trendMetric === 'amount' ? `₹${v}K` : trendMetric === 'rate' ? `${v}%` : String(v)} />
              <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 12 }}
                formatter={(v, name) => [trendMetric === 'amount' ? `₹${Number(v ?? 0).toFixed(1)}K` : trendMetric === 'rate' ? `${Number(v ?? 0).toFixed(1)}%` : String(v ?? 0), name]} />
              <Legend formatter={v => <span style={{ color: '#94A3B8', fontSize: 11 }}>{v}</span>} />
              {trendMetric === 'amount' && <>
                <Area type="monotone" dataKey="recovered" stroke={COLORS.teal} fill="url(#recovGrad)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" dot={{ r: 3, strokeWidth: 1.5 }} activeDot={{ r: 5, strokeWidth: 2 }} connectNulls isAnimationActive={false} name="Case aggregate recovered (K)" />
                <Area type="monotone" dataKey="outstanding" stroke={COLORS.red} fill="url(#outGrad)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" dot={{ r: 3, strokeWidth: 1.5 }} activeDot={{ r: 5, strokeWidth: 2 }} connectNulls isAnimationActive={false} name="Current outstanding (K)" />
              </>}
              {trendMetric === 'count' && <Area type="monotone" dataKey="cases" stroke={COLORS.cyan} fill="url(#recovGrad)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" dot={{ r: 3, strokeWidth: 1.5 }} activeDot={{ r: 5, strokeWidth: 2 }} connectNulls isAnimationActive={false} name="Accounts with last payment date" />}
              {trendMetric === 'rate' && <Area type="monotone" dataKey="recoveryRate" stroke={COLORS.violet} fill="url(#recovGrad)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" dot={{ r: 3, strokeWidth: 1.5 }} activeDot={{ r: 5, strokeWidth: 2 }} connectNulls isAnimationActive={false} name="Aggregate recovered / original loan" />}
            </AreaChart>
          </ResponsiveContainer>}
          <div className="mt-2 text-right">
            <button type="button" onClick={() => openRecords('Cases in selected last-payment period', filteredCases.filter(record => Boolean(record.last_payment_date)))} className="text-[10px] text-cyan-300 hover:text-cyan-200">View filtered source cases</button>
          </div>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-6">
        {/* Status Distribution */}
        <Card className="analytics-chart-card">
          <CardHeader><CardTitle>Recovery Status</CardTitle></CardHeader>
          <CardBody>
            <ResponsiveContainer width="100%" height={160} minWidth={0} minHeight={160}>
              <PieChart>
                <Pie data={chartData.status} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={60} innerRadius={30} isAnimationActive={false}>
                  {chartData.status.map((_, i) => <Cell key={i} fill={STATUS_COLORS[i % STATUS_COLORS.length]} />)}
                </Pie>
                <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
            <div className="space-y-1 mt-2">
              {chartData.statusDetails.map((s, i) => (
                <button key={s.name} type="button" onClick={() => openRecords(`${s.name} status`, filteredCases.filter(record => record.recovery_status === s.name))} className="w-full flex items-center justify-between rounded px-1 hover:bg-[#15263A]">
                  <div className="flex items-center gap-1.5">
                    <div className="w-2 h-2 rounded-full" style={{ backgroundColor: STATUS_COLORS[i % STATUS_COLORS.length] }} />
                    <span className="text-[10px] text-slate-400">{s.name}</span>
                  </div>
                  <span className="text-[10px] font-bold text-white">{s.value} · {s.portfolioShare.toFixed(1)}% · {formatCurrency(s.outstanding)} out. · {formatCurrency(s.recovered)} rec.</span>
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        {/* Risk Distribution */}
        <Card className="analytics-chart-card">
          <CardHeader><CardTitle>Risk Categories</CardTitle></CardHeader>
          <CardBody>
            <ResponsiveContainer width="100%" height={160} minWidth={0} minHeight={160}>
              <BarChart data={chartData.risk} barSize={24}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(100, 130, 165, 0.2)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 9 }} />
                <YAxis tick={{ fill: '#64748B', fontSize: 9 }} />
                <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 11 }} />
                <Bar dataKey="value" radius={[3, 3, 0, 0]} name="Accounts" isAnimationActive={false}>
                  {chartData.risk.map((entry, i) => <Cell key={i} fill={entry.fill} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
            <div className="space-y-1">
              {chartData.riskDetails.map(item => (
                <button key={item.name} type="button" onClick={() => openRecords(`${item.name} risk cases`, filteredCases.filter(record => record.risk_category === item.name))} className="flex w-full items-center justify-between rounded px-1 text-[10px] text-slate-400 hover:bg-[#15263A]">
                  <span>{item.name} · {item.value} accounts</span>
                  <span>{formatCurrency(item.outstanding)} exposure</span>
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        {/* Channel Distribution */}
        <Card className="analytics-chart-card">
          <CardHeader><CardTitle>Contact Channels</CardTitle></CardHeader>
          <CardBody>
            <ResponsiveContainer width="100%" height={160} minWidth={0} minHeight={160}>
              <BarChart data={chartData.channels} layout="vertical" barSize={12}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(100, 130, 165, 0.2)" horizontal={false} />
                <XAxis type="number" tick={{ fill: '#64748B', fontSize: 9 }} />
                <YAxis type="category" dataKey="channel" tick={{ fill: '#94A3B8', fontSize: 9 }} width={70} />
                <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 11 }} />
                <Bar dataKey="count" fill={COLORS.cyan} radius={[0, 3, 3, 0]} name="Accounts" isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
            <p className="text-[10px] text-slate-600 mt-1">Preferred channel on cases only. Contact attempts, delivery, engagement, and attributable collections are unavailable.</p>
            <div className="space-y-1 mt-1">
              {chartData.channels.map(item => (
                <button key={item.channel} type="button" onClick={() => openRecords(`${item.channel} cases`, filteredCases.filter(record => record.preferred_contact_channel === item.channel))} className="flex w-full justify-between rounded px-1 text-[10px] text-slate-400 hover:bg-[#15263A]">
                  <span>{item.channel}</span><span>{item.count} accounts · activity unavailable</span>
                </button>
              ))}
            </div>
          </CardBody>
        </Card>

        {/* DPD Summary */}
        <Card className="analytics-chart-card">
          <CardHeader><CardTitle>DPD Buckets</CardTitle></CardHeader>
          <CardBody>
            <div className="space-y-2">
              {chartData.dpd.map(b => (
                <button key={b.bucket} type="button" onClick={() => openRecords(`${b.bucket} cases`, filteredCases.filter(record => getDPDBucket(record.days_past_due) === b.bucket))} className="block w-full text-left">
                  <div className="flex items-center justify-between mb-0.5">
                    <span className="text-[10px] text-slate-400">{b.bucket}</span>
                    <span className="text-[10px] font-bold text-white">{b.count} · {formatCurrency(b.outstanding)}</span>
                  </div>
                  <div className="mb-1 text-[9px] text-slate-600">
                    {b.portfolioShare.toFixed(1)}% portfolio · avg out. {formatCurrency(b.averageOutstanding)} · {b.recoveryRate === null ? 'Recovery rate unavailable' : `${b.recoveryRate.toFixed(1)}% recovered/loan`} · {b.riskDistribution.high} high/critical
                  </div>
                  <div className="w-full h-1.5 bg-[#07111F] rounded-full overflow-hidden">
                    <div className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-400" style={{ width: `${filteredCases.length ? (b.count / filteredCases.length) * 100 : 0}%` }} />
                  </div>
                </button>
              ))}
            </div>
          </CardBody>
        </Card>
      </div>

      {/* Agent Recovery Totals */}
      <Card className="analytics-chart-card analytics-agent-chart">
        <CardHeader>
          <CardTitle>Recovery Totals by Assigned Agent</CardTitle>
          <p className="mt-1 text-[10px] text-slate-500">Case-level aggregate amounts attributed to the currently assigned agent; this is not evidence of agent activity or productivity.</p>
        </CardHeader>
        <CardBody>
          <ResponsiveContainer width="100%" height={200} minWidth={0} minHeight={200}>
            <BarChart data={chartData.agentTotals} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(100, 130, 165, 0.2)" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 10 }} />
              <YAxis tick={{ fill: '#64748B', fontSize: 10 }} tickFormatter={v => `₹${v}K`} />
              <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 12 }} formatter={(v) => [`₹${Number(v ?? 0).toFixed(0)}K`, '']} />
              <Legend formatter={v => <span style={{ color: '#94A3B8', fontSize: 11 }}>{v}</span>} />
              <Bar dataKey="recovered" fill={COLORS.teal} radius={[3, 3, 0, 0]} name="Recovered (K)" barSize={14} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-left text-[10px]">
              <thead className="text-slate-500"><tr><th className="p-2">Agent</th><th className="p-2">Assigned</th><th className="p-2">Resolved</th><th className="p-2">Aggregate recovered</th><th className="p-2">Avg DPD</th></tr></thead>
              <tbody>
                {chartData.agentTotals.map(item => (
                  <tr key={item.agentId} className="border-t border-[#253D61]/30 text-slate-300">
                    <td className="p-2">{item.name}</td><td className="p-2">{item.cases}</td><td className="p-2">{item.resolved}</td>
                    <td className="p-2">₹{item.recovered.toFixed(1)}K</td><td className="p-2">{item.averageDpd.toFixed(1)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {chartData.agentTotals.length === 0 && <p className="p-3 text-xs text-slate-500">No agent-assigned cases match these filters.</p>}
          </div>
        </CardBody>
      </Card>
      </div>

      <div className="analytics-summary">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-slate-200">Portfolio Summary</h2>
          <span className="text-[10px] text-slate-500">Click a metric to inspect its records</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4 gap-3">
          {metricCards.map((metric, index) => {
            const MetricIcon = METRIC_ICONS[index] || BarChart3;
            return (
            <button
              key={metric.title}
              type="button"
              title={metric.detail}
              onClick={() => openRecords(metric.title, metric.records)}
              className="analytics-metric-card rounded-xl border border-[#253D61]/50 bg-[#101F31] p-4 text-left transition-colors hover:border-cyan-400/30 hover:bg-[#15263A]"
            >
              <span className="analytics-metric-indicator" aria-hidden="true" />
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] text-slate-400">{metric.title}</span>
                <MetricIcon size={14} aria-hidden="true" className="shrink-0 text-cyan-300/70" />
              </div>
              <div className="analytics-metric-value mt-2 text-lg font-bold text-white font-display">{metric.value}</div>
              <div className="mt-1 text-[10px] text-cyan-300/80">{metric.change}</div>
              <div className="mt-1 text-[10px] text-slate-600 line-clamp-2">{metric.detail}</div>
            </button>
            );
          })}
        </div>
        <p className="mt-2 text-[10px] text-slate-600">
          Totals and rates use case-level fields from the selected records. They are not verified transaction totals; missing payment, agent activity, and dated promise records are not estimated.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between"><CardTitle>Territory Analytics</CardTitle><span className="text-[10px] text-slate-500">Grouped by case city</span></div>
            <p className="mt-1 text-[10px] text-slate-500">Case-level balances and classifications; no geolocation or dated recovery event data is inferred.</p>
          </CardHeader>
          <CardBody>
            <div className="space-y-2">
              {chartData.territories.slice(0, 10).map(item => (
                <button key={item.name} type="button" onClick={() => openRecords(`${item.name} territory`, filteredCases.filter(record => (record.city && record.state ? `${record.city}, ${record.state}` : record.city || record.state || 'Territory unavailable') === item.name))} className="grid w-full grid-cols-5 gap-2 rounded-lg px-2 py-2 text-left text-[10px] hover:bg-[#15263A]">
                  <span className="text-slate-200">{item.name}</span><span className="text-slate-400">{item.count} accounts</span>
                  <span className="text-amber-300">{formatCurrency(item.outstanding)} out.</span><span className="text-teal-300">{item.recoveryRate === null ? 'Rate n/a' : `${item.recoveryRate.toFixed(1)}% recovered/loan`}</span>
                  <span className="text-red-300">{item.highRisk} high/critical</span>
                </button>
              ))}
              {chartData.territories.length === 0 && <p className="text-xs text-slate-500">Territory details are unavailable for this filtered set.</p>}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Promise-to-Pay Analytics</CardTitle></CardHeader>
          <CardBody>
            {promisePerformance ? (
              <>
                <p className="mb-2 text-[10px] text-amber-300/80">API promise totals below are workspace-level aggregates and cannot be scoped to the current case filters because the endpoint does not expose filtered promise records.</p>
                <p className="text-xs text-slate-400">Promise records: {String(promisePerformance.record_count ?? 'not supplied')} · Promised amount: {typeof promisePerformance.total_promised_amount === 'number' ? formatCurrency(promisePerformance.total_promised_amount) : 'unavailable'}</p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  {Object.entries((promisePerformance.status_distribution as Record<string, number> | undefined) || {}).map(([status, count]) => (
                    <div key={status} className="rounded-lg bg-[#07111F] p-3"><div className="text-[10px] text-slate-500">{status}</div><div className="text-lg font-bold text-white">{count}</div></div>
                  ))}
                </div>
                <p className="mt-3 text-[10px] text-slate-500">{String(promisePerformance.source || chartData.promiseSummary.source)} Fulfilment rate and promised-versus-paid amounts require promise-linked verified transactions and are not calculated here.</p>
              </>
            ) : <p className="text-xs text-slate-500">Promise analytics could not be loaded from the available API.</p>}
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Portfolio Concentration</CardTitle></CardHeader>
          <CardBody>
            <p className="mb-2 text-[10px] text-slate-500">Largest current outstanding balances; case-level exposure, not a forecast.</p>
            <div className="space-y-1">
              {chartData.largestOutstanding.map(record => (
                <button key={record.account_id} type="button" onClick={() => navigate(`/cases/${encodeURIComponent(record.account_id)}`)} className="flex w-full justify-between rounded px-2 py-1.5 text-xs hover:bg-[#15263A]">
                  <span className="font-mono text-cyan-300">{record.account_id} · {record.city}</span>
                  <span className="text-amber-300">{formatCurrency(record.outstanding_amount)}</span>
                </button>
              ))}
              {chartData.largestOutstanding.length === 0 && <p className="text-xs text-slate-500">No account exposure matches the current filters.</p>}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader><CardTitle>Recovery Forecasting</CardTitle></CardHeader>
          <CardBody>
            <p className="text-xs text-slate-300">Statistical forecast unavailable.</p>
            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
              The available recovery cases provide aggregate recovered and outstanding balances and last-payment dates, not a verified dated transaction series suitable for forecasting. No future amounts are projected. Any synthetic demo history is distinct from actual payments and is not mixed into this case-level chart.
            </p>
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div><CardTitle>ML Intelligence</CardTitle><p className="mt-1 text-[10px] text-slate-500">Values below come from the existing model-status API only.</p></div>
            <button type="button" onClick={() => api.getModelStatus().then(result => setModelStatus(result as Record<string, unknown>)).catch(() => setModelStatus(null))} className="text-[10px] text-cyan-300 hover:text-cyan-200">Refresh status</button>
          </div>
        </CardHeader>
        <CardBody>
          {modelStatus ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {Object.entries(modelStatus).map(([name, value]) => {
                const model = value && typeof value === 'object' ? value as Record<string, unknown> : {};
                return (
                  <div key={name} className="rounded-lg border border-[#253D61]/40 bg-[#07111F] p-3">
                    <div className="text-xs font-medium text-slate-200">{name.replace(/_/g, ' ')}</div>
                    <div className="mt-1 text-[10px] text-slate-400">Status: {String(model.status || 'unavailable')}</div>
                    <div className="text-[10px] text-slate-500">Model: {String(model.active_model_id || model.model_id || 'not supplied')} · Version: {String(model.version || 'not supplied')}</div>
                    <div className="text-[10px] text-slate-500">Updated: {String(model.trained_at || model.updated_at || 'not supplied')} · Metrics: {model.metrics_available ? 'available' : 'not available'}</div>
                    {typeof model.reason === 'string' && <p className="mt-1 text-[10px] text-amber-300/80">{model.reason}</p>}
                  </div>
                );
              })}
              {Array.isArray(modelMetrics?.models) && modelMetrics.models.map((value, index) => {
                if (!value || typeof value !== 'object') return null;
                const model = value as Record<string, unknown>;
                const exposedMetrics = ['accuracy', 'macro_precision', 'macro_recall', 'macro_f1', 'roc_auc']
                  .filter(key => typeof model[key] === 'number');
                return (
                  <div key={String(model.model_id || index)} className="rounded-lg border border-[#253D61]/40 bg-[#07111F] p-3">
                    <div className="text-xs font-medium text-slate-200">{String(model.model_type || model.name || 'Registered model')}</div>
                    <div className="mt-1 text-[10px] text-slate-400">ID: {String(model.model_id || 'not supplied')} · Version: {String(model.version || 'not supplied')} · Type: {String(model.algorithm || model.model_type || 'not supplied')}</div>
                    <div className="text-[10px] text-slate-500">Updated: {String(model.trained_at || model.registered_at || 'not supplied')}</div>
                    <div className="text-[10px] text-slate-500">Exposed evaluation metrics: {exposedMetrics.length ? exposedMetrics.map(key => `${key} ${String(model[key])}`).join(' · ') : 'none'}</div>
                  </div>
                );
              })}
            </div>
          ) : <p className="text-xs text-slate-500">Existing model status could not be loaded. Model evaluation values are not estimated.</p>}
          <p className="mt-3 text-[10px] text-slate-500">
            Risk category charts above summarize the classifications attached to case records. They are not represented as ML predictions here; no recovery-risk model is available unless the backend reports one. No confidence or evaluation score is invented.
          </p>
        </CardBody>
      </Card>

      {drilldown && (
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div><CardTitle>{drilldown.title}</CardTitle><p className="mt-1 text-[10px] text-slate-500">{visibleDrilldown.length} matching records</p></div>
              <button type="button" onClick={() => setDrilldown(null)} className="text-[10px] text-slate-400 hover:text-white">Close</button>
            </div>
          </CardHeader>
          <CardBody>
            <div className="mb-3 flex items-center gap-2">
              <div className="relative flex-1">
                <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500" />
                <input value={recordSearch} onChange={event => { setRecordSearch(event.target.value); setPage(1); }} placeholder="Search account, borrower, city, agent" className="w-full rounded-lg border border-[#253D61]/50 bg-[#07111F] py-2 pl-8 pr-3 text-xs text-slate-200" />
              </div>
              <label className="text-[10px] text-slate-500">Sort
                <select value={recordSort} onChange={event => setRecordSort(event.target.value as typeof recordSort)} className="ml-1 rounded border border-[#253D61]/50 bg-[#07111F] px-2 py-2 text-xs text-slate-300">
                  <option value="outstanding">Outstanding</option><option value="dpd">DPD</option>
                </select>
              </label>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[10px]">
                <thead className="text-slate-500"><tr><th className="p-2">Account</th><th className="p-2">Status</th><th className="p-2">Risk</th><th className="p-2">DPD</th><th className="p-2">Outstanding</th><th className="p-2">Recovered</th><th className="p-2">Territory</th><th className="p-2">Open</th></tr></thead>
                <tbody>
                  {visibleRecords.map(record => (
                    <tr key={record.account_id} className="border-t border-[#253D61]/30 text-slate-300">
                      <td className="p-2 font-mono">{record.account_id}</td><td className="p-2">{record.recovery_status}</td><td className="p-2">{record.risk_category || 'Unavailable'}</td>
                      <td className="p-2">{record.days_past_due}</td><td className="p-2">{formatCurrency(record.outstanding_amount)}</td>
                      <td className="p-2">{formatCurrency(record.recovered_amount)}</td><td className="p-2">{record.city}, {record.state}</td>
                      <td className="p-2"><button type="button" onClick={() => navigate(`/cases/${encodeURIComponent(record.account_id)}`)} className="text-cyan-300">Open</button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {visibleRecords.length === 0 && <p className="p-4 text-center text-xs text-slate-500">No records match this search.</p>}
            </div>
            <div className="mt-3 flex items-center justify-between text-[10px] text-slate-400">
              <span>Page {page} of {Math.max(1, Math.ceil(visibleDrilldown.length / pageSize))}</span>
              <div className="flex gap-2">
                <button type="button" disabled={page <= 1} onClick={() => setPage(current => Math.max(1, current - 1))} className="rounded border border-[#253D61]/40 px-2 py-1 disabled:opacity-40">Previous</button>
                <button type="button" disabled={page >= Math.ceil(visibleDrilldown.length / pageSize)} onClick={() => setPage(current => current + 1)} className="rounded border border-[#253D61]/40 px-2 py-1 disabled:opacity-40">Next</button>
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
