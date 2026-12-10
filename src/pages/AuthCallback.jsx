import { useEffect, useState, useRef } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { AlertCircle, Mail, ArrowRight, Clock } from 'lucide-react';
import { supabase, initialAuthCallbackState, clearInitialAuthCallbackState } from '../lib/supabase';
import { consumeAuthReturnPath } from '../services/cartService';
import { isSafeRelativeRedirectPath } from '../utils/cancellationUtils';
import Navbar from '../components/Navbar';
import { usePageSeo } from '../utils/seoUtils';

const AuthCallback = () => {
  usePageSeo({ title: 'Authenticating | Ticket Mahal', noindex: true });
  const [status, setStatus] = useState('verifying'); // 'verifying' | 'success' | 'error' | 'no_token'
  const [errorMessage, setErrorMessage] = useState('');
  const [isExpired, setIsExpired] = useState(false);

  // Resend link state
  const [resendEmail, setResendEmail] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [isResending, setIsResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);
  const [resendError, setResendError] = useState(null);

  const navigate = useNavigate();
  const location = useLocation();
  const processingRef = useRef(false);
  const prefersReducedMotion = useReducedMotion();

  const handleNavigate = (path, options = {}) => {
    clearInitialAuthCallbackState();
    try {
      sessionStorage.removeItem('tm_auth_verification_attempt');
    } catch {
      // Ignore
    }
    navigate(path, options);
  };

  // Cooldown countdown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const interval = setInterval(() => {
      setResendCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [resendCooldown]);

  useEffect(() => {
    // Read any persisted attempt from sessionStorage (survives redirects from / to /auth/callback)
    let storedAttempt = null;
    try {
      const raw = sessionStorage.getItem('tm_auth_verification_attempt');
      if (raw) {
        storedAttempt = JSON.parse(raw);
        // Only accept attempts within last 5 minutes
        if (Date.now() - storedAttempt.timestamp > 5 * 60 * 1000) {
          storedAttempt = null;
          sessionStorage.removeItem('tm_auth_verification_attempt');
        }
      }
    } catch {
      // Ignore sessionStorage exceptions
    }

    const searchParams = new URLSearchParams(window.location.search);
    const hash = window.location.hash.startsWith('#')
      ? window.location.hash.substring(1)
      : window.location.hash;
    const hashParams = new URLSearchParams(hash);

    const code = searchParams.get('code') || initialAuthCallbackState.code || storedAttempt?.code;
    const tokenHash = searchParams.get('token_hash') || initialAuthCallbackState.tokenHash || storedAttempt?.tokenHash;
    const type = searchParams.get('type') || hashParams.get('type') || initialAuthCallbackState.type || storedAttempt?.type;
    const accessToken = hashParams.get('access_token') || initialAuthCallbackState.accessToken;
    const refreshToken = hashParams.get('refresh_token') || initialAuthCallbackState.refreshToken;
    const errorCode = searchParams.get('error_code') || hashParams.get('error_code') || initialAuthCallbackState.errorCode || storedAttempt?.errorCode;
    const errorDesc = searchParams.get('error_description') || hashParams.get('error_description') || initialAuthCallbackState.errorDescription || storedAttempt?.errorDescription;
    const errorParam = searchParams.get('error') || hashParams.get('error') || initialAuthCallbackState.error || storedAttempt?.error;

    const isVerificationAttempt = Boolean(
      code ||
      tokenHash ||
      accessToken ||
      errorCode ||
      errorParam ||
      errorDesc ||
      initialAuthCallbackState.hasAuthParams ||
      storedAttempt ||
      (type && type !== 'recovery')
    );

    const checkAndCompleteSuccess = (user) => {
      if (user?.email) {
        setResendEmail(user.email);
      }
      clearInitialAuthCallbackState();
      try {
        sessionStorage.removeItem('tm_auth_verification_attempt');
      } catch {
        // Ignore sessionStorage exceptions
      }
      window.history.replaceState({}, document.title, window.location.pathname);
      const pendingReturnPath = consumeAuthReturnPath();
      if (isSafeRelativeRedirectPath(pendingReturnPath)) {
        navigate(pendingReturnPath, { replace: true });
        return;
      }
      setStatus('success');
    };

    // Catch asynchronous / background session updates from Supabase detectSessionInUrl
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if ((event === 'SIGNED_IN' || event === 'USER_UPDATED') && session?.user && isVerificationAttempt) {
        checkAndCompleteSuccess(session.user);
      }
    });

    // Prevent duplicate processing in React StrictMode
    if (processingRef.current) {
      return () => subscription.unsubscribe();
    }
    processingRef.current = true;

    const handleAuthCallback = async () => {
      try {
        // If no verification parameters and no verification attempt was detected
        if (!isVerificationAttempt) {
          setStatus('no_token');
          return;
        }

        // Check if Supabase redirected with an explicit error in query or hash
        if (errorCode || errorParam || errorDesc) {
          const isLinkExpired =
            errorCode === 'otp_expired' ||
            (errorDesc && errorDesc.toLowerCase().includes('expired'));

          setIsExpired(isLinkExpired);
          setErrorMessage(
            isLinkExpired
              ? 'This verification link has expired. Please request a new link below to activate your account.'
              : errorDesc
              ? decodeURIComponent(errorDesc.replace(/\+/g, ' '))
              : 'This verification link is invalid or has already been used.'
          );
          try {
            sessionStorage.removeItem('tm_auth_verification_attempt');
          } catch {
            // Ignore
          }
          setStatus('error');
          return;
        }

        // 1. Check if Supabase already processed the callback automatically on page load
        const { data: initialSessionData } = await supabase.auth.getSession();
        if (initialSessionData?.session?.user) {
          checkAndCompleteSuccess(initialSessionData.session.user);
          return;
        }

        // 2. Case: PKCE Code Flow (?code=...)
        if (code) {
          const { data, error } = await supabase.auth.exchangeCodeForSession(code);

          if (!error && (data?.session || data?.user)) {
            checkAndCompleteSuccess(data.user || data.session?.user);
            return;
          }

          // In case Supabase's automatic exchange completed concurrently
          const { data: retrySessionData } = await supabase.auth.getSession();
          if (retrySessionData?.session?.user) {
            checkAndCompleteSuccess(retrySessionData.session.user);
            return;
          }

          if (error) {
            const isCodeExpired =
              error.status === 400 ||
              error.message?.toLowerCase().includes('expired') ||
              error.message?.toLowerCase().includes('invalid');

            setIsExpired(isCodeExpired);
            setErrorMessage(
              isCodeExpired
                ? 'This verification link has expired or has already been used. Please request a fresh link below.'
                : error.message || 'Unable to verify email.'
            );
            try {
              sessionStorage.removeItem('tm_auth_verification_attempt');
            } catch {
              // Ignore
            }
            setStatus('error');
            return;
          }
        }

        // 3. Case: Token Hash OTP Flow (?token_hash=...&type=...)
        if (tokenHash) {
          const { data, error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type: type || 'signup',
          });

          if (!error && (data?.session || data?.user)) {
            checkAndCompleteSuccess(data.user || data.session?.user);
            return;
          }

          if (error) {
            const isOtpExpired =
              error.message?.toLowerCase().includes('expired') ||
              error.message?.toLowerCase().includes('invalid');

            setIsExpired(isOtpExpired);
            setErrorMessage(
              isOtpExpired
                ? 'This verification link has expired or has already been used. Please request a fresh link below.'
                : error.message || 'Unable to verify email.'
            );
            try {
              sessionStorage.removeItem('tm_auth_verification_attempt');
            } catch {
              // Ignore
            }
            setStatus('error');
            return;
          }
        }

        // 4. Case: Implicit Hash Fragment Flow (#access_token=...&refresh_token=...)
        if (accessToken && refreshToken) {
          const { data, error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });

          if (!error && (data?.session || data?.user)) {
            checkAndCompleteSuccess(data.user || data.session?.user);
            return;
          }

          const { data: fallbackSession } = await supabase.auth.getSession();
          if (fallbackSession?.session?.user) {
            checkAndCompleteSuccess(fallbackSession.session.user);
            return;
          }

          if (error) {
            setErrorMessage('Failed to establish verification session. Please try again.');
            try {
              sessionStorage.removeItem('tm_auth_verification_attempt');
            } catch {
              // Ignore
            }
            setStatus('error');
            return;
          }
        }

        // 5. Final check before declaring no_token
        const { data: finalSessionData } = await supabase.auth.getSession();
        if (finalSessionData?.session?.user && isVerificationAttempt) {
          checkAndCompleteSuccess(finalSessionData.session.user);
          return;
        }

        // No verification tokens found
        setStatus('no_token');
      } catch {
        setErrorMessage('An unexpected error occurred during email verification.');
        setStatus('error');
      }
    };

    handleAuthCallback();

    return () => {
      subscription.unsubscribe();
    };
  }, [location]);

  // Handle request for a new verification link
  const handleResendLink = async (e) => {
    if (e) e.preventDefault();
    if (!resendEmail || !resendEmail.includes('@')) {
      setResendError('Please enter a valid email address.');
      return;
    }

    setIsResending(true);
    setResendError(null);
    setResendSuccess(false);

    try {
      const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' ||
         window.location.hostname === '127.0.0.1' ||
         window.location.hostname.endsWith('.local'));

      const emailRedirectTo = isLocalhost
        ? `${window.location.origin}/auth/callback`
        : 'https://ticketmahal.com/auth/callback';

      const { error } = await supabase.auth.resend({
        type: 'signup',
        email: resendEmail.trim(),
        options: {
          emailRedirectTo,
        },
      });

      if (error) {
        setResendError(error.message || 'Unable to send verification email. Please try again later.');
      } else {
        setResendSuccess(true);
        setResendCooldown(60);
      }
    } catch {
      setResendError('An unexpected network error occurred. Please try again.');
    } finally {
      setIsResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FFFDF8] bg-premium-noise flex flex-col justify-between selection:bg-[#7A1F2B]/20 selection:text-[#292725]">
      <Navbar />

      <main className="flex-1 flex items-center justify-center px-4 sm:px-6 py-28 sm:py-32">
        {/* SUCCESS STATE */}
        {status === 'success' && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.5, ease: 'easeOut' }}
            className="w-full max-w-[500px] mx-auto bg-[#FFFFFF] border border-[#EDE3D5] rounded-[32px] p-8 sm:p-12 shadow-[0_20px_50px_rgba(41,39,37,0.06)] text-center relative overflow-hidden"
          >
            {/* Top Circular pale-burgundy background with animated checkmark */}
            <div className="w-20 h-20 rounded-full bg-[#FBF3F4] border border-[#7A1F2B]/10 flex items-center justify-center mx-auto mb-6 shadow-inner">
              <svg
                className="w-9 h-9 text-[#7A1F2B]"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <motion.path
                  d="M20 6L9 17L4 12"
                  initial={prefersReducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={
                    prefersReducedMotion
                      ? { duration: 0 }
                      : { duration: 0.6, delay: 0.25, ease: 'easeOut' }
                  }
                />
              </svg>
            </div>

            {/* Heading */}
            <h1 className="font-playfair text-2xl sm:text-3xl font-semibold text-[#292725] tracking-tight mb-3">
              You're All Set!
            </h1>

            {/* Supporting text */}
            <div className="space-y-1 mb-3">
              <p className="font-inter text-sm sm:text-base text-[#292725]/85 font-medium leading-relaxed max-w-sm mx-auto">
                Your email has been successfully verified.
              </p>
              <p className="font-inter text-sm sm:text-base text-[#292725]/85 font-medium leading-relaxed max-w-sm mx-auto">
                Welcome to Ticket Mahal!
              </p>
            </div>

            {/* Additional message */}
            <p className="font-inter text-xs sm:text-sm text-[#77736D] leading-relaxed max-w-sm mx-auto mb-8">
              Your account is ready to explore. Discover unforgettable experiences, book events and manage your tickets in one place.
            </p>

            {/* Primary Action Button */}
            <button
              onClick={() => handleNavigate('/')}
              className="w-full py-3.5 px-6 rounded-full bg-[#7A1F2B] hover:bg-[#681923] text-white font-medium text-sm tracking-wide shadow-sm hover:ring-2 hover:ring-[#F5A300]/40 transition-all duration-300 flex items-center justify-center gap-2 group cursor-pointer"
            >
              <span>Explore Ticket Mahal</span>
              <span className="transition-transform duration-300 group-hover:translate-x-1 text-[#F5A300]">→</span>
            </button>

            {/* Secondary Profile Link */}
            <div className="mt-4">
              <button
                onClick={() => handleNavigate('/profile')}
                className="inline-block text-xs sm:text-sm font-medium text-[#77736D] hover:text-[#7A1F2B] transition-colors py-1 cursor-pointer underline-offset-4 hover:underline"
              >
                Go to My Profile
              </button>
            </div>
          </motion.div>
        )}

        {/* VERIFYING LOADING STATE */}
        {status === 'verifying' && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.4, ease: 'easeOut' }}
            className="w-full max-w-[460px] mx-auto bg-[#FFFFFF] border border-[#EDE3D5] rounded-[32px] p-8 sm:p-10 shadow-[0_20px_50px_rgba(41,39,37,0.06)] text-center"
          >
            <div className="w-16 h-16 rounded-full bg-[#FBF3F4] border border-[#7A1F2B]/10 flex items-center justify-center mx-auto mb-5">
              <div className="w-7 h-7 border-2 border-[#7A1F2B]/20 border-t-[#7A1F2B] rounded-full animate-spin" />
            </div>

            <h1 className="font-playfair text-xl sm:text-2xl font-semibold text-[#292725] mb-2">
              Verifying Your Email
            </h1>

            <p className="font-inter text-xs sm:text-sm text-[#77736D] leading-relaxed max-w-xs mx-auto">
              Please wait a moment while we confirm your account details...
            </p>
          </motion.div>
        )}

        {/* ERROR / EXPIRED STATE */}
        {status === 'error' && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.5, ease: 'easeOut' }}
            className="w-full max-w-[480px] mx-auto bg-[#FFFFFF] border border-[#EDE3D5] rounded-[32px] p-8 sm:p-10 shadow-[0_20px_50px_rgba(41,39,37,0.06)] text-center"
          >
            <div className="w-16 h-16 rounded-full bg-[#FBF3F4] border border-[#7A1F2B]/15 flex items-center justify-center mx-auto mb-5 text-[#7A1F2B]">
              {isExpired ? <Clock className="w-8 h-8" /> : <AlertCircle className="w-8 h-8" />}
            </div>

            <h1 className="font-playfair text-2xl font-semibold text-[#292725] mb-2">
              {isExpired ? 'Verification Link Expired' : 'Verification Failed'}
            </h1>

            <p className="font-inter text-xs sm:text-sm text-[#77736D] leading-relaxed max-w-sm mx-auto mb-6">
              {errorMessage || 'This verification link is invalid or has expired.'}
            </p>

            {/* Resend Verification Form */}
            <form onSubmit={handleResendLink} className="space-y-3 mb-6 text-left">
              <div>
                <label htmlFor="resend-email" className="block text-[11px] font-semibold uppercase tracking-wider text-[#292725]/70 mb-1.5 pl-1">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#77736D]/60 w-4 h-4" />
                  <input
                    id="resend-email"
                    type="email"
                    required
                    value={resendEmail}
                    onChange={(e) => setResendEmail(e.target.value)}
                    placeholder="Enter your email address"
                    className="w-full pl-10 pr-4 py-3 bg-[#FAF6EE] border border-[#EDE3D5] rounded-xl text-xs sm:text-sm text-[#292725] placeholder-[#77736D]/50 focus:outline-none focus:border-[#7A1F2B] focus:ring-1 focus:ring-[#7A1F2B]/30 transition-all"
                  />
                </div>
              </div>

              {resendError && (
                <p className="text-xs text-red-600 bg-red-50 border border-red-200/60 rounded-lg p-2.5">
                  {resendError}
                </p>
              )}

              {resendSuccess && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200/60 rounded-lg p-2.5">
                  A fresh verification email has been sent. Please check your inbox and spam folder.
                </p>
              )}

              <button
                type="submit"
                disabled={isResending || resendCooldown > 0}
                className="w-full py-3 px-5 rounded-full bg-[#7A1F2B] hover:bg-[#681923] text-white font-medium text-xs sm:text-sm transition-all duration-300 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 cursor-pointer shadow-sm hover:ring-2 hover:ring-[#F5A300]/30"
              >
                <span>
                  {isResending
                    ? 'Sending New Link...'
                    : resendCooldown > 0
                    ? `Resend Link in ${resendCooldown}s`
                    : 'Request New Verification Link'}
                </span>
                <ArrowRight size={14} />
              </button>
            </form>

            <div className="pt-2 border-t border-[#EDE3D5]/60 flex items-center justify-center gap-4 text-xs font-medium text-[#77736D]">
              <button
                onClick={() => handleNavigate('/')}
                className="hover:text-[#7A1F2B] transition-colors cursor-pointer"
              >
                Return to Homepage
              </button>
              <span>•</span>
              <button
                onClick={() => handleNavigate('/', { state: { openAuth: true } })}
                className="hover:text-[#7A1F2B] transition-colors cursor-pointer"
              >
                Sign In
              </button>
            </div>
          </motion.div>
        )}

        {/* DIRECT VISIT WITHOUT TOKENS / NO TOKEN STATE */}
        {status === 'no_token' && (
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={prefersReducedMotion ? { duration: 0 } : { duration: 0.5, ease: 'easeOut' }}
            className="w-full max-w-[480px] mx-auto bg-[#FFFFFF] border border-[#EDE3D5] rounded-[32px] p-8 sm:p-10 shadow-[0_20px_50px_rgba(41,39,37,0.06)] text-center"
          >
            <div className="w-16 h-16 rounded-full bg-[#FBF3F4] border border-[#7A1F2B]/15 flex items-center justify-center mx-auto mb-5 text-[#7A1F2B]">
              <Mail className="w-8 h-8" />
            </div>

            <h1 className="font-playfair text-2xl font-semibold text-[#292725] mb-2">
              Email Verification
            </h1>

            <p className="font-inter text-xs sm:text-sm text-[#77736D] leading-relaxed max-w-sm mx-auto mb-8">
              No active email verification link was detected. If you recently registered, please open the confirmation link sent to your email inbox.
            </p>

            <button
              onClick={() => handleNavigate('/')}
              className="w-full py-3.5 px-6 rounded-full bg-[#7A1F2B] hover:bg-[#681923] text-white font-medium text-sm tracking-wide shadow-sm hover:ring-2 hover:ring-[#F5A300]/40 transition-all duration-300 flex items-center justify-center gap-2 group cursor-pointer mb-3"
            >
              <span>Explore Ticket Mahal</span>
              <span className="transition-transform duration-300 group-hover:translate-x-1 text-[#F5A300]">→</span>
            </button>

            <button
              onClick={() => handleNavigate('/', { state: { openAuth: true } })}
              className="inline-block text-xs sm:text-sm font-medium text-[#77736D] hover:text-[#7A1F2B] transition-colors py-1 cursor-pointer"
            >
              Sign In to Your Account
            </button>
          </motion.div>
        )}
      </main>
    </div>
  );
};

export default AuthCallback;
