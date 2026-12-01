import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  X, Check, Clock, AlertTriangle, ShieldCheck, ChevronRight, 
  User, Mail, Phone, Lock, ArrowLeft, Ticket, Calendar, MapPin, 
  Sparkles, Download, CheckCircle2 
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../../context/CurrencyContext';
import { supabase } from '../../lib/supabase';
import { createSeatHold, getSeatStatus, releaseSeatHold } from '../../services/seatHoldService';
import { createDemoBooking } from '../../services/ngeniusService';
import { saveLocalTickets } from '../../services/ticketsService';
import { saveLocalBookings } from '../../services/bookingsService';
import { downloadTicketPdf } from '../../utils/ticketPdfGenerator';
import { CONTACT_CONFIG } from '../../config/contactConfig';
import { buildSeatRowsForEvent, calculateOrderTotals, toFils } from '../../utils/pricingUtils';
import { evaluateEventAvailability } from '../../utils/availabilityUtils';
import { formatGstDate, formatGstTime } from '../../utils/dateUtils';

export default function UnifiedBookingModal({
  isOpen,
  onClose,
  movie,
  selectedShowtime = '07:30 PM',
  user = null
}) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { currency, formatPrice, isConverted } = useCurrency();

  // Steps: 'SEAT_SELECTION' | 'IDENTIFICATION' | 'ORDER_SUMMARY' | 'CONFIRMED'
  const [step, setStep] = useState('SEAT_SELECTION');

  // Seats State
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [soldSeats, setSoldSeats] = useState(new Set());
  const [heldSeats, setHeldSeats] = useState(new Set());
  const [holdReference, setHoldReference] = useState(null);
  const [heldUntil, setHeldUntil] = useState(null);
  const [secondsRemaining, setSecondsRemaining] = useState(600);
  const [seatConflictError, setSeatConflictError] = useState(null);
  const [loadingSeats, setLoadingSeats] = useState(false);

  // Customer Identification State
  const [idMethod, setIdMethod] = useState('quick'); // 'quick' | 'google' | 'login'
  const [customerInfo, setCustomerInfo] = useState({
    name: '',
    email: '',
    phone: ''
  });
  const [loginForm, setLoginForm] = useState({ email: '', password: '', isSignUp: false });
  const [authError, setAuthError] = useState(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Booking Execution State
  const [isProcessingBooking, setIsProcessingBooking] = useState(false);
  const [confirmedBookingData, setConfirmedBookingData] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);

  // Promo Code State
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState(null);
  const [promoDiscount, setPromoDiscount] = useState(0);
  const [promoError, setPromoError] = useState(null);
  const [validatingPromo, setValidatingPromo] = useState(false);

  const sessionId = `${movie?.releaseDate || 'show'}_${selectedShowtime.replace(/\s+/g, '')}`;

  // Prepopulate customer info if authenticated
  useEffect(() => {
    if (user) {
      setCustomerInfo({
        name: user.user_metadata?.first_name 
          ? `${user.user_metadata.first_name} ${user.user_metadata.last_name || ''}`.trim()
          : (user.email?.split('@')[0] || ''),
        email: user.email || '',
        phone: user.user_metadata?.phone || '+971500000000'
      });
    }
  }, [user]);

  // Load live seats status on open
  useEffect(() => {
    if (!isOpen || !movie) return;

    setStep('SEAT_SELECTION');
    setSelectedSeats([]);
    setSeatConflictError(null);
    setConfirmedBookingData(null);

    const loadSeats = async () => {
      setLoadingSeats(true);
      const res = await getSeatStatus({
        eventId: movie.id || movie.slug,
        sessionId,
        showtime: selectedShowtime,
        date: movie.releaseDate
      });

      // Also merge any local bookings from localStorage for this event/showtime
      const localSold = [];
      try {
        const local = JSON.parse(localStorage.getItem('tm_local_bookings') || '[]');
        const normTarget = String(movie.id || movie.slug || '')
          .toLowerCase()
          .replace(/^movie-/, '')
          .replace(/[^a-z0-9]/g, '');

        local.forEach((b) => {
          if (b.booking_status === 'cancelled') return;
          const bNorm = String(b.event_id || '')
            .toLowerCase()
            .replace(/^movie-/, '')
            .replace(/[^a-z0-9]/g, '');
          if (bNorm !== normTarget) return;

          if (b.showtime && selectedShowtime) {
            const clean1 = b.showtime.replace(/\s+/g, '').toLowerCase();
            const clean2 = selectedShowtime.replace(/\s+/g, '').toLowerCase();
            if (clean1 !== clean2 && !clean1.includes(clean2) && !clean2.includes(clean1)) return;
          }

          if (Array.isArray(b.seats)) {
            b.seats.forEach((s) => s && localSold.push(String(s).trim().toUpperCase()));
          } else if (typeof b.seats === 'string') {
            b.seats.split(',').forEach((s) => s && localSold.push(s.trim().toUpperCase()));
          }
        });
      } catch (e) {}

      if (res && res.success) {
        const serverSold = (res.soldSeats || []).map((s) => String(s).trim().toUpperCase());
        setSoldSeats(new Set([...serverSold, ...localSold]));
        setHeldSeats(new Set((res.heldSeats || []).map((s) => String(s).trim().toUpperCase())));
      } else if (localSold.length > 0) {
        setSoldSeats(new Set(localSold));
      }
      setLoadingSeats(false);
    };

    loadSeats();
  }, [isOpen, movie, selectedShowtime]);

  // 10-Minute Hold Countdown Timer
  useEffect(() => {
    if (!heldUntil) return;

    const interval = setInterval(() => {
      const remainingMs = new Date(heldUntil).getTime() - Date.now();
      const secs = Math.max(0, Math.floor(remainingMs / 1000));
      setSecondsRemaining(secs);

      if (secs <= 0) {
        clearInterval(interval);
        setSeatConflictError('Your 10-minute seat hold has expired. Please re-select your seats.');
        setStep('SEAT_SELECTION');
        setSelectedSeats([]);
        setHoldReference(null);
        setHeldUntil(null);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [heldUntil]);

  if (!isOpen || !movie) return null;

  // Authoritative dynamic ticket category & row pricing calculation (no hardcoded Standard/Premium/VIP)
  const seatRows = buildSeatRowsForEvent(movie);
  const availability = evaluateEventAvailability(movie, {
    soldSeats,
    activeHeldSeats: heldSeats,
    showtime: selectedShowtime,
  });

  const getRowConfig = (seatId) => {
    const row = seatId?.charAt(0);
    return seatRows.find((r) => r.row === row) || seatRows[seatRows.length - 1];
  };

  const getSeatTier = (seatId) => {
    return getRowConfig(seatId)?.tier || 'Standard Admission';
  };

  const calculateSeatPrice = (seatId) => {
    const cfg = getRowConfig(seatId);
    return cfg ? Number(cfg.price) : Number(movie.startingPrice || 120);
  };

  const orderTotals = calculateOrderTotals({
    items: selectedSeats.map((s) => ({ price: calculateSeatPrice(s), quantity: 1 })),
    discountFils: toFils(promoDiscount),
    vatInclusive: Boolean(movie.vat_inclusive),
    vatRate: Number(movie.vat_rate ?? 0.05),
    serviceFeeFils: toFils(movie.service_fee ?? 0),
  });

  const subtotal = orderTotals.subtotalAed;
  const vat = orderTotals.vatAed;
  const serviceFee = orderTotals.feeAed;
  const totalAmount = orderTotals.totalAed;

  const handleApplyPromo = async () => {
    if (!promoCodeInput.trim()) return;
    setValidatingPromo(true);
    setSeatConflictError(null);
    setPromoError(null);
    try {
      const res = await fetch('/api/admin-promo-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'validate',
          code: promoCodeInput.trim(),
          orderAmount: subtotal,
          eventId: movie.id || movie.slug,
          customerEmail: customerInfo.email
        })
      });
      const data = await res.json();
      if (data.success && data.valid) {
        setAppliedPromo(data.code);
        setPromoDiscount(data.discount_amount);
        setPromoError(null);
      } else {
        setPromoError(data.error || 'Invalid promo code');
      }
    } catch (e) {
      setPromoError('Failed to validate promo code. Please try again.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemovePromo = () => {
    setAppliedPromo(null);
    setPromoDiscount(0);
    setPromoCodeInput('');
    setPromoError(null);
  };

  // Seat toggle handler
  const handleToggleSeat = (seatId) => {
    if (soldSeats.has(seatId) || heldSeats.has(seatId)) return;
    setSeatConflictError(null);

    setSelectedSeats(prev => {
      if (prev.includes(seatId)) {
        return prev.filter(s => s !== seatId);
      } else {
        if (prev.length >= 8) {
          alert('Maximum 8 seats per booking transaction.');
          return prev;
        }
        return [...prev, seatId].sort();
      }
    });
  };

  // Step 1 -> Step 2: Confirm seats and establish real 10-minute hold
  const handleConfirmSeatsAndHold = async () => {
    if (selectedSeats.length === 0) return;

    setLoadingSeats(true);
    setSeatConflictError(null);

    const res = await createSeatHold({
      eventId: movie.id || movie.slug,
      sessionId,
      showtime: selectedShowtime,
      date: movie.releaseDate,
      seats: selectedSeats,
      heldBy: user?.email || customerInfo.email || 'guest',
      holdReference: holdReference || null
    });

    setLoadingSeats(false);

    if (res && res.success) {
      setHoldReference(res.holdReference);
      setHeldUntil(res.heldUntil);
      setSecondsRemaining(res.remainingSeconds || 600);

      // If user is already authenticated with full profile, jump directly to order summary
      if (user && customerInfo.email && customerInfo.phone) {
        setStep('ORDER_SUMMARY');
      } else {
        setStep('IDENTIFICATION');
      }
    } else {
      setSeatConflictError(res.error || 'Selected seats could not be held. Please choose other seats.');
      // Refresh seat status
      const updated = await getSeatStatus({
        eventId: movie.id || movie.slug,
        sessionId,
        showtime: selectedShowtime,
        date: movie.releaseDate
      });
      if (updated && updated.success) {
        setSoldSeats(new Set(updated.soldSeats || []));
        setHeldSeats(new Set(updated.heldSeats || []));
      }
    }
  };

  // Quick Order submit
  const handleQuickOrderSubmit = (e) => {
    e.preventDefault();
    if (!customerInfo.email || !customerInfo.name || !customerInfo.phone) {
      setAuthError('Please fill in your name, email, and mobile number.');
      return;
    }
    setAuthError(null);
    setStep('ORDER_SUMMARY');
  };

  // Supabase Google Auth
  const handleGoogleAuth = async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.href
        }
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(err.message || 'Google sign in failed');
      setAuthLoading(false);
    }
  };

  // Complete profile handler for authenticated users missing mobile / first name
  const handleCompleteProfileSubmit = async (e) => {
    e.preventDefault();
    if (!customerInfo.name?.trim() || !customerInfo.phone?.trim()) {
      setAuthError('Please provide your First Name and Mobile Number.');
      return;
    }
    setAuthLoading(true);
    setAuthError(null);
    try {
      if (user) {
        const firstName = customerInfo.name.trim().split(' ')[0];
        await supabase.auth.updateUser({
          data: {
            first_name: firstName,
            full_name: customerInfo.name.trim(),
            phone: customerInfo.phone.trim()
          }
        });
        try {
          await supabase.from('profiles').upsert({
            id: user.id,
            first_name: firstName,
            phone: customerInfo.phone.trim(),
            email: user.email,
            updated_at: new Date().toISOString()
          });
        } catch (_) {}
      }
      setStep('ORDER_SUMMARY');
    } catch (err) {
      setAuthError(err.message || 'Failed to update profile.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Supabase Email Login / Sign Up with strict email normalization & untouched password
  const handleEmailAuth = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);

    const normalizedEmail = (loginForm.email || '').trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(normalizedEmail)) {
      setAuthError('Please enter a valid email address.');
      setAuthLoading(false);
      return;
    }

    if (!loginForm.password || loginForm.password.length < 6) {
      setAuthError('Password must be at least 6 characters.');
      setAuthLoading(false);
      return;
    }

    try {
      if (loginForm.isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email: normalizedEmail,
          password: loginForm.password // password untouched
        });
        if (error) {
          const msg = (error.message || '').toLowerCase();
          if (msg.includes('already registered') || msg.includes('already exists')) {
            throw new Error('This email is already registered. Please sign in or use Forgot Password.');
          }
          throw error;
        }
        setCustomerInfo(prev => ({
          ...prev,
          email: normalizedEmail,
          name: prev.name || normalizedEmail.split('@')[0]
        }));
        setStep('ORDER_SUMMARY');
      } else {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password: loginForm.password // password untouched
        });
        if (error) {
          const msg = (error.message || '').toLowerCase();
          if (msg.includes('invalid') || msg.includes('credentials') || msg.includes('grant') || error.status === 400) {
            throw new Error('Incorrect email or password. Please check your details and try again.');
          } else if (msg.includes('not confirmed')) {
            throw new Error('Please verify your email before signing in.');
          }
          throw new Error('Incorrect email or password. Please check your details and try again.');
        }
        setCustomerInfo(prev => ({
          ...prev,
          email: data.user.email,
          name: data.user.user_metadata?.first_name || prev.name || data.user.email.split('@')[0],
          phone: data.user.user_metadata?.phone || prev.phone || ''
        }));
        setStep('ORDER_SUMMARY');
      }
    } catch (err) {
      setAuthError(err.message || 'Incorrect email or password. Please check your details and try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Final Demo Booking Payment Trigger
  const handleCompleteDemoBooking = async () => {
    setIsProcessingBooking(true);
    setSeatConflictError(null);

    const dominantTier = selectedSeats.length > 0 ? getSeatTier(selectedSeats[0]) : 'Standard';

    try {
      const res = await createDemoBooking({
        eventId: movie.id || movie.slug,
        showtime: selectedShowtime,
        ticketQuantity: selectedSeats.length,
        ticketType: dominantTier,
        ticketTier: dominantTier,
        seats: selectedSeats,
        holdReference: holdReference,
        customerInfo: {
          name: customerInfo.name || 'Valued Guest',
          email: customerInfo.email,
          phone: customerInfo.phone
        },
        userId: user?.id || null,
        promoCode: appliedPromo
      });

      if (!res.success) {
        throw new Error(res.error || 'Failed to complete demo booking');
      }

      // Immediately mark purchased seats as sold in local state
      const upperSeats = selectedSeats.map((s) => String(s).trim().toUpperCase());
      setSoldSeats((prev) => new Set([...prev, ...upperSeats]));

      // Save to client persistence for immediate visibility in /my-tickets and /my-bookings
      if (res.booking) saveLocalBookings([res.booking]);
      if (res.tickets) saveLocalTickets(res.tickets);

      // Confirm with server seat hold registry
      fetch('/api/seat-hold', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'confirm_seats',
          eventId: movie.id || movie.slug,
          sessionId,
          showtime: selectedShowtime,
          date: movie.releaseDate,
          seats: upperSeats,
          holdReference
        })
      }).catch(() => {});

      setConfirmedBookingData(res);
      setStep('CONFIRMED');
    } catch (err) {
      console.error('Demo booking error:', err);
      setSeatConflictError(err.message || 'Error processing transaction.');
    } finally {
      setIsProcessingBooking(false);
    }
  };

  // Close modal and cleanup holds
  const handleClose = () => {
    if (holdReference && step !== 'CONFIRMED') {
      releaseSeatHold({
        eventId: movie.id || movie.slug,
        sessionId,
        holdReference
      }).catch(() => {});
    }
    onClose();
  };

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md overflow-y-auto">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        className="relative w-full max-w-4xl bg-[#FFFDF8] rounded-3xl border border-[#EDE3D5] shadow-2xl overflow-hidden my-auto"
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-6 py-4 bg-white border-b border-[#EDE3D5]">
          <div className="flex items-center gap-3">
            {step !== 'SEAT_SELECTION' && step !== 'CONFIRMED' && (
              <button
                onClick={() => setStep(step === 'ORDER_SUMMARY' ? 'IDENTIFICATION' : 'SEAT_SELECTION')}
                className="p-1.5 rounded-full hover:bg-[#FAF6EE] text-[#7A1F2B] transition-colors"
                aria-label="Back"
              >
                <ArrowLeft size={18} className={isRtl ? 'rotate-180' : ''} />
              </button>
            )}
            <div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] font-bold tracking-widest uppercase text-[#7A1F2B]">
                  {step === 'SEAT_SELECTION' && `Step 1 · ${t('booking.step1Seats')}`}
                  {step === 'IDENTIFICATION' && `Step 2 · ${t('booking.step2Customer')}`}
                  {step === 'ORDER_SUMMARY' && `Step 3 · ${t('booking.step3Payment')}`}
                  {step === 'CONFIRMED' && `${t('booking.bookingConfirmed')}`}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold bg-[#FEF3C7] text-[#92400E] border border-[#FCD34D] uppercase">
                  {isRtl ? 'وضع تجريبي' : 'Demo Mode'}
                </span>
              </div>
              <h3 className="font-playfair text-xl font-bold text-[#292725] line-clamp-1">
                {movie.title}
              </h3>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {/* 10-Minute Hold Timer Badge */}
            {heldUntil && step !== 'CONFIRMED' && (
              <div className="flex items-center gap-1.5 px-3 py-1 bg-amber-50 border border-amber-200 rounded-full text-xs font-bold text-amber-800">
                <Clock size={13} className="animate-spin text-amber-600 shrink-0" />
                <span className="no-mirror font-mono">{t('booking.seatHoldRemaining')}: {formatTimer(secondsRemaining)}</span>
              </div>
            )}
            <button
              onClick={handleClose}
              className="p-2 rounded-full hover:bg-neutral-100 text-neutral-400 hover:text-neutral-800 transition-colors"
              aria-label="Close"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* STEP 1: CINEMA SEAT SELECTION */}
        {step === 'SEAT_SELECTION' && (
          <div className="p-6">
            {/* Showtime & Venue Info Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 p-4 mb-4 rounded-2xl bg-white border border-[#EDE3D5]/80 text-xs">
              <div className="flex items-center gap-2 text-[#292725]">
                <Calendar size={15} className="text-[#7A1F2B]" />
                <span className="font-semibold">{formatGstDate(movie.event_date || movie.releaseDate)}</span>
                <span className="text-neutral-300">•</span>
                <Clock size={15} className="text-[#7A1F2B]" />
                <span className="font-semibold">{formatGstTime(selectedShowtime)} GST</span>
              </div>
              <div className="flex items-center gap-2 text-[#77736D]">
                <MapPin size={15} className="text-[#7A1F2B]" />
                <span>{movie.venue}, {movie.city}</span>
              </div>
            </div>

            {/* Dynamic Category Pricing & Per-Category Sold Out Bar (QA #23 & #24) */}
            <div className="flex flex-wrap items-center gap-2 mb-5">
              {availability.categories.map((cat) => (
                <div
                  key={cat.id}
                  className={`px-3 py-1.5 rounded-xl border text-[11px] flex items-center gap-2 ${
                    cat.permanentlySoldOut
                      ? 'bg-red-50 border-red-200 text-red-700'
                      : cat.temporarilyHeldOnly
                        ? 'bg-amber-50 border-amber-200 text-amber-800'
                        : 'bg-white border-[#EDE3D5] text-[#292725]'
                  }`}
                >
                  <span className="font-bold">{cat.name}</span>
                  <span className="font-mono text-[#7A1F2B] font-semibold">
                    {formatPrice(cat.price)}
                  </span>
                  <span className="text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-black/5">
                    {cat.permanentlySoldOut
                      ? 'SOLD OUT'
                      : cat.temporarilyHeldOnly
                        ? 'HELD'
                        : `${cat.remainingAvailable} left`}
                  </span>
                </div>
              ))}
            </div>

            {/* Unbookable / Temporarily Held Banner */}
            {!availability.isBookable && availability.message && (
              <div className="mb-4 p-3.5 bg-amber-50 border border-amber-200 rounded-xl text-amber-800 text-xs flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{availability.message}</span>
              </div>
            )}

            {/* Error banner if any */}
            {seatConflictError && (
              <div className="mb-4 p-3.5 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-center gap-2">
                <AlertTriangle size={16} className="shrink-0" />
                <span>{seatConflictError}</span>
              </div>
            )}

            {/* Cinema Screen Curve */}
            <div className="mb-8 text-center">
              <div className="relative max-w-md mx-auto h-8 flex items-center justify-center">
                <div className="absolute inset-0 border-t-4 border-[#7A1F2B]/40 rounded-[100%] shadow-[0_-8px_16px_rgba(122,31,43,0.1)]" />
                <span className="text-[10px] font-bold tracking-[0.3em] uppercase text-[#7A1F2B]/70 bg-[#FFFDF8] px-4 z-10">
                  {t('booking.screenThisWay')}
                </span>
              </div>
            </div>

            {/* Seat Map Grid - Dynamic rows bound to configured ticket_types */}
            <div className="space-y-2.5 max-w-xl mx-auto overflow-x-auto pb-4 seat-map-container ltr-lock" dir="ltr">
              {seatRows.map(({ row, tier, categoryId, seats }) => {
                const catAvail = availability.categories.find((c) => c.id === categoryId);
                const isCategorySoldOut = Boolean(catAvail?.permanentlySoldOut);
                return (
                  <div key={row} className="flex items-center justify-center gap-2">
                    <span className="w-5 text-right font-mono text-xs font-bold text-neutral-400">{row}</span>
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: seats }).map((_, idx) => {
                        const seatNum = idx + 1;
                        const seatId = `${row}${seatNum}`;
                        const isSelected = selectedSeats.includes(seatId);
                        const isSold = soldSeats.has(seatId) || isCategorySoldOut;
                        const isHeld = !isSold && heldSeats.has(seatId);

                        let btnStyle = 'bg-white border-[#EDE3D5] text-[#292725] hover:border-[#7A1F2B] hover:shadow-xs';
                        if (isSelected) {
                          btnStyle = 'bg-[#7A1F2B] border-[#7A1F2B] text-white shadow-md font-bold scale-105';
                        } else if (isSold) {
                          btnStyle = 'bg-neutral-200/80 border-neutral-300 text-neutral-400 cursor-not-allowed line-through';
                        } else if (isHeld) {
                          btnStyle = 'bg-amber-100/70 border-amber-300 text-amber-700 cursor-not-allowed';
                        }

                        return (
                          <button
                            key={seatId}
                            onClick={() => handleToggleSeat(seatId)}
                            disabled={isSold || isHeld || !availability.isBookable}
                            title={`${seatId} (${tier} - AED ${calculateSeatPrice(seatId)}${isCategorySoldOut ? ' - SOLD OUT' : ''})`}
                            className={`w-7 h-7 sm:w-8 sm:h-8 rounded-lg border text-[11px] font-medium flex items-center justify-center transition-all duration-150 ${btnStyle}`}
                          >
                            {isSelected ? <Check size={12} strokeWidth={3} /> : seatNum}
                          </button>
                        );
                      })}
                    </div>
                    <span className="w-5 text-left font-mono text-xs font-bold text-neutral-400">{row}</span>
                  </div>
                );
              })}
            </div>

            {/* Legend */}
            <div className="flex flex-wrap items-center justify-center gap-6 pt-6 border-t border-[#EDE3D5]/60 text-xs">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-white border border-[#EDE3D5]" />
                <span className="text-neutral-600">{isRtl ? 'متاح' : 'Available'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-[#7A1F2B] border border-[#7A1F2B]" />
                <span className="text-neutral-600">{isRtl ? 'محدد' : 'Selected'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-amber-100 border border-amber-300" />
                <span className="text-neutral-600">{isRtl ? 'محجوز مؤقتاً (10 دقائق)' : 'Held (10m Lock)'}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded bg-neutral-200 border border-neutral-300" />
                <span className="text-neutral-600">{isRtl ? 'مباع' : 'Sold'}</span>
              </div>
            </div>

            {/* Sticky Bottom Booking Bar */}
            <div className="mt-6 p-4 rounded-2xl bg-white border border-[#EDE3D5] flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-neutral-400 font-bold block">
                  {t('booking.selectedSeats')}
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-playfair text-lg font-bold text-[#7A1F2B] no-mirror" dir="ltr">
                    {selectedSeats.length > 0 ? selectedSeats.join(', ') : (isRtl ? 'لم يتم تحديد مقاعد' : 'None selected')}
                  </span>
                  {selectedSeats.length > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#FAF6EE] text-[#7A1F2B] font-semibold border border-[#EDE3D5]">
                      {selectedSeats.length} {isRtl ? 'تذاكر' : (selectedSeats.length === 1 ? 'Seat' : 'Seats')}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-6 w-full sm:w-auto justify-between sm:justify-end">
                <div className={isRtl ? 'text-left' : 'text-right'}>
                  <span className="text-[11px] uppercase tracking-wider text-neutral-400 font-bold block">
                    {isConverted ? t('booking.indicativeTotal') : t('booking.total')}
                  </span>
                  <div className="flex items-baseline gap-1.5">
                    <span className="font-playfair text-xl font-bold text-[#292725]">
                      {formatPrice(totalAmount)}
                    </span>
                    {isConverted && (
                      <span className="text-[11px] text-neutral-400 font-mono">
                        (AED {totalAmount})
                      </span>
                    )}
                  </div>
                </div>

                <button
                  onClick={handleConfirmSeatsAndHold}
                  disabled={selectedSeats.length === 0 || loadingSeats}
                  className="px-6 py-3.5 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-2 text-sm uppercase tracking-wider"
                >
                  {loadingSeats 
                    ? (isRtl ? 'جاري الحجز...' : 'Reserving...') 
                    : (isRtl ? '← تأكيد المقاعد' : 'Confirm Seats →')}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: CUSTOMER IDENTIFICATION */}
        {step === 'IDENTIFICATION' && (
          <div className="p-6 max-w-xl mx-auto">
            <div className="text-center mb-6">
              <h2 className="font-playfair text-2xl font-bold text-[#292725]">
                {isRtl ? 'كيف ترغب في المتابعة؟' : 'How would you like to continue?'}
              </h2>
              <p className="text-xs text-neutral-500 mt-1">
                {isRtl 
                  ? `مقاعدك (${selectedSeats.join(', ')}) محجوزة بأمان لمدة 10 دقائق.`
                  : `Your seats (${selectedSeats.join(', ')}) are securely locked for the next 10 minutes.`}
              </p>
            </div>

            {/* Method Tabs */}
            <div className="grid grid-cols-3 gap-2 p-1 bg-[#FAF6EE] rounded-2xl mb-6 border border-[#EDE3D5]">
              <button
                onClick={() => setIdMethod('quick')}
                className={`py-2 text-xs font-bold rounded-xl transition-all ${
                  idMethod === 'quick' ? 'bg-[#7A1F2B] text-white shadow-sm' : 'text-neutral-600 hover:text-black'
                }`}
              >
                {isRtl ? 'طلب سريع' : 'Quick Order'}
              </button>
              <button
                onClick={() => setIdMethod('google')}
                className={`py-2 text-xs font-bold rounded-xl transition-all ${
                  idMethod === 'google' ? 'bg-[#7A1F2B] text-white shadow-sm' : 'text-neutral-600 hover:text-black'
                }`}
              >
                {isRtl ? 'Google' : 'Google Auth'}
              </button>
              <button
                onClick={() => setIdMethod('login')}
                className={`py-2 text-xs font-bold rounded-xl transition-all ${
                  idMethod === 'login' ? 'bg-[#7A1F2B] text-white shadow-sm' : 'text-neutral-600 hover:text-black'
                }`}
              >
                {t('nav.signIn')}
              </button>
            </div>

            {authError && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs">
                {authError}
              </div>
            )}

            {/* QUICK ORDER FORM */}
            {idMethod === 'quick' && (
              <form onSubmit={handleQuickOrderSubmit} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-neutral-700 block mb-1">
                    {t('booking.email')} *
                  </label>
                  <div className="relative">
                    <Mail size={16} className={`absolute ${isRtl ? 'right-3.5' : 'left-3.5'} top-1/2 -translate-y-1/2 text-neutral-400`} />
                    <input
                      type="email"
                      required
                      placeholder="alex.smith@example.com"
                      value={customerInfo.email}
                      onChange={(e) => setCustomerInfo({ ...customerInfo, email: e.target.value })}
                      className={`w-full ${isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'} py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white`}
                    />
                  </div>
                  <span className="text-[11px] text-neutral-400 mt-1 block">
                    {isRtl ? 'سيتم تسليم التذاكر وإيصال الحجز إلى هذا البريد.' : 'Tickets and receipt will be delivered to this email.'}
                  </span>
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-700 block mb-1">
                    {t('booking.fullName')} *
                  </label>
                  <div className="relative">
                    <User size={16} className={`absolute ${isRtl ? 'right-3.5' : 'left-3.5'} top-1/2 -translate-y-1/2 text-neutral-400`} />
                    <input
                      type="text"
                      required
                      placeholder="Alex Smith"
                      value={customerInfo.name}
                      onChange={(e) => setCustomerInfo({ ...customerInfo, name: e.target.value })}
                      className={`w-full ${isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'} py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white`}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-bold text-neutral-700 block mb-1">
                    {t('booking.phone')} *
                  </label>
                  <div className="relative">
                    <Phone size={16} className={`absolute ${isRtl ? 'right-3.5' : 'left-3.5'} top-1/2 -translate-y-1/2 text-neutral-400`} />
                    <input
                      type="tel"
                      required
                      placeholder="+971 50 123 4567"
                      value={customerInfo.phone}
                      onChange={(e) => setCustomerInfo({ ...customerInfo, phone: e.target.value })}
                      dir="ltr"
                      className={`w-full ${isRtl ? 'pr-10 pl-4 text-right' : 'pl-10 pr-4'} py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white font-mono`}
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  className="w-full py-3.5 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] transition-all text-sm uppercase tracking-wider"
                >
                  {isRtl ? 'المتابعة إلى ملخص الطلب ←' : 'Continue to Order Summary →'}
                </button>
              </form>
            )}

            {/* GOOGLE AUTH */}
            {idMethod === 'google' && (
              <div className="text-center py-4 space-y-4">
                {user ? (
                  <form onSubmit={handleCompleteProfileSubmit} className="text-left space-y-4">
                    <div className="bg-[#FAF7F2] p-4 rounded-xl border border-[#EDE3D5]">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#7A1F2B] block mb-1">
                        {isRtl ? 'أكمل ملفك الشخصي' : 'Complete Your Profile'}
                      </span>
                      <p className="text-xs text-neutral-600 leading-relaxed">
                        {isRtl 
                          ? <>مسجل الدخول باسم <strong className="ltr-lock" dir="ltr">{user.email}</strong>. يرجى تأكيد بياناتك بالأسفل لإتمام الحجز.</>
                          : <>Signed in as <strong>{user.email}</strong>. Please confirm your details below to finalize your booking.</>}
                      </p>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-neutral-700 block mb-1">
                        {t('auth.firstName')} *
                      </label>
                      <input
                        type="text"
                        required
                        value={customerInfo.name}
                        onChange={(e) => setCustomerInfo({ ...customerInfo, name: e.target.value })}
                        className="w-full px-4 py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white"
                      />
                    </div>

                    <div>
                      <label className="text-xs font-bold text-neutral-700 block mb-1">
                        {t('booking.phone')} *
                      </label>
                      <input
                        type="tel"
                        required
                        placeholder="+971 50 123 4567"
                        value={customerInfo.phone}
                        onChange={(e) => setCustomerInfo({ ...customerInfo, phone: e.target.value })}
                        dir="ltr"
                        className="w-full px-4 py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white font-mono"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={authLoading}
                      className="w-full py-3.5 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] transition-all text-sm uppercase tracking-wider"
                    >
                      {authLoading ? t('common.loading') : (isRtl ? 'حفظ البيانات والمتابعة ←' : 'Complete Profile & Continue →')}
                    </button>
                  </form>
                ) : (
                  <>
                    <p className="text-sm text-neutral-600">
                      {isRtl 
                        ? 'سجل دخولك فورياً باستخدام حساب Google. سيبقى حجز مقاعدك مؤمناً لمدة 10 دقائق.' 
                        : 'Sign in instantly with your Google account. Your seat hold of 10 minutes remains active.'}
                    </p>
                    <button
                      onClick={handleGoogleAuth}
                      disabled={authLoading}
                      className="w-full py-3 bg-white border border-[#EDE3D5] hover:border-[#7A1F2B] rounded-xl font-bold text-sm text-[#292725] shadow-xs flex items-center justify-center gap-3 transition-all"
                    >
                      <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                      </svg>
                      {authLoading ? t('common.loading') : t('auth.googleSignIn')}
                    </button>
                  </>
                )}
              </div>
            )}

            {/* EMAIL LOGIN */}
            {idMethod === 'login' && (
              <form onSubmit={handleEmailAuth} className="space-y-4">
                <div>
                  <label className="text-xs font-bold text-neutral-700 block mb-1">
                    {t('auth.emailLabel')}
                  </label>
                  <input
                    type="email"
                    required
                    value={loginForm.email}
                    onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-[#EDE3D5] text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="text-xs font-bold text-neutral-700 block mb-1">
                    {t('auth.passwordLabel')}
                  </label>
                  <input
                    type="password"
                    required
                    value={loginForm.password}
                    onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                    className="w-full px-4 py-2.5 rounded-xl border border-[#EDE3D5] text-sm bg-white"
                  />
                </div>

                <div className="flex justify-between items-center text-xs">
                  <button
                    type="button"
                    onClick={() => setLoginForm({ ...loginForm, isSignUp: !loginForm.isSignUp })}
                    className="text-[#7A1F2B] font-semibold underline"
                  >
                    {loginForm.isSignUp 
                      ? (isRtl ? 'لديك حساب بالفعل؟ تسجيل الدخول' : 'Already have an account? Sign In') 
                      : (isRtl ? 'جديد في تيكت محل؟ إنشاء حساب' : 'New to Ticket Mahal? Create Account')}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-3 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] transition-all text-sm uppercase tracking-wider"
                >
                  {authLoading 
                    ? t('auth.signingIn') 
                    : (loginForm.isSignUp ? (isRtl ? 'إنشاء حساب والمتابعة' : 'Sign Up & Continue') : (isRtl ? 'تسجيل الدخول والمتابعة' : 'Sign In & Continue'))}
                </button>
              </form>
            )}
          </div>
        )}

        {/* STEP 3: ORDER SUMMARY */}
        {step === 'ORDER_SUMMARY' && (
          <div className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
              
              {/* Event Poster & Core Info */}
              <div className="md:col-span-5 bg-white p-4 rounded-2xl border border-[#EDE3D5] flex gap-4">
                <img
                  src={movie.image}
                  alt={movie.title}
                  className="w-24 h-32 rounded-xl object-cover shrink-0 shadow-md border border-[#EDE3D5] no-mirror"
                />
                <div className="flex flex-col justify-between">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[#7A1F2B]">
                      {movie.category}
                    </span>
                    <h4 className="font-playfair text-lg font-bold text-[#292725] line-clamp-2">
                      {movie.title}
                    </h4>
                    <p className="text-xs text-neutral-500 mt-1">
                      {movie.venue}
                    </p>
                  </div>
                  <div className="text-xs font-semibold text-[#7A1F2B]">
                    {formatGstDate(movie.event_date || movie.releaseDate)} • {formatGstTime(selectedShowtime)} GST
                  </div>
                </div>
              </div>

              {/* Order Details & Pricing Table */}
              <div className="md:col-span-7 bg-white p-5 rounded-2xl border border-[#EDE3D5] space-y-4">
                <h5 className="font-playfair text-base font-bold text-[#292725] border-b border-[#EDE3D5] pb-2">
                  {isRtl ? 'تفاصيل الحجز وملخص الأسعار' : 'Reservation Breakdown'}
                </h5>

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('booking.selectedSeats')}:</span>
                    <span className="font-bold text-[#7A1F2B] no-mirror" dir="ltr">
                      {selectedSeats.join(', ')} ({selectedSeats.length} {isRtl ? 'تذاكر' : 'Admissions'})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('booking.fullName')}:</span>
                    <span className="font-semibold text-[#292725]">{customerInfo.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('booking.email')}:</span>
                    <span className="font-semibold text-[#292725] ltr-lock" dir="ltr">{customerInfo.email}</span>
                  </div>
                </div>

                {/* Promo Code Input Section */}
                <div className="border-t border-[#EDE3D5] pt-3">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder={isRtl ? 'أدخل رمز الخصم (مثال: WELCOME10)' : 'Enter promo code (e.g. WELCOME10)'}
                      value={promoCodeInput}
                      onChange={(e) => setPromoCodeInput(e.target.value.toUpperCase())}
                      disabled={Boolean(appliedPromo) || validatingPromo}
                      className="flex-1 px-3 py-2 text-xs uppercase font-mono tracking-wider border border-[#EDE3D5] rounded-xl bg-white focus:outline-none focus:border-[#7A1F2B]"
                    />
                    {appliedPromo ? (
                      <button
                        type="button"
                        onClick={handleRemovePromo}
                        className="px-3 py-2 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-xl transition-colors"
                      >
                        {isRtl ? 'إزالة' : 'Remove'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        disabled={validatingPromo || !promoCodeInput.trim()}
                        className="px-4 py-2 text-xs font-bold text-white bg-[#7A1F2B] hover:bg-[#601822] disabled:opacity-50 rounded-xl transition-colors"
                      >
                        {validatingPromo ? t('common.loading') : t('booking.apply')}
                      </button>
                    )}
                  </div>
                  {appliedPromo && (
                    <p className="text-[11px] text-emerald-600 font-semibold mt-1">
                      ✓ {isRtl ? 'تم تطبيق رمز الخصم بنجاح' : 'Promo code applied successfully:'} <strong>{appliedPromo}</strong>
                    </p>
                  )}
                  {promoError && (
                    <p className="text-[11px] text-red-600 font-medium mt-1">
                      {promoError}
                    </p>
                  )}
                </div>

                <div className="border-t border-[#EDE3D5] pt-3 space-y-2 text-xs">
                  <div className="flex justify-between text-neutral-600">
                    <span>{t('booking.ticketSubtotal')}:</span>
                    <span className="font-mono">
                      {formatPrice(subtotal)}
                      {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">(AED {subtotal})</span>}
                    </span>
                  </div>
                  {promoDiscount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-semibold">
                      <span>{t('booking.discount')} ({appliedPromo}):</span>
                      <span className="font-mono">
                        -{formatPrice(promoDiscount)}
                        {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">(-AED {promoDiscount.toFixed(2)})</span>}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-neutral-600">
                    <span>
                      {orderTotals.vatInclusive ? `${t('booking.vat')} (Included):` : `${t('booking.vat')}:`}
                    </span>
                    <span className="font-mono">
                      {formatPrice(vat)}
                      {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">(AED {vat})</span>}
                    </span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>{t('booking.bookingFee')}:</span>
                    {serviceFee > 0 ? (
                      <span className="font-mono font-semibold text-neutral-800">
                        {formatPrice(serviceFee)}
                      </span>
                    ) : (
                      <span className="text-emerald-700 font-bold">{t('booking.freeFee')}</span>
                    )}
                  </div>
                  <div className="flex justify-between text-base font-bold text-[#292725] pt-2 border-t border-[#EDE3D5]">
                    <span>{isConverted ? t('booking.indicativeTotal') : t('booking.total')}:</span>
                    <div className="text-right">
                      <span className="text-[#7A1F2B] font-mono text-lg block">
                        {formatPrice(totalAmount)}
                      </span>
                      {isConverted && (
                        <span className="text-xs font-mono text-neutral-500 font-normal">
                          Authoritative: AED {totalAmount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Authoritative Currency & Controlled Demo Payment Notice */}
                <div className="p-3 bg-[#FAF6EE] rounded-xl border border-[#EDE3D5] text-[11px] text-[#7A1F2B] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck size={14} className="shrink-0" />
                    <span>{isRtl ? 'تنبيه الرسوم والعملة الرسمية:' : 'Authoritative Currency & Billing Notice:'}</span>
                  </div>
                  <p className="text-neutral-700 leading-relaxed text-[11px]">
                    {t('booking.actualChargeNotice')}
                  </p>
                  <p className="text-[10px] text-neutral-500 pt-0.5">
                    {isRtl 
                      ? 'بوابة الدفع في وضع العرض التجريبي المعتمد (N-Genius مؤجلة حالياً). النقر أدناه يؤكد حجزك فورياً دون خصم من بطاقتك.' 
                      : 'Controlled Demo Payment Active: Network International N-Genius gateway is temporarily on hold. Clicking the button below confirms this booking immediately without charging your card.'}
                  </p>
                </div>

                <button
                  onClick={handleCompleteDemoBooking}
                  disabled={isProcessingBooking}
                  className="w-full py-4 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] disabled:opacity-50 transition-all text-sm uppercase tracking-wider flex items-center justify-center gap-2"
                >
                  <ShieldCheck size={18} />
                  {isProcessingBooking 
                    ? t('booking.confirming') 
                    : `${t('booking.completeBooking')} (Pay AED ${totalAmount})`}
                </button>

                <p className="text-[11px] text-neutral-500 text-center leading-relaxed">
                  {isRtl ? (
                    <>
                      بالتأكيد، أنت توافق على{' '}
                      <Link to="/terms" target="_blank" className="text-[#7A1F2B] underline hover:text-[#52141c]">شروط الخدمة</Link>،{' '}
                      <Link to="/privacy" target="_blank" className="text-[#7A1F2B] underline hover:text-[#52141c]">سياسة الخصوصية</Link>، و{' '}
                      <Link to="/refund-policy" target="_blank" className="text-[#7A1F2B] underline hover:text-[#52141c]">سياسة الاسترجاع</Link>.
                    </>
                  ) : (
                    <>
                      By confirming, you agree to Ticket Mahal's{' '}
                      <Link to="/terms" target="_blank" className="text-[#7A1F2B] underline hover:text-[#52141c]">Terms & Conditions</Link>,{' '}
                      <Link to="/privacy" target="_blank" className="text-[#7A1F2B] underline hover:text-[#52141c]">Privacy Policy</Link>, and{' '}
                      <Link to="/refund-policy" target="_blank" className="text-[#7A1F2B] underline hover:text-[#52141c]">Refund Policy</Link>.
                    </>
                  )}
                </p>
              </div>

            </div>
          </div>
        )}

        {/* STEP 4: BOOKING CONFIRMED */}
        {step === 'CONFIRMED' && confirmedBookingData && (
          <div className="p-8 text-center space-y-6 max-w-xl mx-auto">
            <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center shadow-inner">
              <CheckCircle2 size={36} />
            </div>

            <div>
              <span className="text-xs font-bold uppercase tracking-widest text-[#7A1F2B]">
                {t('booking.bookingConfirmed')}
              </span>
              <h2 className="font-playfair text-3xl font-bold text-[#292725] mt-1">
                {t('booking.youAreGoing')}
              </h2>
              <p className="text-xs text-neutral-500 mt-1">
                {t('booking.confirmationSent')}
              </p>
            </div>

            <div className="bg-white p-5 rounded-2xl border border-[#EDE3D5] text-left text-xs space-y-2.5 shadow-sm">
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.bookingReference')}:</span>
                <span className="font-mono font-bold text-[#7A1F2B] ltr-lock" dir="ltr">{confirmedBookingData.booking?.booking_number}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.event')}:</span>
                <span className="font-bold text-[#292725]">{movie.title}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.venue')}:</span>
                <span>{movie.venue}, {movie.city}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.showtime')}:</span>
                <span className="font-semibold">{formatGstDate(movie.event_date || movie.releaseDate)} • {formatGstTime(selectedShowtime)} GST</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.seats')}:</span>
                <span className="font-bold text-[#7A1F2B] ltr-lock" dir="ltr">{selectedSeats.join(', ')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.totalPaid')}:</span>
                <span className="font-bold text-emerald-700 font-mono">AED {confirmedBookingData.booking?.total_amount}</span>
              </div>
            </div>

            {/* CTAs */}
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                onClick={() => {
                  onClose();
                  navigate('/my-tickets');
                }}
                className="flex-1 py-3.5 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-md hover:bg-[#601822] transition-all text-xs uppercase tracking-wider"
              >
                {t('booking.viewMyTickets')}
              </button>

              <button
                onClick={async () => {
                  if (confirmedBookingData.tickets?.[0]) {
                    setDownloadingPdf(true);
                    await downloadTicketPdf({
                      ticket: confirmedBookingData.tickets[0],
                      booking: confirmedBookingData.booking,
                      user: { email: customerInfo.email, user_metadata: { first_name: customerInfo.name } }
                    });
                    setDownloadingPdf(false);
                  }
                }}
                disabled={downloadingPdf}
                className="flex-1 py-3.5 bg-white border border-[#EDE3D5] hover:border-[#7A1F2B] text-[#292725] font-bold rounded-xl transition-all text-xs uppercase tracking-wider flex items-center justify-center gap-2"
              >
                <Download size={14} />
                {downloadingPdf ? t('booking.generatingPdf') : t('booking.downloadPdf')}
              </button>
            </div>

            <p className="text-[11px] text-neutral-500 pt-1">
              {isRtl ? (
                <>
                  هل تحتاج إلى مساعدة؟ تحدث مع فريق الكونسيرج عبر{' '}
                  <a href={CONTACT_CONFIG.phoneTel} className="text-[#7A1F2B] font-semibold underline ltr-lock" dir="ltr">{CONTACT_CONFIG.phoneCleanDisplay}</a> أو{' '}
                  <a href={CONTACT_CONFIG.whatsAppUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-700 font-semibold underline">واتساب</a>.
                </>
              ) : (
                <>
                  Need assistance? Speak with our Concierge at{' '}
                  <a href={CONTACT_CONFIG.phoneTel} className="text-[#7A1F2B] font-semibold underline">{CONTACT_CONFIG.phoneCleanDisplay}</a> or{' '}
                  <a href={CONTACT_CONFIG.whatsAppUrl} target="_blank" rel="noopener noreferrer" className="text-emerald-700 font-semibold underline">WhatsApp</a>.
                </>
              )}
            </p>

            <button
              onClick={handleClose}
              className="text-xs text-neutral-400 hover:text-black transition-colors underline"
            >
              {t('booking.continueExploring')}
            </button>
          </div>
        )}

      </motion.div>
    </div>
  );
}
