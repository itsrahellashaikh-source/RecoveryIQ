import { recoveryDataset } from '../data/recoveryDataset';
import { agentRoster } from '../data/recoveryData';
import { demoBorrowerNotes } from '../data/demoBorrowerNotes';
import type { Agent, PromiseToPay, RecoveryCase, RecoveryStatus } from '../types';
import { enrichWithRiskScores, getRecommendedAction, getRiskFactors } from '../utils/riskEngine';

const demoCases = enrichWithRiskScores(recoveryDataset.map(record => ({ ...record })));

const agentIds = [...new Set(demoCases.map(record => record.assigned_agent_id))].sort();
const localSettings = new Map<string, unknown>([
  ['quiet_hours', true],
  ['escalation_threshold_dpd', 90],
]);
const LOCAL_BORROWER_NOTES_KEY = 'recoveriq_demo_borrower_notes_v1';
const LOCAL_PROMISES_KEY = 'recoveriq_demo_promises_v1';
const LOCAL_ASSIGNMENTS_KEY = 'recoveriq_demo_case_assignments_v1';
const LOCAL_ASSIGNMENT_HISTORY_KEY = 'recoveriq_demo_assignment_history_v1';
const LOCAL_AGENTS_KEY = 'recoveriq_demo_agents_v1';
const LOCAL_CAMPAIGNS_KEY = 'recoveriq_demo_campaigns_v1';
const LOCAL_CAMPAIGN_TEMPLATES_KEY = 'recoveriq_demo_campaign_templates_v1';
const LOCAL_CAMPAIGN_MESSAGES_KEY = 'recoveriq_demo_campaign_messages_v1';
const LOCAL_FOLLOW_UPS_KEY = 'recoveriq_demo_followups_v1';

type DemoAssignmentHistory = {
  log_id: string;
  timestamp: string;
  user: string;
  role: string;
  action: string;
  entity: string;
  entity_id: string;
  description: string;
  status: 'Success';
};

type DemoCampaign = {
  campaign_id: string;
  name: string;
  channel: string;
  status: string;
  paused_from_status?: string;
  template_id: string;
  template_body?: string;
  description?: string;
  target_account_ids: string[];
  eligible_account_ids: string[];
  scheduled_at: string;
  is_simulated: true;
  record_type: 'SYNTHETIC_DEMO';
  created_at: string;
  updated_at: string;
};

type DemoCampaignTemplate = {
  template_id: string;
  name: string;
  channel: string;
  body: string;
  is_simulated: true;
};

type DemoCampaignMessage = {
  message_id: string;
  campaign_id: string;
  account_id: string;
  channel: string;
  delivery_state: 'queued';
  record_type: 'SYNTHETIC_DEMO';
  created_at: string;
};

type LocalBorrowerNote = {
  note_id: string;
  account_id: string;
  borrower_id: string;
  agent_id?: string;
  language: string;
  original_statement: string;
  translated_statement: string;
  non_payment_reason: string;
  promised_payment_date: string | null;
  follow_up_reminder_at?: string | null;
  follow_up_date?: string | null;
  priority?: 'Low' | 'Medium' | 'High' | 'Critical';
  status?: 'Open' | 'In Progress' | 'Resolved' | 'Archived';
  remarks?: string;
  category?: string;
  updated_at?: string;
  recording?: { recording_id: string; duration_seconds: number; mime_type: string; persisted: false };
  history?: Array<{ revision: number; action: string; timestamp: string; actor_id?: string }>;
  created_at: string;
  transcription_method: 'Manual' | 'Simulated Voice';
};

function getLocalBorrowerNotes(accountId?: string): LocalBorrowerNote[] {
  const validSeedNotes = demoBorrowerNotes.filter(note => {
    const record = findCase(note.account_id);
    return record?.borrower_id === note.borrower_id;
  });
  const raw = window.localStorage.getItem(LOCAL_BORROWER_NOTES_KEY);
  if (!raw) return validSeedNotes.map(note => ({ ...note, translated_statement: note.translated_statement || '' })).filter(note => !accountId || note.account_id === accountId);

  const saved: unknown = JSON.parse(raw);
  if (!Array.isArray(saved) || !saved.every(note =>
    note && typeof note === 'object' &&
    typeof note.note_id === 'string' &&
    typeof note.account_id === 'string' &&
    typeof note.borrower_id === 'string' &&
    typeof note.language === 'string' &&
    typeof note.original_statement === 'string' &&
    typeof note.created_at === 'string')) {
    throw new Error('Saved demo borrower notes have an invalid format. Clear the RecoverIQ demo note storage and retry.');
  }
  return [
    ...(saved as LocalBorrowerNote[]).map(note => ({ ...note, translated_statement: note.translated_statement || '' })),
    ...validSeedNotes.map(note => ({ ...note, translated_statement: note.translated_statement || '' })),
  ].filter(note => !accountId || note.account_id === accountId);
}

function saveLocalBorrowerNotes(notes: LocalBorrowerNote[]): void {
  window.localStorage.setItem(LOCAL_BORROWER_NOTES_KEY, JSON.stringify(notes));
}

function getLocalPromises(accountId?: string): PromiseToPay[] {
  const raw = window.localStorage.getItem(LOCAL_PROMISES_KEY);
  if (!raw) return [];

  const saved: unknown = JSON.parse(raw);
  const isValidPromise = (promise: unknown): promise is PromiseToPay => {
    if (!promise || typeof promise !== 'object') return false;
    const record = promise as Record<string, unknown>;
    const promisedDate = typeof record.promised_date === 'string' ? record.promised_date : '';
    const dateParts = promisedDate.split('-').map(Number);
    const date = dateParts.length === 3 ? new Date(dateParts[0], dateParts[1] - 1, dateParts[2]) : new Date(Number.NaN);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(promisedDate) &&
      date.getFullYear() === dateParts[0] &&
      date.getMonth() === dateParts[1] - 1 &&
      date.getDate() === dateParts[2];
    return typeof record.promise_id === 'string' &&
      typeof record.account_id === 'string' &&
      typeof record.borrower_id === 'string' &&
      typeof record.promised_amount === 'number' &&
      Number.isFinite(record.promised_amount) &&
      record.promised_amount > 0 &&
      validDate &&
      ['Pending', 'Fulfilled', 'Broken', 'Overdue'].includes(String(record.status)) &&
      typeof record.agent_id === 'string' &&
      typeof record.created_at === 'string' &&
      findCase(record.account_id)?.borrower_id === record.borrower_id;
  };
  if (!Array.isArray(saved) || !saved.every(isValidPromise)) {
    throw new Error('Saved demo promises have an invalid format. Clear the RecoverIQ demo promise storage and retry.');
  }
  return (saved as PromiseToPay[]).filter(promise => !accountId || promise.account_id === accountId);
}

function saveLocalPromises(promises: PromiseToPay[]): void {
  window.localStorage.setItem(LOCAL_PROMISES_KEY, JSON.stringify(promises));
}

