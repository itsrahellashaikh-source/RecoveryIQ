import { useEffect, useState, useMemo, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { Briefcase, Phone, MapPin, ArrowRight } from 'lucide-react';
import { Card, CardBody } from '../components/ui/Card';
import { StatusBadge, RiskBadge } from '../components/ui/StatusBadge';
import { DemoBanner } from '../components/ui/DemoBanner';
import { LoadingState } from '../components/ui/LoadingState';
import { useRecoveryCases } from '../hooks/useRecoveryCases';
import { useAgents } from '../hooks/useAgents';
import { formatCurrency, formatDate } from '../utils/formatters';
import { api } from '../services/api';
import { getStoredSession } from '../services/authService';
import { isDemoMode } from '../services/demoMode';
import { registerCurrentViewExporter, createCsvFile } from '../utils/fileExport';

export function AgentWorklist() {
  const navigate = useNavigate();
  const { cases, loading: casesLoading } = useRecoveryCases();
  const { agents, loading: agentsLoading } = useAgents();
  const session = getStoredSession();
  const [selectedAgentId, setSelectedAgentId] = useState(session?.user.agent_id || '');
  const [statusFilter, setStatusFilter] = useState('');
  const [fieldTasks, setFieldTasks] = useState<Array<{ task_id: string; account_id: string; status: string }>>([]);
  const [fieldVisits, setFieldVisits] = useState<Array<{ visit_id: string; account_id: string; status: string }>>([]);
  const [fieldTaskError, setFieldTaskError] = useState<string | null>(null);

  useEffect(() => {
    api.getFieldTasks({ status: statusFilter || undefined, page: 1, page_size: 100 })
      .then((result: unknown) => {
        const paged = result as { items?: Array<{ task_id: string; account_id: string; status: string }> };
        setFieldTasks(paged.items || []);
      })
      .catch(error => setFieldTaskError(error instanceof Error ? error.message : 'Unable to load field tasks'));
  }, [statusFilter]);

  useEffect(() => {
    api.getFieldVisits({ page: 1, page_size: 100 })
      .then((result: unknown) => {
        const paged = result as { items?: Array<{ visit_id: string; account_id: string; status: string }> };
        setFieldVisits(paged.items || []);
      })
      .catch(error => setFieldTaskError(error instanceof Error ? error.message : 'Unable to load field visits'));
  }, []);

  const agent = useMemo(() => agents.find(a => a.agent_id === selectedAgentId), [agents, selectedAgentId]);

  useEffect(() => {
    if (isDemoMode()) setSelectedAgentId('');
  }, [agents]);

  const myCases = useMemo(() => {
    return cases
      .filter(c => !selectedAgentId || c.assigned_agent_id === selectedAgentId)
      .filter(c => !statusFilter || c.recovery_status === statusFilter)
      .sort((a, b) => (b.risk_score || 0) - (a.risk_score || 0));
  }, [cases, selectedAgentId, statusFilter]);
  const exportWorklist = useCallback(() => createCsvFile(
    myCases as unknown as Array<Record<string, unknown>>,
    'RecoverIQ_Field_Worklist.csv',
    ['account_id', 'borrower_id', 'loan_amount', 'outstanding_amount', 'days_past_due', 'recovery_status', 'assigned_agent_id', 'record_type'],
  ), [myCases]);

  useEffect(() => {
    if (casesLoading || agentsLoading) return;
    return registerCurrentViewExporter(exportWorklist);
  }, [agentsLoading, casesLoading, exportWorklist]);

  if (casesLoading || agentsLoading) return <LoadingState message="Loading field agent worklist..." />;

  const activeCount = myCases.filter(c => c.recovery_status !== 'Resolved').length;
  const escalatedCount = myCases.filter(c => c.recovery_status === 'Escalated').length;
  const totalOutstanding = myCases.reduce((s, c) => s + c.outstanding_amount, 0);

  return (
    <div className="p-6 space-y-6 max-w-[1400px]">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Briefcase size={18} className="text-cyan-400" />
            <h1 className="text-xl font-bold text-white font-display">Field Agent Worklist</h1>
          </div>
          <p className="text-sm text-slate-500 mt-0.5">
            {agent ? `${agent.name || 'Agent name unavailable'} (${agent.agent_id}) — ${agent.territory || 'territory unavailable'}` : isDemoMode() ? 'All synthetic assigned cases' : 'Assigned recovery queue'}
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <select
            value={selectedAgentId}
            onChange={e => setSelectedAgentId(e.target.value)}
            className="px-3 py-1.5 bg-[#101F31] border border-[#253D61]/50 rounded-lg text-xs text-slate-200 focus:outline-none focus:border-cyan-400/40"
          >
            <option value="">{isDemoMode() ? 'All synthetic agents' : 'All assigned cases'}</option>
            {agents.map(a => (
              <option key={a.agent_id} value={a.agent_id}>
                {a.agent_id}{a.name ? ` — ${a.name}` : ''}
              </option>
            ))}
          </select>
          <DemoBanner />
        </div>
      </div>

      {/* Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
          <div className="text-xs text-slate-500">Assigned Cases</div>
          <div className="text-2xl font-bold text-white font-display mt-1">{myCases.length}</div>
        </div>
        <div className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
          <div className="text-xs text-slate-500">Active Queue</div>
          <div className="text-2xl font-bold text-cyan-400 font-display mt-1">{activeCount}</div>
        </div>
        <div className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
          <div className="text-xs text-slate-500">Escalated</div>
          <div className="text-2xl font-bold text-red-400 font-display mt-1">{escalatedCount}</div>
        </div>
        <div className="bg-[#101F31] border border-[#253D61]/40 rounded-xl p-4">
          <div className="text-xs text-slate-500">Total Outstanding</div>
          <div className="text-2xl font-bold text-amber-400 font-display mt-1">{formatCurrency(totalOutstanding)}</div>
        </div>
      </div>

      {fieldTaskError && !isDemoMode() ? (
        <div className="text-xs text-red-400">{fieldTaskError}</div>
      ) : (
        <div className="text-xs text-slate-500">
          {isDemoMode() ? 'Field task and visit records are unavailable in the recovery dataset.' : `${fieldTasks.length} field tasks returned from the backend.`}
        </div>
      )}

      {/* Filter */}
      <div className="flex items-center gap-2 flex-wrap">
        {['', 'Escalated', 'Overdue', 'Promise to Pay', 'Partially Recovered', 'Resolved'].map(st => (
          <button
            key={st || 'all'}
            onClick={() => setStatusFilter(st)}
            className={`px-3 py-1.5 text-xs rounded-lg border transition-colors ${
              statusFilter === st
                ? 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30'
                : 'text-slate-500 border-[#253D61]/30 hover:text-slate-300'
            }`}
          >
            {st || 'All Cases'}
          </button>
        ))}
      </div>

      {/* Worklist Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {myCases.map(c => (
          <Card key={c.account_id} hover onClick={() => navigate(`/cases/${c.account_id}`)} className="p-4">
            <div className="flex items-start justify-between gap-2 mb-3">
              <div>
                <div className="font-mono text-sm font-bold text-cyan-400">{c.account_id}</div>
                <div className="text-xs text-slate-500">{c.borrower_id} • {c.city}, {c.state}</div>
              </div>
              <div className="flex items-center gap-1.5">
                <StatusBadge status={c.recovery_status} />
                <RiskBadge category={c.risk_category || 'Medium'} />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3 p-3 bg-[#07111F] rounded-lg mb-3">
              <div>
                <div className="text-[10px] text-slate-500">Outstanding</div>
                <div className="text-sm font-bold text-white">{formatCurrency(c.outstanding_amount)}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">DPD</div>
                <div className={`text-sm font-bold ${c.days_past_due > 90 ? 'text-red-400' : 'text-amber-400'}`}>{c.days_past_due}d</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500">Missed EMIs</div>
                <div className="text-sm font-bold text-slate-200">{c.missed_emi_count}</div>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-400">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1"><Phone size={11} /> {c.preferred_contact_channel}</span>
                <span className="flex items-center gap-1"><MapPin size={11} /> {c.pincode}</span>
                <span>Last: {formatDate(c.last_payment_date)}</span>
              </div>
              <span className="text-cyan-400 flex items-center gap-1 font-medium">
                Open <ArrowRight size={11} />
              </span>
            </div>
            {fieldTasks.find(task => task.account_id === c.account_id) ? (
              <button
                onClick={async () => {
                  const task = fieldTasks.find(item => item.account_id === c.account_id);
                  if (!task) return;
                  try {
                    await api.checkInFieldVisit({ task_id: task.task_id, account_id: c.account_id });
                  } catch (error) {
                    setFieldTaskError(error instanceof Error ? error.message : 'Field check-in failed');
                  }
                }}
                className="mt-3 w-full py-2 rounded-lg border border-cyan-400/20 bg-cyan-400/10 text-xs text-cyan-400"
              >
                Check In to Field Visit
              </button>
            ) : (
              <div className="mt-3 text-[10px] text-slate-600">{isDemoMode() ? 'Field task details are not present in the available dataset.' : 'No backend field task available for check-in.'}</div>
            )}
            {fieldVisits.find(visit => visit.account_id === c.account_id) && (
              <button
                onClick={async () => {
                  const visit = fieldVisits.find(item => item.account_id === c.account_id);
                  if (!visit) return;
                  try {
                    await api.checkOutFieldVisit(visit.visit_id, { outcome: 'Follow-up required', follow_up_action: 'Manager review' });
                  } catch (error) {
                    setFieldTaskError(error instanceof Error ? error.message : 'Field check-out failed');
                  }
                }}
                className="mt-2 w-full py-2 rounded-lg border border-teal-400/20 bg-teal-400/10 text-xs text-teal-400"
              >
                Check Out Field Visit
              </button>
            )}
          </Card>
        ))}
        {myCases.length === 0 && (
          <Card className="md:col-span-2">
            <CardBody className="text-center py-8 text-sm text-slate-500">
              No synthetic cases match the selected filters.
            </CardBody>
          </Card>
        )}
      </div>
    </div>
  );
}
