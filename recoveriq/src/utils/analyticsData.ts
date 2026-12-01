import type { Agent, RecoveryCase } from '../types';
import { getDPDBucket } from './formatters';

export type AnalyticsRange = '1m' | '3m' | '6m' | '1y';
export type AnalyticsPeriod = 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';

const RANGE_MONTHS: Record<AnalyticsRange, number> = {
  '1m': 1,
  '3m': 3,
  '6m': 6,
  '1y': 12,
};

const STATUS_ORDER = ['Resolved', 'Escalated', 'Partially Recovered', 'Promise to Pay', 'Overdue'];
const RISK_ORDER = ['Low', 'Medium', 'High', 'Critical', 'Unknown'];
const DPD_ORDER = ['Current', '1-30 DPD', '31-60 DPD', '61-90 DPD', '91-180 DPD', '180+ DPD'];
const CHANNEL_ORDER = ['Phone Call', 'SMS', 'WhatsApp', 'Email'];

function parsePaymentDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value ? null : parsed;
}

export function filterCasesByPaymentDateRange(
  cases: RecoveryCase[],
  range: AnalyticsRange,
): { cases: RecoveryCase[]; from: string | null; to: string | null } {
  const validDates = cases
    .map(record => parsePaymentDate(record.last_payment_date))
    .filter((value): value is Date => value !== null);
  if (validDates.length === 0) return { cases, from: null, to: null };

  const latest = new Date(Math.max(...validDates.map(date => date.getTime())));
  const earliest = new Date(latest);
  earliest.setUTCMonth(earliest.getUTCMonth() - RANGE_MONTHS[range]);
  const from = earliest.toISOString().slice(0, 10);
  const to = latest.toISOString().slice(0, 10);

  return {
    cases: cases.filter(record => {
      const date = parsePaymentDate(record.last_payment_date);
      return date !== null && date >= earliest && date <= latest;
    }),
    from,
    to,
  };
}

export function filterCasesByExactDateRange(
  cases: RecoveryCase[],
  from: string,
  to: string,
): RecoveryCase[] {
  const start = parsePaymentDate(from);
  const end = parsePaymentDate(to);
  if (!start || !end || start > end) return [];
  return cases.filter(record => {
    const date = parsePaymentDate(record.last_payment_date);
    return date !== null && date >= start && date <= end;
  });
}

export function getAnalyticsPeriodKey(date: Date, period: AnalyticsPeriod): string {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  if (period === 'daily') return date.toISOString().slice(0, 10);
  if (period === 'weekly') {
    const weekStart = new Date(Date.UTC(year, month, date.getUTCDate()));
    weekStart.setUTCDate(weekStart.getUTCDate() - ((weekStart.getUTCDay() + 6) % 7));
    return `${weekStart.toISOString().slice(0, 10)} week`;
  }
  if (period === 'quarterly') return `${year} Q${Math.floor(month / 3) + 1}`;
  if (period === 'yearly') return String(year);
  return date.toISOString().slice(0, 7);
}

