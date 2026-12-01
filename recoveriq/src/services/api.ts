import type {
  RecoveryCase,
  Agent,
  AuditLog,
  Payment,
  BorrowerNote,
  Campaign,
  KPIData,
  PromiseToPay,
} from '../types';
import { isDemoAuthEnabled, isDemoMode, startDemoMode } from './demoMode';
import { createDemoReport, demoApiRequest } from './demoApi';

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/$/, '') || '';

export function isApiConfigured(): boolean {
  return Boolean(API_BASE);
}

async function request<T>(path: string, init: RequestInit = {}, timeoutMs = 15000): Promise<T> {
  if (isDemoMode() && isDemoAuthEnabled()) return demoApiRequest<T>(path, init);
  if (!API_BASE) {
    if (isDemoAuthEnabled()) {
      startDemoMode();
      return demoApiRequest<T>(path, init);
    }
    throw new ApiError('API service is not configured.', 0);
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), timeoutMs);
  const headers = new Headers(init.headers);
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers,
      credentials: 'include',
      signal: controller.signal,
    });
    if (!response.ok) {
      const body = await response.json().catch(() => ({} as { detail?: string }));
      if ((!init.method || init.method.toUpperCase() === 'GET') &&
        isDemoAuthEnabled() &&
        [401, 403, 404, 500, 502, 503, 504].includes(response.status)) {
        startDemoMode();
        return demoApiRequest<T>(path, init);
      }
      throw new ApiError(
        typeof body.detail === 'string' ? body.detail : `Request failed (${response.status})`,
        response.status,
      );
    }
    if (response.status === 204) return undefined as T;
    return await response.json() as T;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (init.method && init.method.toUpperCase() !== 'GET') {
      throw new ApiError('Unable to confirm whether the backend completed this action. Please check before retrying.', 0);
    }
    if (isDemoAuthEnabled()) {
      startDemoMode();
      return demoApiRequest<T>(path, init);
    }
    throw new ApiError(
      error instanceof Error ? error.message : 'Unable to reach the configured API.',
      0,
    );
  } finally {
    window.clearTimeout(timeout);
  }
}

