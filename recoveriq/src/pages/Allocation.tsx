import { useMemo, useState, useCallback, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Zap, User, ArrowRight, Search, ExternalLink, History, Download } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import { StatusBadge, RiskBadge } from '../components/ui/StatusBadge';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { useAgents } from '../hooks/useAgents';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { formatCurrency } from '../utils/formatters';
import { api } from '../services/api';
import type { AuditLog, RecoveryCase } from '../types';
import { createCsvFile, createTabularExport, downloadBlob, registerCurrentViewExporter, type TabularExportFormat } from '../utils/fileExport';

type PriorityFilter = 'all' | 'overdue' | 'escalated' | 'high-risk' | 'assigned' | 'unassigned';

function isActiveCase(record: RecoveryCase): boolean {
  return record.recovery_status !== 'Resolved';
}

function getPriority(record: RecoveryCase): string {
  if (record.recovery_status === 'Escalated' || record.risk_category === 'Critical') return 'High';
  if (record.recovery_status === 'Overdue' || record.risk_category === 'High') return 'Medium';
  return 'Low';
}

export function Allocation() {
  const navigate = useNavigate();
  const { agents, loading: agentsLoading } = useAgents();
  const { cases, loading: casesLoading } = useRecoveryCases();
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [caseSearch, setCaseSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<PriorityFilter>('all');
  const [caseSort, setCaseSort] = useState<'priority' | 'outstanding' | 'dpd'>('priority');
  const [caseOverrides, setCaseOverrides] = useState<Record<string, RecoveryCase>>({});
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mutationSuccess, setMutationSuccess] = useState<string | null>(null);
  const [assigningCaseId, setAssigningCaseId] = useState<string | null>(null);
  const [assignmentHistory, setAssignmentHistory] = useState<AuditLog[]>([]);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [exportFormat, setExportFormat] = useState<TabularExportFormat>('csv');
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const currentCases = useMemo(() =>
    cases.map(record => caseOverrides[record.account_id] || record),
    [caseOverrides, cases]
  );

  const agentWithCases = useMemo(() => {
    const query = search.trim().toLowerCase();
    return agents.filter(agent =>
      !query || `${agent.name || ''} ${agent.agent_id} ${agent.territory || ''}`.toLowerCase().includes(query)
    ).map(agent => {
      const caseList = currentCases.filter(record => record.assigned_agent_id === agent.agent_id);
      return {
        ...agent,
        caseList,
        activeCount: caseList.filter(isActiveCase).length,
        resolvedCount: caseList.filter(record => record.recovery_status === 'Resolved').length,
        pendingCount: caseList.filter(record =>
          record.recovery_status !== 'Resolved' &&
          record.recovery_status !== 'Overdue' &&
          record.recovery_status !== 'Escalated'
        ).length,
        overdueCount: caseList.filter(record => record.recovery_status === 'Overdue').length,
        escalatedCount: caseList.filter(record => record.recovery_status === 'Escalated').length,
        outstanding: caseList.reduce((sum, record) => sum + record.outstanding_amount, 0),
        recovered: caseList.reduce((sum, record) => sum + record.recovered_amount, 0),
      };
    });
  }, [agents, currentCases, search]);

  const selectedAgentData = useMemo(() =>
    agentWithCases.find(agent => agent.agent_id === selectedAgent),
    [agentWithCases, selectedAgent]
  );
  const selectedAgentCases = useMemo(() =>
    selectedAgentData?.caseList.filter(record =>
      !caseSearch || `${record.account_id} ${record.borrower_id} ${record.city} ${record.state}`
        .toLowerCase().includes(caseSearch.toLowerCase())
    ) || [],
    [caseSearch, selectedAgentData]
  );

  const priorityCases = useMemo(() => {
    const query = caseSearch.trim().toLowerCase();
    const matched = currentCases.filter(record => {
      if (record.recovery_status !== 'Overdue' && record.recovery_status !== 'Escalated') return false;
      if (priorityFilter === 'overdue' && record.recovery_status !== 'Overdue') return false;
      if (priorityFilter === 'escalated' && record.recovery_status !== 'Escalated') return false;
      if (priorityFilter === 'high-risk' && record.risk_category !== 'High' && record.risk_category !== 'Critical') return false;
      if (priorityFilter === 'assigned' && !record.assigned_agent_id) return false;
      if (priorityFilter === 'unassigned' && Boolean(record.assigned_agent_id)) return false;
      return !query || `${record.account_id} ${record.borrower_id} ${record.city} ${record.assigned_agent_id}`
        .toLowerCase().includes(query);
    });
    return matched.sort((a, b) => {
      if (caseSort === 'outstanding') return b.outstanding_amount - a.outstanding_amount;
      if (caseSort === 'dpd') return b.days_past_due - a.days_past_due;
      const priorityRank = { High: 0, Medium: 1, Low: 2 };
      return priorityRank[getPriority(a) as keyof typeof priorityRank] -
        priorityRank[getPriority(b) as keyof typeof priorityRank] || b.days_past_due - a.days_past_due;
    });
  }, [caseSearch, caseSort, currentCases, priorityFilter]);

  const exportRows = useMemo(() => {
    const agentsToExport = selectedAgentData ? [selectedAgentData] : agentWithCases;
    return agentsToExport.flatMap(agent => {
      const rowsForAgent = agent.caseList.length ? agent.caseList : [null];
      return rowsForAgent.map(record => ({
        agent_id: agent.agent_id,
        agent_name: agent.name || '',
        territory: agent.territory || '',
        availability: agent.status || 'N/A',
        performance_score: agent.performance_score ?? 'N/A',
        assigned_cases: agent.caseList.length,
        active_cases: agent.activeCount,
        pending_cases: agent.pendingCount,
        resolved_cases: agent.resolvedCount,
        overdue_cases: agent.overdueCount,
        escalated_cases: agent.escalatedCount,
        total_outstanding: agent.outstanding,
        total_recovered: agent.recovered,
        account_id: record?.account_id || '',
        borrower_id: record?.borrower_id || '',
        city: record?.city || '',
        state: record?.state || '',
        recovery_status: record?.recovery_status || '',
        risk_category: record?.risk_category || '',
        days_past_due: record?.days_past_due ?? '',
        outstanding_amount: record?.outstanding_amount ?? '',
        priority: record ? getPriority(record) : '',
      }));
    });
  }, [agentWithCases, selectedAgentData]);
  const exportAllocation = useCallback(() => createCsvFile(
      exportRows,
      'RecoverIQ_Case_Allocation.csv',
      ['agent_id', 'agent_name', 'territory', 'availability', 'performance_score', 'assigned_cases', 'active_cases', 'pending_cases', 'resolved_cases', 'overdue_cases', 'escalated_cases', 'total_outstanding', 'total_recovered', 'account_id', 'borrower_id', 'city', 'state', 'recovery_status', 'risk_category', 'days_past_due', 'outstanding_amount', 'priority'],
    ), [exportRows]);

  const handleExport = async () => {
    setExportMessage(null);
    try {
      const file = await createTabularExport(
        exportRows,
        'RecoverIQ_Case_Allocation',
        exportFormat,
        ['agent_id', 'agent_name', 'territory', 'availability', 'performance_score', 'assigned_cases', 'pending_cases', 'resolved_cases', 'account_id', 'borrower_id', 'recovery_status', 'risk_category', 'outstanding_amount'],
      );
      downloadBlob(file.blob, file.filename);
      setExportMessage(`Downloaded ${file.filename}`);
    } catch (error) {
      setExportMessage(error instanceof Error ? error.message : 'Unable to export case allocation data.');
    }
  };

  useEffect(() => {
    if (agentsLoading || casesLoading) return;
    return registerCurrentViewExporter(exportAllocation);
  }, [agentsLoading, casesLoading, exportAllocation]);

  useEffect(() => {
    let active = true;
    api.getAuditLogs({ page: 1, page_size: 100 })
      .then(result => {
        if (active) setAssignmentHistory(result.items.filter(item => item.action.toLowerCase().includes('assignment')));
      })
      .catch(error => {
        if (active) setHistoryError(error instanceof Error ? error.message : 'Assignment history is unavailable');
      });
    return () => { active = false; };
  }, []);

  const recommendAgent = (record: RecoveryCase) => {
    const candidates = agents.map(agent => {
      const assigned = currentCases.filter(item => item.assigned_agent_id === agent.agent_id).length;
      const territoryMatches = Boolean(agent.territory?.toLowerCase().includes(record.state.toLowerCase()));
      return { agent, assigned, territoryMatches };
    }).sort((a, b) =>
      Number(b.territoryMatches) - Number(a.territoryMatches) || a.assigned - b.assigned
    );
    const recommendation = candidates[0];
    if (!recommendation) return null;
    const reason = recommendation.territoryMatches
      ? `Territory matches ${record.state}; ${recommendation.assigned} assigned cases`
      : `Lowest recorded workload (${recommendation.assigned} assigned cases); no territory match available`;
    return { ...recommendation, reason };
  };

  const assignCase = async (record: RecoveryCase, agentId: string) => {
    if (!currentCases.some(item => item.account_id === record.account_id)) {
      setMutationError(`Case ${record.account_id} is no longer available.`);
      return;
    }
    if (!agents.some(agent => agent.agent_id === agentId)) {
      setMutationError(`Agent ${agentId} is not in the available agent list.`);
      return;
    }
    if (record.assigned_agent_id === agentId) {
      setMutationError(`${record.account_id} is already assigned to ${agentId}.`);
      return;
    }
    setMutationError(null);
    setMutationSuccess(null);
    setAssigningCaseId(record.account_id);
    try {
      const result = await api.assignAgent(record.account_id, agentId, 'Assignment from Case Allocation Workspace');
      setCaseOverrides(current => ({ ...current, [result.account_id]: result }));
      setMutationSuccess(`${record.account_id} reassigned from ${record.assigned_agent_id || 'Unassigned'} to ${result.assigned_agent_id}.`);
    } catch (error) {
      setMutationError(error instanceof Error ? error.message : 'Unable to save case assignment.');
      return;
    } finally {
      setAssigningCaseId(null);
    }
    try {
      const history = await api.getAuditLogs({ page: 1, page_size: 100 });
      setAssignmentHistory(history.items.filter(item => item.action.toLowerCase().includes('assignment')));
      setHistoryError(null);
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Assignment history could not be refreshed');
    }
  };

  if (agentsLoading || casesLoading) return <LoadingState message="Loading allocation workspace..." />;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Zap size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Case Allocation Workspace</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">View agent workloads and manage case assignments</p>
        </div>
        <div className="flex items-center gap-2">
          <select aria-label="Case allocation export format" value={exportFormat} onChange={event => setExportFormat(event.target.value as TabularExportFormat)}
            className="rounded-lg border border-[#253D61]/50 bg-[#101F31] px-2 py-1.5 text-xs text-slate-400">
            <option value="csv">CSV</option><option value="xlsx">Excel (.xlsx)</option><option value="pdf">PDF</option>
          </select>
          <button onClick={() => void handleExport()} className="inline-flex items-center gap-1.5 rounded-lg border border-[#253D61]/50 bg-[#101F31] px-3 py-1.5 text-xs text-slate-400 hover:text-slate-200">
            <Download size={12} /> Export
          </button>
          <DemoBanner />
        </div>
      </div>

      {mutationError && <div role="alert" className="p-3 rounded-lg border border-red-400/20 bg-red-400/10 text-xs text-red-400">{mutationError}</div>}
      {mutationSuccess && <div role="status" className="p-3 rounded-lg border border-teal-400/20 bg-teal-400/10 text-xs text-teal-400">{mutationSuccess}</div>}
      {historyError && <div className="p-3 rounded-lg border border-amber-400/20 bg-amber-400/5 text-xs text-amber-300">Assignment history unavailable: {historyError}</div>}
      {exportMessage && <div role="status" className="text-xs text-slate-400">{exportMessage}</div>}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-300">Available Agents ({agentWithCases.length})</h2>
          </div>
          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input value={search} onChange={event => setSearch(event.target.value)} placeholder="Search agents"
              className="w-full rounded-lg border border-[#253D61]/50 bg-[#101F31] py-2 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/40" />
          </div>
          {agentWithCases.map(agent => {
            const maxCases = Math.max(1, ...agentWithCases.map(item => item.caseList.length));
            return (
              <button type="button" key={agent.agent_id} aria-pressed={selectedAgent === agent.agent_id}
                onClick={() => setSelectedAgent(agent.agent_id === selectedAgent ? null : agent.agent_id)}
                className={`block w-full rounded-xl border p-4 text-left transition-all ${
                  selectedAgent === agent.agent_id ? 'border-cyan-400/40 bg-[#15263A]' : 'border-[#253D61]/40 bg-[#101F31] hover:border-[#253D61]/70'
                }`}>
                <div className="mb-2 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-violet-400 text-xs font-bold text-white">
                      {(agent.name || agent.agent_id)[0]}
                    </div>
                    <div>
                      <div className="text-xs font-medium text-slate-200">{agent.name || 'Name unavailable'}</div>
                      <div className="font-mono text-[9px] text-slate-500">{agent.agent_id}</div>
                    </div>
                  </div>
                  <span className="rounded border border-slate-400/20 bg-slate-400/10 px-2 py-0.5 text-[9px] font-semibold uppercase text-slate-400">
                    {agent.status || 'Availability N/A'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div><div className="text-sm font-bold text-white">{agent.caseList.length}</div><div className="text-[9px] text-slate-500">Assigned</div></div>
                  <div><div className="text-sm font-bold text-slate-400">{agent.performance_score ?? 'N/A'}</div><div className="text-[9px] text-slate-500">Score</div></div>
                  <div><div className="truncate text-xs text-slate-400">{agent.territory || 'N/A'}</div><div className="text-[9px] text-slate-500">Territory</div></div>
                </div>
                <div className="mt-2 h-1 overflow-hidden rounded-full bg-[#07111F]" title="Share of the highest assigned-case count shown (not agent capacity)">
                  <div className="h-full rounded-full bg-violet-400" style={{ width: `${(agent.caseList.length / maxCases) * 100}%` }} />
                </div>
                <div className="mt-1 grid grid-cols-4 gap-1 text-center text-[9px] text-slate-500">
                  <span>Active {agent.activeCount}</span><span>Pending {agent.pendingCount}</span><span>Resolved {agent.resolvedCount}</span><span>Overdue {agent.overdueCount}</span><span>Escalated {agent.escalatedCount}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="space-y-3">
          {selectedAgentData ? (
            <>
              <Card>
                <CardBody className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h2 className="text-sm font-semibold text-slate-200">{selectedAgentData.name || selectedAgentData.agent_id}</h2>
                      <p className="font-mono text-[10px] text-slate-500">{selectedAgentData.agent_id} · {selectedAgentData.territory || 'Territory unavailable'}</p>
                    </div>
                    <button onClick={() => navigate('/agents')} className="inline-flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300">Agent profile <ExternalLink size={10} /></button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-lg bg-[#07111F] p-2 text-slate-400">Assigned / active <strong className="float-right text-white">{selectedAgentData.caseList.length} / {selectedAgentData.activeCount}</strong></div>
                    <div className="rounded-lg bg-[#07111F] p-2 text-slate-400">Pending / resolved <strong className="float-right text-white">{selectedAgentData.pendingCount} / {selectedAgentData.resolvedCount}</strong></div>
                    <div className="rounded-lg bg-[#07111F] p-2 text-slate-400">Overdue / escalated <strong className="float-right text-white">{selectedAgentData.overdueCount} / {selectedAgentData.escalatedCount}</strong></div>
                    <div className="rounded-lg bg-[#07111F] p-2 text-slate-400">Performance <strong className="float-right text-white">{selectedAgentData.performance_score ?? 'N/A'}</strong></div>
                    <div className="rounded-lg bg-[#07111F] p-2 text-slate-400">Outstanding <strong className="float-right text-white">{formatCurrency(selectedAgentData.outstanding)}</strong></div>
                    <div className="rounded-lg bg-[#07111F] p-2 text-slate-400">Recovered <strong className="float-right text-white">{formatCurrency(selectedAgentData.recovered)}</strong></div>
                  </div>
                  <p className="text-[10px] text-slate-500">Capacity, last activity and borrower names are not available in the loaded records.</p>
                </CardBody>
              </Card>
              <h2 className="text-sm font-semibold text-slate-300">
                Assigned Cases <span className="ml-2 font-normal text-slate-500">({selectedAgentCases.length} shown)</span>
              </h2>
              <div className="relative">
                <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
                <input value={caseSearch} onChange={event => setCaseSearch(event.target.value)} placeholder="Search account, borrower ID or city"
                  className="w-full rounded-lg border border-[#253D61]/50 bg-[#101F31] py-2 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-600 focus:outline-none focus:border-cyan-400/40" />
              </div>
              <div className="space-y-2 max-h-[560px] overflow-y-auto pr-1">
                {selectedAgentCases.map(record => (
                  <div key={record.account_id} className="rounded-lg border border-[#253D61]/40 bg-[#101F31] p-3 transition-colors hover:border-[#253D61]/70">
                    <div className="mb-1.5 flex items-center justify-between gap-2">
                      <button onClick={() => navigate(`/cases/${encodeURIComponent(record.account_id)}`)} className="font-mono text-xs text-cyan-400 hover:text-cyan-300">{record.account_id}</button>
                      <StatusBadge status={record.recovery_status} />
                    </div>
                    <div className="flex items-center justify-between"><span className="text-xs text-slate-400">{record.borrower_id} · {record.city}, {record.state}</span><span className="text-xs font-semibold text-white">{formatCurrency(record.outstanding_amount)}</span></div>
                    <div className="mt-1 flex items-center justify-between"><span className="text-[10px] text-slate-500">DPD {record.days_past_due} · Priority {getPriority(record)}</span><RiskBadge category={record.risk_category || 'Medium'} /></div>
                    <label className="mt-2 flex items-center gap-2 text-[10px] text-slate-500">
                      Reassign
                      <select value={record.assigned_agent_id} disabled={assigningCaseId === record.account_id}
                        onChange={event => void assignCase(record, event.target.value)}
                        className="rounded border border-[#253D61]/40 bg-[#07111F] px-2 py-1 text-[10px] text-slate-300">
                        {agents.map(agent => <option key={agent.agent_id} value={agent.agent_id}>{agent.name || agent.agent_id}</option>)}
                      </select>
                    </label>
                  </div>
                ))}
                {!selectedAgentCases.length && <p className="rounded-lg border border-[#253D61]/30 p-4 text-xs text-slate-500">No assigned cases match this search.</p>}
              </div>
            </>
          ) : (
            <Card><CardBody><div className="py-8 text-center"><User size={32} className="mx-auto mb-3 text-slate-700" /><div className="text-sm text-slate-500">Select an agent to view their profile, workload and assigned cases</div></div></CardBody></Card>
          )}
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-300">Priority Cases</h2>
            <select value={priorityFilter} onChange={event => setPriorityFilter(event.target.value as PriorityFilter)}
              className="rounded-lg border border-[#253D61]/40 bg-[#101F31] px-2 py-1.5 text-[10px] text-slate-300">
              <option value="all">Overdue & Escalated</option><option value="overdue">Overdue</option>
              <option value="escalated">Escalated</option><option value="high-risk">High Risk</option>
              <option value="assigned">Assigned</option><option value="unassigned">Unassigned</option>
            </select>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-slate-500">{priorityCases.length} cases · assignment candidates</span>
            <select value={caseSort} onChange={event => setCaseSort(event.target.value as typeof caseSort)}
              className="rounded-lg border border-[#253D61]/40 bg-[#101F31] px-2 py-1 text-[10px] text-slate-400">
              <option value="priority">Sort: Priority</option><option value="dpd">Sort: DPD</option><option value="outstanding">Sort: Outstanding</option>
            </select>
          </div>
          <p className="rounded-lg border border-amber-400/15 bg-amber-400/5 p-3 text-xs text-amber-400/80">
            Suggestions use recorded territory matches and current assigned-case counts only. No ML score or agent capacity is inferred.
          </p>
          <div className="space-y-2 max-h-[570px] overflow-y-auto pr-1">
            {priorityCases.map(record => {
              const recommendation = recommendAgent(record);
              return (
                <div key={record.account_id} className="rounded-lg border border-[#253D61]/40 bg-[#101F31] p-3">
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <button onClick={() => navigate(`/cases/${encodeURIComponent(record.account_id)}`)} className="font-mono text-xs text-cyan-400 hover:text-cyan-300">{record.account_id}</button>
                    <RiskBadge category={record.risk_category || 'Medium'} />
                  </div>
                  <div className="mb-1 flex items-center justify-between"><span className="text-xs text-slate-400">{record.borrower_id} · {record.city}</span><span className="text-xs font-semibold text-white">{formatCurrency(record.outstanding_amount)}</span></div>
                  <div className="flex items-center justify-between"><span className="text-[10px] text-slate-500">DPD {record.days_past_due} · {record.recovery_status} · {record.assigned_agent_id || 'Unassigned'}</span><button onClick={() => navigate(`/cases/${encodeURIComponent(record.account_id)}`)} className="flex items-center gap-0.5 text-[10px] text-cyan-400 hover:text-cyan-300">View <ArrowRight size={9} /></button></div>
                  {selectedAgent && (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-[#253D61]/30 pt-2">
                      {recommendation && <span className="text-[9px] text-slate-500">Suggested {recommendation.agent.agent_id}: {recommendation.reason}</span>}
                      <button disabled={!recommendation || assigningCaseId === record.account_id || record.assigned_agent_id === selectedAgent}
                        onClick={() => void assignCase(record, selectedAgent)}
                        className="rounded border border-teal-400/20 bg-teal-400/5 px-2 py-1 text-[10px] text-teal-300 disabled:cursor-not-allowed disabled:opacity-40">
                        {record.assigned_agent_id === selectedAgent ? 'Already assigned' : assigningCaseId === record.account_id ? 'Saving…' : `Assign to ${selectedAgent}`}
                      </button>
                    </div>
                  )}
                  {!selectedAgent && recommendation && <p className="mt-2 border-t border-[#253D61]/30 pt-2 text-[9px] text-slate-500">Suggested {recommendation.agent.agent_id}: {recommendation.reason}</p>}
                </div>
              );
            })}
            {!priorityCases.length && <p className="rounded-lg border border-[#253D61]/30 p-4 text-xs text-slate-500">No priority cases match the selected filters.</p>}
          </div>
        </div>
      </div>

      <Card>
        <CardBody>
          <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-300"><History size={14} className="text-cyan-400" />Assignment History</div>
          {assignmentHistory.length ? (
            <div className="space-y-2">
              {assignmentHistory.slice(0, 10).map(log => (
                <div key={log.log_id} className="flex flex-wrap items-center justify-between gap-2 border-t border-[#253D61]/20 pt-2 text-xs">
                  <button onClick={() => navigate(`/cases/${encodeURIComponent(log.entity_id)}`)} className="font-mono text-cyan-400 hover:text-cyan-300">{log.entity_id}</button>
                  <span className="text-slate-400">{log.description}</span>
                  <span className="text-slate-500">{log.timestamp ? new Date(log.timestamp).toLocaleString() : 'Timestamp unavailable'}</span>
                </div>
              ))}
            </div>
          ) : <p className="text-xs text-slate-500">No assignment-change events are available. Historical changes are not inferred.</p>}
        </CardBody>
      </Card>
    </div>
  );
}
