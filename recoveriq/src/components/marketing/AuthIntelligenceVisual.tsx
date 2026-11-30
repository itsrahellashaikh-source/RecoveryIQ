import { ShieldCheck } from 'lucide-react';

interface AuthIntelligenceVisualProps {
  compact?: boolean;
}

const COORDINATE_NODES = [
  { cx: 56, cy: 54 },
  { cx: 264, cy: 58 },
  { cx: 48, cy: 146 },
  { cx: 272, cy: 142 },
  { cx: 96, cy: 184 },
  { cx: 224, cy: 182 },
];

export function AuthIntelligenceVisual({ compact = false }: AuthIntelligenceVisualProps) {
  return (
    <div
      className={`relative w-full overflow-hidden rounded-2xl border border-[#1C3045] bg-[#081321]/90 ${
        compact ? 'h-36 sm:h-40' : 'h-52 sm:h-56'
      }`}
      aria-hidden="true"
    >
      {/* Subtle Ambient Blue Gradient */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 50%, rgba(57, 139, 255, 0.12) 0%, rgba(66, 217, 255, 0.05) 45%, transparent 72%)',
        }}
      />

      {/* Subtle Coordinate Grid */}
      <div className="pointer-events-none absolute inset-0 rq-auth-grid opacity-75" />

      {/* Thin Geographical Connection Lines & Coordinate Markers */}
      <svg
        viewBox="0 0 320 220"
        className="relative z-10 w-full h-full"
        fill="none"
        preserveAspectRatio="xMidYMid meet"
      >
        <ellipse
          cx="160"
          cy="110"
          rx="116"
          ry="42"
          transform="rotate(-12 160 110)"
          stroke="rgba(66, 217, 255, 0.26)"
          strokeWidth="1"
          strokeDasharray="4 6"
        />
        <circle
          cx="160"
          cy="110"
          r="64"
          stroke="rgba(57, 139, 255, 0.2)"
          strokeWidth="1"
        />

        {/* Thin Connection Arcs */}
        <path d="M 56 54 Q 108 66 140 96" stroke="rgba(66, 217, 255, 0.36)" strokeWidth="1" />
        <path d="M 264 58 Q 212 70 180 96" stroke="rgba(57, 139, 255, 0.36)" strokeWidth="1" />
        <path d="M 48 146 Q 98 134 138 118" stroke="rgba(0, 214, 163, 0.3)" strokeWidth="1" />
        <path d="M 272 142 Q 222 132 182 118" stroke="rgba(66, 217, 255, 0.36)" strokeWidth="1" />
        <path d="M 96 184 Q 124 152 146 128" stroke="rgba(57, 139, 255, 0.3)" strokeWidth="1" />
        <path d="M 224 182 Q 196 152 174 128" stroke="rgba(0, 214, 163, 0.3)" strokeWidth="1" />

        {COORDINATE_NODES.map((node, idx) => (
          <g key={idx}>
            <circle cx={node.cx} cy={node.cy} r="5" fill="rgba(66, 217, 255, 0.14)" />
            <circle cx={node.cx} cy={node.cy} r="2.2" fill="#42D9FF" fillOpacity="0.85" />
          </g>
        ))}
      </svg>

      {/* Subtle Coordinate Labels */}
      <div className="pointer-events-none absolute bottom-2.5 left-3.5 right-3.5 flex items-center justify-between text-[10px] rq-auth-mono text-[#91A6C0]/70">
        <span>INSTITUTIONAL NETWORK</span>
        <span>VERIFIED ACCESS</span>
      </div>

      {/* Center Shield Motif */}
      <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
        <div className="flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#0B1728]/95 border border-[#42D9FF]/35 shadow-[0_12px_28px_-10px_rgba(2,6,14,0.85)]">
          <ShieldCheck size={compact ? 24 : 28} className="text-[#42D9FF]" strokeWidth={1.8} />
        </div>
      </div>
    </div>
  );
}