export const api = {
  getCases: (params?: Record<string, string | number | undefined>): Promise<RecoveryCase[]> => {
    const search = new URLSearchParams();
    Object.entries(params || {}).forEach(([key, value]) => {
      if (value !== undefined && value !== '') search.set(key, String(value));
    });
    const suffix = search.toString() ? `?${search}` : '';
    return request<RecoveryCase[]>(`/cases${suffix}`);
  },

  getCaseById: (id: string): Promise<RecoveryCase | undefined> =>
    request<RecoveryCase>(`/cases/${encodeURIComponent(id)}`).catch(error => {
      if (error instanceof ApiError && error.status === 404) return undefined;
      throw error;
    }),

  getAgents: (): Promise<Agent[]> => request<Agent[]>('/agents'),
  getAgentById: (id: string): Promise<Agent | undefined> =>
    request<Agent>(`/operations/agents/${encodeURIComponent(id)}`).catch(error => {
      if (error instanceof ApiError && error.status === 404) return undefined;
      throw error;
    }),
  updateAgent: (id: string, updates: Partial<Pick<Agent, 'name' | 'email' | 'phone' | 'territory' | 'status' | 'availability' | 'experience_years' | 'performance_score'>>): Promise<Agent> =>
    request<Agent>(`/operations/agents/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),

  getKPIData: (): Promise<KPIData> => request<KPIData>('/kpi'),

  getAuditLogs: (params?: Record<string, string | number | undefined>): Promise<{ items: AuditLog[]; total: number }> =>
    request<{ items: AuditLog[]; total: number }>(`/operations/audit/logs${queryString(params)}`),

  getPayments: (accountId?: string): Promise<Payment[]> =>
    request<Payment[]>(`/operations/payments/transactions${accountId ? `?account_id=${encodeURIComponent(accountId)}` : ''}`),

  getPaymentRequests: (accountId?: string): Promise<unknown[]> =>
    request<unknown[]>(`/operations/payments/requests${accountId ? `?account_id=${encodeURIComponent(accountId)}` : ''}`),

  createPaymentRequest: (payload: {
    account_id: string;
    borrower_id: string;
    amount: number;
    currency?: string;
    idempotency_key: string;
  }): Promise<unknown> =>
    request<unknown>('/operations/payments/requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createRazorpayOrder: (payload: {
    account_id: string;
    payment_option: 'emi' | 'full_outstanding' | 'custom';
    custom_amount?: number;
    currency?: 'INR';
    idempotency_key: string;
  }): Promise<{
    key_id: string;
    order_id: string;
    amount: number;
    amount_paise: number;
    currency: string;
    payment_request_id: string;
    account_id: string;
    borrower_id: string;
    status: string;
    idempotent_replay?: boolean;
  }> =>
    request('/operations/payments/razorpay/order', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyRazorpayPayment: (payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
  }): Promise<{
    status: string;
    verified: boolean;
    already_verified?: boolean;
    transaction: Record<string, unknown>;
    receipt?: {
      brand: string;
      receipt_number: string;
      account_id: string;
      borrower_id: string;
      amount: number;
      currency: string;
      payment_date: string | null;
      razorpay_payment_id: string;
      razorpay_order_id: string;
      transaction_id: string;
      status: string;
      verified: boolean;
      provider?: string;
      is_simulated?: boolean;
    };
  }> =>
    request('/operations/payments/razorpay/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDemoPaymentConfig: (): Promise<{ demo_payments_enabled: boolean }> =>
    request('/operations/payments/demo/config'),

  processDemoPayment: (payload: {
    account_id: string;
    payment_option: 'emi' | 'full_outstanding' | 'custom';
    custom_amount?: number;
    currency?: 'INR';
    idempotency_key: string;
    outcome: 'Successful' | 'Failed' | 'Cancelled';
    reason?: string;
  }): Promise<{
    status: string;
    verified: boolean;
    already_verified?: boolean;
    idempotent_replay?: boolean;
    provider?: string;
    is_simulated?: boolean;
    transaction: Record<string, unknown>;
    receipt?: {
      brand: string;
      receipt_number: string;
      account_id: string;
      borrower_id: string;
      amount: number;
      currency: string;
      payment_date: string | null;
      razorpay_payment_id: string;
      razorpay_order_id: string;
      transaction_id: string;
      status: string;
      verified: boolean;
      provider?: string;
      is_simulated?: boolean;
    } | null;
  }> =>
    request('/operations/payments/demo', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  createRazorpayPaymentLink: (payload: {
    account_id: string;
    payment_option: 'emi' | 'full_outstanding' | 'custom';
    custom_amount?: number;
    currency?: 'INR';
    idempotency_key: string;
    customer_name?: string;
    customer_email?: string;
    customer_contact?: string;
  }): Promise<{
    payment_link_id: string;
    short_url: string | null;
    amount: number;
    amount_paise: number;
    currency: string;
    payment_request_id: string;
    account_id: string;
    borrower_id: string;
    status: string;
    idempotent_replay?: boolean;
  }> =>
    request('/operations/payments/razorpay/payment-link', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPaymentReceipt: (reference: string): Promise<{
    brand: string;
    receipt_number: string;
    account_id: string;
    borrower_id: string;
    amount: number;
    currency: string;
    payment_date: string | null;
    razorpay_payment_id: string;
    razorpay_order_id: string;
    transaction_id: string;
    status: string;
    verified: boolean;
    provider?: string;
    is_simulated?: boolean;
  }> =>
    request(`/operations/payments/receipt/${encodeURIComponent(reference)}`),

  reportRazorpayFailure: (payload: {
    razorpay_order_id: string;
    status: 'Failed' | 'Cancelled';
    reason?: string;
    razorpay_payment_id?: string;
  }): Promise<Record<string, unknown>> =>
    request('/operations/payments/razorpay/failure', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getBorrowerNotes: (params?: Record<string, string | number | undefined>): Promise<{ items: BorrowerNote[]; total: number }> =>
    request<{ items: BorrowerNote[]; total: number }>(`/operations/borrower-notes${queryString(params)}`),

  createBorrowerNote: (payload: {
    borrower_id: string;
    account_id: string;
    language: string;
    category?: string;
    original_statement: string;
    translated_statement?: string;
    non_payment_reason?: string;
    promised_payment_date?: string;
    follow_up_reminder_at?: string;
    follow_up_date?: string;
    priority?: 'Low' | 'Medium' | 'High' | 'Critical';
    status?: 'Open' | 'In Progress' | 'Resolved';
    remarks?: string;
    recording?: { recording_id: string; duration_seconds: number; mime_type: string; persisted: false };
  }): Promise<BorrowerNote> =>
    request<BorrowerNote>('/operations/borrower-notes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBorrowerNote: (noteId: string, payload: Partial<{
    language: 'English' | 'Hindi' | 'Marathi';
    category: string;
    non_payment_reason: string;
    original_statement: string;
    translated_statement: string;
    promised_payment_date: string;
    follow_up_reminder_at: string;
    follow_up_date: string;
    priority: 'Low' | 'Medium' | 'High' | 'Critical';
    status: 'Open' | 'In Progress' | 'Resolved' | 'Archived';
    remarks: string;
  }>): Promise<BorrowerNote> =>
    request<BorrowerNote>(`/operations/borrower-notes/${encodeURIComponent(noteId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  archiveBorrowerNote: (noteId: string): Promise<BorrowerNote> =>
    request<BorrowerNote>(`/operations/borrower-notes/${encodeURIComponent(noteId)}/archive`, { method: 'POST' }),
  restoreBorrowerNote: (noteId: string): Promise<BorrowerNote> =>
    request<BorrowerNote>(`/operations/borrower-notes/${encodeURIComponent(noteId)}/restore`, { method: 'POST' }),
  deleteBorrowerNote: (noteId: string): Promise<{ deleted: boolean }> =>
    request<{ deleted: boolean }>(`/operations/borrower-notes/${encodeURIComponent(noteId)}`, { method: 'DELETE' }),
  getBorrowerTimeline: (borrowerId: string, accountId?: string): Promise<unknown> =>
    request<unknown>(`/operations/borrowers/${encodeURIComponent(borrowerId)}/timeline${accountId ? `?account_id=${encodeURIComponent(accountId)}` : ''}`),
  getBorrowerFollowUps: (params?: Record<string, string | number | undefined>): Promise<{ items: unknown[]; total: number }> =>
    request<{ items: unknown[]; total: number }>(`/operations/borrower-follow-ups${queryString(params)}`),
  createBorrowerFollowUp: (payload: {
    account_id: string;
    borrower_id: string;
    note_id?: string;
    follow_up_date: string;
    follow_up_type: string;
    assigned_agent_id?: string;
    priority: 'Low' | 'Medium' | 'High' | 'Critical';
    remarks?: string;
  }): Promise<unknown> =>
    request<unknown>('/operations/borrower-follow-ups', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateBorrowerFollowUp: (followUpId: string, status: 'Pending' | 'Completed' | 'Overdue' | 'Cancelled'): Promise<unknown> =>
    request<unknown>(`/operations/borrower-follow-ups/${encodeURIComponent(followUpId)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),

  getCampaigns: (status?: string): Promise<Campaign[]> =>
    request<Campaign[]>(`/operations/campaigns${status ? `?status_value=${encodeURIComponent(status)}` : ''}`),
  getCampaignTemplates: (channel?: string): Promise<Array<{ template_id: string; name: string; channel: string; body: string }>> =>
    request<Array<{ template_id: string; name: string; channel: string; body: string }>>(`/operations/campaigns/templates${channel ? `?channel=${encodeURIComponent(channel)}` : ''}`),
  createCampaignTemplate: (payload: { name: string; channel: string; body: string }): Promise<{ template_id: string; name: string; channel: string; body: string }> =>
    request<{ template_id: string; name: string; channel: string; body: string }>('/operations/campaigns/templates', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  createCampaign: (payload: {
    name: string;
    channel: string;
    template_id: string;
    template_body?: string;
    target_account_ids: string[];
    scheduled_at: string;
    description?: string;
  }): Promise<Campaign> =>
    request<Campaign>('/operations/campaigns', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateCampaign: (id: string, updates: { name?: string; description?: string; scheduled_at?: string }): Promise<Campaign> =>
    request<Campaign>(`/operations/campaigns/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(updates),
    }),
  updateCampaignStatus: (id: string, status: 'Scheduled' | 'Paused' | 'Cancelled'): Promise<Campaign> =>
    request<Campaign>(`/operations/campaigns/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getCampaignMessages: (id: string): Promise<Array<Record<string, unknown>>> =>
    request<Array<Record<string, unknown>>>(`/operations/campaigns/${encodeURIComponent(id)}/messages`),

  getPromises: (accountId?: string): Promise<PromiseToPay[]> =>
    request<PromiseToPay[]>(`/operations/promises${accountId ? `?account_id=${encodeURIComponent(accountId)}` : ''}`),

  createPromise: (payload: {
    account_id: string;
    borrower_id: string;
    promised_amount: number;
    promised_date: string;
    source: string;
    notes?: string;
  }): Promise<PromiseToPay> =>
    request<PromiseToPay>('/operations/promises', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getCaseManagement: (params?: Record<string, string | number | undefined>): Promise<unknown> =>
    request<unknown>(`/case-management/cases${queryString(params)}`),

  getCaseDetail: (accountId: string): Promise<unknown> =>
    request<unknown>(`/case-management/cases/${encodeURIComponent(accountId)}/detail`),

  getCaseRisk: (accountId: string): Promise<unknown> =>
    request<unknown>(`/case-management/cases/${encodeURIComponent(accountId)}/risk`),

  getCaseStrategy: (accountId: string): Promise<unknown> =>
    request<unknown>(`/case-management/cases/${encodeURIComponent(accountId)}/strategy`),

  reassessCase: (accountId: string): Promise<unknown> =>
    request<unknown>(`/case-management/cases/${encodeURIComponent(accountId)}/reassess`, { method: 'POST' }),

  updateCaseStatus: (accountId: string, recoveryStatus: string, reason: string): Promise<RecoveryCase> =>
    request<RecoveryCase>(`/case-management/cases/${encodeURIComponent(accountId)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ recovery_status: recoveryStatus, reason }),
    }),

  assignAgent: (accountId: string, assignedAgentId: string, reason: string): Promise<RecoveryCase> =>
    request<RecoveryCase>(`/case-management/cases/${encodeURIComponent(accountId)}/assignment`, {
      method: 'PATCH',
      body: JSON.stringify({ assigned_agent_id: assignedAgentId, reason }),
    }),

  getAnalyticsExecutive: (): Promise<unknown> => request<unknown>('/analytics/executive-overview'),
  getTerritory: (type: 'city' | 'state' | 'pincode'): Promise<unknown> =>
    request<unknown>(`/analytics/territory/${type}`),
  getStatusDistribution: (): Promise<unknown> =>
    request<unknown>('/analytics/status-distribution'),
  getRiskDistribution: (): Promise<unknown> =>
    request<unknown>('/analytics/risk-distribution'),
  getDPDDistribution: (): Promise<unknown> =>
    request<unknown>('/analytics/dpd-distribution'),
  getRecoveryOverTime: (params?: Record<string, string | undefined>): Promise<unknown> =>
    request<unknown>(`/analytics/recovery-over-time${queryString(params)}`),
  getOutstandingDistribution: (): Promise<unknown> =>
    request<unknown>('/analytics/outstanding-distribution'),
  getPaymentStatus: (): Promise<unknown> =>
    request<unknown>('/analytics/payment-status'),
  getPromisePerformance: (): Promise<unknown> =>
    request<unknown>('/analytics/promise-performance'),
  getCampaignPerformance: (): Promise<unknown> =>
    request<unknown>('/analytics/campaign-performance'),
  getAgentRecommendation: (agentId: string, accountId?: string): Promise<unknown> =>
    request<unknown>(`/operations/agents/${encodeURIComponent(agentId)}/recommend${accountId ? `?account_id=${encodeURIComponent(accountId)}` : ''}`, { method: 'POST' }),
  getGenericSentiment: (): Promise<unknown> => request<unknown>('/analytics/sentiment/generic'),
  getSentimentRecords: (): Promise<{ items: Array<{ sentiment: number; tweet_id: string; date: string; query: string; user: string; text: string }>; total: number }> =>
    request<{ items: Array<{ sentiment: number; tweet_id: string; date: string; query: string; user: string; text: string }>; total: number }>('/analytics/sentiment/records'),
  getModelStatus: (): Promise<unknown> => request<unknown>('/ai/models/status'),
  getModelMetrics: (): Promise<unknown> => request<unknown>('/ai/models/metrics'),

  getFieldTasks: (params?: Record<string, string | number | undefined>): Promise<unknown> =>
    request<unknown>(`/operations/field/tasks${queryString(params)}`),

  getFieldVisits: (params?: Record<string, string | number | undefined>): Promise<unknown> =>
    request<unknown>(`/operations/field/visits${queryString(params)}`),
  createFieldTask: (payload: { account_id: string; agent_id: string; task_type?: string; scheduled_at: string; instructions?: string }): Promise<unknown> =>
    request<unknown>('/operations/field/tasks', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkInFieldVisit: (payload: { task_id: string; account_id: string; latitude?: number; longitude?: number; notes?: string }): Promise<unknown> =>
    request<unknown>('/operations/field/visits/checkin', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  checkOutFieldVisit: (visitId: string, payload: { outcome: string; notes?: string; failed_reason?: string; follow_up_action?: string }): Promise<unknown> =>
    request<unknown>(`/operations/field/visits/${encodeURIComponent(visitId)}/checkout`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  getSettings: (): Promise<{ items: Array<{ key: string; value: unknown }> }> =>
    request<{ items: Array<{ key: string; value: unknown }> }>('/operations/admin/settings'),

  updateSetting: (key: string, value: unknown): Promise<{ key: string; value: unknown }> =>
    request<{ key: string; value: unknown }>('/operations/admin/settings', {
      method: 'PATCH',
      body: JSON.stringify({ key, value }),
    }),

  previewImport: (datasetKey: string, path?: string): Promise<unknown> =>
    request<unknown>(`/imports/preview/${encodeURIComponent(datasetKey)}${path ? `?path=${encodeURIComponent(path)}` : ''}`),

  importDataset: (datasetKey: string, path?: string, batchId?: string): Promise<unknown> =>
    request<unknown>(`/imports/${encodeURIComponent(datasetKey)}${queryString({ path, batch_id: batchId })}`, { method: 'POST' }),

  exportReport: async (reportType: string, dateFrom?: string, dateTo?: string): Promise<Blob> => {
    if (isDemoMode() && isDemoAuthEnabled()) return createDemoReport(reportType);
    if (!API_BASE) {
      if (isDemoAuthEnabled()) {
        startDemoMode();
        return createDemoReport(reportType);
      }
      throw new ApiError('API service is not configured.', 0);
    }
    const params = queryString({ date_from: dateFrom, date_to: dateTo });
    const response = await fetch(`${API_BASE}/analytics/reports/${encodeURIComponent(reportType)}/export${params}`, {
      credentials: 'include',
    });
    if (!response.ok) {
      if (isDemoAuthEnabled() && [401, 403, 404, 500, 502, 503, 504].includes(response.status)) {
        startDemoMode();
        return createDemoReport(reportType);
      }
      const body = await response.json().catch(() => ({} as { detail?: string }));
      throw new ApiError(typeof body.detail === 'string' ? body.detail : 'Unable to export report', response.status);
    }
    return response.blob();
  },
};

function queryString(params?: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value !== undefined && value !== '') search.set(key, String(value));
  });
  const suffix = search.toString();
  return suffix ? `?${suffix}` : '';
}
