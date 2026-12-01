const AMBIENT_PARTICLES = [
  { left: '8%', top: '22%', delay: '0s' },
  { left: '14%', top: '68%', delay: '1.8s' },
  { left: '86%', top: '18%', delay: '0.9s' },
  { left: '92%', top: '74%', delay: '2.7s' },
  { left: '78%', top: '86%', delay: '1.3s' },
  { left: '22%', top: '84%', delay: '3.1s' },
];

export function FloatingSideShields() {
  return (
    <div className="pointer-events-none select-none" aria-hidden="true">
      {/* Slowly Moving Ambient Light Streak */}
      <div className="fixed top-16 left-0 right-0 h-px z-[1] rq-auth-streak opacity-50" />
      <div
        className="fixed bottom-20 left-0 right-0 h-px z-[1] rq-auth-streak opacity-40"
        style={{ animationDelay: '-7s' }}
      />

      {/* Subtle Cyan Glowing Particles */}
      {AMBIENT_PARTICLES.map((particle, idx) => (
        <span
          key={idx}
          className="fixed z-[2] w-1 h-1 rounded-full bg-[#42D9FF] shadow-[0_0_8px_#42D9FF] rq-auth-particle"
          style={{ left: particle.left, top: particle.top, animationDelay: particle.delay }}
        />
      ))}

      {/* Prominent Right-Side Floating Holographic Shield */}
      <div className="hidden xl:flex items-center justify-center fixed right-4 2xl:right-12 top-[26%] z-[5] rq-auth-shield-float opacity-95">
        {/* Soft Pulsing Outer Illumination */}
        <div
          className="absolute inset-2 rounded-full blur-2xl rq-auth-glow-pulse"
          style={{
            background:
              'radial-gradient(circle, rgba(66, 217, 255, 0.22) 0%, rgba(57, 139, 255, 0.1) 48%, transparent 72%)',
          }}
        />

        <svg
          viewBox="0 0 150 150"
          className="relative w-40 h-40 2xl:w-48 2xl:h-48 overflow-visible"
          fill="none"
          style={{ filter: 'drop-shadow(0 0 24px rgba(66, 217, 255, 0.32))' }}
        >
          <defs>
            <linearGradient id="rq-auth-shield-fill" x1="15%" y1="5%" x2="85%" y2="95%">
              <stop offset="0%" stopColor="rgba(66, 217, 255, 0.26)" />
              <stop offset="45%" stopColor="rgba(57, 139, 255, 0.14)" />
              <stop offset="100%" stopColor="rgba(5, 11, 22, 0.88)" />
            </linearGradient>
            <linearGradient id="rq-auth-shield-glass" x1="0%" y1="0%" x2="60%" y2="100%">
              <stop offset="0%" stopColor="rgba(244, 248, 255, 0.25)" />
              <stop offset="55%" stopColor="rgba(66, 217, 255, 0.06)" />
              <stop offset="100%" stopColor="rgba(5, 11, 22, 0)" />
            </linearGradient>
            <linearGradient id="rq-auth-shield-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#67E8F9" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#42D9FF" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#398BFF" stopOpacity="0.5" />
            </linearGradient>
            <filter id="rq-auth-check-glow" x="-40%" y="-40%" width="180%" height="180%">
              <feDropShadow dx="0" dy="0" stdDeviation="2.5" floodColor="#42D9FF" floodOpacity="0.85" />
            </filter>
          </defs>

          {/* Delicate Orbital Rings */}
          <g className="rq-auth-orbit-spin">
            <ellipse
              cx="75"
              cy="76"
              rx="66"
              ry="21"
              transform="rotate(18 75 76)"
              stroke="#42D9FF"
              strokeOpacity="0.45"
              strokeWidth="1"
              strokeDasharray="4 4"
            />
            <circle cx="136" cy="95" r="2.2" fill="#67E8F9" />
          </g>
          <ellipse
            cx="75"
            cy="76"
            rx="62"
            ry="18"
            transform="rotate(-14 75 76)"
            stroke="#398BFF"
            strokeOpacity="0.32"
            strokeWidth="0.9"
          />
          <circle cx="75" cy="76" r="54" stroke="#42D9FF" strokeOpacity="0.16" strokeWidth="0.9" />
          <circle cx="16" cy="90" r="1.8" fill="#398BFF" />

          {/* 3D Glass-Like Shield Body */}
          <path
            d="M75 24 L114 39 V70 C114 96 97.5 116 75 127 C52.5 116 36 96 36 70 V39 L75 24 Z"
            fill="url(#rq-auth-shield-fill)"
            stroke="url(#rq-auth-shield-stroke)"
            strokeWidth="1.6"
          />

          {/* 3D Glass Specular Facet Highlight */}
          <path
            d="M75 26.5 L111.5 40.5 V69 C111.5 76 110 82 108 87 C92 72 64 56 38.5 52 V40.5 L75 26.5 Z"
            fill="url(#rq-auth-shield-glass)"
          />

          {/* Inner Bevel Outline */}
          <path
            d="M75 31.5 L107 44 V69.5 C107 91.5 93.5 108.5 75 118 C56.5 108.5 43 91.5 43 69.5 V44 L75 31.5 Z"
            stroke="#42D9FF"
            strokeOpacity="0.32"
            strokeWidth="1"
          />

          {/* Glowing Cyan Checkmark */}
          <path
            d="M60 75 L70.5 85.5 L91 63.5"
            stroke="#67E8F9"
            strokeWidth="3.1"
            strokeLinecap="round"
            strokeLinejoin="round"
            filter="url(#rq-auth-check-glow)"
          />
        </svg>
      </div>
    </div>
  );
}
