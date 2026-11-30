// RecoverIQ - Centralized TypeScript Types

export type RecordType = 'SYNTHETIC_DEMO' | 'Original';

export type RecoveryStatus =
  | 'Resolved'
  | 'Escalated'
  | 'Partially Recovered'
  | 'Overdue'
  | 'Promise to Pay';

export type ContactChannel = 'Phone Call' | 'SMS' | 'WhatsApp' | 'Email';

export type RepaymentHistory =
  | 'Previously consistent; recent missed EMI'
  | 'Regular payments; recent delay'
  | 'Occasional late payments'
  | 'Multiple missed payments'
  | 'Repeated delinquency'
  | 'Irregular repayment pattern';

export type RiskCategory = 'Low' | 'Medium' | 'High' | 'Critical';

// Primary dataset: Overdue Recovery
export interface RecoveryCase {
  account_id: string;
  borrower_id: string;
  loan_amount: number;
  outstanding_amount: number;
  emi_amount: number;
  missed_emi_count: number;
  days_past_due: number;
  last_payment_date: string;
  repayment_history: RepaymentHistory;
  previous_promises: number;
  broken_promises: number;
  city: string;
  state: string;
  pincode: string;
  recovery_status: RecoveryStatus;
  recovered_amount: number;
  assigned_agent_id: string;
  preferred_contact_channel: ContactChannel;
  record_type: RecordType;
  // Computed fields
  risk_score?: number;
  risk_category?: RiskCategory;
}

// Loan Applications dataset
export interface LoanApplication {
  application_id: string;
  application_date: string;
  age: number;
  annual_income: number;
  employment_years: number;
  home_ownership: string;
  purpose: string;
  loan_amount: number;
  term_months: number;
  credit_score: number;
  dti_pct: number;
  decision: string;
  interest_rate: number;
  monthly_payment: number;
  loan_status: string;
  record_type: string;
}

// Credit Risk dataset
export interface CreditRiskRecord {
  Age: number;
  Income: number | null;
  LoanAmount: number;
  CreditScore: number;
  YearsExperience: number;
  Gender: string;
  Education: string;
  City: string;
  EmploymentType: string;
  LoanApproved: number;
}

// Sentiment dataset
export interface SentimentRecord {
  sentiment: number; // 0 = negative, 4 = positive
  tweet_id: string;
  date: string;
  query: string;
  user: string;
  text: string;
}

// Agent types
export interface Agent {
  agent_id: string;
  name?: string;
  email?: string;
  phone?: string;
  territory?: string;
  branch?: string;
  joining_date?: string;
  assigned_cases: string[];
  status?: 'Active' | 'On Leave' | 'Inactive';
  availability?: 'Available' | 'On Visit' | 'Unavailable' | string;
  experience_years?: number;
  performance_score?: number;
}

// Promise to Pay
export interface PromiseToPay {
  promise_id: string;
  account_id: string;
  borrower_id: string;
  promised_amount: number;
  promised_date: string;
  status: 'Pending' | 'Fulfilled' | 'Broken' | 'Overdue';
  agent_id: string;
  notes: string;
  created_at: string;
  record_type?: RecordType;
}

// Audit Log
export interface AuditLog {
  log_id?: string;
  audit_id?: string;
  timestamp: string;
  user?: string;
  role?: string;
  actor_id?: string;
  actor_role?: string;
  actor?: { user_id?: string; role?: string };
  action: string;
  entity: string;
  entity_id: string;
  description?: string;
  change_summary?: Record<string, unknown>;
  correlation_id?: string | null;
  status?: 'Success' | 'Failed' | 'Warning';
}

// Payment record
export interface Payment {
  payment_id: string;
  account_id: string;
  borrower_id: string;
  amount: number;
  payment_date: string;
  channel: ContactChannel;
  status: 'Verified' | 'Pending' | 'Failed' | 'Simulated';
  reference: string;
  agent_id: string;
  notes: string;
}

// Borrower Note
export interface BorrowerNote {
  note_id: string;
  account_id: string;
  borrower_id: string;
  agent_id?: string;
  agent_name?: string;
  language: 'English' | 'Hindi' | 'Marathi';
  original_statement: string;
  translated_statement?: string;
  non_payment_reason: string;
  category?: string;
  promised_payment_date: string | null;
  follow_up_reminder_at?: string | null;
  follow_up_date?: string | null;
  priority?: 'Low' | 'Medium' | 'High' | 'Critical';
  status?: 'Open' | 'In Progress' | 'Resolved' | 'Archived';
  remarks?: string;
  created_at: string;
  updated_at?: string;
  transcription_method: 'Manual' | 'Simulated Voice';
  recording?: { recording_id: string; duration_seconds: number; mime_type: string; persisted: false };
  history?: Array<{ revision: number; action: string; timestamp: string; actor_id?: string }>;
}

// Digital Campaign
export interface Campaign {
  campaign_id: string;
  name: string;
  channel: ContactChannel;
  status: 'Draft' | 'Scheduled' | 'Active' | 'Completed' | 'Paused' | 'Cancelled';
  target_count?: number;
  sent_count?: number;
  delivered_count?: number;
  scheduled_at?: string;
  created_by?: string;
  template_id: string;
  template_body?: string;
  is_simulated?: boolean;
  description?: string;
  target_account_ids?: string[];
  eligible_account_ids?: string[];
  record_type?: RecordType;
}

// User / Auth
export type UserRole = 'Field Agent' | 'Level-2 Manager' | 'Level-1 Manager' | 'Executive' | 'Demo Viewer';

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  avatar?: string;
  agent_id?: string;
  phone?: string;
  designation?: string;
  institutionName?: string;
  accountType?: string;
  demoMode?: boolean;
  createdAt?: string;
}

// KPI
export interface KPIData {
  total_overdue_accounts: number;
  outstanding_portfolio: number;
  verified_recovered: number;
  recovery_rate: number;
  high_risk_accounts: number;
  avg_days_past_due: number;
  resolved_count: number;
  escalated_count: number;
  partially_recovered_count: number;
  promise_to_pay_count: number;
  overdue_count: number;
}
