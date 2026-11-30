import { FlaskConical } from 'lucide-react';

export function DemoBanner() {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-cyan-400/5 border border-cyan-400/20 rounded-lg">
      <FlaskConical size={12} className="text-cyan-400 shrink-0" />
      <span className="text-[10px] text-cyan-400 font-semibold uppercase tracking-widest">
        Synthetic Demo Data — Not Real Borrower Information
      </span>
    </div>
  );
}

export function SimulatedBadge() {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-400/10 border border-amber-400/30 rounded text-[10px] font-semibold text-amber-400 uppercase tracking-wide">
      <FlaskConical size={10} />
      Simulated
    </span>
  );
}