type DemoFollowUp = {
  follow_up_id: string;
  account_id: string;
  borrower_id: string;
  note_id?: string;
  follow_up_date: string;
  follow_up_type: string;
  assigned_agent_id?: string;
  priority: 'Low' | 'Medium' | 'High' | 'Critical';
  remarks?: string;
  status: 'Pending' | 'Completed' | 'Overdue' | 'Cancelled';
  created_at: string;
  updated_at: string;
  record_type: 'SYNTHETIC_DEMO';
};

function getLocalFollowUps(accountId?: string, borrowerId?: string, status?: string): DemoFollowUp[] {
  const raw = window.localStorage.getItem(LOCAL_FOLLOW_UPS_KEY);
  if (!raw) return [];
  const saved: unknown = JSON.parse(raw);
  if (!Array.isArray(saved)) throw new Error('Saved demo follow-ups have an invalid format.');
  return (saved as DemoFollowUp[]).filter(item =>
    (!accountId || item.account_id === accountId) &&
    (!borrowerId || item.borrower_id === borrowerId) &&
    (!status || item.status === status),
  );
}

function saveLocalFollowUps(followUps: DemoFollowUp[]): void {
  window.localStorage.setItem(LOCAL_FOLLOW_UPS_KEY, JSON.stringify(followUps));
}

function getLocalAssignments(): Record<string, string> {
  const raw = window.localStorage.getItem(LOCAL_ASSIGNMENTS_KEY);
  if (!raw) return {};
  const saved: unknown = JSON.parse(raw);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('Saved demo assignments have an invalid format. Clear the RecoverIQ demo assignment storage and retry.');
  }
  const assignments = saved as Record<string, unknown>;
  for (const [accountId, agentId] of Object.entries(assignments)) {
    if (!demoCases.some(record => record.account_id === accountId) ||
      typeof agentId !== 'string' || !agentIds.includes(agentId)) {
      throw new Error('Saved demo assignments contain an unknown case or agent. Clear the RecoverIQ demo assignment storage and retry.');
    }
  }
  return assignments as Record<string, string>;
}

function applyLocalAssignments(): void {
  const assignments = getLocalAssignments();
  for (const record of demoCases) {
    const assignedAgentId = assignments[record.account_id];
    if (assignedAgentId) record.assigned_agent_id = assignedAgentId;
  }
}

function getLocalAssignmentHistory(): DemoAssignmentHistory[] {
  const raw = window.localStorage.getItem(LOCAL_ASSIGNMENT_HISTORY_KEY);
  if (!raw) return [];
  const saved: unknown = JSON.parse(raw);
  const isValidEvent = (event: unknown): event is DemoAssignmentHistory => {
    if (!event || typeof event !== 'object') return false;
    const record = event as Record<string, unknown>;
    return typeof record.log_id === 'string' &&
      typeof record.timestamp === 'string' &&
      typeof record.user === 'string' &&
      typeof record.role === 'string' &&
      typeof record.action === 'string' &&
      typeof record.entity === 'string' &&
      typeof record.entity_id === 'string' &&
      typeof record.description === 'string' &&
      record.status === 'Success';
  };
  if (!Array.isArray(saved) || !saved.every(isValidEvent)) {
    throw new Error('Saved demo assignment history has an invalid format. Clear the RecoverIQ demo assignment storage and retry.');
  }
  return saved as DemoAssignmentHistory[];
}

function getLocalCampaigns(): DemoCampaign[] {
  const raw = window.localStorage.getItem(LOCAL_CAMPAIGNS_KEY);
  if (!raw) return [];
  const saved: unknown = JSON.parse(raw);
  const valid = (campaign: unknown): campaign is DemoCampaign => {
    if (!campaign || typeof campaign !== 'object') return false;
    const item = campaign as Record<string, unknown>;
    return typeof item.campaign_id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.channel === 'string' &&
      typeof item.status === 'string' &&
      typeof item.template_id === 'string' &&
      Array.isArray(item.target_account_ids) &&
      Array.isArray(item.eligible_account_ids) &&
      typeof item.scheduled_at === 'string' &&
      item.is_simulated === true &&
      item.record_type === 'SYNTHETIC_DEMO' &&
      typeof item.created_at === 'string' &&
      typeof item.updated_at === 'string';
  };
  if (!Array.isArray(saved) || !saved.every(valid)) {
    throw new Error('Saved demo campaigns have an invalid format. Clear the RecoverIQ demo campaign storage and retry.');
  }
  return saved as DemoCampaign[];
}

function saveLocalCampaigns(campaigns: DemoCampaign[]): void {
  window.localStorage.setItem(LOCAL_CAMPAIGNS_KEY, JSON.stringify(campaigns));
}

function getLocalCampaignTemplates(): DemoCampaignTemplate[] {
  const raw = window.localStorage.getItem(LOCAL_CAMPAIGN_TEMPLATES_KEY);
  if (!raw) return [];
  const saved: unknown = JSON.parse(raw);
  const valid = (template: unknown): template is DemoCampaignTemplate => {
    if (!template || typeof template !== 'object') return false;
    const item = template as Record<string, unknown>;
    return typeof item.template_id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.channel === 'string' &&
      typeof item.body === 'string' &&
      item.is_simulated === true;
  };
  if (!Array.isArray(saved) || !saved.every(valid)) {
    throw new Error('Saved demo campaign templates have an invalid format. Clear the RecoverIQ demo template storage and retry.');
  }
  return saved as DemoCampaignTemplate[];
}

function getLocalCampaignMessages(): DemoCampaignMessage[] {
  const raw = window.localStorage.getItem(LOCAL_CAMPAIGN_MESSAGES_KEY);
  if (!raw) return [];
  const saved: unknown = JSON.parse(raw);
  const valid = (message: unknown): message is DemoCampaignMessage => {
    if (!message || typeof message !== 'object') return false;
    const item = message as Record<string, unknown>;
    return typeof item.message_id === 'string' &&
      typeof item.campaign_id === 'string' &&
      typeof item.account_id === 'string' &&
      typeof item.channel === 'string' &&
      item.delivery_state === 'queued' &&
      item.record_type === 'SYNTHETIC_DEMO' &&
      typeof item.created_at === 'string';
  };
  if (!Array.isArray(saved) || !saved.every(valid)) {
    throw new Error('Saved demo campaign messages have an invalid format. Clear the RecoverIQ demo message storage and retry.');
  }
  return saved as DemoCampaignMessage[];
}

function addLocalAuditEvent(action: string, entity: string, entityId: string, description: string): void {
  const history = getLocalAssignmentHistory();
  history.unshift({
    log_id: `LOCAL-${Date.now()}-${history.length + 1}`,
    timestamp: new Date().toISOString(),
    user: 'Demo User',
    role: 'Demo',
    action,
    entity,
    entity_id: entityId,
    description,
    status: 'Success',
  });
  window.localStorage.setItem(LOCAL_ASSIGNMENT_HISTORY_KEY, JSON.stringify(history.slice(0, 1000)));
}

