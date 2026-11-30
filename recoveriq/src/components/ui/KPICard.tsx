import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { Card } from './Card';
import { cn } from '../../utils/formatters';

interface KPICardProps {
  title: string;
  value: string;
  subtitle?: string;
  icon: React.ReactNode;
  trend?: 'up' | 'down' | 'neutral';
  trendLabel?: string;
  accentColor?: string;
  onClick?: () => void;
  className?: string;
}

export function KPICard({ title, value, subtitle, icon, trend, trendLabel, accentColor = '#42D9FF', onClick, className }: KPICardProps) {
  const trendIcon = trend === 'up' ? <TrendingUp size={12} /> : trend === 'down' ? <TrendingDown size={12} /> : <Minus size={12} />;
  const trendColor = trend === 'up' ? 'text-teal-400' : trend === 'down' ? 'text-red-400' : 'text-slate-400';

  return (
    <Card onClick={onClick} hover={!!onClick} className={cn('p-5', className)}>
      <div className="flex items-start justify-between mb-3">
        <div
          className="w-10 h-10 rounded-lg flex items-center justify-center"
          style={{ backgroundColor: `${accentColor}18`, color: accentColor }}
        >
          {icon}
        </div>
        {trend && trendLabel && (
          <div className={cn('flex items-center gap-1 text-[10px] font-semibold', trendColor)}>
            {trendIcon}
            <span>{trendLabel}</span>
          </div>
        )}
      </div>
      <div className="mt-1">
        <div className="text-2xl font-bold text-white font-display tracking-tight">{value}</div>
        <div className="text-xs text-slate-400 mt-1 font-medium">{title}</div>
        {subtitle && <div className="text-[10px] text-slate-500 mt-0.5">{subtitle}</div>}
      </div>
    </Card>
  );
}
