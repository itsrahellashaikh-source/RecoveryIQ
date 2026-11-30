import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { MotionConfig, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Landmark,
  Lock,
  Mail,
  ShieldCheck,
  User,
} from 'lucide-react';
import { BrandLogo } from '../components/marketing/BrandLogo';
import { AuthIntelligenceVisual } from '../components/marketing/AuthIntelligenceVisual';
import { FloatingSideShields } from '../components/marketing/FloatingSideShields';
import {
  enterDemoWorkspace,
  loginInstitutionUser,
  registerInstitution,
  type AuthResult,
  type InstitutionType,
} from '../services/authService';
import '../styles/auth.css';

interface FormErrors {
  institutionName?: string;
  institutionType?: string;
  contactFullName?: string;
  businessEmail?: string;
  password?: string;
  confirmPassword?: string;
}

const INSTITUTION_TYPES: InstitutionType[] = [
  'Bank',
  'NBFC',
  'Microfinance Institution',
  'Other',
];

const FREE_EMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'aol.com',
  'icloud.com',
]);

function evaluatePasswordStrength(password: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!password) return { score: 0, label: 'Enter a password', color: 'bg-slate-700' };
  let score = 0;
  if (password.length >= 8) score++;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^A-Za-z0-9]/.test(password)) score++;

  if (score <= 1) return { score: 1, label: 'Weak — add uppercase, numbers & symbols', color: 'bg-red-400' };
  if (score === 2) return { score: 2, label: 'Fair — add numbers or special characters', color: 'bg-amber-400' };
  if (score === 3) return { score: 3, label: 'Good — almost enterprise-grade', color: 'bg-sky-400' };
  return { score: 4, label: 'Strong institutional password', color: 'bg-emerald-400' };
}

