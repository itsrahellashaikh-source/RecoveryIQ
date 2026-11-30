import csv from '../../../Datasets/synthetic_overdue_recovery_150.csv?raw';
import type { RecoveryCase, RecoveryStatus, RepaymentHistory, ContactChannel } from '../types';
import { parseCsv } from '../utils/parseCsv';

const [header, ...records] = parseCsv(csv);
const columns = new Map(header.map((name, index) => [name, index]));

function value(record: string[], name: string): string {
  const index = columns.get(name);
  if (index === undefined) throw new Error(`Recovery dataset is missing the required "${name}" column.`);
  return record[index] || '';
}

function numberValue(record: string[], name: string): number {
  const parsed = Number(value(record, name));
  if (!Number.isFinite(parsed)) throw new Error(`Recovery dataset contains an invalid number in "${name}".`);
  return parsed;
}

export const recoveryDataset: RecoveryCase[] = records
  .filter(record => value(record, 'record_type') === 'SYNTHETIC_DEMO')
  .map(record => ({
    account_id: value(record, 'account_id'),
    borrower_id: value(record, 'borrower_id'),
    loan_amount: numberValue(record, 'loan_amount'),
    outstanding_amount: numberValue(record, 'outstanding_amount'),
    emi_amount: numberValue(record, 'emi_amount'),
    missed_emi_count: numberValue(record, 'missed_emi_count'),
    days_past_due: numberValue(record, 'days_past_due'),
    last_payment_date: value(record, 'last_payment_date'),
    repayment_history: value(record, 'repayment_history') as RepaymentHistory,
    previous_promises: numberValue(record, 'previous_promises'),
    broken_promises: numberValue(record, 'broken_promises'),
    city: value(record, 'city'),
    state: value(record, 'state'),
    pincode: value(record, 'pincode'),
    recovery_status: value(record, 'recovery_status') as RecoveryStatus,
    recovered_amount: numberValue(record, 'recovered_amount'),
    assigned_agent_id: value(record, 'assigned_agent_id'),
    preferred_contact_channel: value(record, 'preferred_contact_channel') as ContactChannel,
    record_type: 'SYNTHETIC_DEMO',
  }));
