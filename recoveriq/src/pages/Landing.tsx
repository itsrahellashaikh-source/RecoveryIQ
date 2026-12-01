import { useEffect, useState, type MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AnimatePresence,
  MotionConfig,
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
} from 'framer-motion';
import {
  Activity,
  ArrowRight,
  BrainCircuit,
  Building2,
  CheckCircle2,
  Compass,
  CreditCard,
  Eye,
  FileCheck2,
  FileText,
  GitBranch,
  Globe2,
  Landmark,
  Layers,
  MapPin,
  Menu,
  MessageSquareHeart,
  Mic,
  Radar,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { AboutSection } from '../components/marketing/AboutSection';
import { BrandLogo } from '../components/marketing/BrandLogo';
import { DashboardPreview } from '../components/marketing/DashboardPreview';
import { HolographicGlobe } from '../components/marketing/HolographicGlobe';
import { enterDemoWorkspace } from '../services/authService';
import { isDemoAuthEnabled } from '../services/demoMode';
import '../styles/landing.css';

const NAV_LINKS = [
  { label: 'Platform', href: '#platform' },
  { label: 'Features', href: '#features' },
  { label: 'How It Works', href: '#how-it-works' },
  { label: 'Solutions', href: '#solutions' },
  { label: 'About', href: '#about' },
];

const INSTITUTION_CATEGORIES = [
  {
    title: 'Banks',
    description: 'Centralise retail, SME, and secured portfolio recovery with strict audit trails and role-based governance.',
    icon: Landmark,
    tag: 'Retail & SME',
    iconBg: 'bg-[#42D9FF]/10 border-[#42D9FF]/25 text-[#42D9FF]',
  },
  {
    title: 'NBFCs',
    description: 'Accelerate collections across high-velocity lending books with automated risk prioritisation and channel routing.',
    icon: Building2,
    tag: 'High-Velocity',
    iconBg: 'bg-[#398BFF]/12 border-[#398BFF]/25 text-[#398BFF]',
  },
  {
    title: 'Microfinance Institutions',
    description: 'Empower field officers with regional territory visibility, multilingual note capture, and structured promise tracking.',
    icon: Globe2,
    tag: 'Field-First',
    iconBg: 'bg-[#00D6A3]/10 border-[#00D6A3]/25 text-[#00D6A3]',
  },
  {
    title: 'Lending & Credit Institutions',
    description: 'Unify digital outreach and field operations under one consistent operational trail from day-one delinquency to resolution.',
    icon: Wallet,
    tag: 'Full Lifecycle',
    iconBg: 'bg-[#42D9FF]/10 border-[#398BFF]/25 text-[#42D9FF]',
  },
];

type CapabilityVizType = 'risk' | 'routing' | 'field' | 'sentiment' | 'monitoring' | 'audit';

const PLATFORM_FEATURES: Array<{
  title: string;
  description: string;
  icon: typeof BrainCircuit;
  accent: string;
  category: string;
  vizType: CapabilityVizType;
}> = [
  {
    title: 'AI-Powered Risk Assessment',
    description: 'Analyse repayment behaviour and borrower information to prioritise overdue accounts with explainable risk scores.',
    icon: BrainCircuit,
    accent: 'text-[#42D9FF] bg-[#42D9FF]/10 border-[#42D9FF]/25',
    category: 'Risk Engine',
    vizType: 'risk',
  },
  {
    title: 'Intelligent Recovery Routing',
    description: 'Direct cases to the most suitable recovery channel based on borrower risk and recovery requirements.',
    icon: GitBranch,
    accent: 'text-[#398BFF] bg-[#398BFF]/12 border-[#398BFF]/25',
    category: 'Orchestration',
    vizType: 'routing',
  },
  {
    title: 'Smart Field Operations',
    description: 'Enable GPS-tracked visits, agent allocation, multilingual voice notes and offline access.',
    icon: MapPin,
    accent: 'text-[#00D6A3] bg-[#00D6A3]/10 border-[#00D6A3]/25',
    category: 'Field Mobility',
    vizType: 'field',
  },
  {
    title: 'Borrower Sentiment Intelligence',
    description: 'Capture borrower feedback and interactions through typed or multilingual voice-based notes.',
    icon: MessageSquareHeart,
    accent: 'text-[#398BFF] bg-[#398BFF]/12 border-[#398BFF]/25',
    category: 'Voice & NLP',
    vizType: 'sentiment',
  },
  {
    title: 'Real-Time Recovery Monitoring',
    description: 'Track payments, promises-to-pay, escalations and collection performance through centralised dashboards.',
    icon: Activity,
    accent: 'text-[#42D9FF] bg-[#42D9FF]/10 border-[#42D9FF]/25',
    category: 'Telemetry',
    vizType: 'monitoring',
  },
  {
    title: 'Audit & Compliance',
    description: 'Maintain timestamped activities, role-based access and a transparent recovery history.',
    icon: FileCheck2,
    accent: 'text-[#00D6A3] bg-[#00D6A3]/10 border-[#00D6A3]/25',
    category: 'Governance',
    vizType: 'audit',
  },
];

function CapabilityVisual({ type }: { type: CapabilityVizType }) {
  switch (type) {
    case 'risk':
      return (
        <div className="mt-5 pt-4 border-t border-[#1C3045]/70" aria-hidden="true">
          <div className="flex items-center justify-between text-[10px] rq-lp-mono text-[#61758F] mb-2">
            <span>RISK TIER DISTRIBUTION</span>
            <span className="text-[#42D9FF]/80">EXPLAINABLE</span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            <div className="h-1.5 rounded-full bg-[#00D6A3]/45 group-hover:bg-[#00D6A3]/80 transition-colors" />
            <div className="h-1.5 rounded-full bg-[#398BFF]/55 group-hover:bg-[#398BFF]/90 transition-colors" />
            <div className="h-1.5 rounded-full bg-[#42D9FF]/65 group-hover:bg-[#42D9FF] transition-colors" />
          </div>
        </div>
      );
    case 'routing':
      return (
        <div className="mt-5 pt-4 border-t border-[#1C3045]/70" aria-hidden="true">
          <div className="flex items-center justify-between text-[10px] rq-lp-mono text-[#61758F] mb-2">
            <span>CHANNEL TOPOLOGY</span>
            <span className="text-[#398BFF]/90">MULTI-PATH</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#42D9FF] ring-2 ring-[#42D9FF]/25 shrink-0" />
            <span className="h-px flex-1 bg-gradient-to-r from-[#42D9FF]/60 to-[#398BFF]/50" />
            <span className="px-1.5 py-0.5 rounded bg-[#081321] border border-[#1C3045] text-[9px] rq-lp-mono text-[#91A6C0]">
              DIGITAL
            </span>
            <span className="h-px w-3 bg-[#1C3045]" />
            <span className="px-1.5 py-0.5 rounded bg-[#081321] border border-[#1C3045] text-[9px] rq-lp-mono text-[#91A6C0]">
              FIELD
            </span>
          </div>
        </div>
      );
    case 'field':
      return (
        <div className="mt-5 pt-4 border-t border-[#1C3045]/70" aria-hidden="true">
          <div className="flex items-center justify-between text-[10px] rq-lp-mono text-[#61758F] mb-2">
            <span>GPS ROUTE TRAIL</span>
            <span className="text-[#00D6A3]/85">OFFLINE READY</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-[#00D6A3] ring-2 ring-[#00D6A3]/25 shrink-0" />
            <span className="flex-1 border-b border-dashed border-[#00D6A3]/45 group-hover:border-[#00D6A3]/80 transition-colors" />
            <span className="w-2 h-2 rounded-full border border-[#42D9FF] bg-[#081321] shrink-0" />
          </div>
        </div>
      );
    case 'sentiment':
      return (
        <div className="mt-5 pt-4 border-t border-[#1C3045]/70" aria-hidden="true">
          <div className="flex items-center justify-between text-[10px] rq-lp-mono text-[#61758F] mb-2">
            <span>VOICE SIGNAL</span>
            <span className="text-[#398BFF]/90">MULTILINGUAL</span>
          </div>
          <div className="flex items-end gap-1 h-4">
            {[45, 85, 60, 95, 50, 75, 40].map((height, i) => (
              <span
                key={i}
                style={{ height: `${height}%` }}
                className="w-1.5 rounded-full bg-gradient-to-t from-[#398BFF]/50 to-[#42D9FF]/80 group-hover:from-[#398BFF] group-hover:to-[#42D9FF] transition-all"
              />
            ))}
          </div>
        </div>
      );
    case 'monitoring':
      return (
        <div className="mt-5 pt-4 border-t border-[#1C3045]/70" aria-hidden="true">
          <div className="flex items-center justify-between text-[10px] rq-lp-mono text-[#61758F] mb-1.5">
            <span>ACTIVITY WAVEFORM</span>
            <span className="text-[#42D9FF]/85">STREAM</span>
          </div>
          <svg viewBox="0 0 120 20" className="w-full h-4 overflow-visible" fill="none">
            <polyline
              points="0,15 18,12 32,16 48,7 64,11 80,5 98,9 120,3"
              stroke="#42D9FF"
              strokeOpacity="0.65"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </div>
      );
    case 'audit':
      return (
        <div className="mt-5 pt-4 border-t border-[#1C3045]/70" aria-hidden="true">
          <div className="flex items-center justify-between text-[10px] rq-lp-mono text-[#61758F] mb-2">
            <span>VERIFICATION TRAIL</span>
            <span className="text-[#00D6A3]/85">TIMESTAMPED</span>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full bg-[#00D6A3]" />
            <span className="h-px flex-1 bg-[#1C3045]" />
            <span className="w-2 h-2 rounded-full bg-[#00D6A3]/80" />
            <span className="h-px flex-1 bg-[#1C3045]" />
            <span className="w-2 h-2 rounded-full bg-[#42D9FF]" />
          </div>
        </div>
      );
  }
}

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Assess',
    description: 'Understand overdue accounts and prioritise recovery cases.',
    icon: Radar,
    accent: 'text-[#42D9FF] bg-[#42D9FF]/10 border-[#42D9FF]/30',
    dotClass: 'bg-[#42D9FF]',
    hoverRotate: -6,
  },
  {
    step: '02',
    title: 'Strategise',
    description: 'Identify the right recovery channel and assign suitable resources.',
    icon: Compass,
    accent: 'text-[#398BFF] bg-[#398BFF]/12 border-[#398BFF]/30',
    dotClass: 'bg-[#398BFF]',
    hoverRotate: 12,
  },
  {
    step: '03',
    title: 'Execute',
    description: 'Manage digital outreach, field visits and borrower interactions.',
    icon: Zap,
    accent: 'text-[#00D6A3] bg-[#00D6A3]/10 border-[#00D6A3]/30',
    dotClass: 'bg-[#00D6A3]',
    hoverRotate: -4,
  },
  {
    step: '04',
    title: 'Monitor',
    description: 'Track recovery progress, payments and performance in real time.',
    icon: Activity,
    accent: 'text-[#42D9FF] bg-[#42D9FF]/10 border-[#398BFF]/30',
    dotClass: 'bg-[#42D9FF]',
    hoverRotate: 0,
  },
];

const DIFFERENTIATORS = [
  { text: 'One unified borrower case record.', icon: FileText },
  { text: 'Explainable risk intelligence.', icon: BrainCircuit },
  { text: 'Multilingual voice-to-insight capture.', icon: Mic },
  { text: 'GPS-authenticated field activity.', icon: MapPin },
  { text: 'Gateway-verified payment status.', icon: CreditCard },
  { text: 'End-to-end operational visibility.', icon: Eye },
];

type FooterDocKey = 'about' | 'contact' | 'privacy' | 'terms' | null;

const FOOTER_DOCS: Record<Exclude<FooterDocKey, null>, { title: string; body: string }> = {
  about: {
    title: 'About RecoverIQ',
    body: 'RecoverIQ is an enterprise B2B debt collection and recovery intelligence platform built for banks, NBFCs, microfinance institutions, and credit providers. Designed around the principle "One Case. One Trail. Full Visibility.", RecoverIQ unifies risk prioritisation, field operations, digital outreach, and audit governance.',
  },
  contact: {
    title: 'Institution Inquiries',
    body: 'To onboard your financial institution, create an institutional account via the Register Institution page or sign in to explore the interactive demonstration workspace. Backend API endpoints can be configured via VITE_API_BASE_URL.',
  },
  privacy: {
    title: 'Privacy Policy',
    body: 'In this frontend demonstration environment, all portfolio records are clearly labeled SYNTHETIC_DEMO and no real borrower data or personal credentials are stored or transmitted. Production deployments require institutional data processing agreements and encrypted backend storage.',
  },
  terms: {
    title: 'Terms of Service',
    body: 'RecoverIQ is intended exclusively for authorised personnel of banks, NBFCs, microfinance institutions, and licensed credit providers. Individual consumer borrowers cannot register or access internal recovery operations.',
  },
};

const HERO_LINE_1 = ['Intelligent', 'Recovery.'];
const HERO_LINE_2 = ['Stronger', 'Financial', 'Outcomes.'];

const sectionReveal = {
  hidden: { opacity: 0, y: 22 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.55, ease: [0.22, 1, 0.36, 1] as const },
  },
};

