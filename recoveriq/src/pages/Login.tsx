import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, MotionConfig, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Info,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/marketing/BrandLogo';
import { AuthIntelligenceVisual } from '../components/marketing/AuthIntelligenceVisual';
import { FloatingSideShields } from '../components/marketing/FloatingSideShields';
import {
  enterDemoWorkspace,
  loginInstitutionUser,
  requestPasswordReset,
  type AuthResult,
} from '../services/authService';
import { isDemoAuthEnabled } from '../services/demoMode';
import '../styles/auth.css';

interface LoginErrors {
  businessEmail?: string;
  password?: string;
}

export function Login() {
  const navigate = useNavigate();

  const [businessEmail, setBusinessEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState<LoginErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authResult, setAuthResult] = useState<AuthResult | null>(null);

  // Forgot Password modal state
  const [forgotOpen, setForgotOpen] = useState(false);
  const [resetEmail, setResetEmail] = useState('');
  const [resetError, setResetError] = useState('');
  const [resetSubmitting, setResetSubmitting] = useState(false);
  const [resetResult, setResetResult] = useState<AuthResult | null>(null);

  const validate = (): LoginErrors => {
    const next: LoginErrors = {};
    const emailTrimmed = businessEmail.trim();
    if (!emailTrimmed) {
      next.businessEmail = 'Official business email is required.';
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(emailTrimmed)) {
      next.businessEmail = 'Enter a valid business email address.';
    }
    if (!password) {
      next.password = 'Password is required.';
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
      const res = await loginInstitutionUser({
        businessEmail,
        password,
        rememberMe,
      });

      if (res.status === 'authenticated') {
        navigate('/dashboard');
        return;
      }
      setAuthResult(res);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetSubmitting) return;

    setResetResult(null);
    if (!resetEmail.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(resetEmail.trim())) {
      setResetError('Enter a valid official business email.');
      return;
    }
    setResetError('');
    setResetSubmitting(true);
    try {
      const res = await requestPasswordReset(resetEmail);
      setResetResult(res);
    } finally {
      setResetSubmitting(false);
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
                to="/register"
                className="rq-auth-btn-primary px-3.5 sm:px-4 py-1.5 sm:py-2 text-xs sm:text-sm font-semibold rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#42D9FF]"
              >
                Register Institution
              </Link>
            </div>
          </div>
        </header>

        <main className="relative z-10 flex-1 flex items-center justify-center px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
          <div className="w-full max-w-5xl grid grid-cols-1 md:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Left Section — Geospatial Intelligence Visual */}
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="hidden md:flex md:col-span-6 flex-col space-y-5"
            >
              <AuthIntelligenceVisual />

              <div className="space-y-3">
                <h2 className="text-2xl lg:text-3xl font-bold text-[#F4F8FF] rq-auth-display leading-tight">
                  Intelligent Recovery.{' '}
                  <span className="text-[#42D9FF]">Stronger Financial Futures.</span>
                </h2>
                <p className="text-sm text-[#91A6C0] leading-relaxed">
                  An integrated recovery intelligence platform built to empower financial institutions with smarter, more informed recovery operations.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {['INSTITUTIONAL INTELLIGENCE', 'SECURE ACCESS', 'RECOVERY AUTOMATION'].map((label) => (
                  <span
                    key={label}
                    className="rq-auth-mono text-[10px] font-semibold tracking-wider text-[#42D9FF] bg-[#081321]/90 border border-[#1C3045] px-2.5 py-1 rounded-md"
                  >
                    {label}
                  </span>
                ))}
              </div>
            </motion.div>

            {/* Right Section — Login Card */}
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
              className="md:col-span-6 w-full max-w-md mx-auto md:max-w-none space-y-5"
            >
              <div className="text-center md:text-left space-y-2.5">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-[#081321] border border-[#1C3045] text-xs font-medium text-[#42D9FF]">
                  <ShieldCheck size={13} />
                  Institutional Portal Access
                </div>

                <h1 className="text-2xl sm:text-[32px] font-bold text-[#F4F8FF] rq-auth-display leading-tight">
                  Welcome Back to <span className="text-[#42D9FF]">RecoverIQ.</span>
                </h1>
                <p className="text-sm text-[#91A6C0]">
                  Sign in to access your institution&apos;s recovery intelligence platform.
                </p>
                {isDemoAuthEnabled() && (
                  <p className="rounded-xl border border-[#1C3045] bg-[#081321]/90 px-3.5 py-2.5 text-xs text-[#91A6C0]">
                    Local demo mode is enabled. Use any valid email and any non-empty password for full Demo Administrator access.
                  </p>
                )}
              </div>

              <div className="rq-auth-card rounded-2xl p-6 sm:p-8 overflow-hidden">
              <div className="h-px w-full bg-gradient-to-r from-transparent via-[#42D9FF]/55 to-transparent absolute top-0 inset-x-0" />

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {/* Business Email */}
                <div>
                  <label htmlFor="loginEmail" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                    Official Business Email
                  </label>
                  <div className="relative group">
                    <Mail
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#61758F] group-focus-within:text-[#42D9FF] transition-colors pointer-events-none"
                    />
                    <input
                      id="loginEmail"
                      type="email"
                      autoComplete="email"
                      value={businessEmail}
                      onChange={(e) => {
                        setBusinessEmail(e.target.value);
                        if (errors.businessEmail) setErrors((p) => ({ ...p, businessEmail: undefined }));
                      }}
                      placeholder="name@institution.com"
                      aria-invalid={Boolean(errors.businessEmail)}
                      className="rq-auth-input w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm"
                    />
                  </div>
                  {errors.businessEmail && (
                    <p className="mt-1.5 text-xs text-red-400" role="alert">{errors.businessEmail}</p>
                  )}
                </div>

                {/* Password */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label htmlFor="loginPassword" className="block text-xs font-medium text-[#91A6C0]">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setResetEmail(businessEmail);
                        setResetError('');
                        setResetResult(null);
                        setForgotOpen(true);
                      }}
                      className="text-xs text-[#42D9FF] hover:text-cyan-300 font-medium transition-colors cursor-pointer focus:outline-none focus-visible:underline"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative group">
                    <Lock
                      size={15}
                      className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#61758F] group-focus-within:text-[#42D9FF] transition-colors pointer-events-none"
                    />
                    <input
                      id="loginPassword"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        if (errors.password) setErrors((p) => ({ ...p, password: undefined }));
                      }}
                      placeholder="Enter your password"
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
                  {errors.password && (
                    <p className="mt-1.5 text-xs text-red-400" role="alert">{errors.password}</p>
                  )}
                </div>

                {/* Remember Me */}
                <div className="flex items-center justify-between pt-1">
                  <label className="inline-flex items-center gap-2.5 cursor-pointer select-none group">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="w-4 h-4 rounded border-[#1C3045] bg-[#050D1A] text-[#42D9FF] accent-[#42D9FF] focus:ring-[#42D9FF] focus:ring-offset-0 cursor-pointer"
                    />
                    <span className="text-xs text-[#91A6C0] group-hover:text-[#F4F8FF] transition-colors">
                      Remember me on this device
                    </span>
                  </label>
                </div>

                {/* Auth Status / Error / Backend Notice */}
                {authResult && (
                  <div
                    role="alert"
                    className={`rounded-xl p-4 border text-xs space-y-2 ${
                      authResult.status === 'backend_not_configured'
                        ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                        : 'bg-red-500/10 border-red-500/30 text-red-300'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      {authResult.status === 'backend_not_configured' ? (
                        <Info size={16} className="shrink-0 mt-0.5 text-amber-400" />
                      ) : (
                        <AlertCircle size={16} className="shrink-0 mt-0.5 text-red-400" />
                      )}
                      <div className="space-y-1.5">
                        <p className="font-semibold">
                          {authResult.status === 'backend_not_configured'
                            ? 'Backend Authentication Not Connected'
                            : 'Authentication Failed'}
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
                              Launch Demo Workspace <ArrowRight size={12} />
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
                      Verifying Credentials...
                    </>
                  ) : (
                    <>
                      Sign In
                      <ArrowRight size={15} className="transition-transform duration-200 group-hover:translate-x-1" />
                    </>
                  )}
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-[#1C3045]/80 flex flex-col gap-2.5 text-center text-xs text-[#91A6C0]">
                <div>
                  New financial institution?{' '}
                  <Link
                    to="/register"
                    className="text-[#42D9FF] hover:text-cyan-300 font-medium transition-colors"
                  >
                    Register Your Institution
                  </Link>
                </div>
                <Link
                  to="/"
                  className="text-[#61758F] hover:text-[#91A6C0] transition-colors"
                >
                  Return to Landing Page
                </Link>
              </div>
              </div>
            </motion.div>
          </div>
        </main>

        {/* Forgot Password Modal */}
        <AnimatePresence>
          {forgotOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
              role="dialog"
              aria-modal="true"
              aria-labelledby="forgot-title"
            >
              <motion.div
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.2 }}
                className="rq-auth-card rounded-2xl max-w-md w-full p-6 space-y-4 overflow-hidden"
              >
                <div className="flex items-center justify-between">
                  <h2 id="forgot-title" className="text-lg font-semibold text-[#F4F8FF] rq-auth-display">
                    Reset Institutional Password
                  </h2>
                  <button
                    type="button"
                    onClick={() => setForgotOpen(false)}
                    className="p-1.5 rounded-lg text-[#91A6C0] hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
                    aria-label="Close password reset modal"
                  >
                    <X size={16} />
                  </button>
                </div>

                <p className="text-xs text-[#91A6C0] leading-relaxed">
                  {isDemoAuthEnabled()
                    ? 'This is a simulated demo flow. No email will be sent and demo passwords are not stored.'
                    : 'Enter your email to request a password reset. The server will confirm whether email delivery is configured before claiming a message was sent.'}
                </p>

                <form onSubmit={handleForgotSubmit} noValidate className="space-y-4">
                  <div>
                    <label htmlFor="resetEmail" className="block text-xs font-medium text-[#91A6C0] mb-1.5">
                      Official Business Email
                    </label>
                    <input
                      id="resetEmail"
                      type="email"
                      value={resetEmail}
                      onChange={(e) => {
                        setResetEmail(e.target.value);
                        setResetError('');
                      }}
                      placeholder="name@institution.com"
                      className="rq-auth-input w-full px-3.5 py-2.5 rounded-xl text-sm"
                    />
                    {resetError && <p className="mt-1.5 text-xs text-red-400">{resetError}</p>}
                  </div>

                  {resetResult && (
                    <div
                      className={`rounded-xl p-3.5 border text-xs space-y-1.5 ${
                        resetResult.status === 'registered'
                          ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                          : resetResult.status === 'backend_not_configured'
                          ? 'bg-amber-500/10 border-amber-500/30 text-amber-200'
                          : 'bg-red-500/10 border-red-500/30 text-red-300'
                      }`}
                    >
                      <div className="flex items-start gap-2">
                        {resetResult.status === 'registered' ? (
                          <CheckCircle2 size={14} className="shrink-0 mt-0.5 text-emerald-400" />
                        ) : (
                          <Info size={14} className="shrink-0 mt-0.5 text-amber-400" />
                        )}
                        <div>
                          <p>{resetResult.message}</p>
                          {resetResult.requiredEndpoints && (
                            <p className="rq-auth-mono text-[11px] text-amber-300 mt-1">
                              Required: {resetResult.requiredEndpoints.join(', ')}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setForgotOpen(false)}
                      className="px-4 py-2 text-xs font-medium text-[#91A6C0] hover:text-white transition-colors cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={resetSubmitting}
                      className="rq-auth-btn-primary px-4 py-2 rounded-lg disabled:opacity-60 text-slate-950 text-xs font-semibold cursor-pointer"
                    >
                      {resetSubmitting ? 'Sending...' : 'Request Reset Link'}
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