export function buildAnalyticsData(
  cases: RecoveryCase[],
  agents: Agent[],
  period: AnalyticsPeriod = 'monthly',
) {
  const countBy = (values: string[], order: string[]) => {
    const counts = new Map<string, number>();
    values.forEach(value => counts.set(value, (counts.get(value) || 0) + 1));
    return order
      .filter(name => counts.has(name))
      .map(name => ({ name, value: counts.get(name) || 0 }));
  };

  const status = countBy(cases.map(record => record.recovery_status), STATUS_ORDER);
  const risk = countBy(cases.map(record => record.risk_category || 'Unknown'), RISK_ORDER)
    .map(item => ({
      ...item,
      fill: ({ Low: '#32D6A0', Medium: '#F59E0B', High: '#F97316', Critical: '#EF4444' } as Record<string, string>)[item.name] || '#64748B',
    }));
  const dpdCounts = new Map<string, number>();
  cases.forEach(record => {
    const bucket = getDPDBucket(record.days_past_due);
    dpdCounts.set(bucket, (dpdCounts.get(bucket) || 0) + 1);
  });
  const dpd = DPD_ORDER
    .filter(bucket => dpdCounts.has(bucket))
    .map(bucket => ({ bucket, count: dpdCounts.get(bucket) || 0 }));

  const channelCounts = new Map<string, number>();
  cases.forEach(record => channelCounts.set(
    record.preferred_contact_channel,
    (channelCounts.get(record.preferred_contact_channel) || 0) + 1,
  ));
  const channels = CHANNEL_ORDER
    .filter(channel => channelCounts.has(channel))
    .map(channel => ({ channel, count: channelCounts.get(channel) || 0 }));

  const monthGroups = new Map<string, { month: string; recovered: number; outstanding: number; loan: number; cases: number }>();
  cases.forEach(record => {
    const date = parsePaymentDate(record.last_payment_date);
    if (!date) return;
    const month = getAnalyticsPeriodKey(date, period);
    const current = monthGroups.get(month) || { month, recovered: 0, outstanding: 0, loan: 0, cases: 0 };
    current.recovered += record.recovered_amount;
    current.outstanding += record.outstanding_amount;
    current.loan += record.loan_amount;
    current.cases += 1;
    monthGroups.set(month, current);
  });
  const trend = [...monthGroups.values()]
    .sort((a, b) => a.month.localeCompare(b.month))
    .map(item => ({
      ...item,
      recovered: item.recovered / 1000,
      outstanding: item.outstanding / 1000,
      recoveryRate: item.loan ? item.recovered / item.loan * 100 : null,
    }));

  const agentTotals = agents.map(agent => {
    const assigned = cases.filter(record => record.assigned_agent_id === agent.agent_id);
    return {
      name: agent.name?.split(' ')[0] || agent.agent_id,
      agentId: agent.agent_id,
      cases: assigned.length,
      recovered: assigned.reduce((sum, record) => sum + record.recovered_amount, 0) / 1000,
      outstanding: assigned.reduce((sum, record) => sum + record.outstanding_amount, 0),
      loan: assigned.reduce((sum, record) => sum + record.loan_amount, 0),
      resolved: assigned.filter(record => record.recovery_status === 'Resolved').length,
      averageDpd: assigned.length ? assigned.reduce((sum, record) => sum + record.days_past_due, 0) / assigned.length : 0,
    };
  }).sort((a, b) => b.recovered - a.recovered).slice(0, 10);

  const totalLoan = cases.reduce((sum, record) => sum + record.loan_amount, 0);
  const totalRecovered = cases.reduce((sum, record) => sum + record.recovered_amount, 0);
  const totalOutstanding = cases.reduce((sum, record) => sum + record.outstanding_amount, 0);
  const totalDpd = cases.reduce((sum, record) => sum + record.days_past_due, 0);
  const summary = {
    totalLoan,
    totalRecovered,
    totalOutstanding,
    recoveryRate: totalLoan > 0 ? totalRecovered / totalLoan * 100 : null,
    collectionEfficiency: totalRecovered + totalOutstanding > 0
      ? totalRecovered / (totalRecovered + totalOutstanding) * 100
      : null,
    averageDpd: cases.length ? totalDpd / cases.length : null,
    averageRecovery: cases.length ? totalRecovered / cases.length : null,
    activeCases: cases.filter(record => record.recovery_status !== 'Resolved').length,
    resolvedCases: cases.filter(record => record.recovery_status === 'Resolved').length,
    overdueAccounts: cases.filter(record => record.days_past_due > 0).length,
    highRiskAccounts: cases.filter(record => record.risk_category === 'High' || record.risk_category === 'Critical').length,
  };

  const enrichBuckets = <T extends { name: string; count?: number; value?: number }>(items: T[]) => items.map(item => {
    const itemCount = item.count ?? item.value ?? 0;
    const matching = item.name === 'Unknown' ? [] : cases.filter(record => {
      if (STATUS_ORDER.includes(item.name)) return record.recovery_status === item.name;
      if (RISK_ORDER.includes(item.name)) return (record.risk_category || 'Unknown') === item.name;
      if (DPD_ORDER.includes(item.name)) return getDPDBucket(record.days_past_due) === item.name;
      return false;
    });
    const recovered = matching.reduce((sum, record) => sum + record.recovered_amount, 0);
    const outstanding = matching.reduce((sum, record) => sum + record.outstanding_amount, 0);
    const loan = matching.reduce((sum, record) => sum + record.loan_amount, 0);
    return {
      ...item,
      outstanding,
      recovered,
      portfolioShare: cases.length ? itemCount / cases.length * 100 : 0,
      recoveryRate: loan ? recovered / loan * 100 : null,
      averageDpd: matching.length ? matching.reduce((sum, record) => sum + record.days_past_due, 0) / matching.length : null,
    };
  });

  const statusDetails = enrichBuckets(status);
  const riskDetails = enrichBuckets(risk);
  const dpdDetails = dpd.map(item => {
    const matching = cases.filter(record => getDPDBucket(record.days_past_due) === item.bucket);
    const loan = matching.reduce((sum, record) => sum + record.loan_amount, 0);
    const recovered = matching.reduce((sum, record) => sum + record.recovered_amount, 0);
    return {
      ...item,
      outstanding: matching.reduce((sum, record) => sum + record.outstanding_amount, 0),
      recovered,
      averageOutstanding: matching.length
        ? matching.reduce((sum, record) => sum + record.outstanding_amount, 0) / matching.length
        : 0,
      portfolioShare: cases.length ? matching.length / cases.length * 100 : 0,
      recoveryRate: loan ? recovered / loan * 100 : null,
      riskDistribution: {
        high: matching.filter(record => record.risk_category === 'High' || record.risk_category === 'Critical').length,
      },
    };
  });
  const locations = new Map<string, { name: string; count: number; outstanding: number; recovered: number; resolved: number; highRisk: number; loan: number }>();
  cases.forEach(record => {
    const name = record.city && record.state
      ? `${record.city}, ${record.state}`
      : record.city || record.state || 'Territory unavailable';
    const item = locations.get(name) || { name, count: 0, outstanding: 0, recovered: 0, resolved: 0, highRisk: 0, loan: 0 };
    item.count += 1;
    item.outstanding += record.outstanding_amount;
    item.recovered += record.recovered_amount;
    item.resolved += record.recovery_status === 'Resolved' ? 1 : 0;
    item.highRisk += record.risk_category === 'High' || record.risk_category === 'Critical' ? 1 : 0;
    item.loan += record.loan_amount;
    locations.set(name, item);
  });
  const territories = [...locations.values()]
    .map(item => ({ ...item, recoveryRate: item.loan ? item.recovered / item.loan * 100 : null }))
    .sort((a, b) => b.outstanding - a.outstanding);

  const largestOutstanding = [...cases]
    .sort((a, b) => b.outstanding_amount - a.outstanding_amount)
    .slice(0, 10);
  const promiseSummary = {
    records: cases.reduce((sum, record) => sum + record.previous_promises, 0),
    broken: cases.reduce((sum, record) => sum + record.broken_promises, 0),
    pendingCases: cases.filter(record => record.recovery_status === 'Promise to Pay').length,
    source: 'Case-level aggregate promise counters; individual promised dates and verified payment linkage are unavailable.',
  };

  return {
    status, statusDetails, risk, riskDetails, dpd: dpdDetails, channels, trend, agentTotals,
    summary, territories, largestOutstanding, promiseSummary,
  };
}

export function createAnalyticsExport(cases: RecoveryCase[]): Blob {
  const headers = [
    'account_id',
    'last_payment_date',
    'recovery_status',
    'risk_category',
    'preferred_contact_channel',
    'days_past_due',
    'loan_amount',
    'outstanding_amount',
    'recovered_amount',
  ];
  const rows = cases.map(record => [
    record.account_id,
    record.last_payment_date,
    record.recovery_status,
    record.risk_category || 'Unavailable',
    record.preferred_contact_channel,
    record.days_past_due,
    record.loan_amount,
    record.outstanding_amount,
    record.recovered_amount,
  ]);
  const csv = [headers, ...rows]
    .map(row => row.map(value => `"${String(value ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\r\n');
  return new Blob([csv], { type: 'text/csv;charset=utf-8' });
}