export function Landing() {
  const navigate = useNavigate();
  const prefersReducedMotion = useReducedMotion();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeDoc, setActiveDoc] = useState<FooterDocKey>(null);
  const [hoveredNav, setHoveredNav] = useState<string | null>(null);
  const [activeStage, setActiveStage] = useState<number>(0);

  const { scrollYProgress } = useScroll();
  const smoothProgress = useSpring(scrollYProgress, { stiffness: 200, damping: 30, restDelta: 0.001 });

  const mouseX = useMotionValue(50);
  const mouseY = useMotionValue(24);
  const smoothX = useSpring(mouseX, { stiffness: 120, damping: 24 });
  const smoothY = useSpring(mouseY, { stiffness: 120, damping: 24 });
  const spotlightBg = useMotionTemplate`radial-gradient(680px circle at ${smoothX}% ${smoothY}%, rgba(56, 189, 248, 0.14), transparent 65%)`;

  useEffect(() => {
    if (!activeDoc) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setActiveDoc(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeDoc]);

  const scrollToSection = (href: string) => {
    setMobileMenuOpen(false);
    const id = href.replace('#', '');
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
    }
  };

  const handleHeroMouseMove = (event: MouseEvent<HTMLElement>) => {
    if (prefersReducedMotion) return;
    const rect = event.currentTarget.getBoundingClientRect();
    mouseX.set(((event.clientX - rect.left) / rect.width) * 100);
    mouseY.set(((event.clientY - rect.top) / rect.height) * 100);
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen rq-lp-root text-slate-100 overflow-x-hidden selection:bg-cyan-400/25 selection:text-cyan-100">
        {/* Continuous Entire-Page Futuristic Background */}
        <div className="rq-lp-page-bg" aria-hidden="true" />

        {/* Scroll Telemetry Bar */}
        <motion.div
          style={{ scaleX: smoothProgress, transformOrigin: '0%' }}
          className="fixed top-0 left-0 right-0 h-[2px] z-50 bg-gradient-to-r from-cyan-400 via-sky-400 to-teal-300 pointer-events-none"
          aria-hidden="true"
        />

        {/* A. Sticky Navigation Bar */}
        <header className="sticky top-0 z-40 border-b border-slate-800/75 bg-[#020611]/65 backdrop-blur-xl">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
            <BrandLogo to="/" />

            <nav
              className="hidden md:flex items-center gap-1"
              aria-label="Primary navigation"
              onMouseLeave={() => setHoveredNav(null)}
            >
              {NAV_LINKS.map((item) => (
                <button
                  key={item.href}
                  type="button"
                  onClick={() => scrollToSection(item.href)}
                  onMouseEnter={() => setHoveredNav(item.href)}
                  onFocus={() => setHoveredNav(item.href)}
                  className="relative px-3.5 py-2 text-sm font-medium text-slate-300 hover:text-white rounded-lg transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                >
                  {hoveredNav === item.href && (
                    <motion.span
                      layoutId="rq-lp-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className="absolute inset-0 rounded-lg bg-white/[0.06] border border-cyan-400/20"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="hidden md:flex items-center gap-3">
              <Link
                to="/login"
                className="rq-lp-btn-secondary px-4 py-2 text-sm font-medium text-slate-200 hover:text-white rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                Login
              </Link>
              <Link
                to="/register"
                className="rq-lp-btn-primary px-4 py-2 text-sm font-semibold text-slate-950 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              >
                Register Institution
              </Link>
            </div>

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800/70 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
              aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              aria-expanded={mobileMenuOpen}
            >
              {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>

          {/* Mobile Menu */}
          <AnimatePresence>
            {mobileMenuOpen && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.22 }}
                className="md:hidden overflow-hidden border-t border-slate-800/80 bg-[#050C1A]/95 backdrop-blur-xl"
              >
                <div className="px-4 py-4 space-y-3">
                  <div className="flex flex-col space-y-1">
                    {NAV_LINKS.map((item) => (
                      <button
                        key={item.href}
                        type="button"
                        onClick={() => scrollToSection(item.href)}
                        className="text-left px-3 py-2.5 rounded-lg text-sm font-medium text-slate-300 hover:text-white hover:bg-slate-800/60 transition-colors"
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                  <div className="pt-3 border-t border-slate-800/80 flex flex-col gap-2">
                    <Link
                      to="/login"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full text-center px-4 py-2.5 text-sm font-medium text-slate-200 border border-slate-700 rounded-lg hover:bg-slate-800/50 transition-colors"
                    >
                      Login
                    </Link>
                    <Link
                      to="/register"
                      onClick={() => setMobileMenuOpen(false)}
                      className="w-full text-center px-4 py-2.5 text-sm font-semibold text-slate-950 bg-gradient-to-r from-cyan-400 to-sky-400 rounded-lg"
                    >
                      Register Institution
                    </Link>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </header>

        <main className="relative z-10">
          {/* B. Hero Section */}
          <section
            id="platform"
            onMouseMove={handleHeroMouseMove}
            className="relative pt-16 pb-20 sm:pt-24 sm:pb-28 rq-lp-divider overflow-hidden"
          >
            {/* Layered Ambient Grid, Particles & Cursor Spotlight */}
            <div className="pointer-events-none absolute inset-0 rq-lp-grid" aria-hidden="true" />
            <div className="pointer-events-none absolute inset-0 rq-lp-particles" aria-hidden="true" />
            <motion.div
              className="pointer-events-none absolute inset-0"
              style={{ background: spotlightBg }}
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute -top-24 left-1/4 w-80 h-80 rounded-full bg-cyan-500/12 blur-3xl rq-lp-orb"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute top-28 right-1/5 w-96 h-96 rounded-full bg-blue-600/10 blur-3xl rq-lp-orb"
              style={{ animationDelay: '-4.5s' }}
              aria-hidden="true"
            />

            {/* Decorative Holographic Globe Backdrop */}
            <div
              className="pointer-events-none absolute top-8 sm:top-6 left-1/2 -translate-x-1/2 z-[1] opacity-40 sm:opacity-45 lg:opacity-50"
              aria-hidden="true"
            >
              <HolographicGlobe />
            </div>

            {/* Decorative Right-Side Floating Holographic Shield */}
            <div
              className="pointer-events-none select-none hidden xl:flex items-center justify-center absolute right-3 2xl:right-10 top-16 z-[2] rq-lp-hero-shield opacity-95"
              aria-hidden="true"
            >
              {/* Soft Outer Radial Glow */}
              <div
                className="absolute inset-2 rounded-full blur-2xl opacity-75"
                style={{
                  background:
                    'radial-gradient(circle, rgba(66, 217, 255, 0.22) 0%, rgba(57, 139, 255, 0.1) 48%, transparent 72%)',
                }}
              />

              <svg
                viewBox="0 0 150 150"
                className="relative w-44 h-44 2xl:w-52 2xl:h-52 overflow-visible"
                fill="none"
                style={{ filter: 'drop-shadow(0 0 26px rgba(66, 217, 255, 0.34))' }}
              >
                <defs>
                  <linearGradient id="rq-lp-shield-fill" x1="15%" y1="5%" x2="85%" y2="95%">
                    <stop offset="0%" stopColor="rgba(66, 217, 255, 0.26)" />
                    <stop offset="45%" stopColor="rgba(57, 139, 255, 0.14)" />
                    <stop offset="100%" stopColor="rgba(5, 13, 24, 0.88)" />
                  </linearGradient>
                  <linearGradient id="rq-lp-shield-glass" x1="0%" y1="0%" x2="60%" y2="100%">
                    <stop offset="0%" stopColor="rgba(244, 248, 255, 0.26)" />
                    <stop offset="55%" stopColor="rgba(66, 217, 255, 0.06)" />
                    <stop offset="100%" stopColor="rgba(5, 13, 24, 0)" />
                  </linearGradient>
                  <linearGradient id="rq-lp-shield-stroke" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#67E8F9" stopOpacity="0.95" />
                    <stop offset="50%" stopColor="#42D9FF" stopOpacity="0.8" />
                    <stop offset="100%" stopColor="#398BFF" stopOpacity="0.5" />
                  </linearGradient>
                  <filter id="rq-lp-check-glow" x="-40%" y="-40%" width="180%" height="180%">
                    <feDropShadow dx="0" dy="0" stdDeviation="2.6" floodColor="#42D9FF" floodOpacity="0.85" />
                  </filter>
                </defs>

                {/* Delicate Dual Orbital Rings */}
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
                <circle cx="136" cy="95" r="2.2" fill="#67E8F9" />
                <circle cx="16" cy="90" r="1.8" fill="#398BFF" />

                {/* 3D Glass Shield Outer Body */}
                <path
                  d="M75 24 L114 39 V70 C114 96 97.5 116 75 127 C52.5 116 36 96 36 70 V39 L75 24 Z"
                  fill="url(#rq-lp-shield-fill)"
                  stroke="url(#rq-lp-shield-stroke)"
                  strokeWidth="1.6"
                />

                {/* 3D Glass Specular Facet Highlight */}
                <path
                  d="M75 26.5 L111.5 40.5 V69 C111.5 76 110 82 108 87 C92 72 64 56 38.5 52 V40.5 L75 26.5 Z"
                  fill="url(#rq-lp-shield-glass)"
                />

                {/* Inner Bevel Outline */}
                <path
                  d="M75 31.5 L107 44 V69.5 C107 91.5 93.5 108.5 75 118 C56.5 108.5 43 91.5 43 69.5 V44 L75 31.5 Z"
                  stroke="#42D9FF"
                  strokeOpacity="0.32"
                  strokeWidth="1"
                />

                {/* Clearly Visible Glowing Cyan Checkmark */}
                <path
                  d="M60 75 L70.5 85.5 L91 63.5"
                  stroke="#67E8F9"
                  strokeWidth="3.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  filter="url(#rq-lp-check-glow)"
                />
              </svg>
            </div>

            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="max-w-4xl mx-auto text-center">
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.45 }}
                  className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-cyan-400/10 border border-cyan-400/30 text-xs font-medium text-cyan-200 mb-7 shadow-[0_0_28px_-8px_rgba(56,189,248,0.5)]"
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-cyan-300 animate-pulse" aria-hidden="true" />
                  <Sparkles size={13} className="text-cyan-300" />
                  <span>One Case. One Trail. Full Visibility.</span>
                </motion.div>

                <h1 className="rq-lp-hero-title font-bold text-white">
                  <span className="block">
                    {HERO_LINE_1.map((word, idx) => (
                      <motion.span
                        key={word}
                        initial={{ opacity: 0, y: 18 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.5, delay: 0.06 + idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                        className="inline-block mr-[0.26em] last:mr-0"
                      >
                        {word}
                      </motion.span>
                    ))}
                  </span>
                  <span className="block mt-1">
                    {HERO_LINE_2.map((word, idx) => (
                      <motion.span
                        key={word}
                        initial={{ opacity: 0, y: 20 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.55, delay: 0.2 + idx * 0.07, ease: [0.22, 1, 0.36, 1] }}
                        className="inline-block mr-[0.26em] last:mr-0 rq-lp-gradient-text"
                      >
                        {word}
                      </motion.span>
                    ))}
                  </span>
                </h1>

                <motion.p
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.35 }}
                  className="mt-6 text-base sm:text-lg text-slate-300/95 leading-relaxed max-w-2xl mx-auto"
                >
                  Transform debt collection with AI-powered risk intelligence, smarter recovery strategies and complete operational visibility — built for banks and NBFCs.
                </motion.p>

                <motion.div
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.5, delay: 0.42 }}
                  className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5"
                >
                  <button
                    type="button"
                    onClick={() => navigate('/register')}
                    className="group rq-lp-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl text-slate-950 font-semibold text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    Register Your Institution
                    <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (isDemoAuthEnabled()) {
                        enterDemoWorkspace();
                        navigate('/dashboard');
                      } else {
                        navigate('/login');
                      }
                    }}
                    className="rq-lp-btn-secondary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl text-slate-100 font-medium text-sm cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    {isDemoAuthEnabled() ? 'Explore Demo Workspace' : 'Sign In to Portal'}
                  </button>
                </motion.div>
              </div>

              {/* Product Preview */}
              <div className="mt-14 sm:mt-16 max-w-5xl mx-auto">
                <DashboardPreview />
              </div>
            </div>
          </section>

          {/* C. Trust / Audience Section */}
          <section id="solutions" className="relative py-20 sm:py-24 rq-lp-divider bg-[#081321]/50 backdrop-blur-[2px] overflow-hidden">
            <div
              className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[540px] h-40 rounded-full bg-[#42D9FF]/6 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                variants={sectionReveal}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.25 }}
                className="text-center max-w-2xl mx-auto mb-14"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#42D9FF] rq-lp-mono mb-3">
                  Enterprise Lending Operations
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold text-[#F4F8FF] rq-lp-display tracking-tight">
                  Built for Financial Institutions
                </h2>
                <p className="text-sm sm:text-base text-[#91A6C0] mt-3.5 leading-relaxed">
                  Designed exclusively for institutional collection teams, field managers, and risk executives.
                </p>
              </motion.div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                {INSTITUTION_CATEGORIES.map((cat, idx) => {
                  const Icon = cat.icon;
                  return (
                    <motion.div
                      key={cat.title}
                      initial={{ opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.2 }}
                      transition={{ duration: 0.45, delay: idx * 0.07, ease: [0.22, 1, 0.36, 1] }}
                      whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                      className="group rq-lp-inst-card rounded-2xl p-6 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-2 mb-5">
                          <div
                            className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-all duration-300 group-hover:scale-105 group-hover:shadow-[0_0_20px_-6px_rgba(66,217,255,0.45)] ${cat.iconBg}`}
                          >
                            <Icon size={20} />
                          </div>
                          <span className="text-[11px] rq-lp-mono font-semibold text-[#61758F] group-hover:text-[#42D9FF] transition-colors">
                            0{idx + 1}
                          </span>
                        </div>
                        <h3 className="text-lg font-semibold text-[#F4F8FF] rq-lp-display leading-snug">
                          {cat.title}
                        </h3>
                        <p className="text-xs sm:text-sm text-[#91A6C0] mt-2.5 leading-relaxed">
                          {cat.description}
                        </p>
                      </div>

                      <div className="mt-6 pt-3.5 border-t border-[#1C3045]/75 flex items-center justify-between">
                        <span className="text-[10px] rq-lp-mono uppercase tracking-wider text-[#61758F] group-hover:text-[#91A6C0] transition-colors">
                          {cat.tag}
                        </span>
                        <span className="w-1.5 h-1.5 rounded-full bg-[#1C3045] group-hover:bg-[#42D9FF] transition-colors" />
                      </div>
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* D. Platform Features */}
          <section id="features" className="relative py-20 sm:py-24 rq-lp-divider bg-[#050B16]/45 overflow-hidden">
            <div
              className="pointer-events-none absolute top-10 left-0 w-96 h-48 rounded-full bg-[#398BFF]/6 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                variants={sectionReveal}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.25 }}
                className="max-w-2xl mb-14"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#42D9FF] rq-lp-mono mb-3">
                  Core Capabilities
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold text-[#F4F8FF] rq-lp-display tracking-tight">
                  Every Recovery Workflow, Unified
                </h2>
                <p className="text-sm sm:text-base text-[#91A6C0] mt-3.5 leading-relaxed">
                  Replace fragmented spreadsheets and disconnected field updates with an explainable, auditable recovery operating system.
                </p>
              </motion.div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {PLATFORM_FEATURES.map((feature, idx) => {
                  const Icon = feature.icon;
                  return (
                    <motion.div
                      key={feature.title}
                      initial={{ opacity: 0, y: 18 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.15 }}
                      transition={{ duration: 0.45, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                      whileHover={prefersReducedMotion ? undefined : { y: -4 }}
                      className="group rq-lp-cap-card rounded-2xl p-6 sm:p-7 flex flex-col justify-between"
                    >
                      <div>
                        <div className="flex items-center justify-between gap-3 mb-5">
                          <div
                            className={`w-11 h-11 rounded-xl border flex items-center justify-center transition-all duration-300 group-hover:scale-105 ${feature.accent}`}
                          >
                            <Icon size={20} />
                          </div>
                          <span className="text-[10px] rq-lp-mono uppercase tracking-wider text-[#91A6C0] px-2.5 py-1 rounded-md bg-[#081321] border border-[#1C3045] group-hover:border-[#42D9FF]/35 transition-colors">
                            {feature.category}
                          </span>
                        </div>
                        <h3 className="text-lg font-semibold text-[#F4F8FF] rq-lp-display">
                          {feature.title}
                        </h3>
                        <p className="text-sm text-[#91A6C0] mt-2.5 leading-relaxed">
                          {feature.description}
                        </p>
                      </div>

                      <CapabilityVisual type={feature.vizType} />
                    </motion.div>
                  );
                })}
              </div>
            </div>
          </section>

          {/* E. How It Works */}
          <section id="how-it-works" className="relative py-20 sm:py-24 rq-lp-divider bg-[#081321]/50 backdrop-blur-[2px] overflow-hidden">
            <div
              className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[560px] h-44 rounded-full bg-[#42D9FF]/6 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                variants={sectionReveal}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.25 }}
                className="text-center max-w-2xl mx-auto mb-14"
              >
                <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#42D9FF] rq-lp-mono mb-3">
                  Operational Lifecycle
                </p>
                <h2 className="text-3xl sm:text-4xl font-bold text-[#F4F8FF] rq-lp-display tracking-tight">
                  How RecoverIQ Works
                </h2>
                <p className="text-sm sm:text-base text-[#91A6C0] mt-3.5 leading-relaxed">
                  A structured four-stage loop from delinquency detection to verified resolution.
                </p>
              </motion.div>

              <div className="relative">
                {/* Desktop Connected Horizontal Timeline Rail */}
                <div className="hidden lg:block absolute top-11 left-[12%] right-[12%] h-px bg-[#1C3045]" aria-hidden="true" />
                <motion.div
                  initial={prefersReducedMotion ? false : { scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true, amount: 0.35 }}
                  transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
                  style={{ transformOrigin: 'left' }}
                  className="hidden lg:block absolute top-11 left-[12%] right-[12%] h-[2px] bg-gradient-to-r from-[#42D9FF]/70 via-[#398BFF]/65 to-[#00D6A3]/70 pointer-events-none"
                  aria-hidden="true"
                />

                {/* Mobile Vertical Timeline Rail */}
                <div
                  className="lg:hidden absolute top-6 bottom-6 left-4 w-px bg-gradient-to-b from-[#42D9FF]/50 via-[#398BFF]/40 to-[#00D6A3]/50 pointer-events-none"
                  aria-hidden="true"
                />

                <div className="grid grid-cols-1 lg:grid-cols-4 gap-5 lg:gap-6 pl-10 lg:pl-0">
                  {WORKFLOW_STEPS.map((item, idx) => {
                    const StageIcon = item.icon;
                    const isActive = activeStage === idx;
                    return (
                      <motion.div
                        key={item.step}
                        initial={{ opacity: 0, y: 20 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.2 }}
                        transition={{ duration: 0.45, delay: idx * 0.09, ease: [0.22, 1, 0.36, 1] }}
                        whileHover={prefersReducedMotion ? undefined : { y: -5 }}
                        onMouseEnter={() => setActiveStage(idx)}
                        onFocus={() => setActiveStage(idx)}
                        data-active={isActive}
                        className="group relative rq-lp-stage-card rounded-2xl p-6 flex flex-col justify-between"
                      >
                        {/* Mobile Vertical Timeline Node */}
                        <span
                          className={`lg:hidden absolute -left-[30px] top-7 w-3 h-3 rounded-full ring-4 ring-[#081321] transition-transform duration-200 ${
                            isActive ? `${item.dotClass} scale-110` : 'bg-[#1C3045] group-hover:bg-[#42D9FF]'
                          }`}
                          aria-hidden="true"
                        />

                        <div>
                          <div className="flex items-center justify-between gap-2 mb-5">
                            <span className="text-[11px] rq-lp-mono font-bold text-[#42D9FF] tracking-widest">
                              {item.step} — {item.title.toUpperCase()}
                            </span>
                            <motion.div
                              whileHover={prefersReducedMotion ? undefined : { rotate: item.hoverRotate, scale: 1.08 }}
                              transition={{ type: 'spring', stiffness: 320, damping: 20 }}
                              className={`w-10 h-10 rounded-xl border flex items-center justify-center transition-shadow duration-300 group-hover:shadow-[0_0_20px_-6px_rgba(66,217,255,0.45)] ${item.accent}`}
                            >
                              <StageIcon size={18} />
                            </motion.div>
                          </div>

                          <h3 className="text-xl font-bold text-[#F4F8FF] rq-lp-display mb-2">
                            {item.title}
                          </h3>
                          <p className="text-sm text-[#91A6C0] leading-relaxed">
                            {item.description}
                          </p>
                        </div>

                        <div className="mt-6 pt-4 border-t border-[#1C3045]/80 flex items-center justify-between text-[11px] rq-lp-mono text-[#61758F]">
                          <span className="group-hover:text-[#91A6C0] transition-colors">Stage {item.step}</span>
                          <div className="flex items-center gap-2">
                            <span
                              className={`w-2 h-2 rounded-full transition-colors ${
                                isActive ? item.dotClass : 'bg-[#1C3045] group-hover:bg-[#42D9FF]'
                              }`}
                            />
                            <Layers size={13} className="text-[#42D9FF]/70 group-hover:text-[#42D9FF] transition-colors" />
                          </div>
                        </div>
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* F. Platform Differentiators */}
          <section className="relative py-20 sm:py-24 rq-lp-divider bg-[#050B16]/45 overflow-hidden">
            <div
              className="pointer-events-none absolute -left-24 top-1/2 -translate-y-1/2 w-80 h-80 rounded-full bg-[#00D6A3]/6 blur-3xl"
              aria-hidden="true"
            />
            <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
                <motion.div
                  variants={sectionReveal}
                  initial="hidden"
                  whileInView="visible"
                  viewport={{ once: true, amount: 0.25 }}
                  className="lg:col-span-5 relative"
                >
                  <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.22em] text-[#42D9FF] rq-lp-mono mb-3">
                    <span className="w-6 h-px bg-gradient-to-r from-[#42D9FF] to-[#00D6A3]" aria-hidden="true" />
                    Why RecoverIQ
                  </div>
                  <h2 className="text-3xl sm:text-4xl font-bold text-[#F4F8FF] rq-lp-display leading-tight tracking-tight">
                    Built for Accountability at Enterprise Scale
                  </h2>
                  <p className="text-sm sm:text-base text-[#91A6C0] mt-4 leading-relaxed">
                    Every risk score, agent assignment, borrower note, and payment status is tied to a single transparent case record.
                  </p>

                  {/* Decorative Structural Control Indicator */}
                  <div className="mt-7 pt-6 border-t border-[#1C3045]/75 flex items-center gap-4 text-[11px] rq-lp-mono text-[#61758F]">
                    <span className="inline-flex items-center gap-1.5 text-[#00D6A3]">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#00D6A3]" />
                      UNIFIED CASE RECORD
                    </span>
                    <span className="text-[#1C3045]">•</span>
                    <span>AUDIT-READY TRAIL</span>
                  </div>
                </motion.div>

                <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {DIFFERENTIATORS.map((diff, idx) => {
                    const DiffIcon = diff.icon;
                    return (
                      <motion.div
                        key={diff.text}
                        initial={{ opacity: 0, y: 16 }}
                        whileInView={{ opacity: 1, y: 0 }}
                        viewport={{ once: true, amount: 0.2 }}
                        transition={{ duration: 0.4, delay: idx * 0.06, ease: [0.22, 1, 0.36, 1] }}
                        whileHover={prefersReducedMotion ? undefined : { x: 4 }}
                        className="group rq-lp-tile flex items-start justify-between gap-3 p-4 sm:p-5 rounded-xl"
                      >
                        <div className="flex items-start gap-3">
                          <div className="w-8 h-8 rounded-lg bg-[#081321] border border-[#1C3045] group-hover:border-[#00D6A3]/40 flex items-center justify-center text-[#00D6A3] shrink-0 transition-all duration-200 group-hover:scale-105">
                            <DiffIcon size={15} />
                          </div>
                          <div>
                            <span className="block text-[10px] rq-lp-mono text-[#61758F] mb-0.5">
                              0{idx + 1}
                            </span>
                            <span className="text-sm font-medium text-[#F4F8FF] group-hover:text-white transition-colors leading-snug">
                              {diff.text}
                            </span>
                          </div>
                        </div>
                        <CheckCircle2
                          size={16}
                          className="text-[#00D6A3]/70 group-hover:text-[#00D6A3] shrink-0 mt-1 transition-transform duration-200 group-hover:scale-110"
                        />
                      </motion.div>
                    );
                  })}
                </div>
              </div>
            </div>
          </section>

          {/* F2. Comprehensive About Section */}
          <AboutSection />

          {/* G. Final CTA */}
          <section className="py-20 sm:py-24 bg-[#050B16]/40">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8">
              <motion.div
                variants={sectionReveal}
                initial="hidden"
                whileInView="visible"
                viewport={{ once: true, amount: 0.25 }}
                className="rq-lp-cta-frame rounded-3xl p-8 sm:p-14 text-center relative overflow-hidden"
              >
                <div className="pointer-events-none absolute inset-0 rq-lp-grid opacity-55" aria-hidden="true" />
                <div className="h-px w-full bg-gradient-to-r from-transparent via-[#42D9FF]/65 to-transparent absolute top-0 inset-x-0" />
                <div
                  className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[460px] h-56 rounded-full bg-[#42D9FF]/14 blur-3xl rq-lp-orb"
                  aria-hidden="true"
                />

                <div className="relative z-10 max-w-2xl mx-auto">
                  <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[#42D9FF]/10 border border-[#42D9FF]/30 text-xs font-medium text-[#42D9FF] mb-6 shadow-[0_0_24px_-8px_rgba(66,217,255,0.45)]">
                    <ShieldCheck size={13} />
                    Enterprise Recovery Platform
                  </div>
                  <h2 className="text-3xl sm:text-4xl lg:text-[42px] font-bold text-[#F4F8FF] rq-lp-display tracking-tight leading-tight">
                    Make Every Recovery Action Count.
                  </h2>
                  <p className="text-sm sm:text-base text-[#91A6C0] mt-4 leading-relaxed">
                    Bring intelligence, accountability and visibility into every stage of your recovery operations.
                  </p>
                  <div className="mt-9 flex flex-col sm:flex-row items-center justify-center gap-3.5">
                    <Link
                      to="/register"
                      className="group rq-lp-btn-primary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl text-slate-950 font-semibold text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42D9FF]"
                    >
                      Register Your Institution
                      <ArrowRight size={16} className="transition-transform duration-200 group-hover:translate-x-1" />
                    </Link>
                    <Link
                      to="/login"
                      className="rq-lp-btn-secondary w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3.5 rounded-xl text-[#F4F8FF] font-medium text-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42D9FF]"
                    >
                      Sign In
                    </Link>
                  </div>
                </div>
              </motion.div>
            </div>
          </section>
        </main>

        {/* H. Footer */}
        <footer className="relative z-10 border-t border-[#1C3045] bg-[#02050E]/75 backdrop-blur-md py-14">
          <div className="h-px w-full bg-gradient-to-r from-transparent via-[#42D9FF]/35 to-transparent absolute top-0 inset-x-0" />
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-8 pb-10 border-b border-[#1C3045]/75">
              <div className="md:col-span-5 space-y-3.5">
                <BrandLogo to="/" showTagline size="sm" />
                <p className="text-xs text-[#91A6C0] max-w-sm leading-relaxed">
                  AI-powered debt collection and recovery intelligence platform for banks, NBFCs, microfinance institutions, and lending providers.
                </p>
              </div>

              <div className="md:col-span-3 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#F4F8FF] rq-lp-mono">Platform</div>
                <ul className="space-y-2.5 text-xs text-[#91A6C0]">
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('#platform')}
                      className="rq-lp-footer-link hover:text-[#42D9FF] cursor-pointer"
                    >
                      Platform Overview
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => scrollToSection('#features')}
                      className="rq-lp-footer-link hover:text-[#42D9FF] cursor-pointer"
                    >
                      Features
                    </button>
                  </li>
                  <li>
                    {isDemoAuthEnabled() ? (
                      <Link to="/dashboard" onClick={enterDemoWorkspace} className="rq-lp-footer-link hover:text-[#42D9FF]">
                        Explore Demo Workspace
                      </Link>
                    ) : (
                      <Link to="/login" className="rq-lp-footer-link hover:text-[#42D9FF]">
                        Sign In to Portal
                      </Link>
                    )}
                  </li>
                </ul>
              </div>

              <div className="md:col-span-4 space-y-3">
                <div className="text-xs font-semibold uppercase tracking-wider text-[#F4F8FF] rq-lp-mono">
                  Institution &amp; Governance
                </div>
                <ul className="space-y-2.5 text-xs text-[#91A6C0]">
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveDoc('about')}
                      className="rq-lp-footer-link hover:text-[#42D9FF] cursor-pointer"
                    >
                      About
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveDoc('contact')}
                      className="rq-lp-footer-link hover:text-[#42D9FF] cursor-pointer"
                    >
                      Contact
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveDoc('privacy')}
                      className="rq-lp-footer-link hover:text-[#42D9FF] cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={() => setActiveDoc('terms')}
                      className="rq-lp-footer-link hover:text-[#42D9FF] cursor-pointer"
                    >
                      Terms of Service
                    </button>
                  </li>
                </ul>
              </div>
            </div>

            <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[#61758F]">
              <span>RecoverIQ — Enterprise Debt Recovery Intelligence</span>
              <span className="rq-lp-mono text-[11px]">B2B Institutional Platform • Synthetic Demo Environment</span>
            </div>
          </div>
        </footer>

        {/* Footer Info Modal */}
        <AnimatePresence>
          {activeDoc && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setActiveDoc(null)}
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="footer-doc-title"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.2 }}
                onClick={(e) => e.stopPropagation()}
                className="rq-lp-preview-window rounded-2xl max-w-lg w-full p-6 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 id="footer-doc-title" className="text-lg font-semibold text-white rq-lp-display">
                    {FOOTER_DOCS[activeDoc].title}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveDoc(null)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                    aria-label="Close modal"
                  >
                    <X size={16} />
                  </button>
                </div>
                <p className="text-sm text-slate-300 leading-relaxed">{FOOTER_DOCS[activeDoc].body}</p>
                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    onClick={() => setActiveDoc(null)}
                    className="px-4 py-2 rounded-lg bg-cyan-400/10 border border-cyan-400/30 text-xs font-semibold text-cyan-300 hover:bg-cyan-400/20 transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