function getLocalAgentUpdates(): Record<string, Partial<Agent>> {
  const raw = window.localStorage.getItem(LOCAL_AGENTS_KEY);
  if (!raw) return {};
  const saved: unknown = JSON.parse(raw);
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) {
    throw new Error('Saved demo agent profiles have an invalid format. Clear the RecoverIQ demo agent storage and retry.');
  }
  const updates = saved as Record<string, Partial<Agent>>;
  if (Object.keys(updates).some(agentId => !agentIds.includes(agentId))) {
    throw new Error('Saved demo agent profiles include an unknown agent. Clear the RecoverIQ demo agent storage and retry.');
  }
  return updates;
}

function getAgents(): Agent[] {
  applyLocalAssignments();
  const updates = getLocalAgentUpdates();
  return agentIds.map(agentId => {
    const rosterAgent = agentRoster.find(agent => agent.agent_id === agentId);
    return {
      ...rosterAgent,
      ...updates[agentId],
      agent_id: agentId,
      assigned_cases: demoCases.filter(record => record.assigned_agent_id === agentId).map(record => record.account_id),
    };
  });
}

function findCase(accountId: string): RecoveryCase | undefined {
  return demoCases.find(record => record.account_id === accountId);
}

function getDpdBucket(days: number): string {
  if (days === 0) return 'Current';
  if (days <= 30) return '1-30 DPD';
  if (days <= 60) return '31-60 DPD';
  if (days <= 90) return '61-90 DPD';
  if (days <= 180) return '91-180 DPD';
  return '180+ DPD';
}

function getKpis() {
  const totalLoan = demoCases.reduce((sum, record) => sum + record.loan_amount, 0);
  const recovered = demoCases.reduce((sum, record) => sum + record.recovered_amount, 0);
  const outstanding = demoCases.reduce((sum, record) => sum + record.outstanding_amount, 0);
  const count = (status: RecoveryStatus) => demoCases.filter(record => record.recovery_status === status).length;
  return {
    total_overdue_accounts: demoCases.filter(record => record.recovery_status !== 'Resolved').length,
    outstanding_portfolio: outstanding,
    verified_recovered: recovered,
    recovery_rate: totalLoan ? (recovered / totalLoan) * 100 : 0,
    high_risk_accounts: demoCases.filter(record => record.risk_category === 'High' || record.risk_category === 'Critical').length,
    avg_days_past_due: demoCases.length ? demoCases.reduce((sum, record) => sum + record.days_past_due, 0) / demoCases.length : 0,
    resolved_count: count('Resolved'),
    escalated_count: count('Escalated'),
    partially_recovered_count: count('Partially Recovered'),
    promise_to_pay_count: count('Promise to Pay'),
    overdue_count: count('Overdue'),
  };
}

function getStatusDistribution() {
  const counts = new Map<string, number>();
  demoCases.forEach(record => counts.set(record.recovery_status, (counts.get(record.recovery_status) || 0) + 1));
  return [...counts].map(([name, count]) => ({ name, count }));
}

function getRiskDistribution() {
  const counts = new Map<string, number>();
  demoCases.forEach(record => {
    const category = record.risk_category || 'Unknown';
    counts.set(category, (counts.get(category) || 0) + 1);
  });
  return [...counts].map(([name, count]) => ({ name, count }));
}

function getDpdDistribution() {
  const buckets = new Map<string, { count: number; outstanding_amount: number }>();
  demoCases.forEach(record => {
    const name = getDpdBucket(record.days_past_due);
    const current = buckets.get(name) || { count: 0, outstanding_amount: 0 };
    current.count += 1;
    current.outstanding_amount += record.outstanding_amount;
    buckets.set(name, current);
  });
  return [...buckets].map(([name, values]) => ({ name, ...values }));
}

function getTerritory(type: 'city' | 'state' | 'pincode') {
  const key = type === 'city' ? 'city' : type === 'state' ? 'state' : 'pincode';
  const groups = new Map<string, { count: number; outstanding_amount: number; recovered_amount: number }>();
  demoCases.forEach(record => {
    const name = record[key];
    const current = groups.get(name) || { count: 0, outstanding_amount: 0, recovered_amount: 0 };
    current.count += 1;
    current.outstanding_amount += record.outstanding_amount;
    current.recovered_amount += record.recovered_amount;
    groups.set(name, current);
  });
  return [...groups].map(([name, values]) => ({ name, ...values }));
}

function rejectDemoWrite(): never {
  throw new Error('This action is disabled in Demo Mode. No institution records, payment providers, or messaging services are contacted.');
}

