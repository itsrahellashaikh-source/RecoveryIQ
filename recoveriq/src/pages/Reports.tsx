import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileBarChart, Download } from 'lucide-react';
import { Card, CardHeader, CardTitle } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { LoadingState } from '../components/ui/LoadingState';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { useAgents } from '../hooks/useAgents';
import { formatCurrency, formatPercent, getDPDBucket } from '../utils/formatters';
import { api } from '../services/api';
import { createTabularExport, downloadBlob, registerCurrentViewExporter, type TabularExportFormat } from '../utils/fileExport';

const REPORT_TYPES = [
  { id: 'recovery', label: 'Recovery Summary' },
  { id: 'agent', label: 'Agent Performance' },
  { id: 'payment', label: 'Payment Report' },
  { id: 'promise', label: 'Promise-to-Pay Report' },
  { id: 'campaign', label: 'Campaign Report' },
  { id: 'risk', label: 'Risk Distribution' },
  { id: 'territory', label: 'Territory Report' },
  { id: 'dpd', label: 'DPD Ageing' },
  { id: 'channel', label: 'Preferred Contact Channel' },
];

export function Reports() {
  const { cases, loading: casesLoading } = useRecoveryCases();
  const { agents, loading: agentsLoading } = useAgents();
  const [reportType, setReportType] = useState('recovery');
  const [exportFormat, setExportFormat] = useState<TabularExportFormat>('csv');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [agentFilter, setAgentFilter] = useState('');
  const [minimumDpd, setMinimumDpd] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [paymentRecords, setPaymentRecords] = useState<Array<Record<string, unknown>>>([]);
  const [campaignRecords, setCampaignRecords] = useState<Array<Record<string, unknown>>>([]);
  const [dataError, setDataError] = useState<string | null>(null);
  const [exportMessage, setExportMessage] = useState<string | null>(null);
  const [exportFailed, setExportFailed] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.allSettled([api.getPayments(), api.getCampaigns()])
      .then(([paymentResult, campaignResult]) => {
        if (!active) return;
        const errors: string[] = [];
        if (paymentResult.status === 'fulfilled') {
          setPaymentRecords(paymentResult.value as unknown as Array<Record<string, unknown>>);
        } else {
          errors.push(paymentResult.reason instanceof Error ? paymentResult.reason.message : 'Unable to load payment report data.');
        }
        if (campaignResult.status === 'fulfilled') {
          setCampaignRecords(campaignResult.value as unknown as Array<Record<string, unknown>>);
        } else {
          errors.push(campaignResult.reason instanceof Error ? campaignResult.reason.message : 'Unable to load campaign report data.');
        }
        setDataError(errors.length ? errors.join(' ') : null);
      });
    return () => { active = false; };
  }, []);

  const reportCases = useMemo(() => cases.filter(record => {
    if (statusFilter && record.recovery_status !== statusFilter) return false;
    if (cityFilter && record.city !== cityFilter) return false;
    if (agentFilter && record.assigned_agent_id !== agentFilter) return false;
    if (minimumDpd && record.days_past_due < Number(minimumDpd)) return false;
    if (dateFrom && (!record.last_payment_date || record.last_payment_date.slice(0, 10) < dateFrom)) return false;
    if (dateTo && (!record.last_payment_date || record.last_payment_date.slice(0, 10) > dateTo)) return false;
    if (search && !`${record.account_id} ${record.borrower_id} ${record.city} ${record.state} ${record.recovery_status}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [agentFilter, cases, cityFilter, dateFrom, dateTo, minimumDpd, search, statusFilter]);

  const reportAgents = useMemo(() => agents.filter(agent =>
    (!agentFilter || agent.agent_id === agentFilter) &&
    (!search || `${agent.agent_id} ${agent.name} ${agent.territory}`.toLowerCase().includes(search.toLowerCase())),
  ), [agentFilter, agents, search]);

  const reportRecords = useMemo<Array<Record<string, unknown>>>(() => {
    if (reportType === 'recovery') {
      return ['Resolved', 'Partially Recovered', 'Promise to Pay', 'Overdue', 'Escalated'].map(status => {
        const selected = reportCases.filter(record => record.recovery_status === status);
        return {
          recovery_status: status,
          count: selected.length,
          portfolio_pct: reportCases.length ? selected.length / reportCases.length * 100 : 0,
          outstanding_amount: selected.reduce((sum, record) => sum + record.outstanding_amount, 0),
          recovered_amount: selected.reduce((sum, record) => sum + record.recovered_amount, 0),
        };
      });
    }
    if (reportType === 'agent') {
      return reportAgents.map(agent => {
        const assigned = reportCases.filter(record => record.assigned_agent_id === agent.agent_id);
        return {
          agent_id: agent.agent_id,
          name: agent.name,
          territory: agent.territory,
          assigned_cases: assigned.length,
          recovered_amount: assigned.reduce((sum, record) => sum + record.recovered_amount, 0),
          resolved_cases: assigned.filter(record => record.recovery_status === 'Resolved').length,
          performance_score: agent.performance_score ?? '',
        };
      });
    }
    if (reportType === 'payment') {
      return paymentRecords.filter(record => {
        const date = String(record.payment_date || record.created_at || '').slice(0, 10);
        return (!dateFrom || (date && date >= dateFrom)) && (!dateTo || (date && date <= dateTo)) &&
          (!statusFilter || record.status === statusFilter) &&
          (!search || JSON.stringify(record).toLowerCase().includes(search.toLowerCase()));
      }).map(record => ({
        transaction_reference: record.transaction_reference || '',
        account_id: record.account_id || '',
        amount: record.amount ?? '',
        currency: record.currency || '',
        status: record.status || '',
        verified: record.verified ?? '',
        is_simulated: record.is_simulated ?? '',
        recorded_at: record.payment_date || record.created_at || '',
      }));
    }
    if (reportType === 'campaign') {
      return campaignRecords.filter(record => {
        const date = String(record.scheduled_at || '').slice(0, 10);
        return (!dateFrom || (date && date >= dateFrom)) && (!dateTo || (date && date <= dateTo)) &&
          (!statusFilter || record.status === statusFilter) &&
          (!search || JSON.stringify(record).toLowerCase().includes(search.toLowerCase()));
      }).map(record => ({
        campaign_id: record.campaign_id || '',
        name: record.name || '',
        channel: record.channel || '',
        status: record.status || '',
        target_count: Array.isArray(record.target_account_ids) ? record.target_account_ids.length : 0,
        eligible_account_count: Array.isArray(record.eligible_account_ids) ? record.eligible_account_ids.length : 0,
        scheduled_at: record.scheduled_at || '',
        record_type: record.record_type || '',
      }));
    }
    if (reportType === 'promise') {
      return reportCases.filter(record => record.previous_promises > 0 || record.broken_promises > 0 || record.recovery_status === 'Promise to Pay')
        .map(record => ({
          account_id: record.account_id,
          previous_promises: record.previous_promises,
          broken_promises: record.broken_promises,
          recovery_status: record.recovery_status,
          record_type: record.record_type,
        }));
    }
    if (reportType === 'risk') {
      return reportCases.map(record => ({
        account_id: record.account_id,
        risk_score: record.risk_score ?? '',
        risk_category: record.risk_category ?? '',
        days_past_due: record.days_past_due,
        missed_emi_count: record.missed_emi_count,
      }));
    }
    if (reportType === 'territory') {
      return [...new Set(reportCases.map(record => `${record.city}|${record.state}`))].sort().map(key => {
        const [city, state] = key.split('|');
        const selected = reportCases.filter(record => record.city === city && record.state === state);
        return {
          city, state, accounts: selected.length,
          outstanding_amount: selected.reduce((sum, record) => sum + record.outstanding_amount, 0),
          recovered_amount: selected.reduce((sum, record) => sum + record.recovered_amount, 0),
        };
      });
    }
    if (reportType === 'dpd') {
      return ['Current', '1-30 DPD', '31-60 DPD', '61-90 DPD', '91-180 DPD', '180+ DPD'].flatMap(bucket => {
        const selected = reportCases.filter(record => getDPDBucket(record.days_past_due) === bucket);
        if (!selected.length) return [];
        return [{
          dpd_bucket: bucket,
          count: selected.length,
          portfolio_pct: reportCases.length ? selected.length / reportCases.length * 100 : 0,
          outstanding_amount: selected.reduce((sum, record) => sum + record.outstanding_amount, 0),
          average_outstanding: selected.reduce((sum, record) => sum + record.outstanding_amount, 0) / selected.length,
        }];
      });
    }
    return ['Phone Call', 'SMS', 'WhatsApp', 'Email'].map(channel => {
      const selected = reportCases.filter(record => record.preferred_contact_channel === channel);
      return {
        channel, accounts: selected.length,
        portfolio_pct: reportCases.length ? selected.length / reportCases.length * 100 : 0,
        outstanding_amount: selected.reduce((sum, record) => sum + record.outstanding_amount, 0),
        recovered_amount: selected.reduce((sum, record) => sum + record.recovered_amount, 0),
      };
    });
  }, [campaignRecords, dateFrom, dateTo, paymentRecords, reportAgents, reportCases, reportType, search, statusFilter]);

  const exportSelectedReport = useCallback(async () => {
    if (dateFrom && dateTo && dateFrom > dateTo) throw new Error('Date range start must be on or before the end date.');
    return createTabularExport(
      reportRecords,
      `RecoverIQ_${reportType}_report`,
      exportFormat,
      ({
      recovery: ['recovery_status', 'count', 'portfolio_pct', 'outstanding_amount', 'recovered_amount'],
      agent: ['agent_id', 'name', 'territory', 'assigned_cases', 'recovered_amount', 'resolved_cases', 'performance_score'],
      payment: ['transaction_reference', 'account_id', 'amount', 'currency', 'status', 'verified', 'is_simulated', 'recorded_at'],
      campaign: ['campaign_id', 'name', 'channel', 'status', 'target_count', 'eligible_account_count', 'scheduled_at', 'record_type'],
      promise: ['account_id', 'previous_promises', 'broken_promises', 'recovery_status', 'record_type'],
      risk: ['account_id', 'risk_score', 'risk_category', 'days_past_due', 'missed_emi_count'],
      territory: ['city', 'state', 'accounts', 'outstanding_amount', 'recovered_amount'],
      dpd: ['dpd_bucket', 'count', 'portfolio_pct', 'outstanding_amount', 'average_outstanding'],
      channel: ['channel', 'accounts', 'portfolio_pct', 'outstanding_amount', 'recovered_amount'],
      } as Record<string, string[]>)[reportType] || [],
      `RecoverIQ — ${REPORT_TYPES.find(item => item.id === reportType)?.label || reportType} Report`,
    );
  }, [dateFrom, dateTo, exportFormat, reportRecords, reportType]);

  useEffect(() => {
    if (casesLoading || agentsLoading) return;
    return registerCurrentViewExporter(exportSelectedReport);
  }, [agentsLoading, casesLoading, exportSelectedReport]);

  if (casesLoading || agentsLoading) return <LoadingState message="Loading reports..." />;

  const totalLoan = reportCases.reduce((s, c) => s + c.loan_amount, 0);
  const totalOutstanding = reportCases.reduce((s, c) => s + c.outstanding_amount, 0);
  const totalRecovered = reportCases.reduce((s, c) => s + c.recovered_amount, 0);
  const recoveryRate = totalLoan > 0 ? (totalRecovered / totalLoan) * 100 : 0;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <FileBarChart size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Reports</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">Enterprise recovery reports from synthetic demo dataset</p>
        </div>
        <div className="flex items-center gap-3">
          <select value={exportFormat} onChange={event => setExportFormat(event.target.value as TabularExportFormat)}
            className="px-2.5 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300">
            <option value="csv">CSV</option><option value="xlsx">Excel</option><option value="pdf">PDF</option>
          </select>
          <button
            onClick={async () => {
              try {
                const file = await exportSelectedReport();
                downloadBlob(file.blob, file.filename);
                setExportFailed(false);
                setExportMessage(`${reportType} report downloaded.`);
              } catch (error) {
                setExportFailed(true);
                setExportMessage(error instanceof Error ? error.message : 'Unable to export report');
              }
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-400 hover:text-slate-200 transition-colors">
            <Download size={12} /> Export Report
          </button>
          <DemoBanner />
        </div>
      </div>
      {exportMessage && <p role={exportFailed ? 'alert' : 'status'} className={`text-xs ${exportFailed ? 'text-red-400' : 'text-teal-400'}`}>{exportMessage}</p>}

      {/* Report Selector */}
      <div className="flex gap-2 flex-wrap">
        {REPORT_TYPES.map(r => (
          <button key={r.id} onClick={() => setReportType(r.id)}
            className={`px-4 py-2 text-xs rounded-lg border font-medium transition-colors ${
              reportType === r.id ? 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30' : 'text-slate-500 border-[#253D61]/30 hover:text-slate-300'
            }`}>
            {r.label}
          </button>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2">
        <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search reports"
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)}
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300">
          <option value="">All statuses</option>
          {[...new Set([...cases.map(record => record.recovery_status), ...campaignRecords.map(record => String(record.status || ''))])].filter(Boolean).map(status => <option key={status}>{status}</option>)}
        </select>
        <select value={cityFilter} onChange={event => setCityFilter(event.target.value)}
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300">
          <option value="">All cities</option>
          {[...new Set(cases.map(record => record.city))].sort().map(city => <option key={city}>{city}</option>)}
        </select>
        <select value={agentFilter} onChange={event => setAgentFilter(event.target.value)}
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300">
          <option value="">All agents</option>
          {agents.map(agent => <option key={agent.agent_id} value={agent.agent_id}>{agent.name || agent.agent_id}</option>)}
        </select>
        <input type="number" min="0" value={minimumDpd} onChange={event => setMinimumDpd(event.target.value)} placeholder="Minimum DPD"
          className="px-3 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-300" />
        <div className="grid grid-cols-2 gap-1">
          <input type="date" aria-label="Date from" value={dateFrom} onChange={event => setDateFrom(event.target.value)}
            className="min-w-0 px-2 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-[10px] text-slate-300" />
          <input type="date" aria-label="Date to" value={dateTo} onChange={event => setDateTo(event.target.value)}
            className="min-w-0 px-2 py-2 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-[10px] text-slate-300" />
        </div>
        {(search || statusFilter || cityFilter || agentFilter || minimumDpd || dateFrom || dateTo) && (
          <button onClick={() => { setSearch(''); setStatusFilter(''); setCityFilter(''); setAgentFilter(''); setMinimumDpd(''); setDateFrom(''); setDateTo(''); }}
            className="px-3 py-2 text-xs text-slate-400 border border-[#253D61]/50 rounded-lg">Clear filters</button>
        )}
      </div>
      <p className="text-[10px] text-slate-500">Search/status/date filters apply where source fields exist; city, agent, and DPD filters apply to recovery-derived reports. Date filters use recorded last-payment dates for cases, scheduled dates for campaigns, and payment dates where available. No missing dates are inferred.</p>
      {dateFrom && dateTo && dateFrom > dateTo && <p role="alert" className="text-xs text-red-400">Date range start must be on or before the end date.</p>}
      {!reportRecords.length && !(reportType === 'payment' || reportType === 'campaign') && <p className="text-xs text-slate-500">No records match the selected filters.</p>}
      {dataError && <p role="alert" className="text-xs text-red-400">{dataError}</p>}

      {reportType === 'recovery' && (
        <>
          {/* Summary Stats */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: 'Total Loan Portfolio', value: formatCurrency(totalLoan), color: '#42D9FF' },
              { label: 'Total Outstanding', value: formatCurrency(totalOutstanding), color: '#EF4444' },
              { label: 'Total Recovered (Demo)', value: formatCurrency(totalRecovered), color: '#32D6A0' },
              { label: 'Recovery Rate', value: formatPercent(recoveryRate), color: '#8C72FF' },
            ].map(m => (
              <div key={m.label} className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
                <div className="text-2xl font-bold font-display" style={{ color: m.color }}>{m.value}</div>
                <div className="text-xs text-slate-500 mt-1">{m.label}</div>
              </div>
            ))}
          </div>

          <Card>
            <CardHeader><CardTitle>Recovery Status Summary Report</CardTitle></CardHeader>
            <Table>
              <Thead><tr><Th>Recovery Status</Th><Th>Count</Th><Th>% of Portfolio</Th><Th>Total Outstanding</Th><Th>Total Recovered</Th></tr></Thead>
              <Tbody>
                {['Resolved', 'Partially Recovered', 'Promise to Pay', 'Overdue', 'Escalated'].map(status => {
                  const statusCases = reportCases.filter(c => c.recovery_status === status);
                  const outstanding = statusCases.reduce((s, c) => s + c.outstanding_amount, 0);
                  const recovered = statusCases.reduce((s, c) => s + c.recovered_amount, 0);
                  return (
                    <Tr key={status}>
                      <Td><span className="text-sm font-medium text-slate-200">{status}</span></Td>
                      <Td><span className="font-bold text-white">{statusCases.length}</span></Td>
                      <Td><span className="text-slate-300">{formatPercent(reportCases.length ? (statusCases.length / reportCases.length) * 100 : 0)}</span></Td>
                      <Td><span className="text-red-400">{formatCurrency(outstanding)}</span></Td>
                      <Td><span className="text-teal-400">{formatCurrency(recovered)}</span></Td>
                    </Tr>
                  );
                })}
              </Tbody>
            </Table>
          </Card>
        </>
      )}

      {reportType === 'agent' && (
        <Card>
          <CardHeader><CardTitle>Agent Assignment Summary</CardTitle></CardHeader>
          <p className="px-5 pb-3 text-xs text-slate-500">The recovery dataset contains agent IDs only; names, status, territory, and performance scores are not supplied.</p>
          <Table>
            <Thead><tr><Th>Agent ID</Th><Th>Name</Th><Th>Territory</Th><Th>Assigned</Th><Th>Recovered</Th><Th>Resolved</Th><Th>Performance</Th></tr></Thead>
            <Tbody>
              {reportAgents.map(a => {
                const agentCases = reportCases.filter(c => c.assigned_agent_id === a.agent_id);
                const recovered = agentCases.reduce((s, c) => s + c.recovered_amount, 0);
                const resolved = agentCases.filter(c => c.recovery_status === 'Resolved').length;
                return (
                  <Tr key={a.agent_id}>
                    <Td><span className="font-mono text-xs text-cyan-400">{a.agent_id}</span></Td>
                    <Td><span className="text-sm font-medium text-slate-200">{a.name || 'Name not supplied'}</span></Td>
                    <Td><span className="text-xs text-slate-400">{a.territory || 'Not supplied'}</span></Td>
                    <Td><span className="font-bold text-white">{agentCases.length}</span></Td>
                    <Td><span className="text-teal-400">{formatCurrency(recovered)}</span></Td>
                    <Td><span className="text-cyan-400">{resolved}</span></Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        <div className="w-12 h-1.5 bg-[#07111F] rounded-full overflow-hidden">
                          {a.performance_score !== undefined && <div className="h-full rounded-full bg-violet-400" style={{ width: `${a.performance_score}%` }} />}
                        </div>
                        <span className="text-xs font-bold text-white">{a.performance_score ?? 'N/A'}</span>
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Card>
      )}

      {reportType === 'dpd' && (
        <Card>
          <CardHeader><CardTitle>DPD Ageing Analysis Report</CardTitle></CardHeader>
          <Table>
            <Thead><tr><Th>DPD Bucket</Th><Th>Count</Th><Th>% of Cases</Th><Th>Total Outstanding</Th><Th>Avg Outstanding</Th></tr></Thead>
            <Tbody>
              {['Current', '1-30 DPD', '31-60 DPD', '61-90 DPD', '91-180 DPD', '180+ DPD'].map(bucket => {
                const bucketCases = reportCases.filter(c => getDPDBucket(c.days_past_due) === bucket);
                if (!bucketCases.length) return null;
                const outstanding = bucketCases.reduce((s, c) => s + c.outstanding_amount, 0);
                return (
                  <Tr key={bucket}>
                    <Td><span className="text-sm font-medium text-slate-200">{bucket}</span></Td>
                    <Td><span className="font-bold text-white">{bucketCases.length}</span></Td>
                    <Td>{formatPercent(reportCases.length ? (bucketCases.length / reportCases.length) * 100 : 0)}</Td>
                    <Td><span className="text-red-400">{formatCurrency(outstanding)}</span></Td>
                    <Td><span className="text-slate-300">{formatCurrency(outstanding / bucketCases.length)}</span></Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Card>
      )}

      {reportType === 'channel' && (
        <Card>
          <CardHeader><CardTitle>Recovery by Preferred Contact Channel</CardTitle></CardHeader>
          <p className="px-5 pb-3 text-xs text-slate-500">Descriptive grouping only; the dataset records borrower preference, not verified channel outcomes.</p>
          <Table>
            <Thead><tr><Th>Channel</Th><Th>Accounts</Th><Th>% of Portfolio</Th><Th>Total Outstanding</Th><Th>Total Recovered</Th></tr></Thead>
            <Tbody>
              {['Phone Call', 'SMS', 'WhatsApp', 'Email'].map(ch => {
                const chCases = reportCases.filter(c => c.preferred_contact_channel === ch);
                const outstanding = chCases.reduce((s, c) => s + c.outstanding_amount, 0);
                const recovered = chCases.reduce((s, c) => s + c.recovered_amount, 0);
                return (
                  <Tr key={ch}>
                    <Td><span className="text-sm font-medium text-slate-200">{ch}</span></Td>
                    <Td><span className="font-bold text-white">{chCases.length}</span></Td>
                    <Td>{formatPercent(reportCases.length ? (chCases.length / reportCases.length) * 100 : 0)}</Td>
                    <Td><span className="text-red-400">{formatCurrency(outstanding)}</span></Td>
                    <Td><span className="text-teal-400">{formatCurrency(recovered)}</span></Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Card>
      )}

      {reportType === 'promise' && (
        <Card>
          <CardHeader><CardTitle>Promise Summary from Recovery Dataset</CardTitle></CardHeader>
          <p className="px-5 pb-3 text-xs text-slate-500">Promise counts are aggregate fields. No promise dates, individual payment events, or contact history are present.</p>
          <Table>
            <Thead><tr><Th>Account ID</Th><Th>Previous Promises</Th><Th>Broken Promises</Th><Th>Recovery Status</Th></tr></Thead>
            <Tbody>
              {reportCases.filter(c => c.previous_promises > 0 || c.broken_promises > 0 || c.recovery_status === 'Promise to Pay').map(c => (
                <Tr key={c.account_id}>
                  <Td><span className="font-mono text-xs text-cyan-400">{c.account_id}</span></Td>
                  <Td>{c.previous_promises}</Td>
                  <Td>{c.broken_promises}</Td>
                  <Td>{c.recovery_status}</Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </Card>
      )}

      {reportType === 'risk' && (
        <Card>
          <CardHeader><CardTitle>Illustrative Rule-Based Risk Distribution</CardTitle></CardHeader>
          <p className="px-5 pb-3 text-xs text-slate-500">Scores use only available recovery fields and the existing demo rule engine; they are not trained-model outputs.</p>
          <Table>
            <Thead><tr><Th>Account ID</Th><Th>Risk Score</Th><Th>Risk Category</Th><Th>Days Past Due</Th><Th>Missed EMIs</Th></tr></Thead>
            <Tbody>
              {reportCases.map(c => (
                <Tr key={c.account_id}>
                  <Td><span className="font-mono text-xs text-cyan-400">{c.account_id}</span></Td>
                  <Td>{c.risk_score ?? 'N/A'}</Td>
                  <Td>{c.risk_category ?? 'N/A'}</Td>
                  <Td>{c.days_past_due}</Td>
                  <Td>{c.missed_emi_count}</Td>
                </Tr>
              ))}
            </Tbody>
          </Table>
        </Card>
      )}

      {reportType === 'territory' && (
        <Card>
          <CardHeader><CardTitle>Recovery Summary by City</CardTitle></CardHeader>
          <p className="px-5 pb-3 text-xs text-slate-500">Geographic summaries use the city and state fields in the synthetic recovery dataset; they are not verified locations.</p>
          <Table>
            <Thead><tr><Th>City</Th><Th>State</Th><Th>Accounts</Th><Th>Outstanding</Th><Th>Recovered (Dataset)</Th></tr></Thead>
            <Tbody>
              {[...new Set(reportCases.map(c => `${c.city}|${c.state}`))].sort().map(key => {
                const [city, state] = key.split('|');
                const cityCases = reportCases.filter(c => c.city === city && c.state === state);
                return (
                  <Tr key={key}>
                    <Td>{city}</Td>
                    <Td>{state}</Td>
                    <Td>{cityCases.length}</Td>
                    <Td>{formatCurrency(cityCases.reduce((sum, c) => sum + c.outstanding_amount, 0))}</Td>
                    <Td>{formatCurrency(cityCases.reduce((sum, c) => sum + c.recovered_amount, 0))}</Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Card>
      )}

      {(reportType === 'payment' || reportType === 'campaign') && (
        <Card>
          <CardHeader><CardTitle>{reportType === 'payment' ? 'Recorded Payment Transactions' : 'Saved Campaign Schedules'}</CardTitle></CardHeader>
          {reportType === 'payment' ? (
            <Table>
              <Thead><tr><Th>Transaction</Th><Th>Account</Th><Th>Amount</Th><Th>Status</Th><Th>Verified</Th><Th>Recorded</Th></tr></Thead>
              <Tbody>
                {reportRecords.length ? reportRecords.map((record, index) => (
                  <Tr key={String(record.transaction_id || record.payment_id || record.transaction_reference || index)}>
                    <Td className="font-mono text-xs text-cyan-400">{String(record.transaction_reference || record.transaction_id || 'N/A')}</Td>
                    <Td className="font-mono text-xs text-slate-300">{String(record.account_id || 'N/A')}</Td>
                    <Td>{String(record.amount ?? 'N/A')} {String(record.currency || '')}</Td>
                    <Td>{String(record.status || 'N/A')}</Td>
                    <Td>{String(record.verified ?? 'N/A')}</Td>
                    <Td className="text-xs text-slate-400">{String(record.recorded_at || 'N/A')}</Td>
                  </Tr>
                )) : <Tr><Td colSpan={6}><span className="block py-6 text-center text-xs text-slate-500">No payment transaction records are available for this filter.</span></Td></Tr>}
              </Tbody>
            </Table>
          ) : (
            <Table>
              <Thead><tr><Th>Campaign</Th><Th>Channel</Th><Th>Status</Th><Th>Targets</Th><Th>Eligible</Th><Th>Scheduled</Th></tr></Thead>
              <Tbody>
                {reportRecords.length ? reportRecords.map((record, index) => (
                  <Tr key={String(record.campaign_id || index)}>
                    <Td><div className="text-sm text-slate-200">{String(record.name || 'Unnamed campaign')}</div><div className="font-mono text-[10px] text-slate-500">{String(record.campaign_id || '')}</div></Td>
                    <Td>{String(record.channel || 'N/A')}</Td>
                    <Td>{String(record.status || 'N/A')}</Td>
                    <Td>{String(record.target_count ?? 'N/A')}</Td>
                    <Td>{String(record.eligible_account_count ?? 'N/A')}</Td>
                    <Td className="text-xs text-slate-400">{String(record.scheduled_at || 'N/A')}</Td>
                  </Tr>
                )) : <Tr><Td colSpan={6}><span className="block py-6 text-center text-xs text-slate-500">No campaign records are available for this filter. No delivery outcomes are inferred.</span></Td></Tr>}
              </Tbody>
            </Table>
          )}
        </Card>
      )}
    </div>
  );
}
