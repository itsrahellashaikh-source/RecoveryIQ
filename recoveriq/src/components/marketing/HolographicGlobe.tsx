import { motion, useReducedMotion } from 'framer-motion';

const NETWORK_NODES = [
  { cx: 68, cy: 58, delay: '0s' },
  { cx: 124, cy: 74, delay: '1.1s' },
  { cx: 92, cy: 108, delay: '0.6s' },
  { cx: 142, cy: 112, delay: '1.8s' },
  { cx: 56, cy: 118, delay: '2.2s' },
];

const PARTICLES = [
  { left: '34%', bottom: '18%', delay: '0s' },
  { left: '46%', bottom: '14%', delay: '1.4s' },
  { left: '54%', bottom: '20%', delay: '2.6s' },
  { left: '63%', bottom: '15%', delay: '0.9s' },
  { left: '41%', bottom: '24%', delay: '3.2s' },
];

export function HolographicGlobe() {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.94 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 1, delay: 0.25, ease: [0.22, 1, 0.36, 1] }}
      className="pointer-events-none select-none rq-lp-globe-stage relative w-[290px] h-[310px] sm:w-[400px] sm:h-[410px] lg:w-[460px] lg:h-[460px] flex flex-col items-center justify-center"
      aria-hidden="true"
    >
      {/* Layered Atmospheric Glow */}
      <div
        className="absolute inset-4 rounded-full blur-3xl opacity-55"
        style={{
          background:
            'radial-gradient(circle, rgba(66, 217, 255, 0.22) 0%, rgba(57, 139, 255, 0.12) 48%, transparent 72%)',
        }}
      />

      {/* Floating Globe + Orbital Rings + HUD */}
      <div className="rq-lp-globe-float relative w-52 h-52 sm:w-68 sm:h-68 lg:w-76 lg:h-76 flex items-center justify-center">
        {/* Outer Circular HUD Ring */}
        <svg
          viewBox="0 0 260 260"
          className="rq-lp-hud-ring absolute -inset-6 sm:-inset-8 w-[calc(100%+3rem)] h-[calc(100%+3rem)] sm:w-[calc(100%+4rem)] sm:h-[calc(100%+4rem)] opacity-55"
          fill="none"
        >
          <circle
            cx="130"
            cy="130"
            r="122"
            stroke="#42D9FF"
            strokeOpacity="0.22"
            strokeWidth="1"
            strokeDasharray="6 10"
          />
          <path
            d="M 130 8 A 122 122 0 0 1 226 56"
            stroke="#42D9FF"
            strokeOpacity="0.65"
            strokeWidth="1.75"
            strokeLinecap="round"
          />
          <path
            d="M 130 252 A 122 122 0 0 1 34 204"
            stroke="#00D6A3"
            strokeOpacity="0.55"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>

        {/* Orbital Ring A */}
        <div
          className="rq-lp-orbit-a absolute -inset-7 sm:-inset-10 rounded-full border border-[#42D9FF]/45 shadow-[0_0_16px_rgba(66,217,255,0.28)]"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#42D9FF] shadow-[0_0_14px_#42D9FF]" />
        </div>

        {/* Orbital Ring B */}
        <div
          className="rq-lp-orbit-b absolute -inset-10 sm:-inset-14 rounded-full border border-[#398BFF]/35 shadow-[0_0_14px_rgba(57,139,255,0.22)]"
          style={{ transformStyle: 'preserve-3d' }}
        >
          <span className="absolute -bottom-1 left-1/3 w-2 h-2 rounded-full bg-[#00D6A3] shadow-[0_0_12px_#00D6A3]" />
        </div>

        {/* Digital Earth Sphere */}
        <div className="rq-lp-globe-sphere relative w-full h-full rounded-full overflow-hidden">
          {/* Rotating Wireframe & Dotted Continents */}
          <svg viewBox="0 0 200 200" className="rq-lp-globe-meridian w-full h-full" fill="none">
            <defs>
              <pattern id="rq-globe-dots" width="8" height="8" patternUnits="userSpaceOnUse">
                <circle cx="2" cy="2" r="1.1" fill="#42D9FF" fillOpacity="0.45" />
              </pattern>
            </defs>

            {/* Latitude & Longitude Grid */}
            <ellipse cx="100" cy="100" rx="94" ry="34" stroke="#42D9FF" strokeOpacity="0.18" strokeWidth="0.8" />
            <ellipse cx="100" cy="100" rx="94" ry="66" stroke="#42D9FF" strokeOpacity="0.14" strokeWidth="0.8" />
            <ellipse cx="100" cy="100" rx="36" ry="94" stroke="#42D9FF" strokeOpacity="0.2" strokeWidth="0.8" />
            <ellipse cx="100" cy="100" rx="68" ry="94" stroke="#398BFF" strokeOpacity="0.16" strokeWidth="0.8" />
            <line x1="6" y1="100" x2="194" y2="100" stroke="#42D9FF" strokeOpacity="0.22" strokeWidth="0.8" />
            <line x1="100" y1="6" x2="100" y2="194" stroke="#42D9FF" strokeOpacity="0.18" strokeWidth="0.8" />

            {/* Stylized Dotted Continent Silhouettes */}
            <path
              d="M42 66 C56 54, 78 52, 86 68 C90 80, 74 90, 62 94 C48 96, 36 82, 42 66 Z"
              fill="url(#rq-globe-dots)"
            />
            <path
              d="M112 52 C134 46, 158 58, 162 78 C164 96, 142 106, 126 98 C110 90, 102 64, 112 52 Z"
              fill="url(#rq-globe-dots)"
            />
            <path
              d="M78 112 C94 108, 106 122, 98 144 C90 160, 76 156, 72 138 C68 124, 70 114, 78 112 Z"
              fill="url(#rq-globe-dots)"
            />
            <path
              d="M126 114 C144 110, 158 124, 152 142 C146 154, 130 152, 122 138 C116 128, 118 118, 126 114 Z"
              fill="url(#rq-globe-dots)"
            />

            {/* Network Arcs & Glowing Connection Points */}
            <path
              d="M 68 58 Q 98 44 124 74"
              stroke="#42D9FF"
              strokeOpacity="0.55"
              strokeWidth="0.9"
            />
            <path
              d="M 92 108 Q 118 96 142 112"
              stroke="#00D6A3"
              strokeOpacity="0.5"
              strokeWidth="0.9"
            />
            {NETWORK_NODES.map((node, idx) => (
              <g key={idx}>
                <circle
                  cx={node.cx}
                  cy={node.cy}
                  r="4.5"
                  fill="#42D9FF"
                  fillOpacity="0.2"
                />
                <circle
                  cx={node.cx}
                  cy={node.cy}
                  r="2"
                  fill="#67E8F9"
                  style={{ animationDelay: node.delay }}
                />
              </g>
            ))}
          </svg>
        </div>
      </div>

      {/* Vertical Projection Energy Beams */}
      <div className="relative w-32 sm:w-44 h-14 sm:h-16 -mt-3 flex items-center justify-center">
        <div className="rq-lp-beam w-20 sm:w-28 h-full blur-[2px]" />
        <div className="rq-lp-beam absolute w-10 sm:w-14 h-full opacity-80" />

        {/* Floating Digital Particles */}
        {PARTICLES.map((p, idx) => (
          <span
            key={idx}
            className="rq-lp-particle absolute w-1 h-1 rounded-full bg-[#67E8F9] shadow-[0_0_8px_#42D9FF]"
            style={{ left: p.left, bottom: p.bottom, animationDelay: p.delay }}
          />
        ))}
      </div>

      {/* Holographic Projection Platform Base */}
      <div className="relative w-52 sm:w-72 h-12 sm:h-14 -mt-3 flex items-center justify-center">
        <div
          className="absolute inset-x-4 bottom-1 h-8 rounded-full blur-xl opacity-65"
          style={{ background: 'radial-gradient(ellipse, rgba(66, 217, 255, 0.45), transparent 70%)' }}
        />
        <div
          className="absolute w-48 sm:w-64 h-12 rounded-full border border-[#42D9FF]/50 shadow-[0_0_24px_rgba(66,217,255,0.35)]"
          style={{ transform: 'rotateX(76deg)' }}
        />
        <div
          className="rq-lp-platform-ring absolute w-36 sm:w-48 h-10 rounded-full border border-dashed border-[#42D9FF]/70"
        />
        <div
          className="absolute w-24 sm:w-32 h-7 rounded-full border border-[#67E8F9]/80 bg-[#42D9FF]/15 shadow-[0_0_20px_rgba(66,217,255,0.5)]"
          style={{ transform: 'rotateX(76deg)' }}
        />
      </div>
    </motion.div>
  );
}
