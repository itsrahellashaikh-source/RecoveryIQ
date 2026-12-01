import { motion } from 'framer-motion';
import {
  Activity,
  AlertTriangle,
  BrainCircuit,
  Building2,
  CheckCircle2,
  Cpu,
  Database,
  FileCheck2,
  GitBranch,
  Layers,
  Lock,
  MapPin,
  Server,
  ShieldCheck,
  Users,
} from 'lucide-react';

const PROBLEM_POINTS = [
  'Increasing overdue loan accounts across retail, SME, and microfinance books.',
  'Manual recovery processes reliant on fragmented spreadsheets and ad-hoc follow-ups.',
  'Lack of centralised monitoring across digital outreach and field collections.',
  'Difficulty prioritising high-risk borrowers with consistent, explainable criteria.',
  'Inefficient field-agent coordination and territory workload balancing.',
  'Limited operational visibility and incomplete audit trails for compliance reviews.',
];

const IMPLEMENTED_CAPABILITIES = [
  {
    title: 'Intelligent Risk Scoring',
    detail: 'Rule-based 0–100 scoring (rule-v1) with transparent factor breakdowns across DPD, missed EMIs, and broken promises.',
  },
  {
    title: 'Loan Portfolio Monitoring',
    detail: 'Centralised tracking of overdue balances, recovery ratios, and portfolio health across active accounts.',
  },
  {
    title: 'Recovery Performance Tracking',
    detail: 'Time-series payment trends, settlement status tracking, and collection progress monitoring.',
  },
  {
    title: 'High-Risk Account Identification',
    detail: 'Automatic segmentation into Low, Medium, High, and Critical risk tiers for immediate escalation.',
  },
  {
    title: 'Case Management & Promise Tracking',
    detail: 'Unified case timelines, Promise-to-Pay (PTP) schedules, and broken-promise alerts.',
  },
  {
    title: 'Field-Agent Management',
    detail: 'Agent rosters, case allocation, dedicated agent worklists, and territory coverage monitoring.',
  },
  {
    title: 'Digital Recovery Campaigns',
    detail: 'Structured outreach across Phone Call, WhatsApp, SMS, and Email channels.',
  },
  {
    title: 'Territory-Based Operations',
    detail: 'Interactive geographic mapping via Leaflet to coordinate regional recovery teams.',
  },
  {
    title: 'Audit Trails & Reporting',
    detail: 'Timestamped operational logs and exportable PDF/CSV institutional reports.',
  },
  {
    title: 'Role-Based Access Control',
    detail: 'Scoped permissions separating Executives, Managers, Field Agents, and Institutional Administrators.',
  },
];

const WORKFLOW_PIPELINE = [
  {
    step: '01',
    title: 'Data Input & Validation',
    detail: 'Ingests portfolio records via CSV import or API with duplicate account checks and row-level validation.',
  },
  {
    step: '02',
    title: 'Risk Assessment',
    detail: 'Computes deterministic rule-v1 scores (0–100) and assigns Low, Medium, High, or Critical tiers.',
  },
  {
    step: '03',
    title: 'Recovery Prioritisation',
    detail: 'Surfaces critical accounts and recommends optimal channels or escalation paths.',
  },
  {
    step: '04',
    title: 'Case Assignment & Outreach',
    detail: 'Routes cases to field agents, territory worklists, or digital outreach campaigns.',
  },
  {
    step: '05',
    title: 'Performance & Audit Monitoring',
    detail: 'Tracks payments, promises, borrower sentiment, and immutable audit logs in real time.',
  },
];

const ARCHITECTURE_LAYERS = [
  {
    layer: 'Frontend Application',
    stack: 'React 19 • TypeScript • Vite • Tailwind CSS • Recharts • Leaflet',
    detail: 'Interactive Command Center, case detail timelines, territory maps, and PDF/CSV reporting.',
    icon: Layers,
  },
  {
    layer: 'Backend API & Security',
    stack: 'FastAPI • Uvicorn • Pydantic • Role-Based Access Control',
    detail: 'REST endpoints for auth, case management, field operations, payments, promises, and audit trails.',
    icon: Server,
  },
  {
    layer: 'Database Layer',
    stack: 'MongoDB (pymongo) • Unique Account Indexing',
    detail: 'Persistent storage for recovery cases, institutional accounts, operational logs, and ingestion records.',
    icon: Database,
  },
  {
    layer: 'ML & Risk Services',
    stack: 'Rule Engine (rule-v1) • Scikit-Learn • Joblib Registry',
    detail: 'Explainable rule-based risk scoring paired with TF-IDF + Logistic Regression NLP sentiment classification.',
    icon: Cpu,
  },
];

