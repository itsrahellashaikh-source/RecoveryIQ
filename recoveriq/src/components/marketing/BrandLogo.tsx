import { Link } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';

interface BrandLogoProps {
  to?: string;
  showTagline?: boolean;
  size?: 'sm' | 'md';
}

export function BrandLogo({ to = '/', showTagline = false, size = 'md' }: BrandLogoProps) {
  return (
    <Link
      to={to}
      className="inline-flex items-center gap-2.5 group focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 rounded-lg"
      aria-label="RecoverIQ Home"
    >
      <div
        className={`rounded-xl bg-gradient-to-br from-cyan-400 via-sky-500 to-blue-600 flex items-center justify-center shadow-lg shadow-cyan-500/20 transition-transform duration-200 group-hover:scale-[1.03] ${
          size === 'sm' ? 'w-8 h-8' : 'w-9 h-9'
        }`}
      >
        <ShieldCheck size={size === 'sm' ? 16 : 18} className="text-white" strokeWidth={2.2} />
      </div>
      <div className="flex flex-col">
        <span className={`font-bold tracking-tight text-white font-display leading-none ${size === 'sm' ? 'text-base' : 'text-lg'}`}>
          Recover<span className="text-cyan-400">IQ</span>
        </span>
        {showTagline && (
          <span className="text-[10px] text-slate-400 tracking-wider uppercase mt-1">
            One Case. One Trail. Full Visibility.
          </span>
        )}
      </div>
    </Link>
  );
}
