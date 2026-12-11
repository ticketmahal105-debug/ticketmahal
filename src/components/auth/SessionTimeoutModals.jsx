import { AnimatePresence, motion } from 'framer-motion';
import { Clock, ShieldAlert, LogOut, LogIn, RefreshCw } from 'lucide-react';
import { formatCountdownMmSs } from '../../utils/sessionTimeoutUtils';

/**
 * Accessible Ticket Mahal Inactivity Warning & Session Expired Modals (QA #64)
 */
export function SessionWarningModal({
  isOpen,
  remainingSeconds,
  isValidating = false,
  onStaySignedIn,
  onSignOut,
}) {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[10000] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-warning-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.25 }}
          className="w-full max-w-md bg-[#FAF8F5] border-2 border-[#7A1F2B] rounded-3xl p-6 sm:p-7 shadow-2xl text-center space-y-4"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-[#FFFDF8] border border-[#F5A300]/50 text-[#7A1F2B] flex items-center justify-center shadow-xs">
            <Clock size={26} />
          </div>

          <h2 id="session-warning-title" className="font-playfair text-2xl font-bold text-[#7A1F2B]">
            Are You Still There?
          </h2>

          <p className="text-sm text-[#292725]/80 leading-relaxed">
            For your security, your session will expire shortly due to inactivity.
          </p>

          <div className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-white border border-[#EDE3D5] text-xs font-mono font-bold text-[#7A1F2B] shadow-2xs">
            <span className="w-2 h-2 rounded-full bg-[#F5A300] animate-pulse" />
            Time remaining: {formatCountdownMmSs(remainingSeconds)}
          </div>

          <div className="pt-2 flex flex-col sm:flex-row gap-3">
            <button
              type="button"
              onClick={onStaySignedIn}
              disabled={isValidating}
              className="flex-1 py-3 px-5 bg-[#7A1F2B] hover:bg-[#601822] text-white font-semibold rounded-2xl text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              {isValidating && <RefreshCw size={14} className="animate-spin" />}
              Stay Signed In
            </button>

            <button
              type="button"
              onClick={onSignOut}
              disabled={isValidating}
              className="py-3 px-5 bg-white hover:bg-rose-50 border border-[#EDE3D5] hover:border-rose-200 text-[#292725] hover:text-rose-800 font-semibold rounded-2xl text-xs uppercase tracking-wider inline-flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <LogOut size={14} />
              Sign Out
            </button>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}

export function SessionExpiredModal({
  isOpen,
  onSignInAgain,
  onDismiss,
}) {
  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div
        className="fixed inset-0 z-[10001] flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="session-expired-title"
      >
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 10 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.95, y: 10 }}
          transition={{ duration: 0.25 }}
          className="w-full max-w-md bg-[#FAF8F5] border-2 border-[#7A1F2B] rounded-3xl p-6 sm:p-8 shadow-2xl text-center space-y-4"
        >
          <div className="w-14 h-14 mx-auto rounded-2xl bg-rose-50 border border-rose-200 text-[#7A1F2B] flex items-center justify-center shadow-xs">
            <ShieldAlert size={28} />
          </div>

          <h2 id="session-expired-title" className="font-playfair text-2xl font-bold text-[#7A1F2B]">
            Your Session Has Expired
          </h2>

          <p className="text-sm text-[#292725]/80 leading-relaxed">
            For your security, you have been signed out. Please sign in again to continue.
          </p>

          <p className="text-[11px] text-[#736E65] bg-white border border-[#EDE3D5] rounded-xl p-3">
            Your active cart reference and valid seat reservations (if any) remain safely preserved without extending the 10-minute reservation timer.
          </p>

          <div className="pt-2 flex flex-col gap-2.5">
            <button
              type="button"
              onClick={onSignInAgain}
              className="w-full py-3.5 px-6 bg-[#7A1F2B] hover:bg-[#601822] text-white font-bold rounded-2xl text-xs uppercase tracking-widest inline-flex items-center justify-center gap-2 transition-colors shadow-md cursor-pointer"
            >
              <LogIn size={15} />
              SIGN IN AGAIN
            </button>
            {onDismiss && (
              <button
                type="button"
                onClick={onDismiss}
                className="text-xs text-[#736E65] hover:text-[#292725] underline py-1 cursor-pointer"
              >
                Continue browsing as guest
              </button>
            )}
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
