// RecoverIQ - Demo Risk Scoring Engine
// This computes illustrative risk scores based on dataset fields.
// No trained ML model is used. Scores are rule-based for demo purposes.

import type { RecoveryCase, RiskCategory } from '../types';

export function computeRiskScore(c: RecoveryCase): number {
  let score = 0;

  // DPD component (0-40 points)
  if (c.days_past_due === 0) score += 0;
  else if (c.days_past_due <= 30) score += 15;
  else if (c.days_past_due <= 60) score += 25;
  else if (c.days_past_due <= 90) score += 32;
  else if (c.days_past_due <= 180) score += 38;
  else score += 40;

  // Missed EMI component (0-20 points)
  score += Math.min(c.missed_emi_count * 3, 20);

  // Broken promises component (0-20 points)
  if (c.previous_promises > 0) {
    const breakRate = c.broken_promises / c.previous_promises;
    score += Math.round(breakRate * 20);
  }

  // Repayment history component (0-15 points)
  const historyScore: Record<string, number> = {
    'Previously consistent; recent missed EMI': 5,
    'Regular payments; recent delay': 7,
    'Occasional late payments': 10,
    'Multiple missed payments': 13,
    'Irregular repayment pattern': 12,
    'Repeated delinquency': 15,
  };
  score += historyScore[c.repayment_history] ?? 8;

  // Outstanding ratio component (0-5 points)
  const ratio = c.outstanding_amount / c.loan_amount;
  if (ratio > 0.8) score += 5;
  else if (ratio > 0.5) score += 3;
  else if (ratio > 0.2) score += 1;

  return Math.min(Math.round(score), 100);
}

export function getRiskCategory(score: number): RiskCategory {
  if (score <= 25) return 'Low';
  if (score <= 50) return 'Medium';
  if (score <= 75) return 'High';
  return 'Critical';
}

export function enrichWithRiskScores(cases: RecoveryCase[]): RecoveryCase[] {
  return cases.map(c => {
    const risk_score = computeRiskScore(c);
    return { ...c, risk_score, risk_category: getRiskCategory(risk_score) };
  });
}

export function getRiskFactors(c: RecoveryCase): Array<{ factor: string; value: string; impact: 'High' | 'Medium' | 'Low' }> {
  const factors: Array<{ factor: string; value: string; impact: 'High' | 'Medium' | 'Low' }> = [];

  if (c.days_past_due > 90) factors.push({ factor: 'Days Past Due', value: `${c.days_past_due} days`, impact: 'High' });
  else if (c.days_past_due > 30) factors.push({ factor: 'Days Past Due', value: `${c.days_past_due} days`, impact: 'Medium' });
  else if (c.days_past_due > 0) factors.push({ factor: 'Days Past Due', value: `${c.days_past_due} days`, impact: 'Low' });

  if (c.missed_emi_count >= 5) factors.push({ factor: 'Missed EMIs', value: `${c.missed_emi_count} EMIs missed`, impact: 'High' });
  else if (c.missed_emi_count >= 3) factors.push({ factor: 'Missed EMIs', value: `${c.missed_emi_count} EMIs missed`, impact: 'Medium' });
  else if (c.missed_emi_count > 0) factors.push({ factor: 'Missed EMIs', value: `${c.missed_emi_count} EMI missed`, impact: 'Low' });

  if (c.broken_promises > 0 && c.previous_promises > 0) {
    const br = c.broken_promises / c.previous_promises;
    factors.push({ factor: 'Broken Promises', value: `${c.broken_promises} of ${c.previous_promises} promises broken`, impact: br >= 0.75 ? 'High' : br >= 0.4 ? 'Medium' : 'Low' });
  }

  const histMap: Record<string, 'High' | 'Medium' | 'Low'> = {
    'Repeated delinquency': 'High',
    'Multiple missed payments': 'High',
    'Irregular repayment pattern': 'Medium',
    'Occasional late payments': 'Medium',
    'Regular payments; recent delay': 'Low',
    'Previously consistent; recent missed EMI': 'Low',
  };
  factors.push({ factor: 'Repayment History', value: c.repayment_history, impact: histMap[c.repayment_history] ?? 'Medium' });

  const ratio = c.outstanding_amount / c.loan_amount;
  if (ratio > 0.8) factors.push({ factor: 'Outstanding Ratio', value: `${(ratio * 100).toFixed(0)}% of loan outstanding`, impact: 'High' });
  else if (ratio > 0.5) factors.push({ factor: 'Outstanding Ratio', value: `${(ratio * 100).toFixed(0)}% of loan outstanding`, impact: 'Medium' });

  return factors;
}

export function getRecommendedAction(c: RecoveryCase): string {
  if (c.recovery_status === 'Resolved') return 'Case resolved — no action needed.';
  if (c.recovery_status === 'Promise to Pay') return 'Follow up on promise commitment. Confirm payment date and amount.';
  if (c.days_past_due > 90 || (c.risk_category === 'Critical')) return 'Escalate to Level-1 Manager. Consider legal notice or field visit.';
  if (c.broken_promises >= 3) return 'High broken-promise count. Consider escalation and alternate contact channels.';
  if (c.preferred_contact_channel === 'Phone Call') return 'Initiate phone contact. Borrower prefers calls. Document outcome.';
  if (c.preferred_contact_channel === 'WhatsApp') return 'Send WhatsApp reminder with payment link. Follow up within 48 hours.';
  if (c.preferred_contact_channel === 'SMS') return 'Send structured SMS reminder. Escalate if no response in 3 days.';
  if (c.preferred_contact_channel === 'Email') return 'Send formal email notice. Attach repayment schedule.';
  return 'Review case and assign appropriate recovery channel.';
}
