import { useEffect, useRef, useState } from 'react';
import { motion, useInView, useReducedMotion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BrainCircuit,
  FlaskConical,
  IndianRupee,
  ShieldCheck,
  Users,
} from 'lucide-react';

const trendBars = [
  { month: 'Jun', recovered: 46, target: 68 },
  { month: 'Jul', recovered: 55, target: 72 },
  { month: 'Aug', recovered: 51, target: 70 },
  { month: 'Sep', recovered: 67, target: 76 },
  { month: 'Oct', recovered: 64, target: 78 },
  { month: 'Nov', recovered: 79, target: 85 },
];

const priorityQueue = [
  { id: 'REC-ACC-0013', city: 'Hyderabad', dpd: '65d', score: 88, risk: 'Critical', amount: '₹3.91L', channel: 'Email / Legal' },
  { id: 'REC-ACC-0049', city: 'Mumbai', dpd: '65d', score: 84, risk: 'Critical', amount: '₹4.40L', channel: 'Phone Call' },
  { id: 'REC-ACC-0075', city: 'Thane', dpd: '155d', score: 91, risk: 'Critical', amount: '₹4.49L', channel: 'Field Visit' },
];

function useAnimatedValue(target: number, inView: boolean, decimals = 0, durationMs = 1100) {
  const prefersReducedMotion = useReducedMotion();
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (prefersReducedMotion || !inView) return;

    let frameId = 0;
    const start = performance.now();

    const tick = (now: number) => {
      const progress = Math.min((now - start) / durationMs, 1);
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = target * eased;
      setValue(decimals > 0 ? Number(next.toFixed(decimals)) : Math.round(next));
      if (progress < 1) {
        frameId = requestAnimationFrame(tick);
      }
    };

    frameId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frameId);
  }, [target, inView, decimals, durationMs, prefersReducedMotion]);

  return prefersReducedMotion ? target : value;
}

