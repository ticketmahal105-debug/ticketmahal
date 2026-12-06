import { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Share2,
  X,
  Link2,
  Check,
  Mail,
  MessageCircle,
  Send,
  Smartphone,
  AlertCircle,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buildShareTargets, copyTextToClipboard } from '../../utils/shareUtils';

/**
 * Elegant Share trigger + compact popover/modal for every Ticket Mahal event detail page (QA #26).
 * Includes WhatsApp, Facebook, X/Twitter, Telegram, Email, Copy Link, and Web Share API on supported devices.
 */
export default function ShareEventModal({ event, className = '' }) {
  const { i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');

  const [isOpen, setIsOpen] = useState(false);
  const [copyStatus, setCopyStatus] = useState('idle'); // 'idle' | 'copied' | 'error'
  const [canNativeShare, setCanNativeShare] = useState(false);
  const containerRef = useRef(null);
  const urlInputRef = useRef(null);

  const shareData = useMemo(
    () => buildShareTargets(event, { language: i18n.language }),
    [event, i18n.language]
  );

  useEffect(() => {
    setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
  }, []);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleClickOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  useEffect(() => {
    if (copyStatus === 'copied') {
      const timer = setTimeout(() => setCopyStatus('idle'), 3000);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [copyStatus]);

  const handleCopyLink = async () => {
    const result = await copyTextToClipboard(shareData.url);
    if (result.ok) {
      setCopyStatus('copied');
    } else {
      setCopyStatus('error');
      if (urlInputRef.current) {
        urlInputRef.current.focus();
        urlInputRef.current.select();
      }
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      return;
    }
    try {
      await navigator.share({
        title: shareData.title,
        text: shareData.shareText,
        url: shareData.url,
      });
      setIsOpen(false);
    } catch (err) {
      // Ignore user cancellation; if rejected for unsupported/permission reasons, keep popover open
      if (err?.name !== 'AbortError') {
        setCopyStatus('idle');
      }
    }
  };

  const socialChannels = [
    {
      id: 'whatsapp',
      label: 'WhatsApp',
      href: shareData.channels.whatsapp,
      icon: MessageCircle,
      accent: 'hover:border-[#25D366]/60 hover:bg-[#25D366]/10 hover:text-[#15803d]',
      badgeBg: 'bg-[#25D366]/15 text-[#15803d]',
    },
    {
      id: 'facebook',
      label: 'Facebook',
      href: shareData.channels.facebook,
      icon: () => (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M13.5 22v-8h2.7l.4-3h-3.1V9.1c0-.9.3-1.5 1.5-1.5h1.7V4.9c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.4-4 4.1V11H7.5v3h2.8v8h3.2z" />
        </svg>
      ),
      accent: 'hover:border-[#1877F2]/60 hover:bg-[#1877F2]/10 hover:text-[#1877F2]',
      badgeBg: 'bg-[#1877F2]/15 text-[#1877F2]',
    },
    {
      id: 'twitter',
      label: 'X / Twitter',
      href: shareData.channels.twitter,
      icon: () => (
        <svg viewBox="0 0 24 24" className="w-4 h-4 fill-current" aria-hidden="true">
          <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
        </svg>
      ),
      accent: 'hover:border-ticket-charcoal/50 hover:bg-ticket-charcoal/10 hover:text-ticket-charcoal',
      badgeBg: 'bg-ticket-charcoal/10 text-ticket-charcoal',
    },
    {
      id: 'telegram',
      label: 'Telegram',
      href: shareData.channels.telegram,
      icon: Send,
      accent: 'hover:border-[#229ED9]/60 hover:bg-[#229ED9]/10 hover:text-[#0284c7]',
      badgeBg: 'bg-[#229ED9]/15 text-[#0284c7]',
    },
    {
      id: 'email',
      label: isRtl ? 'البريد الإلكتروني' : 'Email',
      href: shareData.channels.email,
      icon: Mail,
      accent: 'hover:border-ticket-burgundy/50 hover:bg-ticket-burgundy/10 hover:text-ticket-burgundy',
      badgeBg: 'bg-ticket-burgundy/12 text-ticket-burgundy',
    },
  ];

  return (
    <div ref={containerRef} className="relative inline-block">
      <motion.button
        type="button"
        whileHover={{ scale: 1.03 }}
        whileTap={{ scale: 0.96 }}
        onClick={() => {
          setCopyStatus('idle');
          setIsOpen((prev) => !prev);
        }}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        aria-label={isRtl ? 'مشاركة الفعالية' : 'Share Event'}
        className={`inline-flex items-center gap-2 px-4 py-3 rounded-xl border border-white/15 bg-white/10 text-white hover:bg-white/20 hover:border-ticket-gold/60 transition-all duration-200 text-sm font-medium cursor-pointer ${className}`}
      >
        <Share2 size={17} className="text-ticket-gold" />
        <span>{isRtl ? 'مشاركة' : 'Share'}</span>
      </motion.button>

      <AnimatePresence>
        {isOpen && (
          <>
            {/* Mobile backdrop for clean modal experience */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsOpen(false)}
              className="fixed inset-0 bg-black/50 backdrop-blur-[2px] z-40 sm:hidden"
            />

            <motion.div
              role="dialog"
              aria-label={isRtl ? 'خيارات المشاركة' : 'Share this event'}
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18, ease: 'easeOut' }}
              className={`fixed inset-x-4 bottom-4 sm:inset-auto sm:absolute sm:top-full sm:mt-3 ${
                isRtl ? 'sm:right-0' : 'sm:left-0'
              } z-50 sm:w-[340px] bg-ticket-white text-ticket-charcoal rounded-2xl border border-ticket-beige shadow-2xl overflow-hidden`}
            >
              {/* Header */}
              <div className="px-4 py-3.5 bg-gradient-to-r from-ticket-burgundy to-[#5a151e] text-white flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.16em] text-ticket-gold font-bold">
                    {isRtl ? 'مشاركة الفعالية' : 'Share Event'}
                  </p>
                  <h4 className="font-playfair font-bold text-sm truncate">
                    {shareData.title}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Close share menu"
                  className="p-1.5 rounded-lg text-white/75 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                >
                  <X size={16} />
                </button>
              </div>

              <div className="p-4 space-y-4 bg-[#FFFDF8]">
                {/* Share Channel Grid */}
                <div className="grid grid-cols-3 gap-2">
                  {socialChannels.map((channel) => {
                    const IconComp = channel.icon;
                    return (
                      <a
                        key={channel.id}
                        href={channel.href}
                        target={channel.id === 'email' ? undefined : '_blank'}
                        rel={channel.id === 'email' ? undefined : 'noopener noreferrer'}
                        onClick={() => setIsOpen(false)}
                        className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border border-ticket-beige/80 bg-white text-ticket-charcoal/85 text-[11px] font-semibold transition-all duration-150 ${channel.accent}`}
                      >
                        <span className={`w-8 h-8 rounded-full flex items-center justify-center ${channel.badgeBg}`}>
                          <IconComp size={16} />
                        </span>
                        <span className="truncate max-w-full">{channel.label}</span>
                      </a>
                    );
                  })}

                  <button
                    type="button"
                    onClick={handleCopyLink}
                    className={`flex flex-col items-center justify-center gap-1.5 p-2.5 rounded-xl border text-[11px] font-semibold transition-all duration-150 cursor-pointer ${
                      copyStatus === 'copied'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                        : 'border-ticket-beige/80 bg-white text-ticket-charcoal/85 hover:border-ticket-gold hover:bg-ticket-gold/10 hover:text-ticket-burgundy'
                    }`}
                  >
                    <span
                      className={`w-8 h-8 rounded-full flex items-center justify-center ${
                        copyStatus === 'copied'
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-ticket-gold/15 text-ticket-burgundy'
                      }`}
                    >
                      {copyStatus === 'copied' ? <Check size={16} /> : <Link2 size={16} />}
                    </span>
                    <span>{isRtl ? 'نسخ الرابط' : 'Copy Link'}</span>
                  </button>
                </div>

                {/* Native Web Share API Trigger on Supported Devices */}
                {canNativeShare && (
                  <button
                    type="button"
                    onClick={handleNativeShare}
                    className="w-full py-2.5 px-3 rounded-xl border border-ticket-burgundy/25 bg-ticket-burgundy/5 hover:bg-ticket-burgundy hover:text-white text-ticket-burgundy text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer"
                  >
                    <Smartphone size={14} />
                    <span>{isRtl ? 'المشاركة عبر الجهاز' : 'Share via Device Apps'}</span>
                  </button>
                )}

                {/* Copyable Public URL Box & Feedback */}
                <div className="space-y-2">
                  <div className="flex items-center gap-2 bg-ticket-ivory border border-ticket-beige rounded-xl p-1.5">
                    <input
                      ref={urlInputRef}
                      type="text"
                      readOnly
                      value={shareData.url}
                      aria-label="Canonical event share URL"
                      onClick={(e) => e.currentTarget.select()}
                      className="flex-1 min-w-0 bg-transparent px-2 text-[11px] font-mono text-ticket-charcoal/80 outline-none select-all"
                    />
                    <button
                      type="button"
                      onClick={handleCopyLink}
                      className="px-3 py-1.5 rounded-lg bg-ticket-burgundy text-white hover:bg-ticket-burgundy/90 text-[11px] font-bold shrink-0 transition-colors cursor-pointer"
                    >
                      {copyStatus === 'copied' ? (isRtl ? 'تم النسخ' : 'Copied') : isRtl ? 'نسخ' : 'Copy'}
                    </button>
                  </div>

                  {copyStatus === 'copied' && (
                    <div
                      role="status"
                      className="flex items-center gap-1.5 text-emerald-700 text-xs font-semibold px-1"
                    >
                      <Check size={14} className="shrink-0" />
                      <span>{isRtl ? 'تم نسخ الرابط بنجاح!' : 'Link copied successfully!'}</span>
                    </div>
                  )}

                  {copyStatus === 'error' && (
                    <div
                      role="alert"
                      className="flex items-center gap-1.5 text-amber-800 text-xs font-medium px-1"
                    >
                      <AlertCircle size={14} className="shrink-0" />
                      <span>
                        {isRtl
                          ? 'تعذر النسخ تلقائياً — يرجى نسخ الرابط أعلاه.'
                          : 'Unable to copy automatically — please copy the link above.'}
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </div>
  );
}
