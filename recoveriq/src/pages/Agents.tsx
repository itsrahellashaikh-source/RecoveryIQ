import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Users, Star, FolderOpen, TrendingUp, Search, ChevronLeft, ChevronRight, Eye, Pencil, Clock } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts';
import { Card, CardHeader, CardBody, CardTitle } from '../components/ui/Card';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { Table, Thead, Tbody, Th, Td, Tr } from '../components/ui/Table';
import { useAgents } from '../hooks/useAgents';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { formatCurrency } from '../utils/formatters';
import { createCsvFile, registerCurrentViewExporter } from '../utils/fileExport';
import { api } from '../services/api';

export function Agents() {
  const navigate = useNavigate();
  const { agents, loading: agentsLoading } = useAgents();
  const { cases, loading: casesLoading } = useRecoveryCases();
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'assigned' | 'recovered'>('name');
  const [chartAgent, setChartAgent] = useState('');
  const [page, setPage] = useState(1);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [editingAgentId, setEditingAgentId] = useState<string | null>(null);
  const [agentOverrides, setAgentOverrides] = useState<Record<string, Partial<(typeof agents)[number]>>>({});
  const [editError, setEditError] = useState<string | null>(null);
  const [savingAgent, setSavingAgent] = useState(false);
  const pageSize = 10;

  const currentAgents = useMemo(() =>
    agents.map(agent => ({ ...agent, ...agentOverrides[agent.agent_id] })),
    [agentOverrides, agents]
  );

  const agentStats = useMemo(() => {
    return currentAgents.map(a => {
      const agentCases = cases.filter(c => c.assigned_agent_id === a.agent_id);
      const recovered = agentCases.reduce((s, c) => s + c.recovered_amount, 0);
      const outstanding = agentCases.reduce((s, c) => s + c.outstanding_amount, 0);
      const resolved = agentCases.filter(c => c.recovery_status === 'Resolved').length;
      return {
        ...a,
        agentCases,
        recovered,
        outstanding,
        resolved,
        pending: agentCases.length - resolved,
        overdue: agentCases.filter(c => c.recovery_status === 'Overdue').length,
        recoveryRate: agentCases.length ? resolved / agentCases.length * 100 : null,
      };
    });
  }, [cases, currentAgents]);

  const filteredAgents = useMemo(() => {
    const term = query.trim().toLowerCase();
    return agentStats.filter(agent =>
      (!term || `${agent.agent_id} ${agent.name || ''} ${agent.email || ''} ${agent.phone || ''} ${agent.territory || ''}`.toLowerCase().includes(term)) &&
      (!statusFilter || agent.status === statusFilter)
    ).sort((a, b) => {
      if (sortBy === 'assigned') return b.agentCases.length - a.agentCases.length;
      if (sortBy === 'recovered') return b.recovered - a.recovered;
      return (a.name || a.agent_id).localeCompare(b.name || b.agent_id);
    });
  }, [agentStats, query, sortBy, statusFilter]);
  const totalPages = Math.max(1, Math.ceil(filteredAgents.length / pageSize));
  const pageAgents = filteredAgents.slice((page - 1) * pageSize, page * pageSize);
  const selectedAgent = agentStats.find(agent => agent.agent_id === selectedAgentId);
  const editingAgent = currentAgents.find(agent => agent.agent_id === editingAgentId);

  const chartData = useMemo(() =>
    agentStats.filter(agent => !chartAgent || agent.agent_id === chartAgent)
      .map(agent => ({
        name: agent.name?.split(' ')[0] || agent.agent_id,
        assigned: agent.agentCases.length,
        resolved: agent.resolved,
        pending: agent.pending,
        overdue: agent.overdue,
        recovered: agent.recovered,
      })),
    [agentStats, chartAgent]
  );
  const exportAgents = useCallback(() => createCsvFile(
    agentStats.map(agent => ({
      agent_id: agent.agent_id,
      name: agent.name,
      email: agent.email,
      phone: agent.phone,
      territory: agent.territory,
      status: agent.status,
      availability: agent.availability,
      assigned_cases: agent.agentCases.length,
      completed_cases: agent.resolved,
      pending_cases: agent.pending,
      overdue_cases: agent.overdue,
      recovered_amount: agent.recovered,
      resolution_rate_pct: agent.recoveryRate,
      performance_score: agent.performance_score,
    })),
    'RecoverIQ_Agent_Operations.csv',
    ['agent_id', 'name', 'email', 'phone', 'territory', 'assigned_cases', 'status', 'experience_years', 'performance_score', 'recovered', 'outstanding', 'resolved'],
  ), [agentStats]);

  const saveAgent = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editingAgent) return;
    const form = new FormData(event.currentTarget);
    const rawStatus = String(form.get('status') || editingAgent.status || 'Active');
    const status = rawStatus === 'Active' ? 'Active' :
      rawStatus === 'Inactive' ? 'Inactive' :
      rawStatus === 'On Leave' ? 'On Leave' : undefined;
    if (!status) {
      setEditError('Choose a supported agent status.');
      return;
    }
    const availability = String(form.get('availability') || editingAgent.availability || 'Unavailable');
    setSavingAgent(true);
    setEditError(null);
    try {
      const updated = await api.updateAgent(editingAgent.agent_id, {
        name: String(form.get('name') || '').trim(),
        email: String(form.get('email') || '').trim(),
        phone: String(form.get('phone') || '').trim(),
        territory: String(form.get('territory') || '').trim(),
        status,
        availability,
      });
      setAgentOverrides(current => ({ ...current, [editingAgent.agent_id]: updated }));
      setEditingAgentId(null);
    } catch (error) {
      setEditError(error instanceof Error ? error.message : 'Unable to save agent profile.');
    } finally {
      setSavingAgent(false);
    }
  };

  useEffect(() => {
    if (agentsLoading || casesLoading) return;
    return registerCurrentViewExporter(exportAgents);
  }, [agentsLoading, casesLoading, exportAgents]);

  if (agentsLoading || casesLoading) return <LoadingState message="Loading agent data..." />;

  return (
    <div className="p-6 space-y-6 max-w-[1600px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white font-display">Agent Operations</h1>
          <p className="text-sm text-slate-500 mt-0.5">{agents.length} field agents • {cases.length} total cases</p>
        </div>
        <DemoBanner />
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Agents', value: agents.length, icon: Users, color: '#42D9FF' },
          { label: 'Active Agents', value: currentAgents.some(a => a.status !== undefined) ? currentAgents.filter(a => a.status === 'Active').length : 'Not Available', icon: TrendingUp, color: '#32D6A0' },
          { label: 'Inactive Agents', value: currentAgents.some(a => a.status !== undefined) ? currentAgents.filter(a => a.status === 'Inactive').length : 'Not Available', icon: Users, color: '#F59E0B' },
          { label: 'Available Agents', value: currentAgents.some(a => a.availability !== undefined) ? currentAgents.filter(a => a.availability === 'Available').length : 'Not Available', icon: Star, color: '#32D6A0' },
          { label: 'Avg Performance', value: agents.some(a => a.performance_score !== undefined)
            ? `${Math.round(currentAgents.reduce((s, a) => s + (a.performance_score || 0), 0) / currentAgents.filter(a => a.performance_score !== undefined).length)}`
            : 'Not Available', icon: Star, color: '#8C72FF' },
          { label: 'Assigned Cases', value: cases.filter(c => Boolean(c.assigned_agent_id)).length, icon: FolderOpen, color: '#F59E0B' },
          { label: 'Cases Completed', value: cases.filter(c => c.recovery_status === 'Resolved').length, icon: TrendingUp, color: '#32D6A0' },
          { label: 'Cases Pending', value: cases.filter(c => c.recovery_status !== 'Resolved').length, icon: Clock, color: '#F59E0B' },
          { label: 'Recovery Amount (Dataset)', value: formatCurrency(cases.reduce((sum, record) => sum + record.recovered_amount, 0)), icon: TrendingUp, color: '#32D6A0' },
        ].map(m => {
          const Icon = m.icon;
          return (
            <div key={m.label} className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
              <Icon size={16} style={{ color: m.color }} className="mb-2" />
              <div className="text-2xl font-bold text-white font-display">{m.value}</div>
              <div className="text-xs text-slate-500 mt-1">{m.label}</div>
            </div>
          );
        })}
      </div>

      {/* Chart */}
      <Card>
        <CardHeader className="flex items-center justify-between gap-3">
          <CardTitle>Agent Workload and Recorded Outcomes</CardTitle>
          <select value={chartAgent} onChange={event => setChartAgent(event.target.value)} className="rounded border border-[#253D61]/40 bg-[#07111F] px-2 py-1 text-xs text-slate-400">
            <option value="">All Agents</option>{agentStats.map(agent => <option key={agent.agent_id} value={agent.agent_id}>{agent.name || agent.agent_id}</option>)}
          </select>
        </CardHeader>
        <CardBody>
          <ResponsiveContainer width="100%" height={200}>
            <BarChart data={chartData} barGap={4}>
              <CartesianGrid strokeDasharray="3 3" stroke="#253D6120" vertical={false} />
              <XAxis dataKey="name" tick={{ fill: '#64748B', fontSize: 10 }} />
              <YAxis tick={{ fill: '#64748B', fontSize: 10 }} />
              <Tooltip contentStyle={{ background: '#101F31', border: '1px solid #253D61', borderRadius: 8, fontSize: 11 }} />
              <Legend wrapperStyle={{ fontSize: 10 }} />
              <Bar dataKey="assigned" fill="#42D9FF" radius={[3, 3, 0, 0]} name="Assigned" barSize={14} />
              <Bar dataKey="resolved" fill="#32D6A0" radius={[3, 3, 0, 0]} name="Resolved" barSize={14} />
              <Bar dataKey="overdue" fill="#F59E0B" radius={[3, 3, 0, 0]} name="Overdue" barSize={14} />
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-2 text-[10px] text-slate-600">These are case-status counts and dataset recovered amounts, not visit completion, handling time, or verified collection performance.</p>
        </CardBody>
      </Card>

      {/* Agent Table */}
      <Card>
        <div className="flex flex-wrap gap-3 border-b border-[#253D61]/30 p-4">
          <div className="relative min-w-[220px] flex-1">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input value={query} onChange={event => { setQuery(event.target.value); setPage(1); }} placeholder="Search agent name, ID, contact, territory"
              className="w-full rounded-lg border border-[#253D61]/50 bg-[#07111F] py-2 pl-8 pr-3 text-xs text-slate-200 placeholder:text-slate-600" />
          </div>
          <select value={statusFilter} onChange={event => { setStatusFilter(event.target.value); setPage(1); }} className="rounded-lg border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-300">
            <option value="">All statuses</option>{[...new Set(currentAgents.map(agent => agent.status).filter(Boolean))].map(status => <option key={status} value={status}>{status}</option>)}
          </select>
          <select value={sortBy} onChange={event => setSortBy(event.target.value as typeof sortBy)} className="rounded-lg border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-300">
            <option value="name">Sort: Name</option><option value="assigned">Sort: Assigned cases</option><option value="recovered">Sort: Recovered amount</option>
          </select>
        </div>
        <Table>
          <Thead>
            <tr>
              <Th>Agent ID</Th>
              <Th className="min-w-[180px]">Name</Th>
              <Th className="min-w-[200px]">Contact</Th>
              <Th>Territory</Th>
              <Th>Status</Th>
              <Th>Assigned Cases</Th>
              <Th>Recovered (Demo)</Th>
              <Th>Resolved</Th>
              <Th>Pending</Th>
              <Th>Recovery Rate</Th>
              <Th>Perf. Score</Th>
              <Th>Action</Th>
            </tr>
          </Thead>
          <Tbody>
            {pageAgents.map(a => (
              <Tr key={a.agent_id} onClick={() => navigate('/allocation')}>
                <Td><span className="font-mono text-xs text-cyan-400">{a.agent_id}</span></Td>
                <Td className="min-w-[180px] whitespace-nowrap">
                  <span className="text-sm font-medium text-slate-200">{a.name || 'Agent name unavailable'}</span>
                </Td>
                <Td className="min-w-[200px] whitespace-nowrap">
                  <span className="text-xs text-slate-400">{a.email || a.phone || 'Not supplied'}</span>
                </Td>
                <Td><span className="text-xs text-slate-400">{a.territory || 'Not supplied'}</span></Td>
                <Td>
                  <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                    a.status === 'Active' ? 'text-teal-400 border-teal-400/20 bg-teal-400/10' :
                    a.status ? 'text-amber-400 border-amber-400/20 bg-amber-400/10' : 'text-slate-400 border-slate-400/20 bg-slate-400/10'
                  }`}>{a.status || 'Not supplied'}</span>
                </Td>
                <Td><span className="text-sm font-semibold text-white">{a.assigned_cases.length}</span></Td>
                <Td><span className="text-sm font-semibold text-teal-400">{formatCurrency(a.recovered)}</span></Td>
                <Td><span className="text-sm text-slate-300">{a.resolved}</span></Td>
                <Td><span className="text-sm text-slate-300">{a.pending}</span></Td>
                <Td><span className="text-xs text-slate-300">{a.recoveryRate === null ? 'N/A' : `${a.recoveryRate.toFixed(1)}%`}</span></Td>
                <Td>
                  <div className="flex items-center gap-2">
                    {a.performance_score === undefined
                      ? <span className="text-xs text-slate-500">Unavailable</span>
                      : <>
                        <div className="w-16 h-1.5 bg-[#07111F] rounded-full overflow-hidden">
                          <div className="h-full rounded-full bg-violet-400" style={{ width: `${a.performance_score}%` }} />
                        </div>
                        <span className="text-xs font-bold text-white">{a.performance_score}</span>
                      </>}
                  </div>
                </Td>
                <Td>
                  <button onClick={e => { e.stopPropagation(); setSelectedAgentId(a.agent_id); }} className="mr-2 inline-flex items-center gap-1 text-xs text-cyan-400 hover:text-cyan-300">
                    <Eye size={12} /> Profile
                  </button>
                  <button onClick={e => { e.stopPropagation(); setEditingAgentId(a.agent_id); setEditError(null); }} className="mr-2 inline-flex items-center gap-1 text-xs text-slate-400 hover:text-slate-200">
                    <Pencil size={12} /> Edit
                  </button>
                  <button onClick={e => { e.stopPropagation(); navigate('/allocation'); }} className="text-xs text-cyan-400 hover:text-cyan-300">
                    Assign →
                  </button>
                </Td>
              </Tr>
            ))}
            {!pageAgents.length && <Tr><Td colSpan={12}><span className="block py-6 text-center text-xs text-slate-500">No agents match the current search and filter.</span></Td></Tr>}
          </Tbody>
        </Table>
        <div className="flex items-center justify-between border-t border-[#253D61]/30 px-5 py-3">
          <span className="text-xs text-slate-500">Showing {filteredAgents.length ? (page - 1) * pageSize + 1 : 0}–{Math.min(page * pageSize, filteredAgents.length)} of {filteredAgents.length}</span>
          <div className="flex items-center gap-2">
            <button disabled={page <= 1} onClick={() => setPage(current => current - 1)} className="rounded border border-[#253D61]/40 p-1.5 text-slate-400 disabled:opacity-30"><ChevronLeft size={13} /></button>
            <span className="text-xs text-slate-400">{page} / {totalPages}</span>
            <button disabled={page >= totalPages} onClick={() => setPage(current => current + 1)} className="rounded border border-[#253D61]/40 p-1.5 text-slate-400 disabled:opacity-30"><ChevronRight size={13} /></button>
          </div>
        </div>
      </Card>

      {selectedAgent && (
        <Card>
          <CardHeader className="flex items-center justify-between">
            <CardTitle>Agent Profile — {selectedAgent.name || selectedAgent.agent_id}</CardTitle>
            <button onClick={() => setSelectedAgentId(null)} className="text-xs text-slate-500 hover:text-slate-200">Close</button>
          </CardHeader>
          <CardBody>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ['Agent ID', selectedAgent.agent_id], ['Full Name', selectedAgent.name || 'Not Available'],
                ['Phone', selectedAgent.phone || 'Not Available'], ['Email', selectedAgent.email || 'Not Available'],
                ['Territory', selectedAgent.territory || 'Not Available'], ['Branch', selectedAgent.branch || 'Not Available'],
                ['Joining Date', selectedAgent.joining_date || 'Not Available'], ['Status', selectedAgent.status || 'Not Available'],
                ['Availability', selectedAgent.availability || 'Not Available'], ['Assigned Cases', String(selectedAgent.agentCases.length)],
                ['Resolved Cases', String(selectedAgent.resolved)], ['Pending Cases', String(selectedAgent.pending)],
                ['Dataset Recovered Amount', formatCurrency(selectedAgent.recovered)],
                ['Case Resolution Rate', selectedAgent.recoveryRate === null ? 'N/A' : `${selectedAgent.recoveryRate.toFixed(1)}%`],
                ['Performance Score', selectedAgent.performance_score === undefined ? 'N/A' : String(selectedAgent.performance_score)],
                ['Resolution Time / Activity', 'Not Available'],
              ].map(([label, value]) => <div key={label} className="rounded-lg border border-[#253D61]/25 bg-[#07111F] p-3"><div className="text-[9px] uppercase text-slate-500">{label}</div><div className="mt-1 break-words text-xs text-slate-200">{value}</div></div>)}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={() => navigate('/allocation')} className="rounded border border-cyan-400/20 px-3 py-1.5 text-xs text-cyan-300">Assign / Reassign Cases</button>
              <button onClick={() => setEditingAgentId(selectedAgent.agent_id)} className="rounded border border-[#253D61]/40 px-3 py-1.5 text-xs text-slate-300">Edit Agent</button>
            </div>
          </CardBody>
        </Card>
      )}

      {editingAgent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-labelledby="edit-agent-title">
          <form onSubmit={saveAgent} className="w-full max-w-xl space-y-4 rounded-xl border border-[#253D61]/50 bg-[#101F31] p-5">
            <h2 id="edit-agent-title" className="text-sm font-semibold text-white">Edit Agent — {editingAgent.agent_id}</h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {[
                ['name', 'Full Name', editingAgent.name || ''],
                ['email', 'Email', editingAgent.email || ''],
                ['phone', 'Phone', editingAgent.phone || ''],
                ['territory', 'Territory', editingAgent.territory || ''],
              ].map(([name, label, value]) => (
                <label key={name} className="text-xs text-slate-400">{label}<input name={name} defaultValue={value} required
                  className="mt-1 w-full rounded border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-200" /></label>
              ))}
              <label className="text-xs text-slate-400">Employment Status<select name="status" defaultValue={editingAgent.status || 'Active'} className="mt-1 w-full rounded border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-200"><option>Active</option><option>On Leave</option><option>Inactive</option></select></label>
              <label className="text-xs text-slate-400">Availability<select name="availability" defaultValue={editingAgent.availability || 'Available'} className="mt-1 w-full rounded border border-[#253D61]/50 bg-[#07111F] px-3 py-2 text-xs text-slate-200"><option>Available</option><option>On Visit</option><option>Unavailable</option></select></label>
            </div>
            {editError && <p role="alert" className="text-xs text-red-400">{editError}</p>}
            <div className="flex justify-end gap-2"><button type="button" onClick={() => setEditingAgentId(null)} className="rounded border border-[#253D61]/40 px-3 py-2 text-xs text-slate-400">Cancel</button><button disabled={savingAgent} type="submit" className="rounded border border-cyan-400/30 bg-cyan-400/10 px-3 py-2 text-xs text-cyan-300 disabled:opacity-50">{savingAgent ? 'Saving…' : 'Save Agent'}</button></div>
          </form>
        </div>
      )}
    </div>
  );
}
