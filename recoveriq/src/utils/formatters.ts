// RecoverIQ - Formatting utilities

export function formatCurrency(amount: number): string {
  if (amount >= 100000) {
    return `₹${(amount / 100000).toFixed(2)}L`;
  }
  if (amount >= 1000) {
    return `₹${(amount / 1000).toFixed(1)}K`;
  }
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatCurrencyFull(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

export function formatDate(dateString: string): string {
  if (!dateString) return 'N/A';
  try {
    const d = new Date(dateString);
    return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return dateString;
  }
}

export function formatDateTime(dateString: string): string {
  if (!dateString) return 'N/A';
  try {
    const d = new Date(dateString);
    return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return dateString;
  }
}

export function formatPercent(value: number, decimals = 1): string {
  return `${value.toFixed(decimals)}%`;
}

export function getDPDBucket(dpd: number): string {
  if (dpd === 0) return 'Current';
  if (dpd <= 30) return '1-30 DPD';
  if (dpd <= 60) return '31-60 DPD';
  if (dpd <= 90) return '61-90 DPD';
  if (dpd <= 180) return '91-180 DPD';
  return '180+ DPD';
}

export function getStatusColor(status: string): string {
  switch (status) {
    case 'Resolved': return 'text-teal-400';
    case 'Partially Recovered': return 'text-cyan-400';
    case 'Promise to Pay': return 'text-violet-400';
    case 'Overdue': return 'text-amber-400';
    case 'Escalated': return 'text-red-400';
    default: return 'text-slate-400';
  }
}

export function getStatusBg(status: string): string {
  switch (status) {
    case 'Resolved': return 'bg-teal-400/10 text-teal-400 border-teal-400/30';
    case 'Partially Recovered': return 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30';
    case 'Promise to Pay': return 'bg-violet-400/10 text-violet-400 border-violet-400/30';
    case 'Overdue': return 'bg-amber-400/10 text-amber-400 border-amber-400/30';
    case 'Escalated': return 'bg-red-400/10 text-red-400 border-red-400/30';
    default: return 'bg-slate-400/10 text-slate-400 border-slate-400/30';
  }
}

export function getRiskColor(category: string): string {
  switch (category) {
    case 'Low': return 'bg-teal-400/10 text-teal-400 border-teal-400/30';
    case 'Medium': return 'bg-amber-400/10 text-amber-400 border-amber-400/30';
    case 'High': return 'bg-orange-400/10 text-orange-400 border-orange-400/30';
    case 'Critical': return 'bg-red-400/10 text-red-400 border-red-400/30';
    default: return 'bg-slate-400/10 text-slate-400 border-slate-400/30';
  }
}

export function getRiskBarColor(category: string): string {
  switch (category) {
    case 'Low': return '#32D6A0';
    case 'Medium': return '#F59E0B';
    case 'High': return '#F97316';
    case 'Critical': return '#EF4444';
    default: return '#64748B';
  }
}

export function cn(...classes: (string | undefined | false | null)[]): string {
  return classes.filter(Boolean).join(' ');
}