export function DashboardPreview() {
  const containerRef = useRef<HTMLDivElement>(null);
  const isInView = useInView(containerRef, { once: true, amount: 0.2 });
  const prefersReducedMotion = useReducedMotion();

  const [hoveredBarIndex, setHoveredBarIndex] = useState<number>(5);
  const [selectedCaseId, setSelectedCaseId] = useState<string>(priorityQueue[0].id);

  const overdueCr = useAnimatedValue(2.1, isInView, 2);
  const recoveredL = useAnimatedValue(53.57, isInView, 2);
  const highRiskCount = useAnimatedValue(48, isInView, 0);
  const activeAgents = useAnimatedValue(14, isInView, 0);

  const kpiCards = [
    {
      label: 'Overdue Portfolio',
      value: `₹${overdueCr.toFixed(2)} Cr`,
      sub: '137 active cases',
      icon: IndianRupee,
      iconClass: 'text-cyan-400',
      valueClass: 'text-white',
      topGlow: 'from-cyan-400/60 via-sky-400/30 to-transparent',
      isTrend: false,
    },
    {
      label: 'Recovery Performance',
      value: `₹${recoveredL.toFixed(2)} L`,
      sub: 'Recorded demo total',
      icon: Activity,
      iconClass: 'text-emerald-400',
      valueClass: 'text-emerald-400',
      topGlow: 'from-emerald-400/60 via-teal-400/30 to-transparent',
      isTrend: true,
    },
    {
      label: 'High-Risk Accounts',
      value: `${highRiskCount}`,
      sub: 'High & Critical tier',
      icon: AlertTriangle,
      iconClass: 'text-amber-400',
      valueClass: 'text-amber-400',
      topGlow: 'from-amber-400/60 via-orange-400/30 to-transparent',
      isTrend: false,
    },
    {
      label: 'Active Field Agents',
      value: `${activeAgents} / 15`,
      sub: 'Multi-region coverage',
      icon: Users,
      iconClass: 'text-sky-400',
      valueClass: 'text-white',
      topGlow: 'from-sky-400/60 via-blue-400/30 to-transparent',
      isTrend: false,
    },
  ];

  const activeBar = trendBars[hoveredBarIndex];

  return (
    <motion.div
      ref={containerRef}
      initial={prefersReducedMotion ? false : { opacity: 0, y: 26, scale: 0.985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.65, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className="rq-lp-preview-window rounded-2xl overflow-hidden text-left"
    >
      {/* Top specular highlight */}
      <div className="h-px w-full bg-gradient-to-r from-transparent via-cyan-300/60 to-transparent" />

      {/* Window Chrome */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3 border-b border-slate-800/80 bg-[#071120]/95">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5" aria-hidden="true">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-700/90 border border-slate-600/50" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-700/90 border border-slate-600/50" />
            <span className="w-2.5 h-2.5 rounded-full bg-slate-700/90 border border-slate-600/50" />
          </div>
          <span className="ml-2 text-[11px] rq-lp-mono text-slate-300">
            RecoverIQ Command Center
          </span>
        </div>

        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-cyan-400/10 border border-cyan-400/25 text-[10px] font-semibold text-cyan-300 uppercase tracking-wider">
          <FlaskConical size={10} />
          Demonstration Data
        </div>
      </div>

      {/* Dashboard Body */}
      <div className="p-4 sm:p-6 space-y-4">
        {/* Top KPI Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {kpiCards.map((card, idx) => {
            const Icon = card.icon;
            return (
              <motion.div
                key={card.label}
                initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
                animate={isInView ? { opacity: 1, y: 0 } : undefined}
                transition={{ duration: 0.4, delay: 0.08 * idx }}
                whileHover={prefersReducedMotion ? undefined : { y: -3 }}
                className="group relative rounded-xl bg-[#0A172A]/95 border border-slate-800/80 hover:border-cyan-400/35 p-3.5 sm:p-4 transition-colors duration-200 overflow-hidden"
              >
                <div
                  className={`pointer-events-none absolute top-0 inset-x-0 h-px bg-gradient-to-r ${card.topGlow} opacity-40 group-hover:opacity-100 transition-opacity`}
                />
                <div className="flex items-center justify-between text-slate-400 text-[11px]">
                  <span className="truncate pr-2">{card.label}</span>
                  <Icon
                    size={13}
                    className={`${card.iconClass} shrink-0 transition-transform duration-200 group-hover:scale-110`}
                  />
                </div>
                <div className={`text-lg sm:text-xl font-bold rq-lp-display rq-lp-mono mt-1.5 ${card.valueClass}`}>
                  {card.value}
                </div>
                {card.isTrend ? (
                  <div className="inline-flex items-center gap-0.5 text-[10px] text-emerald-400/85 mt-0.5">
                    <ArrowUpRight size={10} /> {card.sub}
                  </div>
                ) : (
                  <div className="text-[10px] text-slate-500 mt-0.5">{card.sub}</div>
                )}
              </motion.div>
            );
          })}
        </div>

        {/* Lower Split: Trend Chart + AI Prioritisation */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Recovery Trend */}
          <div className="lg:col-span-5 rounded-xl bg-[#0A172A]/95 border border-slate-800/80 p-4 flex flex-col justify-between">
            <div className="flex items-center justify-between mb-3">
              <div>
                <div className="text-xs font-semibold text-slate-100 rq-lp-display">Recovery Trend</div>
                <div className="text-[10px] text-slate-500">Illustrative monthly progression</div>
              </div>
              <span className="text-[10px] font-medium rq-lp-mono text-cyan-300 bg-cyan-400/10 border border-cyan-400/20 px-2 py-0.5 rounded">
                6M View
              </span>
            </div>

            <div className="flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#060F1E] border border-slate-800/80 text-[10px] mb-3">
              <span className="text-slate-400 rq-lp-mono">{activeBar.month}</span>
              <div className="flex items-center gap-3 rq-lp-mono">
                <span className="text-slate-400">Target {activeBar.target}%</span>
                <span className="text-cyan-300 font-semibold">Recovered {activeBar.recovered}%</span>
              </div>
            </div>

            <div className="flex items-end justify-between gap-2 h-28 pt-2">
              {trendBars.map((bar, idx) => {
                const isActive = hoveredBarIndex === idx;
                return (
                  <button
                    key={bar.month}
                    type="button"
                    onMouseEnter={() => setHoveredBarIndex(idx)}
                    onFocus={() => setHoveredBarIndex(idx)}
                    className={`flex-1 flex flex-col items-center gap-1.5 h-full justify-end rounded-lg py-1 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 ${
                      isActive ? 'bg-slate-800/45' : 'hover:bg-slate-800/20'
                    }`}
                    aria-label={`${bar.month}: Target ${bar.target}%, Recovered ${bar.recovered}%`}
                  >
                    <div className="w-full flex items-end justify-center gap-1 h-20">
                      <motion.div
                        initial={prefersReducedMotion ? false : { height: 0 }}
                        animate={isInView ? { height: `${bar.target}%` } : { height: 0 }}
                        transition={{ duration: 0.65, delay: 0.08 * idx, ease: [0.22, 1, 0.36, 1] }}
                        className={`w-2.5 rounded-t transition-colors ${
                          isActive ? 'bg-slate-500/80' : 'bg-slate-700/70'
                        }`}
                      />
                      <motion.div
                        initial={prefersReducedMotion ? false : { height: 0 }}
                        animate={isInView ? { height: `${bar.recovered}%` } : { height: 0 }}
                        transition={{ duration: 0.75, delay: 0.08 * idx + 0.08, ease: [0.22, 1, 0.36, 1] }}
                        className={`w-2.5 rounded-t bg-gradient-to-t transition-all ${
                          isActive
                            ? 'from-blue-500 via-cyan-400 to-teal-300 shadow-[0_0_14px_rgba(56,189,248,0.55)]'
                            : 'from-blue-500 to-cyan-400'
                        }`}
                      />
                    </div>
                    <span className={`text-[10px] rq-lp-mono transition-colors ${isActive ? 'text-cyan-300' : 'text-slate-500'}`}>
                      {bar.month}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* AI-Driven Case Prioritisation */}
          <div className="lg:col-span-7 rounded-xl bg-[#0A172A]/95 border border-slate-800/80 p-4">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-1.5">
                <BrainCircuit size={14} className="text-cyan-400" />
                <span className="text-xs font-semibold text-slate-100 rq-lp-display">
                  AI-Driven Case Prioritisation
                </span>
              </div>
              <span className="inline-flex items-center gap-1 text-[10px] text-slate-300 bg-emerald-400/10 border border-emerald-400/20 px-2 py-0.5 rounded">
                <ShieldCheck size={11} className="text-emerald-400" /> Explainable Rules
              </span>
            </div>

            <div className="space-y-2">
              {priorityQueue.map((row) => {
                const isSelected = selectedCaseId === row.id;
                return (
                  <button
                    key={row.id}
                    type="button"
                    onClick={() => setSelectedCaseId(row.id)}
                    onMouseEnter={() => setSelectedCaseId(row.id)}
                    className={`relative w-full text-left flex items-center justify-between gap-2 px-3 py-2.5 rounded-lg border transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-cyan-400 ${
                      isSelected
                        ? 'bg-[#071324] border-cyan-400/40 shadow-[0_0_24px_-12px_rgba(56,189,248,0.4)]'
                        : 'bg-[#07101E] border-slate-800/70 hover:border-slate-700'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="rq-lp-mono text-[11px] font-semibold text-cyan-300">{row.id}</span>
                        <span className="text-[10px] text-slate-400">
                          {row.city} • {row.dpd}
                        </span>
                      </div>
                      <div className="text-[10px] text-slate-500 mt-0.5">
                        Recommended: <span className="text-slate-300">{row.channel}</span>
                      </div>
                      <div className="mt-1.5 h-1 w-full max-w-[180px] rounded-full bg-slate-800 overflow-hidden">
                        <motion.div
                          initial={prefersReducedMotion ? false : { width: 0 }}
                          animate={isInView ? { width: `${row.score}%` } : { width: 0 }}
                          transition={{ duration: 0.7, ease: [0.22, 1, 0.36, 1] }}
                          className="h-full rounded-full bg-gradient-to-r from-amber-400 to-red-400"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right rq-lp-mono">
                        <div className="text-xs font-semibold text-white">{row.amount}</div>
                        <div className="text-[10px] text-red-400 font-medium">Score {row.score}/100</div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