function parseBody(init: RequestInit): Record<string, unknown> {
  if (typeof init.body !== 'string') return {};
  try {
    const value: unknown = JSON.parse(init.body);
    return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

export async function demoApiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const url = new URL(path, 'http://recoveriq.demo');
  const pathname = decodeURIComponent(url.pathname);
  const method = (init.method || 'GET').toUpperCase();
  const parts = pathname.split('/').filter(Boolean);
  applyLocalAssignments();

  if (method === 'GET' && pathname === '/cases') return demoCases as T;
  if (method === 'GET' && pathname === '/agents') return getAgents() as T;
  if (method === 'GET' && pathname === '/kpi') return getKpis() as T;

  if (method === 'GET' && pathname === '/case-management/cases') {
    const search = (url.searchParams.get('search') || '').toLowerCase();
    const status = url.searchParams.get('recovery_status');
    const risk = url.searchParams.get('risk_level');
    const city = url.searchParams.get('city');
    const filtered = demoCases.filter(record =>
      (!search || `${record.account_id} ${record.borrower_id} ${record.city}`.toLowerCase().includes(search)) &&
      (!status || record.recovery_status === status) &&
      (!risk || record.risk_category?.toLowerCase() === risk.toLowerCase()) &&
      (!city || record.city === city));
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const pageSize = Math.max(1, Number(url.searchParams.get('page_size')) || 15);
    return { items: filtered.slice((page - 1) * pageSize, page * pageSize), total: filtered.length } as T;
  }

  if (method === 'GET' && pathname.startsWith('/cases/')) return findCase(parts[1]) as T;

  if (parts[0] === 'case-management' && parts[1] === 'cases' && parts[2]) {
    const record = findCase(parts[2]);
    if (!record) throw new Error(`Synthetic demo case ${parts[2]} was not found.`);
    const operation = parts[3];
    if (method === 'GET' && operation === 'detail') return { ...record } as T;
    if (method === 'GET' && operation === 'risk') {
      return {
        account_id: record.account_id,
        risk_score: record.risk_score,
        risk_category: record.risk_category,
        factors: getRiskFactors(record),
        source: 'Illustrative rule-based score from available synthetic recovery fields',
      } as T;
    }
    if (method === 'GET' && operation === 'strategy') {
      return {
        recommended_strategy: getRecommendedAction(record),
        reason: 'Illustrative recommendation based only on the synthetic recovery dataset fields.',
      } as T;
    }
    if (method === 'POST' && operation === 'reassess') {
      return { account_id: record.account_id, risk_score: record.risk_score, risk_category: record.risk_category } as T;
    }
    if (method === 'PATCH' && operation === 'status') {
      const body = parseBody(init);
      const allowedStatuses: RecoveryStatus[] = ['Resolved', 'Escalated', 'Partially Recovered', 'Overdue', 'Promise to Pay'];
      if (typeof body.recovery_status !== 'string' || !allowedStatuses.includes(body.recovery_status as RecoveryStatus)) {
        throw new Error('Choose a valid recovery status for this synthetic case.');
      }
      record.recovery_status = body.recovery_status as RecoveryStatus;
      return { ...record } as T;
    }
    if (method === 'PATCH' && operation === 'assignment') {
      const body = parseBody(init);
      if (typeof body.assigned_agent_id !== 'string' || !agentIds.includes(body.assigned_agent_id)) {
        throw new Error('Choose an agent ID present in the synthetic recovery dataset.');
      }
        const previousAgentId = record.assigned_agent_id;
        if (previousAgentId === body.assigned_agent_id) return { ...record } as T;
      record.assigned_agent_id = body.assigned_agent_id;
        const assignments = getLocalAssignments();
        assignments[record.account_id] = body.assigned_agent_id;
        window.localStorage.setItem(LOCAL_ASSIGNMENTS_KEY, JSON.stringify(assignments));
        const history = getLocalAssignmentHistory();
        history.unshift({
          log_id: `LOCAL-ASSIGNMENT-${Date.now()}-${history.length + 1}`,
          timestamp: new Date().toISOString(),
          user: 'Demo session',
          role: 'Demo User',
          action: 'Case assignment changed',
          entity: 'Recovery Case',
          entity_id: record.account_id,
          description: `${previousAgentId} → ${body.assigned_agent_id}${typeof body.reason === 'string' && body.reason.trim() ? `; ${body.reason.trim()}` : ''}. Local demo change; not written to a production database.`,
          status: 'Success',
        });
        window.localStorage.setItem(LOCAL_ASSIGNMENT_HISTORY_KEY, JSON.stringify(history));
      return { ...record } as T;
    }
  }

  if (parts[0] === 'operations' && parts[1] === 'agents' && parts[2]) {
    const agent = getAgents().find(item => item.agent_id === parts[2]);
    if (!agent) throw new Error(`Synthetic demo agent ${parts[2]} was not found.`);
    if (method === 'GET' && parts.length === 3) return agent as T;
    if (method === 'PATCH' && parts.length === 3) {
      const body = parseBody(init);
      const updates = getLocalAgentUpdates();
      const allowedKeys = ['name', 'email', 'phone', 'territory', 'status', 'availability', 'experience_years', 'performance_score'];
      const clean: Partial<Agent> = {};
      for (const key of allowedKeys) {
        if (typeof body[key] === 'string' || typeof body[key] === 'number') {
          clean[key as keyof Agent] = body[key] as never;
        }
      }
      if (!Object.keys(clean).length) throw new Error('Provide at least one valid agent profile field to update.');
      updates[agent.agent_id] = { ...updates[agent.agent_id], ...clean };
      window.localStorage.setItem(LOCAL_AGENTS_KEY, JSON.stringify(updates));
      return { ...agent, ...clean } as T;
    }
  }
  if (method === 'POST' && parts[0] === 'operations' && parts[1] === 'agents' && parts[3] === 'recommend') {
    const record = url.searchParams.get('account_id') ? findCase(url.searchParams.get('account_id') || '') : undefined;
    return {
      available: false,
      recommendation: record ? getRecommendedAction(record) : 'Agent performance and capacity data are not included in the recovery dataset.',
    } as T;
  }

  if (method === 'GET' && pathname === '/analytics/status-distribution') return getStatusDistribution() as T;
  if (method === 'GET' && pathname === '/analytics/risk-distribution') return getRiskDistribution() as T;
  if (method === 'GET' && pathname === '/analytics/dpd-distribution') return getDpdDistribution() as T;
  if (method === 'GET' && pathname === '/analytics/recovery-over-time') {
    const now = new Date();
    const totalLoan = demoCases.reduce((sum, record) => sum + record.loan_amount, 0);
    const groups = new Map<string, { name: string; date: string; recovered_amount: number; outstanding_amount: number; recovery_event_count: number; data_source: string; synthetic_demo: boolean; recovery_rate: number | null }>();
    demoCases.forEach(record => {
      const recovered = Math.max(0, Number(record.recovered_amount || 0));
      if (recovered <= 0) return;
      const outstanding = Math.max(0, Number(record.outstanding_amount || 0));
      const monthlyAmount = Math.max(1, Math.floor(recovered / 6));
      let remaining = recovered;
      let previousOutstanding = outstanding + recovered;
      for (let monthIndex = 5; monthIndex >= 0; monthIndex -= 1) {
        const date = new Date(now.getFullYear(), now.getMonth() - monthIndex, 28);
        const month = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        const amount = monthIndex === 0 ? remaining : Math.min(monthlyAmount, remaining);
        if (amount <= 0) break;
        const newOutstanding = Math.max(0, previousOutstanding - amount);
        const item = groups.get(month) || {
          name: month,
          date: `${month}-28`,
          recovered_amount: 0,
          outstanding_amount: 0,
          recovery_event_count: 0,
          data_source: 'SYNTHETIC_DEMO',
          synthetic_demo: true,
          recovery_rate: null,
        };
        item.recovered_amount += amount;
        item.outstanding_amount += newOutstanding;
        item.recovery_event_count += 1;
        groups.set(month, item);
        previousOutstanding = newOutstanding;
        remaining -= amount;
      }
    });
    const period = url.searchParams.get('period') || 'monthly';
    const dateFrom = url.searchParams.get('date_from') || '';
    const dateTo = url.searchParams.get('date_to') || '';
    const values = [...groups.values()].map(item => ({
      ...item,
      recovery_rate: totalLoan ? Number(((item.recovered_amount / totalLoan) * 100).toFixed(2)) : null,
    })).filter(item =>
      (!dateFrom || item.date >= dateFrom) &&
      (!dateTo || item.date <= dateTo),
    ).sort((a, b) => a.name.localeCompare(b.name));
    if (period === 'daily' || period === 'weekly') {
      const grouped = new Map<string, typeof values[number]>();
      for (const item of values) {
        const date = new Date(`${item.date}T00:00:00`);
        const key = period === 'daily'
          ? item.date
          : `${date.getFullYear()}-W${String(Math.ceil((((date.getTime() - new Date(date.getFullYear(), 0, 1).getTime()) / 86400000) + 1) / 7)).padStart(2, '0')}`;
        const existing = grouped.get(key) || { ...item, name: key, recovered_amount: 0, outstanding_amount: 0, recovery_event_count: 0 };
        existing.recovered_amount += item.recovered_amount;
        existing.outstanding_amount += item.outstanding_amount;
        existing.recovery_event_count += item.recovery_event_count;
        existing.recovery_rate = totalLoan ? Number(((existing.recovered_amount / totalLoan) * 100).toFixed(2)) : null;
        grouped.set(key, existing);
      }
      return [...grouped.values()].sort((a, b) => a.name.localeCompare(b.name)) as T;
    }
    return values as T;
  }
  if (method === 'GET' && pathname.startsWith('/analytics/territory/')) {
    const type = parts[2];
    if (type !== 'city' && type !== 'state' && type !== 'pincode') throw new Error('Unsupported synthetic territory grouping.');
    return getTerritory(type) as T;
  }
  if (method === 'GET' && pathname === '/analytics/executive-overview') return getKpis() as T;
  if (method === 'GET' && pathname === '/analytics/outstanding-distribution') {
    return getDpdDistribution() as T;
  }
  if (method === 'GET' && pathname === '/analytics/promise-performance') {
    return {
      source: 'Dataset summary fields only; no dated promise events are available.',
      previous_promises: demoCases.reduce((sum, record) => sum + record.previous_promises, 0),
      broken_promises: demoCases.reduce((sum, record) => sum + record.broken_promises, 0),
      promise_to_pay_cases: demoCases.filter(record => record.recovery_status === 'Promise to Pay').length,
    } as T;
  }
  if (method === 'GET' && pathname === '/analytics/payment-status') {
    return { source: 'No payment transaction records exist in the recovery dataset.', transactions: [] } as T;
  }
  if (method === 'GET' && pathname === '/analytics/campaign-performance') {
    return { source: 'No campaign delivery records exist in the recovery dataset.', campaigns: [] } as T;
  }
  if (method === 'GET' && pathname === '/analytics/sentiment/generic') {
    return {
      borrower_sentiment_available: false,
      source: 'Generic public sentiment dataset; not borrower feedback.',
    } as T;
  }
  if (method === 'GET' && pathname === '/ai/models/status') {
    return { available: false, message: 'No trained model is connected in the frontend demo workspace.' } as T;
  }

  if (method === 'GET' && pathname === '/operations/audit/logs') {
    const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
    const pageSize = Math.max(1, Number(url.searchParams.get('page_size')) || 100);
    const role = url.searchParams.get('actor_role') || '';
    const action = url.searchParams.get('action') || '';
    const entity = url.searchParams.get('entity') || '';
    const entityId = url.searchParams.get('entity_id') || '';
    const search = (url.searchParams.get('search') || '').toLowerCase();
    const dateFrom = url.searchParams.get('date_from') || '';
    const dateTo = url.searchParams.get('date_to') || '';
    const history = getLocalAssignmentHistory().filter(item =>
      (!role || item.role === role) &&
      (!action || item.action.toLowerCase().includes(action.toLowerCase())) &&
      (!entity || item.entity.toLowerCase().includes(entity.toLowerCase())) &&
      (!entityId || item.entity_id.toLowerCase().includes(entityId.toLowerCase())) &&
      (!search || `${item.user} ${item.role} ${item.action} ${item.entity} ${item.entity_id} ${item.description}`.toLowerCase().includes(search)) &&
      (!dateFrom || item.timestamp.slice(0, 10) >= dateFrom) &&
      (!dateTo || item.timestamp.slice(0, 10) <= dateTo),
    );
    return { items: history.slice((page - 1) * pageSize, page * pageSize), total: history.length } as T;
  }
  if (method === 'GET' && (pathname === '/operations/payments/transactions' || pathname === '/operations/payments/requests')) return [] as T;
  if (method === 'GET' && pathname === '/operations/borrower-notes') {
    const accountId = url.searchParams.get('account_id');
    const borrowerId = url.searchParams.get('borrower_id');
    const language = url.searchParams.get('language');
    const reason = url.searchParams.get('reason');
    const priority = url.searchParams.get('priority');
    const status = url.searchParams.get('status');
    const search = (url.searchParams.get('search') || '').toLowerCase();
    const dateFrom = url.searchParams.get('date_from');
    const dateTo = url.searchParams.get('date_to');
    const items = getLocalBorrowerNotes().filter(note =>
      (!accountId || note.account_id === accountId) &&
      (!borrowerId || note.borrower_id === borrowerId) &&
      (!language || note.language === language) &&
      (!reason || note.non_payment_reason?.toLowerCase().includes(reason.toLowerCase())) &&
      (!priority || note.priority === priority) &&
      (!status || note.status === status) &&
      (!search || `${note.original_statement} ${note.translated_statement || ''} ${note.remarks || ''} ${note.account_id} ${note.borrower_id}`.toLowerCase().includes(search)) &&
      (!dateFrom || (note.created_at || '').slice(0, 10) >= dateFrom) &&
      (!dateTo || (note.created_at || '').slice(0, 10) <= dateTo),
    );
    return { items: [...items], total: items.length } as T;
  }
  if (method === 'POST' && pathname === '/operations/borrower-notes') {
    const body = parseBody(init);
    const record = typeof body.account_id === 'string' ? findCase(body.account_id) : undefined;
    if (!record || body.borrower_id !== record.borrower_id ||
      typeof body.original_statement !== 'string' || !body.original_statement.trim() ||
      typeof body.language !== 'string' || typeof body.category !== 'string') {
      throw new Error('Notes in Demo Mode must use a synthetic account and its matching dataset borrower ID.');
    }
    const localNotes = getLocalBorrowerNotes();
    const note: LocalBorrowerNote = {
      note_id: `LOCAL-NOTE-${Date.now()}-${localNotes.length + 1}`,
      account_id: record.account_id,
      borrower_id: record.borrower_id,
      agent_id: 'Demo Administrator',
      language: body.language,
      original_statement: body.original_statement.trim(),
      translated_statement: typeof body.translated_statement === 'string' ? body.translated_statement : '',
      non_payment_reason: typeof body.non_payment_reason === 'string' ? body.non_payment_reason : body.category,
      category: typeof body.category === 'string' ? body.category : 'Other',
      promised_payment_date: typeof body.promised_payment_date === 'string' ? body.promised_payment_date : null,
      follow_up_reminder_at: typeof body.follow_up_reminder_at === 'string' ? body.follow_up_reminder_at : null,
      follow_up_date: typeof body.follow_up_date === 'string' ? body.follow_up_date : null,
      priority: typeof body.priority === 'string' && ['Low', 'Medium', 'High', 'Critical'].includes(body.priority)
        ? body.priority as 'Low' | 'Medium' | 'High' | 'Critical'
        : 'Medium',
      status: 'Open',
      remarks: typeof body.remarks === 'string' ? body.remarks : '',
      updated_at: new Date().toISOString(),
      recording: body.recording && typeof body.recording === 'object'
        && typeof (body.recording as Record<string, unknown>).recording_id === 'string'
        && typeof (body.recording as Record<string, unknown>).duration_seconds === 'number'
        && typeof (body.recording as Record<string, unknown>).mime_type === 'string'
        ? {
            recording_id: (body.recording as Record<string, unknown>).recording_id as string,
            duration_seconds: (body.recording as Record<string, unknown>).duration_seconds as number,
            mime_type: (body.recording as Record<string, unknown>).mime_type as string,
            persisted: false as const,
          }
        : undefined,
      history: [{ revision: 1, action: 'Created', timestamp: new Date().toISOString(), actor_id: 'Demo Administrator' }],
      created_at: new Date().toISOString(),
      transcription_method: body.recording ? 'Simulated Voice' as const : 'Manual' as const,
    };
    localNotes.unshift(note);
    saveLocalBorrowerNotes(localNotes.filter(item => !item.note_id.startsWith('NOTE-')));
    return note as T;
  }
  const noteUpdateMatch = pathname.match(/^\/operations\/borrower-notes\/([^/]+)$/);
  if (method === 'PATCH' && noteUpdateMatch) {
    const noteId = decodeURIComponent(noteUpdateMatch[1]);
    const notes = getLocalBorrowerNotes();
    const note = notes.find(item => item.note_id === noteId);
    if (!note) throw new Error('Borrower note not found.');
    const body = parseBody(init);
    const allowed = ['language', 'category', 'non_payment_reason', 'original_statement', 'translated_statement', 'promised_payment_date', 'follow_up_reminder_at', 'follow_up_date', 'priority', 'status', 'remarks'] as const;
    for (const key of allowed) {
      if (key in body) (note as unknown as Record<string, unknown>)[key] = body[key];
    }
    note.updated_at = new Date().toISOString();
    note.history = [...(note.history || []), { revision: (note.history?.length || 0) + 1, action: 'Updated', timestamp: note.updated_at, actor_id: 'Demo Administrator' }];
    saveLocalBorrowerNotes(notes);
    addLocalAuditEvent('Borrower Note Updated', 'borrower_notes', noteId, 'Updated a synthetic borrower note.');
    return note as T;
  }
  const noteStatusMatch = pathname.match(/^\/operations\/borrower-notes\/([^/]+)\/(archive|restore)$/);
  if (method === 'POST' && noteStatusMatch) {
    const noteId = decodeURIComponent(noteStatusMatch[1]);
    const action = noteStatusMatch[2];
    const notes = getLocalBorrowerNotes();
    const note = notes.find(item => item.note_id === noteId);
    if (!note) throw new Error('Borrower note not found.');
    note.status = action === 'archive' ? 'Archived' : 'Open';
    note.updated_at = new Date().toISOString();
    note.history = [...(note.history || []), { revision: (note.history?.length || 0) + 1, action: action === 'archive' ? 'Archived' : 'Restored', timestamp: note.updated_at, actor_id: 'Demo Administrator' }];
    saveLocalBorrowerNotes(notes);
    addLocalAuditEvent(action === 'archive' ? 'Borrower Note Archived' : 'Borrower Note Restored', 'borrower_notes', noteId, action === 'archive' ? 'Archived a synthetic note.' : 'Restored a synthetic note.');
    return note as T;
  }
  if (method === 'DELETE' && noteUpdateMatch) {
    const noteId = decodeURIComponent(noteUpdateMatch[1]);
    const notes = getLocalBorrowerNotes();
    const note = notes.find(item => item.note_id === noteId);
    if (!note) throw new Error('Borrower note not found.');
    if (note.status !== 'Archived') throw new Error('Archive a note before permanent deletion.');
    saveLocalBorrowerNotes(notes.filter(item => item.note_id !== noteId));
    addLocalAuditEvent('Borrower Note Deleted', 'borrower_notes', noteId, 'Deleted an archived synthetic note.');
    return { deleted: true } as T;
  }
  if (method === 'GET' && pathname === '/operations/campaigns') {
    const status = url.searchParams.get('status_value');
    return getLocalCampaigns().filter(campaign => !status || campaign.status === status) as T;
  }
  if (method === 'GET' && pathname === '/operations/campaigns/templates') {
    const channel = url.searchParams.get('channel');
    return getLocalCampaignTemplates().filter(template => !channel || template.channel === channel) as T;
  }
  if (method === 'POST' && pathname === '/operations/campaigns/templates') {
    const body = parseBody(init);
    if (typeof body.name !== 'string' || !body.name.trim() ||
      typeof body.channel !== 'string' || !['SMS', 'WhatsApp', 'Email'].includes(body.channel) ||
      typeof body.body !== 'string' || !body.body.trim()) {
      throw new Error('Campaign templates need a name, supported channel, and message body.');
    }
    const templates = getLocalCampaignTemplates();
    const template: DemoCampaignTemplate = {
      template_id: `LOCAL-TEMPLATE-${Date.now()}`,
      name: body.name.trim(),
      channel: body.channel,
      body: body.body,
      is_simulated: true,
    };
    window.localStorage.setItem(LOCAL_CAMPAIGN_TEMPLATES_KEY, JSON.stringify([template, ...templates]));
    return template as T;
  }
  if (method === 'GET' && /^\/operations\/campaigns\/[^/]+\/messages$/.test(pathname)) {
    const campaignId = pathname.split('/')[3];
    return getLocalCampaignMessages().filter(message => message.campaign_id === campaignId) as T;
  }
  if (method === 'GET' && pathname === '/operations/promises') {
    return getLocalPromises(url.searchParams.get('account_id') || undefined) as T;
  }
  if (method === 'GET' && pathname === '/operations/borrower-follow-ups') {
    const items = getLocalFollowUps(
      url.searchParams.get('account_id') || undefined,
      url.searchParams.get('borrower_id') || undefined,
      url.searchParams.get('status') || undefined,
    );
    return { items, total: items.length } as T;
  }
  if (method === 'POST' && pathname === '/operations/borrower-follow-ups') {
    const body = parseBody(init);
    const record = typeof body.account_id === 'string' ? findCase(body.account_id) : undefined;
    const followUpDate = typeof body.follow_up_date === 'string' ? body.follow_up_date : '';
    const followUpPriority = typeof body.priority === 'string' &&
      ['Low', 'Medium', 'High', 'Critical'].includes(body.priority)
      ? body.priority as 'Low' | 'Medium' | 'High' | 'Critical'
      : undefined;
    if (!record || body.borrower_id !== record.borrower_id || !followUpDate ||
      typeof body.follow_up_type !== 'string' || !followUpPriority) {
      throw new Error('Demo follow-ups require a matching synthetic account and borrower.');
    }
    const now = new Date().toISOString();
    const followUp: DemoFollowUp = {
      follow_up_id: `LOCAL-FOLLOW-${Date.now()}`,
      account_id: record.account_id,
      borrower_id: record.borrower_id,
      note_id: typeof body.note_id === 'string' ? body.note_id : undefined,
      follow_up_date: followUpDate,
      follow_up_type: body.follow_up_type,
      assigned_agent_id: typeof body.assigned_agent_id === 'string' ? body.assigned_agent_id : record.assigned_agent_id,
      priority: followUpPriority,
      remarks: typeof body.remarks === 'string' ? body.remarks : '',
      status: 'Pending',
      created_at: now,
      updated_at: now,
      record_type: 'SYNTHETIC_DEMO',
    };
    saveLocalFollowUps([followUp, ...getLocalFollowUps()]);
    addLocalAuditEvent('Follow-up Created', 'borrower_follow_ups', followUp.follow_up_id, 'Created a synthetic local follow-up.');
    return followUp as T;
  }
  const followUpStatusMatch = pathname.match(/^\/operations\/borrower-follow-ups\/([^/]+)$/);
  if (method === 'PATCH' && followUpStatusMatch) {
    const followUpId = decodeURIComponent(followUpStatusMatch[1]);
    const body = parseBody(init);
    const followUps = getLocalFollowUps();
    const followUp = followUps.find(item => item.follow_up_id === followUpId);
    if (!followUp) throw new Error('Follow-up not found.');
    if (typeof body.status !== 'string' ||
      !['Pending', 'Completed', 'Overdue', 'Cancelled'].includes(body.status)) throw new Error('Invalid follow-up status.');
    const previous = followUp.status;
    followUp.status = body.status as 'Pending' | 'Completed' | 'Overdue' | 'Cancelled';
    followUp.updated_at = new Date().toISOString();
    saveLocalFollowUps(followUps);
    addLocalAuditEvent(body.status === 'Completed' ? 'Follow-up Completed' : 'Follow-up Status Changed', 'borrower_follow_ups', followUpId, `${previous} -> ${body.status}.`);
    return followUp as T;
  }
  if (method === 'GET' && /^\/operations\/borrowers\/[^/]+\/timeline$/.test(pathname)) {
    const borrowerId = decodeURIComponent(pathname.split('/')[3]);
    const accountId = url.searchParams.get('account_id') || undefined;
    const timeline: Array<{ event_id: string; timestamp: string; agent: string; type: string; description: string }> = [];
    getLocalBorrowerNotes(accountId).filter(note => note.borrower_id === borrowerId).forEach(note => timeline.push({
      event_id: note.note_id,
      timestamp: note.created_at,
      agent: note.agent_id || 'N/A',
      type: 'Note Created',
      description: note.original_statement,
    }));
    getLocalFollowUps(accountId, borrowerId).forEach(followUp => timeline.push({
      event_id: followUp.follow_up_id,
      timestamp: followUp.created_at,
      agent: followUp.assigned_agent_id || 'N/A',
      type: 'Follow-up',
      description: `${followUp.follow_up_type}: ${followUp.status}`,
    }));
    getLocalPromises(accountId).filter(promise => promise.borrower_id === borrowerId).forEach(promise => timeline.push({
      event_id: promise.promise_id,
      timestamp: promise.created_at,
      agent: promise.agent_id,
      type: 'Promise-to-Pay',
      description: `${promise.status}: INR ${promise.promised_amount}`,
    }));
    timeline.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    return { borrower_id: borrowerId, account_id: accountId, events: timeline, source: 'Synthetic demo notes, follow-ups and promises only' } as T;
  }
  if (method === 'POST' && pathname === '/operations/promises') {
    const body = parseBody(init);
    const record = typeof body.account_id === 'string' ? findCase(body.account_id) : undefined;
    const promisedDate = typeof body.promised_date === 'string' ? body.promised_date : '';
    const dateParts = promisedDate.split('-').map(Number);
    const parsedDate = dateParts.length === 3
      ? new Date(dateParts[0], dateParts[1] - 1, dateParts[2])
      : new Date(Number.NaN);
    const validDate = /^\d{4}-\d{2}-\d{2}$/.test(promisedDate) &&
      parsedDate.getFullYear() === dateParts[0] &&
      parsedDate.getMonth() === dateParts[1] - 1 &&
      parsedDate.getDate() === dateParts[2];
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    if (!record || body.borrower_id !== record.borrower_id ||
      typeof body.promised_amount !== 'number' || !Number.isFinite(body.promised_amount) ||
      body.promised_amount <= 0 || !validDate || promisedDate < todayKey) {
      throw new Error('Demo promises require a valid synthetic case, positive amount, and a user-selected date that is today or later.');
    }

    const existing = getLocalPromises();
    const promise: PromiseToPay = {
      promise_id: `LOCAL-PROMISE-${Date.now()}-${existing.length + 1}`,
      account_id: record.account_id,
      borrower_id: record.borrower_id,
      promised_amount: body.promised_amount,
      promised_date: promisedDate,
      status: 'Pending',
      agent_id: record.assigned_agent_id,
      notes: typeof body.notes === 'string' ? body.notes : '',
      created_at: new Date().toISOString(),
      record_type: 'SYNTHETIC_DEMO',
    };
    saveLocalPromises([promise, ...existing]);
    return promise as T;
  }
  if (method === 'GET' && (pathname === '/operations/field/tasks' || pathname === '/operations/field/visits')) {
    return { items: [], total: 0, source: 'No task or visit events are present in the recovery dataset.' } as T;
  }
  if (method === 'GET' && pathname === '/operations/admin/settings') {
    return { items: [...localSettings].map(([key, value]) => ({ key, value })) } as T;
  }
  if (method === 'PATCH' && pathname === '/operations/admin/settings') {
    const body = parseBody(init);
    if (typeof body.key !== 'string' || !localSettings.has(body.key)) throw new Error('Unsupported local demo setting.');
    localSettings.set(body.key, body.value);
    return { key: body.key, value: body.value } as T;
  }
  if (method === 'POST' && pathname === '/operations/campaigns') {
    const body = parseBody(init);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const channel = body.channel === 'SMS' ? 'SMS' :
      body.channel === 'WhatsApp' ? 'WhatsApp' :
      body.channel === 'Email' ? 'Email' : undefined;
    const templateId = typeof body.template_id === 'string' ? body.template_id.trim() : '';
    const templateBody = typeof body.template_body === 'string' ? body.template_body : '';
    const scheduledAtValue = typeof body.scheduled_at === 'string' ? body.scheduled_at : '';
    const scheduledAt = Date.parse(scheduledAtValue);
    const targetList: unknown[] = Array.isArray(body.target_account_ids) ? body.target_account_ids : [];
    const targetAccountIds = targetList.filter((id): id is string => typeof id === 'string');
    if (!name || !channel || !templateId || !templateBody.trim() ||
      !Number.isFinite(scheduledAt) || scheduledAt <= Date.now() ||
      targetAccountIds.length === 0 || targetAccountIds.length !== targetList.length ||
      targetAccountIds.some(id => findCase(id)?.preferred_contact_channel !== channel)) {
      throw new Error('Demo campaigns require a name, message template, future schedule, and selected synthetic accounts matching the chosen channel.');
    }
    const currentCampaigns = getLocalCampaigns();
    const campaign: DemoCampaign = {
      campaign_id: `LOCAL-${Date.now()}`,
      name,
      channel,
      status: 'Scheduled',
      template_id: templateId,
      template_body: templateBody,
      description: typeof body.description === 'string' ? body.description : '',
      target_account_ids: targetAccountIds,
      eligible_account_ids: [],
      scheduled_at: scheduledAtValue,
      is_simulated: true as const,
      record_type: 'SYNTHETIC_DEMO',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };
    saveLocalCampaigns([campaign, ...currentCampaigns]);
    addLocalAuditEvent('Campaign Created', 'digital_campaigns', campaign.campaign_id, 'Saved a synthetic campaign schedule. No message was sent.');
    return campaign as T;
  }
  const campaignUpdateMatch = pathname.match(/^\/operations\/campaigns\/([^/]+)$/);
  if (method === 'PATCH' && campaignUpdateMatch) {
    const campaignId = decodeURIComponent(campaignUpdateMatch[1]);
    const body = parseBody(init);
    const campaigns = getLocalCampaigns();
    const campaign = campaigns.find(item => item.campaign_id === campaignId);
    if (!campaign) throw new Error('Campaign not found.');
    if (!['Draft', 'Scheduled'].includes(campaign.status)) throw new Error('Only draft or scheduled campaigns can be edited.');
    if ('name' in body && (typeof body.name !== 'string' || !body.name.trim())) throw new Error('Campaign name cannot be blank.');
    if ('scheduled_at' in body && (typeof body.scheduled_at !== 'string' ||
      !Number.isFinite(Date.parse(body.scheduled_at)) || Date.parse(body.scheduled_at) <= Date.now())) {
      throw new Error('Campaign schedule must be a valid future date and time.');
    }
    if ('description' in body && typeof body.description !== 'string') throw new Error('Campaign description must be text.');
    if (typeof body.name === 'string') campaign.name = body.name.trim();
    if (typeof body.description === 'string') campaign.description = body.description;
    if (typeof body.scheduled_at === 'string') campaign.scheduled_at = body.scheduled_at;
    campaign.updated_at = new Date().toISOString();
    saveLocalCampaigns(campaigns);
    addLocalAuditEvent('Campaign Updated', 'digital_campaigns', campaign.campaign_id, 'Updated the synthetic campaign schedule.');
    return campaign as T;
  }
  const campaignStatusMatch = pathname.match(/^\/operations\/campaigns\/([^/]+)\/status$/);
  if (method === 'PATCH' && campaignStatusMatch) {
    const campaignId = decodeURIComponent(campaignStatusMatch[1]);
    const body = parseBody(init);
    const campaigns = getLocalCampaigns();
    const campaign = campaigns.find(item => item.campaign_id === campaignId);
    if (!campaign) throw new Error('Campaign not found.');
    const allowedTransitions: Record<string, string[]> = {
      Draft: ['Scheduled', 'Cancelled'],
      Scheduled: ['Paused', 'Cancelled'],
      Active: ['Paused', 'Cancelled'],
      Paused: ['Scheduled', 'Cancelled'],
    };
    if (typeof body.status !== 'string' || !allowedTransitions[campaign.status]?.includes(body.status)) {
      throw new Error(`Campaign status cannot transition from ${campaign.status} to ${String(body.status)}.`);
    }
    const previousStatus = campaign.status;
    campaign.status = previousStatus === 'Paused' && body.status === 'Scheduled'
      ? campaign.paused_from_status || 'Scheduled'
      : body.status;
    if (body.status === 'Paused') campaign.paused_from_status = previousStatus;
    else if (previousStatus === 'Paused') delete campaign.paused_from_status;
    campaign.updated_at = new Date().toISOString();
    saveLocalCampaigns(campaigns);
    addLocalAuditEvent('Campaign Status Changed', 'digital_campaigns', campaign.campaign_id, `${previousStatus} -> ${campaign.status}.`);
    return campaign as T;
  }

  if (method === 'GET' && pathname.startsWith('/imports/preview/')) {
    return { available: false, message: 'Dataset import is disabled in Demo Mode.' } as T;
  }

  return rejectDemoWrite();
}

export function createDemoReport(reportType: string): Blob {
  let header: string;
  let rows: unknown[][];
  if (reportType === 'recovery') {
    header = 'account_id,borrower_id,loan_amount,outstanding_amount,emi_amount,missed_emi_count,days_past_due,last_payment_date,repayment_history,previous_promises,broken_promises,city,state,pincode,recovery_status,recovered_amount,assigned_agent_id,preferred_contact_channel,record_type,risk_score,risk_category';
    rows = demoCases.map(record => [
      record.account_id, record.borrower_id, record.loan_amount, record.outstanding_amount,
      record.emi_amount, record.missed_emi_count, record.days_past_due, record.last_payment_date,
      record.repayment_history, record.previous_promises, record.broken_promises, record.city,
      record.state, record.pincode, record.recovery_status, record.recovered_amount,
      record.assigned_agent_id, record.preferred_contact_channel, record.record_type,
      record.risk_score, record.risk_category,
    ]);
  } else if (reportType === 'risk') {
    header = 'account_id,days_past_due,missed_emi_count,broken_promises,risk_score,risk_category';
    rows = demoCases.map(record => [
      record.account_id, record.days_past_due, record.missed_emi_count,
      record.broken_promises, record.risk_score, record.risk_category,
    ]);
  } else if (reportType === 'territory') {
    header = 'account_id,city,state,pincode,outstanding_amount,recovered_amount';
    rows = demoCases.map(record => [
      record.account_id, record.city, record.state, record.pincode,
      record.outstanding_amount, record.recovered_amount,
    ]);
  } else if (reportType === 'promise') {
    header = 'account_id,previous_promises,broken_promises,recovery_status';
    rows = demoCases
      .filter(record => record.previous_promises > 0 || record.broken_promises > 0 || record.recovery_status === 'Promise to Pay')
      .map(record => [record.account_id, record.previous_promises, record.broken_promises, record.recovery_status]);
  } else if (reportType === 'agent') {
    header = 'assigned_agent_id,assigned_cases,outstanding_amount,recovered_amount,resolved_cases';
    rows = getAgents().map(agent => {
      const assigned = demoCases.filter(record => record.assigned_agent_id === agent.agent_id);
      return [
        agent.agent_id,
        assigned.length,
        assigned.reduce((sum, record) => sum + record.outstanding_amount, 0),
        assigned.reduce((sum, record) => sum + record.recovered_amount, 0),
        assigned.filter(record => record.recovery_status === 'Resolved').length,
      ];
    });
  } else if (reportType === 'dpd') {
    header = 'dpd_bucket,case_count,total_outstanding,average_outstanding';
    rows = getDpdDistribution().map(bucket => [
      bucket.name,
      bucket.count,
      bucket.outstanding_amount,
      bucket.count ? bucket.outstanding_amount / bucket.count : 0,
    ]);
  } else if (reportType === 'channel') {
    header = 'preferred_contact_channel,case_count,total_outstanding,recovered_amount';
    const channels = [...new Set(demoCases.map(record => record.preferred_contact_channel))];
    rows = channels.map(channel => {
      const channelCases = demoCases.filter(record => record.preferred_contact_channel === channel);
      return [
        channel,
        channelCases.length,
        channelCases.reduce((sum, record) => sum + record.outstanding_amount, 0),
        channelCases.reduce((sum, record) => sum + record.recovered_amount, 0),
      ];
    });
  } else if (reportType === 'payment') {
    header = 'transaction_reference,account_id,amount,status,verified,is_simulated';
    rows = [];
  } else if (reportType === 'campaign') {
    header = 'campaign_id,name,channel,status,eligible_account_count';
    rows = getLocalCampaigns().map(campaign => [
      campaign.campaign_id,
      campaign.name,
      campaign.channel,
      campaign.status,
      campaign.eligible_account_ids.length,
    ]);
  } else {
    throw new Error(`The ${reportType} report is unavailable because its source records are not included in the demo dataset.`);
  }
  const csvRows = rows.map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','));
  return new Blob([[header, ...csvRows].join('\r\n')], { type: 'text/csv;charset=utf-8' });
}
