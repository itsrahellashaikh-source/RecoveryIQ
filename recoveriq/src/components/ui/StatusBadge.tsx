import { getStatusBg, getRiskColor } from '../../utils/formatters';
import { cn } from '../../utils/formatters';

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  return (
    <span className={cn('inline-flex items-center text-[10px] font-semibold border rounded px-2 py-0.5 tracking-wide uppercase', getStatusBg(status), className)}>
      {status}
    </span>
  );
}

export function RiskBadge({ category, className }: { category: string; className?: string }) {
  return (
    <span className={cn('inline-flex items-center text-[10px] font-semibold border rounded px-2 py-0.5 tracking-wide uppercase', getRiskColor(category), className)}>
      {category}
    </span>
  );
}
