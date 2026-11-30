import { cn } from '../../utils/formatters';

interface BadgeProps {
  children: React.ReactNode;
  variant?: 'default' | 'success' | 'warning' | 'danger' | 'info' | 'purple' | 'demo';
  size?: 'sm' | 'md';
  className?: string;
}

export function Badge({ children, variant = 'default', size = 'sm', className }: BadgeProps) {
  const variants = {
    default: 'bg-slate-400/10 text-slate-400 border-slate-400/20',
    success: 'bg-teal-400/10 text-teal-400 border-teal-400/20',
    warning: 'bg-amber-400/10 text-amber-400 border-amber-400/20',
    danger: 'bg-red-400/10 text-red-400 border-red-400/20',
    info: 'bg-cyan-400/10 text-cyan-400 border-cyan-400/20',
    purple: 'bg-violet-400/10 text-violet-400 border-violet-400/20',
    demo: 'bg-cyan-400/10 text-cyan-400 border-cyan-400/30',
  };
  const sizes = {
    sm: 'text-[10px] px-2 py-0.5',
    md: 'text-xs px-2.5 py-1',
  };
  return (
    <span className={cn('inline-flex items-center font-semibold border rounded tracking-wide uppercase', variants[variant], sizes[size], className)}>
      {children}
    </span>
  );
}