export function Register() {
  const navigate = useNavigate();

  const [institutionName, setInstitutionName] = useState('');
  const [institutionType, setInstitutionType] = useState<InstitutionType>('Bank');
  const [contactFullName, setContactFullName] = useState('');
  const [businessEmail, setBusinessEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [errors, setErrors] = useState<FormErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authResult, setAuthResult] = useState<AuthResult | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const businessEmailWarning = useMemo(() => {
    const domain = businessEmail.trim().toLowerCase().split('@')[1];
    if (domain && FREE_EMAIL_DOMAINS.has(domain)) {
      return 'Please use an official institutional email domain rather than a personal email provider.';
    }
    return null;
  }, [businessEmail]);

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    if (!institutionName.trim() || institutionName.trim().length < 2) {
      next.institutionName = 'Institution or company name is required.';
    }
    if (!INSTITUTION_TYPES.includes(institutionType)) {
      next.institutionType = 'Select a valid institution type.';
    }
    if (!contactFullName.trim() || contactFullName.trim().length < 2) {
      next.contactFullName = 'Contact person full name is required.';
    }
    const emailTrimmed = businessEmail.trim();
    if (!emailTrimmed) {
      next.businessEmail = 'Official business email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrimmed)) {
      next.businessEmail = 'Enter a valid business email address.';
    }
    if (!password) {
      next.password = 'Password is required.';
    } else if (password.length < 8) {
      next.password = 'Password must be at least 8 characters.';
    } else if (strength.score < 3) {
      next.password = 'Include uppercase, lowercase, and a number or symbol.';
    }
    if (!confirmPassword) {
      next.confirmPassword = 'Confirm your password.';
    } else if (confirmPassword !== password) {
      next.confirmPassword = 'Passwords do not match.';
    }
    return next;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    setAuthResult(null);
    const validationErrors = validate();
    setErrors(validationErrors);
    if (Object.keys(validationErrors).length > 0) return;

    setIsSubmitting(true);
    try {
      const res = await registerInstitution({
        institutionName,
        institutionType,
        contactFullName,
        businessEmail,
        businessPhone: '',
        password,
      });
      if (res.status === 'registered') {
        const loginResult = await loginInstitutionUser({
          businessEmail,
          password,
          rememberMe: false,
        });
        if (loginResult.status === 'authenticated') {
          navigate('/dashboard', { replace: true });
          return;
        }
        setAuthResult({
          ...loginResult,
          message: `Institution created, but automatic sign-in failed: ${loginResult.message}`,
        });
        return;
      }
      setAuthResult(res);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      <div className="relative min-h-screen rq-auth-root text-[#F4F8FF] flex flex-col overflow-x-hidden selection:bg-[#42D9FF]/20 selection:text-[#F4F8FF]">
        {/* Dark Geospatial Terrain & Subtle Grid */}
        <div className="rq-auth-geo-bg" aria-hidden="true" />
        <div className="pointer-events-none fixed inset-0 rq-auth-grid z-0" aria-hidden="true" />
        <FloatingSideShields />

        {/* Top Bar */}
        <header className="relative z-20 border-b border-[#1C3045] bg-[#050B16]/85 backdrop-blur-md">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            <BrandLogo to="/" />
            <div className="flex items-center gap-3 sm:gap-4">
              <Link
                to="/"
                className="group inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs sm:text-sm text-[#91A6C0] hover:text-[#F4F8FF] hover:bg-white/[0.04] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42D9FF]"
              >
                <ArrowLeft size={14} className="transition-transform duration-200 group-hover:-translate-x-0.5" />
                <span>Back to Home</span>
              </Link>
              <Link
                to="/login"
                className="rq-auth-btn-secondary px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-medium text-[#42D9FF] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42D9FF]"
              >
                Sign In
              </Link>
            </div>
          </div>
        </header>

        <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 py-10 sm:py-14">
          <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            {/* Left Context Panel */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-5 space-y-5 lg:pt-2 order-2 lg:order-1"
            >
              <div className="hidden md:block">
                <AuthIntelligenceVisual compact />
              </div>

              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[#081321] border border-[#1C3045] text-xs font-medium text-[#42D9FF]">
                <Landmark size={13} />
                Institutional Onboarding Only
              </div>

              <div>
                <h1 className="text-2xl sm:text-3xl lg:text-[32px] font-bold text-[#F4F8FF] rq-auth-display leading-[1.14]">
                  Bring Intelligent Recovery{' '}
                  <span className="text-[#42D9FF]">to Your Institution.</span>
                </h1>
                <p className="text-sm text-[#91A6C0] mt-3 leading-relaxed">
                  Create your institution&apos;s RecoverIQ account and empower your recovery operations.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {['INSTITUTIONAL ONBOARDING', 'ROLE-BASED ACCESS', 'AUDIT GOVERNANCE'].map((label) => (
                  <span
                    key={label}
                    className="rq-auth-mono text-[10px] font-semibold tracking-wider text-[#42D9FF] bg-[#081321]/90 border border-[#1C3045] px-2.5 py-1 rounded-md"
                  >
                    {label}
                  </span>
                ))}
              </div>

              <div className="rq-auth-info-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#42D9FF] rq-auth-mono">
                  Included in Institutional Workspace
                </div>
                <ul className="space-y-3 text-xs sm:text-sm text-[#91A6C0]">
                  {[
                    'Explainable risk scoring across overdue loan books',
                    'Role-based access for Executives, Managers & Field Agents',
                    'Centralised case trail, promise tracking & audit logs',
                    'Digital recovery campaigns & territory operations',
                  ].map((item) => (
                    <li key={item} className="group flex items-start gap-2.5">
                      <CheckCircle2
                        size={16}
                        className="text-[#00D6A3] shrink-0 mt-0.5 transition-transform duration-200 group-hover:scale-110"
                      />
                      <span className="group-hover:text-[#F4F8FF] transition-colors">{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="rq-auth-info-card p-4 rounded-xl flex items-start gap-3">
                <ShieldCheck size={17} className="text-[#42D9FF] shrink-0 mt-0.5" />
                <p className="text-xs text-[#91A6C0] leading-relaxed">
                  This portal is exclusively for banks, NBFCs, microfinance institutions, and lending providers. Consumer borrower registration is not supported.
                </p>
              </div>
            </motion.div>

            {/* Right Form Card */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
              className="lg:col-span-7 order-1 lg:order-2"
            >
              <div className="rq-auth-card rounded-2xl p-6 sm:p-8 overflow-hidden">
                <div className="h-px w-full bg-gradient-to-r from-transparent via-[#42D9FF]/55 to-transparent absolute top-0 inset-x-0" />

                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Institution Name */}
                    <div className="sm:col-span-2">
                      <label htmlFor="institutionName" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                        Institution / Company Name <span className="text-red-400">*</span>
                      </label>
                      <div className="relative group">
                        <Building2
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#61758F] group-focus-within:text-[#42D9FF] transition-colors pointer-events-none"
                        />
                        <input
                          id="institutionName"
                          type="text"
                          value={institutionName}
                          onChange={(e) => {
                            setInstitutionName(e.target.value);
                            if (errors.institutionName) setErrors((p) => ({ ...p, institutionName: undefined }));
                          }}
                          placeholder="e.g. Horizon Commercial Bank Ltd."
                          aria-invalid={Boolean(errors.institutionName)}
                          className="rq-auth-input w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm"
                        />
                      </div>
                      {errors.institutionName && (
                        <p className="mt-1.5 text-xs text-red-400" role="alert">{errors.institutionName}</p>
                      )}
                    </div>

                    {/* Institution Type */}
                    <div>
                      <label htmlFor="institutionType" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                        Institution Type <span className="text-red-400">*</span>
                      </label>
                      <select
                        id="institutionType"
                        value={institutionType}
                        onChange={(e) => setInstitutionType(e.target.value as InstitutionType)}
                        className="rq-auth-input w-full px-3.5 py-2.5 rounded-xl text-sm cursor-pointer"
                      >
                        {INSTITUTION_TYPES.map((type) => (
                          <option key={type} value={type} className="bg-[#0B1728] text-[#F4F8FF]">
                            {type}
                          </option>
                        ))}
                      </select>
                      {errors.institutionType && (
                        <p className="mt-1.5 text-xs text-red-400" role="alert">{errors.institutionType}</p>
                      )}
                    </div>

                    {/* Administrator Full Name */}
                    <div>
                      <label htmlFor="contactFullName" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                        Administrator Full Name <span className="text-red-400">*</span>
                      </label>
                      <div className="relative group">
                        <User
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#61758F] group-focus-within:text-[#42D9FF] transition-colors pointer-events-none"
                        />
                        <input
                          id="contactFullName"
                          type="text"
                          value={contactFullName}
                          onChange={(e) => {
                            setContactFullName(e.target.value);
                            if (errors.contactFullName) setErrors((p) => ({ ...p, contactFullName: undefined }));
                          }}
                          placeholder="e.g. Ananya Deshmukh"
                          aria-invalid={Boolean(errors.contactFullName)}
                          className="rq-auth-input w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm"
                        />
                      </div>
                      {errors.contactFullName && (
                        <p className="mt-1.5 text-xs text-red-400" role="alert">{errors.contactFullName}</p>
                      )}
                    </div>

                    {/* Official Business Email */}
                    <div>
                      <label htmlFor="businessEmail" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                        Official Business Email <span className="text-red-400">*</span>
                      </label>
                      <div className="relative group">
                        <Mail
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#61758F] group-focus-within:text-[#42D9FF] transition-colors pointer-events-none"
                        />
                        <input
                          id="businessEmail"
                          type="email"
                          autoComplete="email"
                          value={businessEmail}
                          onChange={(e) => {
                            setBusinessEmail(e.target.value);
                            if (errors.businessEmail) setErrors((p) => ({ ...p, businessEmail: undefined }));
                          }}
                          placeholder="operations@institution.com"
                          aria-invalid={Boolean(errors.businessEmail)}
                          className="rq-auth-input w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm"
                        />
                      </div>
                      {errors.businessEmail && (
                        <p className="mt-1.5 text-xs text-red-400" role="alert">{errors.businessEmail}</p>
                      )}
                      {!errors.businessEmail && businessEmailWarning && (
                        <p className="mt-1.5 text-[11px] text-amber-400">{businessEmailWarning}</p>
                      )}
                    </div>

                    {/* Password */}
                    <div>
                      <label htmlFor="password" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                        Password <span className="text-red-400">*</span>
                      </label>
                      <div className="relative group">
                        <Lock
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#61758F] group-focus-within:text-[#42D9FF] transition-colors pointer-events-none"
                        />
                        <input
                          id="password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (errors.password) setErrors((p) => ({ ...p, password: undefined }));
                          }}
                          placeholder="Minimum 8 characters"
                          aria-invalid={Boolean(errors.password)}
                          className="rq-auth-input w-full pl-10 pr-10 py-2.5 rounded-xl text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#61758F] hover:text-[#42D9FF] transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#42D9FF]"
                          aria-label={showPassword ? 'Hide password' : 'Show password'}
                        >
                          {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      {/* Strength Meter */}
                      <div className="mt-2 space-y-1">
                        <div className="grid grid-cols-4 gap-1">
                          {[1, 2, 3, 4].map((step) => (
                            <div
                              key={step}
                              className={`h-1 rounded-full transition-colors duration-300 ${
                                strength.score >= step ? strength.color : 'bg-[#1C3045]'
                              }`}
                            />
                          ))}
                        </div>
                        <p className="text-[11px] text-[#91A6C0]">{strength.label}</p>
                      </div>
                      {errors.password && (
                        <p className="mt-1 text-xs text-red-400" role="alert">{errors.password}</p>
                      )}
                    </div>

                    {/* Confirm Password */}
                    <div>
                      <label htmlFor="confirmPassword" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                        Confirm Password <span className="text-red-400">*</span>
                      </label>
                      <div className="relative group">
                        <Lock
                          size={15}
                          className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#61758F] group-focus-within:text-[#42D9FF] transition-colors pointer-events-none"
                        />
                        <input
                          id="confirmPassword"
                          type={showConfirmPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={confirmPassword}
                          onChange={(e) => {
                            setConfirmPassword(e.target.value);
                            if (errors.confirmPassword) setErrors((p) => ({ ...p, confirmPassword: undefined }));
                          }}
                          placeholder="Re-enter password"
                          aria-invalid={Boolean(errors.confirmPassword)}
                          className="rq-auth-input w-full pl-10 pr-10 py-2.5 rounded-xl text-sm"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          className="absolute right-3 top-1/2 -translate-y-1/2 p-1 rounded-md text-[#61758F] hover:text-[#42D9FF] transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-[#42D9FF]"
                          aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                        >
                          {showConfirmPassword ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                      {errors.confirmPassword && (
                        <p className="mt-1.5 text-xs text-red-400" role="alert">{errors.confirmPassword}</p>
                      )}
                    </div>
                  </div>

                  {/* Submission Feedback */}
                  {authResult && (
                    <div
                      role="status"
                      className={`rounded-xl p-4 border text-xs space-y-2 ${
                        authResult.status === 'registered'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : authResult.status === 'backend_not_configured'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                          : 'bg-red-500/10 border-red-500/30 text-red-300'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {authResult.status === 'registered' ? (
                          <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-400" />
                        ) : authResult.status === 'backend_not_configured' ? (
                          <Info size={16} className="shrink-0 mt-0.5 text-amber-400" />
                        ) : (
                          <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-400" />
                        )}
                        <div className="space-y-1.5">
                          <p className="font-semibold">
                            {authResult.status === 'backend_not_configured'
                              ? 'Backend Registration Endpoint Required'
                              : authResult.status === 'registered'
                              ? 'Institution Account Created'
                              : 'Registration Error'}
                          </p>
                          <p className="leading-relaxed opacity-90">{authResult.message}</p>
                          {authResult.requiredEndpoints && (
                            <div className="pt-1 rq-auth-mono text-[11px] text-amber-300/90 space-y-0.5">
                              {authResult.requiredEndpoints.map((ep) => (
                                <div key={ep}>• {ep}</div>
                              ))}
                            </div>
                          )}
                          {authResult.status === 'backend_not_configured' && (
                            <div className="pt-2">
                              <button
                                type="button"
                                onClick={() => {
                                  enterDemoWorkspace();
                                  navigate('/dashboard');
                                }}
                                className="rq-auth-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-[#42D9FF] font-semibold cursor-pointer"
                              >
                                Explore Demo Dashboard <ArrowRight size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="group rq-auth-btn-primary w-full py-3 rounded-xl disabled:opacity-60 disabled:cursor-not-allowed text-slate-950 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42D9FF]"
                  >
                    {isSubmitting ? (
                      <>
                        <span className="w-4 h-4 border-2 border-slate-900/30 border-t-slate-950 rounded-full animate-spin" />
                        Submitting Institution Details...
                      </>
                    ) : (
                      <>
                        Register Institution
                        <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
                      </>
                    )}
                  </button>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-3 border-t border-[#1C3045]/75 text-xs text-[#91A6C0]">
                    <span>
                      Already registered?{' '}
                      <Link
                        to="/login"
                        className="text-[#42D9FF] hover:text-cyan-300 font-medium transition-colors"
                      >
                        Sign in to your account
                      </Link>
                    </span>
                    <Link
                      to="/"
                      className="text-[#61758F] hover:text-[#91A6C0] transition-colors"
                    >
                      Return to Landing Page
                    </Link>
                  </div>
                </form>
              </div>
            </motion.div>
          </div>
        </main>
      </div>
    </MotionConfig>
  );
}