const TARGET_USERS = [
  'Banks (Retail, SME & Secured Portfolios)',
  'NBFCs (High-Velocity Lending Books)',
  'Microfinance Institutions',
  'Financial Recovery Teams',
  'Collection Managers & Supervisors',
  'Field Recovery Agents',
  'Institutional Administrators',
];

const KEY_BENEFITS = [
  'Consistent, explainable recovery prioritisation across overdue books.',
  'Higher operational efficiency by replacing manual spreadsheets.',
  'Unified portfolio visibility from day-one delinquency to settlement.',
  'Faster identification of Critical and High-risk borrower accounts.',
  'Coordinated handoffs between digital outreach and field teams.',
  'Data-backed decision-making with real-time KPI and trend views.',
  'Full accountability and auditability across every recorded action.',
];

const reveal = {
  hidden: { opacity: 0, y: 18 },
  visible: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] as const },
  },
};

export function AboutSection() {
  return (
    <section
      id="about"
      className="relative py-20 sm:py-24 rq-lp-divider bg-[#081321]/55 backdrop-blur-[2px] overflow-hidden"
    >
      <div
        className="pointer-events-none absolute top-12 right-0 w-96 h-64 rounded-full bg-[#42D9FF]/6 blur-3xl"
        aria-hidden="true"
      />

      <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
        {/* Section Header + A. Project Overview */}
        <motion.div
          variants={reveal}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          className="max-w-3xl"
        >
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#42D9FF] rq-lp-mono mb-3">
            About RecoverIQ
          </p>
          <h2 className="text-3xl sm:text-4xl font-bold text-[#F4F8FF] rq-lp-display tracking-tight">
            Enterprise Loan Recovery Intelligence, Engineered for Clarity
          </h2>
          <p className="text-sm sm:text-base text-[#91A6C0] mt-4 leading-relaxed">
            RecoverIQ is an enterprise B2B debt collection and loan recovery intelligence platform designed for banks, NBFCs, microfinance institutions, and licensed credit providers. Built around the principle{' '}
            <span className="text-[#F4F8FF] font-medium">&ldquo;One Case. One Trail. Full Visibility.&rdquo;</span>, it unifies risk prioritisation, digital outreach, field operations, and compliance auditing in a single operational system.
          </p>
        </motion.div>

        {/* B. Problem Statement & C. Our Solution */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <motion.div
            variants={reveal}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            className="lg:col-span-6 rq-lp-inst-card rounded-2xl p-6 sm:p-8"
          >
            <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-amber-300 rq-lp-mono mb-4">
              <AlertTriangle size={15} />
              <span>Problem Statement</span>
            </div>
            <h3 className="text-xl font-bold text-[#F4F8FF] rq-lp-display mb-4">
              Why Traditional Recovery Operations Fall Behind
            </h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#91A6C0]">
              {PROBLEM_POINTS.map((point) => (
                <li key={point} className="flex items-start gap-2.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400/80 mt-2 shrink-0" />
                  <span className="leading-relaxed">{point}</span>
                </li>
              ))}
            </ul>
          </motion.div>

          <motion.div
            variants={reveal}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            className="lg:col-span-6 rq-lp-inst-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center gap-2.5 text-xs font-semibold uppercase tracking-wider text-[#42D9FF] rq-lp-mono mb-4">
                <ShieldCheck size={15} />
                <span>Our Solution</span>
              </div>
              <h3 className="text-xl font-bold text-[#F4F8FF] rq-lp-display mb-4">
                Centralised Recovery Management &amp; Explainable Intelligence
              </h3>
              <p className="text-xs sm:text-sm text-[#91A6C0] leading-relaxed">
                RecoverIQ replaces disconnected spreadsheets and siloed call logs with a centralised recovery workspace. Every overdue account is evaluated with transparent risk scoring, routed to the most appropriate digital or field channel, and tracked through promises-to-pay, payments, and timestamped audit logs.
              </p>
            </div>

            <div className="mt-6 pt-5 border-t border-[#1C3045] grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-[#050B16]/75 border border-[#1C3045] p-3">
                <div className="text-[10px] rq-lp-mono uppercase text-[#42D9FF]">Demo Environment</div>
                <div className="text-[#91A6C0] mt-1">
                  Uses labeled <span className="rq-lp-mono text-[#F4F8FF]">SYNTHETIC_DEMO</span> datasets for safe evaluation.
                </div>
              </div>
              <div className="rounded-xl bg-[#050B16]/75 border border-[#1C3045] p-3">
                <div className="text-[10px] rq-lp-mono uppercase text-[#00D6A3]">Production Mode</div>
                <div className="text-[#91A6C0] mt-1">
                  Connects via <span className="rq-lp-mono text-[#F4F8FF]">VITE_API_BASE_URL</span> to FastAPI &amp; MongoDB.
                </div>
              </div>
            </div>
          </motion.div>
        </div>

        {/* D. Core Features (Implemented Modules) */}
        <motion.div
          variants={reveal}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.15 }}
          className="space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#42D9FF] rq-lp-mono mb-2">
                Implemented Capabilities
              </p>
              <h3 className="text-2xl sm:text-3xl font-bold text-[#F4F8FF] rq-lp-display">
                Core Platform Features
              </h3>
            </div>
            <span className="text-[11px] rq-lp-mono text-[#91A6C0] px-3 py-1 rounded-lg bg-[#0B1728] border border-[#1C3045] self-start sm:self-auto">
              10 Implemented Operational Modules
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
            {IMPLEMENTED_CAPABILITIES.map((cap, idx) => (
              <div
                key={cap.title}
                className="rq-lp-tile rounded-xl p-4 flex flex-col justify-between"
              >
                <div>
                  <span className="text-[10px] rq-lp-mono text-[#42D9FF]">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <h4 className="text-sm font-semibold text-[#F4F8FF] rq-lp-display mt-1">
                    {cap.title}
                  </h4>
                  <p className="text-xs text-[#91A6C0] mt-1.5 leading-relaxed">
                    {cap.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </motion.div>

        {/* E. How RecoverIQ Works (Step-by-Step) & F. AI/ML Intelligence */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <motion.div
            variants={reveal}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            className="lg:col-span-6 rq-lp-cap-card rounded-2xl p-6 sm:p-8"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#42D9FF] rq-lp-mono mb-4">
              <GitBranch size={15} />
              <span>End-to-End Workflow</span>
            </div>
            <h3 className="text-xl font-bold text-[#F4F8FF] rq-lp-display mb-5">
              From Data Ingestion to Monitored Resolution
            </h3>
            <div className="space-y-3.5">
              {WORKFLOW_PIPELINE.map((item) => (
                <div
                  key={item.step}
                  className="flex items-start gap-3 rounded-xl bg-[#050B16]/75 border border-[#1C3045]/80 p-3.5"
                >
                  <span className="text-xs rq-lp-mono font-bold text-[#42D9FF] bg-[#0B1728] border border-[#1C3045] px-2 py-1 rounded-md shrink-0">
                    {item.step}
                  </span>
                  <div>
                    <div className="text-sm font-semibold text-[#F4F8FF]">{item.title}</div>
                    <p className="text-xs text-[#91A6C0] mt-0.5 leading-relaxed">{item.detail}</p>
                  </div>
                </div>
              ))}
            </div>
          </motion.div>

          <motion.div
            variants={reveal}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            className="lg:col-span-6 rq-lp-cap-card rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-5"
          >
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#00D6A3] rq-lp-mono mb-4">
                <BrainCircuit size={15} />
                <span>AI / ML &amp; Risk Intelligence</span>
              </div>
              <h3 className="text-xl font-bold text-[#F4F8FF] rq-lp-display mb-4">
                Transparent Scoring &amp; NLP Sentiment Classification
              </h3>

              <div className="space-y-4">
                <div className="rounded-xl bg-[#050B16]/75 border border-[#1C3045] p-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold text-[#F4F8FF]">
                      Explainable Risk Engine (<span className="rq-lp-mono text-[#42D9FF]">rule-v1</span>)
                    </span>
                    <span className="text-[10px] rq-lp-mono text-[#00D6A3] bg-[#00D6A3]/10 border border-[#00D6A3]/25 px-2 py-0.5 rounded">
                      DETERMINISTIC
                    </span>
                  </div>
                  <p className="text-xs text-[#91A6C0] leading-relaxed">
                    Evaluates Days Past Due (0–40 pts), missed EMIs (0–20 pts), broken promises ratio (0–20 pts), repayment history (0–15 pts), and outstanding-to-loan ratio (0–5 pts) to output a 0–100 score, risk tier, factor breakdown, and recommended action.
                  </p>
                </div>

                <div className="rounded-xl bg-[#050B16]/75 border border-[#1C3045] p-4">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-sm font-semibold text-[#F4F8FF]">
                      NLP Sentiment Pipeline (<span className="rq-lp-mono text-[#42D9FF]">generic-sentiment-logistic-v1</span>)
                    </span>
                    <span className="text-[10px] rq-lp-mono text-[#398BFF] bg-[#398BFF]/10 border border-[#398BFF]/25 px-2 py-0.5 rounded">
                      SCIKIT-LEARN
                    </span>
                  </div>
                  <p className="text-xs text-[#91A6C0] leading-relaxed">
                    Uses a <span className="rq-lp-mono text-[#F4F8FF]">TfidfVectorizer</span> (1–2 n-grams, up to 5,000 features) and class-balanced <span className="rq-lp-mono text-[#F4F8FF]">LogisticRegression</span> pipeline persisted via <span className="rq-lp-mono text-[#F4F8FF]">joblib</span> to classify borrower note text and surface interaction sentiment.
                  </p>
                </div>
              </div>
            </div>

            <p className="text-[11px] text-[#61758F] leading-relaxed">
              Note: Risk scores are intentionally rule-based and auditable rather than opaque ML predictions; automated email/SMS gateway delivery depends on institutionally configured external providers.
            </p>
          </motion.div>
        </div>

        {/* G. Platform Architecture */}
        <motion.div
          variants={reveal}
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.2 }}
          className="space-y-6"
        >
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#42D9FF] rq-lp-mono mb-2">
              System Design
            </p>
            <h3 className="text-2xl sm:text-3xl font-bold text-[#F4F8FF] rq-lp-display">
              Platform Architecture
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {ARCHITECTURE_LAYERS.map((arch) => {
              const ArchIcon = arch.icon;
              return (
                <div key={arch.layer} className="rq-lp-inst-card rounded-2xl p-5 flex flex-col justify-between">
                  <div>
                    <div className="w-10 h-10 rounded-xl bg-[#42D9FF]/10 border border-[#42D9FF]/25 flex items-center justify-center text-[#42D9FF] mb-4">
                      <ArchIcon size={18} />
                    </div>
                    <h4 className="text-base font-semibold text-[#F4F8FF] rq-lp-display">{arch.layer}</h4>
                    <div className="text-[11px] rq-lp-mono text-[#42D9FF]/90 mt-1.5">{arch.stack}</div>
                    <p className="text-xs text-[#91A6C0] mt-2.5 leading-relaxed">{arch.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </motion.div>

        {/* H. Who Can Use RecoverIQ & I. Key Benefits */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <motion.div
            variants={reveal}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            className="lg:col-span-5 rq-lp-inst-card rounded-2xl p-6 sm:p-8"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#42D9FF] rq-lp-mono mb-4">
              <Users size={15} />
              <span>Who Can Use RecoverIQ</span>
            </div>
            <h3 className="text-xl font-bold text-[#F4F8FF] rq-lp-display mb-4">
              Built for Institutional Recovery Teams
            </h3>
            <ul className="space-y-2.5 text-xs sm:text-sm text-[#91A6C0]">
              {TARGET_USERS.map((user) => (
                <li key={user} className="flex items-center gap-2.5">
                  <Building2 size={14} className="text-[#42D9FF] shrink-0" />
                  <span>{user}</span>
                </li>
              ))}
            </ul>
          </motion.div>

          <motion.div
            variants={reveal}
            initial="hidden"
            whileInView="visible"
            viewport={{ once: true, amount: 0.2 }}
            className="lg:col-span-7 rq-lp-inst-card rounded-2xl p-6 sm:p-8"
          >
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[#00D6A3] rq-lp-mono mb-4">
              <Activity size={15} />
              <span>Key Benefits</span>
            </div>
            <h3 className="text-xl font-bold text-[#F4F8FF] rq-lp-display mb-4">
              Measurable Operational Clarity &amp; Governance
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {KEY_BENEFITS.map((benefit) => (
                <div
                  key={benefit}
                  className="flex items-start gap-2.5 rounded-xl bg-[#050B16]/75 border border-[#1C3045]/80 p-3"
                >
                  <CheckCircle2 size={15} className="text-[#00D6A3] shrink-0 mt-0.5" />
                  <span className="text-xs text-[#91A6C0] leading-relaxed">{benefit}</span>
                </div>
              ))}
            </div>
          </motion.div>
        </div>

        {/* Compliance & Security Strip */}
        <div className="rounded-2xl bg-[#0B1728]/80 border border-[#1C3045] px-5 py-4 flex flex-wrap items-center justify-between gap-3 text-xs text-[#91A6C0]">
          <div className="flex items-center gap-2">
            <Lock size={14} className="text-[#42D9FF]" />
            <span>Role-based institutional access with timestamped audit trails.</span>
          </div>
          <div className="flex items-center gap-4 rq-lp-mono text-[11px] text-[#61758F]">
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} className="text-[#00D6A3]" /> Territory Mapping
            </span>
            <span className="inline-flex items-center gap-1">
              <FileCheck2 size={12} className="text-[#42D9FF]" /> PDF/CSV Export
            </span>
          </div>
        </div>
      </div>
    </section>
  );
}
