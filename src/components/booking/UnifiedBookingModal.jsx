import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  X, Check, Clock, AlertTriangle, ShieldCheck,
  User, Mail, ArrowLeft, Calendar, MapPin,
  Download, CheckCircle2, Edit3, Trash2, Plus, Minus, Send, Loader2, ExternalLink, FileText, Info
} from 'lucide-react';
import { useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../../context/CurrencyContext';
import { useCart } from '../../context/CartContext';
import { supabase } from '../../lib/supabase';
import { getSeatStatus } from '../../services/seatHoldService';
import {
  readStoredCartRef,
  saveAuthReturnPath,
  notifyCheckoutStartedApi,
  getAccessToken
} from '../../services/cartService';
import { createDemoBooking } from '../../services/ngeniusService';
import { saveLocalTickets } from '../../services/ticketsService';
import { saveLocalBookings, customerResendTickets } from '../../services/bookingsService';
import { downloadTicketPdf } from '../../utils/ticketPdfGenerator';
import { CONTACT_CONFIG } from '../../config/contactConfig';
import { buildSeatRowsForEvent, calculateOrderTotals, formatAed, toFils } from '../../utils/pricingUtils';
import { evaluateEventAvailability } from '../../utils/availabilityUtils';
import { formatGstDate, formatGstTime } from '../../utils/dateUtils';
import PhoneNumberInput from '../common/PhoneNumberInput';
import PasswordField from '../auth/PasswordField';
import PasswordStrengthMeter from '../auth/PasswordStrengthMeter';
import AuthModal from '../auth/AuthModal';
import { validateAndNormalizeMobileNumber, normalizePhoneForDisplay } from '../../utils/phoneUtils';
import { normalizeEmailAddress, isValidEmailAddress } from '../../utils/emailUtils';
import { MIN_PASSWORD_LENGTH, MAX_PASSWORD_LENGTH, validateStrongPassword } from '../../utils/passwordPolicy';
import {
  TERMS_CHECKBOX_TEXT,
  TERMS_REQUIRED_ERROR,
  DEMO_PAYMENT_NOTICE,
  buildEventPolicySummary,
} from '../../utils/policyConfig';

export default function UnifiedBookingModal({
  isOpen,
  onClose,
  movie,
  selectedShowtime = '07:30 PM',
  user = null,
  initialMode = null, // 'select' | 'checkout' | null
  initialQuantity = 1
}) {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice, isConverted } = useCurrency();
  const {
    cart,
    remainingSeconds: cartRemainingSeconds,
    expiredNotice,
    cartConflict,
    isMutating: cartMutating,
    upsertSelection,
    removeSeat,
    updateGaQuantity,
    clearCart,
    applyPromo: applyCartPromo,
    removePromo: removeCartPromo,
    updateCustomerInfo,
    resolveConflict,
    markCheckoutComplete,
    clearExpiredNotice
  } = useCart();

  // Steps: 'SEAT_SELECTION' | 'IDENTIFICATION' | 'ORDER_SUMMARY' | 'CONFIRMED'
  const [step, setStep] = useState('SEAT_SELECTION');

  // Seats & GA State
  const [selectedSeats, setSelectedSeats] = useState([]);
  const [gaQuantities, setGaQuantities] = useState({});
  const [soldSeats, setSoldSeats] = useState(new Set());
  const [heldSeats, setHeldSeats] = useState(new Set());
  const [seatConflictError, setSeatConflictError] = useState(null);
  const [loadingSeats, setLoadingSeats] = useState(false);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  // Customer Identification State
  const [idMethod, setIdMethod] = useState('quick'); // 'quick' | 'signin' | 'register'
  const [customerInfo, setCustomerInfo] = useState({
    firstName: '',
    lastName: '',
    name: '',
    email: '',
    confirmEmail: '',
    phone: ''
  });
  const [loginForm, setLoginForm] = useState({
    firstName: '',
    lastName: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
    agreeAccountTerms: false
  });
  const [authError, setAuthError] = useState(null);
  const [authDuplicatePrompt, setAuthDuplicatePrompt] = useState(false);
  const [authInfoNotice, setAuthInfoNotice] = useState(null);
  const [authLoading, setAuthLoading] = useState(false);

  // Terms Acceptance & Policy Viewer State (QA #42 & #43)
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [termsError, setTermsError] = useState(null);
  const [policySheet, setPolicySheet] = useState(null); // 'refund' | 'terms' | null
  const [postPurchaseAuthModalOpen, setPostPurchaseAuthModalOpen] = useState(false);
  const termsCheckboxRef = useRef(null);

  // Booking Execution State
  const [isProcessingBooking, setIsProcessingBooking] = useState(false);
  const [confirmedBookingData, setConfirmedBookingData] = useState(null);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [resendingEmail, setResendingEmail] = useState(false);
  const [resendNotice, setResendNotice] = useState(null);
  const checkoutIdemKeyRef = useRef(null);

  // Promo Code State
  const [promoCodeInput, setPromoCodeInput] = useState('');
  const [promoError, setPromoError] = useState(null);
  const [validatingPromo, setValidatingPromo] = useState(false);

  const sessionId = `${movie?.event_date || movie?.releaseDate || 'upcoming'}_${selectedShowtime.replace(/\s+/g, '')}`;
  const isGeneralAdmission = movie?.seating_mode === 'general_admission';

  const isActiveCartForThisEvent = Boolean(
    cart &&
    cart.status === 'active' &&
    cartRemainingSeconds > 0 &&
    (cart.event?.id === movie?.id || cart.event?.slug === movie?.slug) &&
    (!cart.event?.showtime || cart.event.showtime === selectedShowtime)
  );

  const holdReference = isActiveCartForThisEvent ? cart.holdReference : null;
  const heldUntil = isActiveCartForThisEvent ? cart.expiresAt : null;
  const secondsRemaining = isActiveCartForThisEvent ? cartRemainingSeconds : 0;

  // Prepopulate customer info from signed-in user or persisted Quick Order info (never fabricate fake phone numbers)
  useEffect(() => {
    if (user) {
      const metaFirst = String(user.user_metadata?.first_name || '').trim();
      const metaLast = String(user.user_metadata?.last_name || '').trim();
      const metaFull = String(user.user_metadata?.full_name || '').trim();
      const derivedFirst = metaFirst || (metaFull ? metaFull.split(/\s+/)[0] : '') || '';
      const derivedLast = metaLast || (metaFull ? metaFull.split(/\s+/).slice(1).join(' ') : '') || '';
      const cleanUserPhone = normalizePhoneForDisplay(user.user_metadata?.phone || '');
      const userPhone = cleanUserPhone === '—' ? '' : cleanUserPhone;
      const cleanEmail = normalizeEmailAddress(user.email || '');

      setCustomerInfo((prev) => {
        const nextFirst = prev.firstName || derivedFirst;
        const nextLast = prev.lastName || derivedLast;
        const nextName = prev.name || `${nextFirst} ${nextLast}`.trim() || cleanEmail.split('@')[0] || '';
        const nextPhone = prev.phone || userPhone || '';
        return {
          firstName: nextFirst,
          lastName: nextLast,
          name: nextName,
          email: cleanEmail || prev.email || '',
          confirmEmail: cleanEmail || prev.confirmEmail || '',
          phone: nextPhone
        };
      });
    } else if (cart?.customerInfo && (cart.customerInfo.email || cart.customerInfo.name)) {
      const fullName = String(cart.customerInfo.name || '').trim();
      const nameParts = fullName.split(/\s+/).filter(Boolean);
      const cleanCartPhone = normalizePhoneForDisplay(cart.customerInfo.phone || '');
      const cartPhone = cleanCartPhone === '—' ? '' : cleanCartPhone;
      const cleanCartEmail = normalizeEmailAddress(cart.customerInfo.email || '');
      setCustomerInfo((prev) => ({
        firstName: prev.firstName || nameParts[0] || '',
        lastName: prev.lastName || nameParts.slice(1).join(' ') || '',
        name: prev.name || fullName || '',
        email: prev.email || cleanCartEmail || '',
        confirmEmail: prev.confirmEmail || cleanCartEmail || '',
        phone: prev.phone || cartPhone || ''
      }));
    }
  }, [user, cart?.customerInfo]);

  // Restore active cart & load live seats status on open
  useEffect(() => {
    if (!isOpen || !movie) return;

    setSeatConflictError(null);
    setConfirmedBookingData(null);
    setConfirmClearOpen(false);
    setTermsAccepted(false);
    setTermsError(null);
    setPolicySheet(null);
    setAuthError(null);
    setAuthDuplicatePrompt(false);
    setAuthInfoNotice(null);

    if (isActiveCartForThisEvent) {
      setSelectedSeats(cart.seats || []);
      const restoredGa = {};
      (cart.items || []).forEach((it) => {
        if (it.ticketTypeId) restoredGa[it.ticketTypeId] = it.quantity;
      });
      setGaQuantities(restoredGa);

      const userPhoneCheck = user
        ? validateAndNormalizeMobileNumber(user.user_metadata?.phone || '', { required: false })
        : { valid: false };
      const cartPhoneCheck = validateAndNormalizeMobileNumber(cart.customerInfo?.phone || '', { required: false });
      const hasValidUserPhone = Boolean(user && userPhoneCheck.valid && userPhoneCheck.e164 && (user.user_metadata?.first_name || user.user_metadata?.full_name));
      const hasValidGuestContact = Boolean(
        cart.customerInfo?.email &&
        isValidEmailAddress(cart.customerInfo.email) &&
        cart.customerInfo?.name &&
        cartPhoneCheck.valid &&
        cartPhoneCheck.e164
      );

      if (initialMode === 'select') {
        setStep('SEAT_SELECTION');
      } else if (
        (initialMode === 'checkout' && (hasValidUserPhone || hasValidGuestContact)) ||
        hasValidUserPhone ||
        hasValidGuestContact
      ) {
        setStep('ORDER_SUMMARY');
        notifyCheckoutStartedApi().catch(() => {});
      } else {
        setStep('IDENTIFICATION');
      }
    } else {
      setStep('SEAT_SELECTION');
      setSelectedSeats([]);
      if (isGeneralAdmission) {
        const firstCat = movie.ticket_types?.[0];
        if (firstCat?.id) {
          setGaQuantities({ [firstCat.id]: Math.max(1, Number(initialQuantity) || 1) });
        }
      } else {
        setGaQuantities({});
      }
    }

    const loadSeats = async () => {
      setLoadingSeats(true);
      const res = await getSeatStatus({
        eventId: movie.id || movie.slug,
        sessionId,
        showtime: selectedShowtime,
        date: movie.event_date || movie.releaseDate,
        holdReference: isActiveCartForThisEvent ? cart.holdReference : undefined
      });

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
      } catch (_) {}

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, movie?.id, selectedShowtime, initialMode]);

  // Reset per-attempt idempotency key when seats or cart contents change
  useEffect(() => {
    checkoutIdemKeyRef.current = null;
  }, [cart?.id, cart?.seats?.join(','), cart?.totalQuantity]);

  // React immediately when CartContext detects server-side reservation expiry while modal is open
  useEffect(() => {
    if (!isOpen) return;
    if (expiredNotice && step !== 'CONFIRMED' && step !== 'SEAT_SELECTION') {
      setSelectedSeats([]);
      setSeatConflictError('Your Seat Reservation Has Expired. Your selected seats have been released. Please select your tickets again to continue.');
      setStep('SEAT_SELECTION');
    }
  }, [isOpen, expiredNotice, step]);

  if (!isOpen || !movie) return null;

  // Authoritative dynamic ticket category & row pricing calculation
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

  // Authoritative Order Summary totals (uses persisted server cart totals in Step 3 when synced)
  const localSelectedItems = isGeneralAdmission
    ? availability.categories
        .filter((c) => Number(gaQuantities[c.id]) > 0)
        .map((c) => ({ price: Number(c.price), quantity: Number(gaQuantities[c.id]) }))
    : selectedSeats.map((s) => ({ price: calculateSeatPrice(s), quantity: 1 }));

  const localOrderTotals = calculateOrderTotals({
    items: localSelectedItems,
    discountFils: isActiveCartForThisEvent ? toFils(cart.pricing?.discountAed || 0) : 0,
    vatInclusive: Boolean(movie.vat_inclusive),
    vatRate: Number(movie.vat_rate ?? 0.05),
    serviceFeeFils: toFils(movie.service_fee ?? 0),
    serviceFeeType: movie.service_fee_type || 'fixed_per_booking',
    serviceFeeVatInclusive: Boolean(movie.service_fee_vat_inclusive),
  });

  const appliedPromo = isActiveCartForThisEvent ? cart.appliedPromo : null;
  const promoDiscount = isActiveCartForThisEvent ? (cart.pricing?.discountAed || 0) : 0;
  const subtotal = (step === 'ORDER_SUMMARY' && isActiveCartForThisEvent) ? cart.pricing.subtotalAed : localOrderTotals.subtotalAed;
  const vat = (step === 'ORDER_SUMMARY' && isActiveCartForThisEvent) ? cart.pricing.vatAed : localOrderTotals.vatAed;
  const serviceFee = (step === 'ORDER_SUMMARY' && isActiveCartForThisEvent) ? cart.pricing.feeAed : localOrderTotals.feeAed;
  const totalAmount = (step === 'ORDER_SUMMARY' && isActiveCartForThisEvent) ? cart.pricing.totalAed : localOrderTotals.totalAed;
  const taxableAmount = (step === 'ORDER_SUMMARY' && isActiveCartForThisEvent)
    ? (cart.pricing?.taxableAed ?? (cart.pricing?.vatInclusive ? Math.max(0, totalAmount - vat) : Math.max(0, subtotal - promoDiscount + serviceFee)))
    : localOrderTotals.taxableAed;
  const vatInclusive = (step === 'ORDER_SUMMARY' && isActiveCartForThisEvent) ? Boolean(cart.pricing?.vatInclusive) : localOrderTotals.vatInclusive;
  const vatRatePct = Math.round(Number((isActiveCartForThisEvent ? cart.pricing?.vatRate : localOrderTotals.vatRate) ?? 0.05) * 100);
  const totalGaCount = Object.values(gaQuantities).reduce((sum, q) => sum + (Number(q) || 0), 0);

  const handleApplyPromo = async () => {
    if (!promoCodeInput.trim() || !cart?.id) return;
    setValidatingPromo(true);
    setSeatConflictError(null);
    setPromoError(null);
    try {
      const data = await applyCartPromo(promoCodeInput.trim(), customerInfo.email || user?.email || null);
      if (data.success && data.valid) {
        setPromoCodeInput('');
        setPromoError(null);
      } else {
        setPromoError(data.error || 'Invalid promo code');
      }
    } catch (_) {
      setPromoError('Failed to validate promo code. Please try again.');
    } finally {
      setValidatingPromo(false);
    }
  };

  const handleRemovePromo = async () => {
    setPromoError(null);
    setPromoCodeInput('');
    await removeCartPromo();
  };

  // Seat toggle handler
  const handleToggleSeat = (seatId) => {
    if (soldSeats.has(seatId) || heldSeats.has(seatId)) return;
    setSeatConflictError(null);

    setSelectedSeats((prev) => {
      if (prev.includes(seatId)) {
        return prev.filter((s) => s !== seatId);
      }
      const maxPerBooking = availability.maxTicketsPerBooking || 8;
      if (prev.length >= maxPerBooking) {
        setSeatConflictError(`Maximum ${maxPerBooking} seats per reservation transaction.`);
        return prev;
      }
      return [...prev, seatId].sort();
    });
  };

  // Step 1 -> Step 2/3: Confirm selection atomically into persistent Cart (never resets existing active deadline)
  const handleConfirmSeatsAndHold = async () => {
    if (isGeneralAdmission ? totalGaCount === 0 : selectedSeats.length === 0) return;

    setLoadingSeats(true);
    setSeatConflictError(null);
    clearExpiredNotice();

    const gaItemsPayload = isGeneralAdmission
      ? Object.entries(gaQuantities)
          .filter(([, q]) => Number(q) > 0)
          .map(([ticketTypeId, quantity]) => ({ ticketTypeId, quantity: Number(quantity) }))
      : [];

    const res = await upsertSelection({
      cartId: isActiveCartForThisEvent ? cart.id : null,
      eventId: movie.id || movie.slug,
      showtime: selectedShowtime,
      eventDate: movie.event_date || movie.releaseDate,
      seatingMode: isGeneralAdmission ? 'general_admission' : 'assigned',
      seats: isGeneralAdmission ? [] : selectedSeats,
      items: gaItemsPayload,
      customerInfo
    });

    setLoadingSeats(false);

    const activePhoneCheck = validateAndNormalizeMobileNumber(customerInfo.phone, { required: false });
    if (res && res.success && res.cart) {
      if (user && customerInfo.email && activePhoneCheck.valid && activePhoneCheck.e164 && customerInfo.name?.trim()) {
        setStep('ORDER_SUMMARY');
        notifyCheckoutStartedApi().catch(() => {});
      } else {
        setStep('IDENTIFICATION');
      }
    } else {
      setSeatConflictError(res?.error || 'Selected tickets could not be held. Please review availability.');
      const updated = await getSeatStatus({
        eventId: movie.id || movie.slug,
        sessionId,
        showtime: selectedShowtime,
        date: movie.event_date || movie.releaseDate,
        holdReference: isActiveCartForThisEvent ? cart.holdReference : undefined
      });
      if (updated && updated.success) {
        setSoldSeats(new Set(updated.soldSeats || []));
        setHeldSeats(new Set(updated.heldSeats || []));
      }
    }
  };

  // Quick Order submit (genuine guest checkout — persists normalized contact details onto active cart without requiring account/password)
  const handleQuickOrderSubmit = async (e) => {
    e.preventDefault();
    setAuthError(null);
    setAuthDuplicatePrompt(false);

    const firstName = String(customerInfo.firstName || '').trim();
    const lastName = String(customerInfo.lastName || '').trim();
    if (!firstName || !lastName) {
      setAuthError('Please enter both your First Name and Last Name.');
      return;
    }

    const normalizedEmail = normalizeEmailAddress(customerInfo.email);
    const normalizedConfirmEmail = normalizeEmailAddress(customerInfo.confirmEmail);
    if (!isValidEmailAddress(normalizedEmail)) {
      setAuthError('Please enter a valid email address.');
      return;
    }
    if (normalizedEmail !== normalizedConfirmEmail) {
      setAuthError('Email addresses do not match. Please confirm your email address.');
      return;
    }

    const phoneCheck = validateAndNormalizeMobileNumber(customerInfo.phone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.e164) {
      setAuthError(phoneCheck.error || 'Please enter a valid mobile number.');
      return;
    }

    const normalizedInfo = {
      firstName,
      lastName,
      name: `${firstName} ${lastName}`.trim(),
      email: normalizedEmail,
      confirmEmail: normalizedEmail,
      phone: phoneCheck.e164,
      checkoutType: 'guest'
    };
    setCustomerInfo(normalizedInfo);
    await updateCustomerInfo(normalizedInfo);
    setStep('ORDER_SUMMARY');
    notifyCheckoutStartedApi().catch(() => {});
  };

  // Supabase Google Auth (saves checkout return URL so customer comes straight back to their preserved cart!)
  const handleGoogleAuth = async () => {
    setAuthLoading(true);
    setAuthError(null);
    setAuthDuplicatePrompt(false);
    const checkoutReturnPath = `/events/${movie.slug || movie.id}?checkout=1`;
    saveAuthReturnPath(checkoutReturnPath);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/auth/callback`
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
    setAuthError(null);

    const firstName = String(customerInfo.firstName || '').trim();
    const lastName = String(customerInfo.lastName || '').trim();
    if (!firstName || !lastName) {
      setAuthError('Please provide your First Name and Last Name.');
      return;
    }

    const phoneCheck = validateAndNormalizeMobileNumber(customerInfo.phone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.e164) {
      setAuthError(phoneCheck.error || 'Please enter a valid mobile number.');
      return;
    }

    setAuthLoading(true);
    try {
      const fullName = `${firstName} ${lastName}`.trim();
      const normalizedEmail = normalizeEmailAddress(user?.email || customerInfo.email || '');
      if (user) {
        await supabase.auth.updateUser({
          data: {
            first_name: firstName,
            last_name: lastName,
            full_name: fullName,
            phone: phoneCheck.e164
          }
        });
        try {
          await supabase.from('profiles').upsert(
            {
              id: user.id,
              first_name: firstName,
              last_name: lastName,
              phone: phoneCheck.e164,
              email: normalizedEmail,
              updated_at: new Date().toISOString()
            },
            { onConflict: 'id' }
          );
        } catch (_) {}
      }
      const nextInfo = {
        ...customerInfo,
        firstName,
        lastName,
        name: fullName,
        email: normalizedEmail,
        confirmEmail: normalizedEmail,
        phone: phoneCheck.e164,
        checkoutType: 'registered'
      };
      setCustomerInfo(nextInfo);
      await updateCustomerInfo(nextInfo);
      setStep('ORDER_SUMMARY');
      notifyCheckoutStartedApi().catch(() => {});
    } catch (err) {
      setAuthError(err.message || 'Failed to update profile.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Supabase Email Sign In during Checkout (preserves 10-min seat hold & existing user accounts)
  const handleCheckoutSignIn = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthDuplicatePrompt(false);
    setAuthInfoNotice(null);

    const normalizedEmail = normalizeEmailAddress(loginForm.email);
    if (!isValidEmailAddress(normalizedEmail)) {
      setAuthError('Please enter a valid email address.');
      setAuthLoading(false);
      return;
    }

    if (!loginForm.password) {
      setAuthError('Please enter your password.');
      setAuthLoading(false);
      return;
    }

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: normalizedEmail,
        password: loginForm.password
      });
      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (msg.includes('not confirmed')) {
          throw new Error('Please verify your email address before signing in.');
        }
        throw new Error('Incorrect email or password. Please check your details and try again.');
      }

      const meta = data.user.user_metadata || {};
      const userFirst = String(meta.first_name || '').trim() || customerInfo.firstName || data.user.email.split('@')[0];
      const userLast = String(meta.last_name || '').trim() || customerInfo.lastName || '';
      const rawPhone = normalizePhoneForDisplay(meta.phone || '');
      const validPhoneCheck = validateAndNormalizeMobileNumber(rawPhone === '—' ? '' : rawPhone, { required: false });

      const nextInfo = {
        firstName: userFirst,
        lastName: userLast,
        name: `${userFirst} ${userLast}`.trim(),
        email: normalizeEmailAddress(data.user.email),
        confirmEmail: normalizeEmailAddress(data.user.email),
        phone: validPhoneCheck.valid && validPhoneCheck.e164 ? validPhoneCheck.e164 : (customerInfo.phone || ''),
        checkoutType: 'registered'
      };
      setCustomerInfo(nextInfo);
      await updateCustomerInfo(nextInfo);
      if (nextInfo.phone && validateAndNormalizeMobileNumber(nextInfo.phone, { required: false }).valid) {
        setStep('ORDER_SUMMARY');
        notifyCheckoutStartedApi().catch(() => {});
      }
    } catch (err) {
      setAuthError(err.message || 'Incorrect email or password. Please check your details and try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Supabase Create Account during Checkout (QA #40, #56, #57)
  const handleCheckoutCreateAccount = async (e) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(null);
    setAuthDuplicatePrompt(false);
    setAuthInfoNotice(null);

    const firstName = String(loginForm.firstName || '').trim();
    const lastName = String(loginForm.lastName || '').trim();
    if (!firstName || !lastName) {
      setAuthError('Please enter your first and last name.');
      setAuthLoading(false);
      return;
    }

    const normalizedEmail = normalizeEmailAddress(loginForm.email);
    if (!isValidEmailAddress(normalizedEmail)) {
      setAuthError('Please enter a valid email address.');
      setAuthLoading(false);
      return;
    }

    const phoneCheck = validateAndNormalizeMobileNumber(loginForm.phone, { required: true });
    if (!phoneCheck.valid || !phoneCheck.e164) {
      setAuthError(phoneCheck.error || 'Please enter a valid mobile number.');
      setAuthLoading(false);
      return;
    }

    const pwdCheck = validateStrongPassword(loginForm.password, {
      email: normalizedEmail,
      fullName: `${firstName} ${lastName}`,
    });
    if (!pwdCheck.valid) {
      setAuthError(pwdCheck.error);
      setAuthLoading(false);
      return;
    }

    if (loginForm.password !== loginForm.confirmPassword) {
      setAuthError('Passwords do not match. Please ensure both passwords match.');
      setAuthLoading(false);
      return;
    }

    if (!loginForm.agreeAccountTerms) {
      setAuthError('Please agree to the Terms & Conditions and Privacy Policy to create an account.');
      setAuthLoading(false);
      return;
    }

    try {
      const isLocalhost =
        typeof window !== 'undefined' &&
        (window.location.hostname === 'localhost' ||
         window.location.hostname === '127.0.0.1' ||
         window.location.hostname.endsWith('.local'));
      const emailRedirectTo = isLocalhost
        ? `${window.location.origin}/auth/callback`
        : 'https://ticketmahal.com/auth/callback';

      const { data, error } = await supabase.auth.signUp({
        email: normalizedEmail,
        password: loginForm.password,
        options: {
          emailRedirectTo,
          data: {
            first_name: firstName,
            last_name: lastName,
            full_name: `${firstName} ${lastName}`.trim(),
            phone: phoneCheck.e164
          }
        }
      });

      if (error) {
        const msg = (error.message || '').toLowerCase();
        if (msg.includes('already registered') || msg.includes('already exists') || msg.includes('duplicate')) {
          setAuthDuplicatePrompt(true);
          throw new Error('Unable to create a new account with this email. If you already have an account, please sign in or reset your password.');
        }
        throw error;
      }

      if (data?.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        setAuthDuplicatePrompt(true);
        throw new Error('Unable to create a new account with this email. If you already have an account, please sign in or reset your password.');
      }

      const nextInfo = {
        firstName,
        lastName,
        name: `${firstName} ${lastName}`.trim(),
        email: normalizedEmail,
        confirmEmail: normalizedEmail,
        phone: phoneCheck.e164,
        checkoutType: data?.session ? 'registered' : 'guest'
      };
      setCustomerInfo(nextInfo);
      await updateCustomerInfo(nextInfo);

      if (data?.session) {
        setStep('ORDER_SUMMARY');
        notifyCheckoutStartedApi().catch(() => {});
      } else {
        setAuthInfoNotice(
          `Verification link sent to ${normalizedEmail}. You can verify your inbox later or continue to checkout with your reserved seats.`
        );
        setStep('ORDER_SUMMARY');
        notifyCheckoutStartedApi().catch(() => {});
      }
    } catch (err) {
      setAuthError(err.message || 'Unable to create account. Please check your details and try again.');
    } finally {
      setAuthLoading(false);
    }
  };

  // Individual Seat Removal inside Cart/Order Summary
  const handleRemoveSingleSeatInSummary = async (seatId) => {
    const res = await removeSeat(seatId);
    if (res?.success) {
      setSelectedSeats(res.cart?.seats || []);
    }
  };

  // Remove Entire Cart inside Order Summary
  const handleConfirmClearAllInSummary = async () => {
    await clearCart();
    setSelectedSeats([]);
    setGaQuantities({});
    setConfirmClearOpen(false);
  };

  // Idempotent Demo Booking Confirmation
  const handleCompleteDemoBooking = async () => {
    if (!isActiveCartForThisEvent || !cart || cart.totalQuantity <= 0 || secondsRemaining <= 0) {
      setSeatConflictError('Your cart is empty or your 10-minute reservation has expired.');
      return;
    }

    if (!termsAccepted) {
      setTermsError(TERMS_REQUIRED_ERROR);
      termsCheckboxRef.current?.focus();
      termsCheckboxRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setTermsError(null);

    const policySummary = buildEventPolicySummary(movie);
    const contactEmail = normalizeEmailAddress(customerInfo.email || cart.customerInfo?.email || '');
    const phoneCheck = validateAndNormalizeMobileNumber(customerInfo.phone || cart.customerInfo?.phone || '', { required: true });

    if (!isValidEmailAddress(contactEmail)) {
      setSeatConflictError('Please provide a valid email address before confirming your booking.');
      setStep('IDENTIFICATION');
      return;
    }
    if (!phoneCheck.valid || !phoneCheck.e164) {
      setSeatConflictError(phoneCheck.error || 'Please enter a valid mobile number.');
      setStep('IDENTIFICATION');
      return;
    }

    setIsProcessingBooking(true);
    setSeatConflictError(null);

    if (!checkoutIdemKeyRef.current) {
      checkoutIdemKeyRef.current = `idem_${cart.id}_${Date.now()}`;
    }

    const ref = readStoredCartRef();
    const accessToken = await getAccessToken();
    const dominantTier = cart.items?.[0]?.categoryName || (selectedSeats.length > 0 ? getSeatTier(selectedSeats[0]) : 'Standard Admission');
    const resolvedFullName =
      String(customerInfo.name || `${customerInfo.firstName || ''} ${customerInfo.lastName || ''}`.trim() || cart.customerInfo?.name || 'Valued Guest').trim();

    try {
      const res = await createDemoBooking({
        eventId: movie.id || movie.slug,
        showtime: selectedShowtime,
        ticketQuantity: cart.totalQuantity,
        ticketType: dominantTier,
        ticketTier: dominantTier,
        seats: cart.seats || selectedSeats,
        holdReference: cart.holdReference,
        cartId: cart.id,
        guestSessionToken: ref?.guestSessionToken || null,
        idempotencyKey: checkoutIdemKeyRef.current,
        accessToken,
        customerInfo: {
          name: resolvedFullName,
          firstName: customerInfo.firstName || resolvedFullName.split(/\s+/)[0] || '',
          lastName: customerInfo.lastName || resolvedFullName.split(/\s+/).slice(1).join(' ') || '',
          email: contactEmail,
          phone: phoneCheck.e164
        },
        userId: user?.id || null,
        promoCode: cart.appliedPromo,
        termsAccepted: true,
        termsVersion: policySummary.termsVersion,
        refundPolicyVersion: policySummary.refundPolicyVersion,
        checkoutType: user ? 'registered' : 'guest'
      });

      if (!res.success) {
        if (res.code === 'CART_EXPIRED') {
          setStep('SEAT_SELECTION');
        }
        throw new Error(res.error || 'Failed to complete demo booking');
      }

      const upperSeats = (cart.seats || selectedSeats).map((s) => String(s).trim().toUpperCase());
      setSoldSeats((prev) => new Set([...prev, ...upperSeats]));

      if (!res.idempotentReplay) {
        if (res.booking) saveLocalBookings([res.booking]);
        if (res.tickets) saveLocalTickets(res.tickets);
      }

      markCheckoutComplete();
      setConfirmedBookingData(res);
      setStep('CONFIRMED');
    } catch (err) {
      console.error('Demo booking error:', err);
      setSeatConflictError(err.message || 'Error processing transaction.');
    } finally {
      setIsProcessingBooking(false);
    }
  };

  // Close modal cleanly WITHOUT destroying the customer's persisted 10-minute cart reservation!
  const handleClose = () => {
    onClose();
  };

  const formatTimer = (secs) => {
    const safe = Math.max(0, Number(secs) || 0);
    const m = Math.floor(safe / 60);
    const s = safe % 60;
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

            {/* Cinema Screen Curve OR General Admission Header */}
            {!isGeneralAdmission && (
              <div className="mb-8 text-center">
                <div className="relative max-w-md mx-auto h-8 flex items-center justify-center">
                  <div className="absolute inset-0 border-t-4 border-[#7A1F2B]/40 rounded-[100%] shadow-[0_-8px_16px_rgba(122,31,43,0.1)]" />
                  <span className="text-[10px] font-bold tracking-[0.3em] uppercase text-[#7A1F2B]/70 bg-[#FFFDF8] px-4 z-10">
                    {t('booking.screenThisWay')}
                  </span>
                </div>
              </div>
            )}

            {/* Assigned Seat Map OR General Admission Quantity Picker */}
            {isGeneralAdmission ? (
              <div className="space-y-3 max-w-xl mx-auto pb-4">
                {availability.categories.map((cat) => {
                  const qty = Number(gaQuantities[cat.id] || 0);
                  const maxPerBooking = availability.maxTicketsPerBooking || 8;
                  const maxForCat = Math.min(maxPerBooking - (totalGaCount - qty), cat.remainingAvailable);
                  return (
                    <div
                      key={cat.id}
                      className="p-4 rounded-2xl bg-white border border-[#EDE3D5] flex items-center justify-between gap-4"
                    >
                      <div>
                        <h4 className="font-bold text-sm text-[#292725]">{cat.name}</h4>
                        <p className="text-xs text-neutral-500">
                          {cat.section || 'General Admission'} · {formatPrice(cat.price)} each · {cat.remainingAvailable} available
                        </p>
                      </div>
                      <div className="flex items-center gap-2 bg-[#FAF6EE] border border-[#EDE3D5] rounded-xl p-1">
                        <button
                          type="button"
                          disabled={qty <= 0 || !availability.isBookable}
                          onClick={() => setGaQuantities((prev) => ({ ...prev, [cat.id]: Math.max(0, qty - 1) }))}
                          className="w-8 h-8 rounded-lg bg-white text-[#292725] font-bold flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Minus size={14} />
                        </button>
                        <span className="w-7 text-center font-mono text-sm font-bold">{qty}</span>
                        <button
                          type="button"
                          disabled={qty >= maxForCat || !availability.isBookable}
                          onClick={() => setGaQuantities((prev) => ({ ...prev, [cat.id]: Math.min(maxForCat, qty + 1) }))}
                          className="w-8 h-8 rounded-lg bg-white text-[#292725] font-bold flex items-center justify-center disabled:opacity-40 cursor-pointer"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <>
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
              </>
            )}

            {/* Sticky Bottom Booking Bar */}
            <div className="mt-6 p-4 rounded-2xl bg-white border border-[#EDE3D5] flex flex-col sm:flex-row items-center justify-between gap-4 shadow-sm">
              <div>
                <span className="text-[11px] uppercase tracking-wider text-neutral-400 font-bold block">
                  {isGeneralAdmission ? 'Selected Tickets' : t('booking.selectedSeats')}
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <span className="font-playfair text-lg font-bold text-[#7A1F2B] no-mirror" dir="ltr">
                    {isGeneralAdmission
                      ? (totalGaCount > 0 ? `${totalGaCount} General Admission` : 'None selected')
                      : (selectedSeats.length > 0 ? selectedSeats.join(', ') : (isRtl ? 'لم يتم تحديد مقاعد' : 'None selected'))}
                  </span>
                  {(!isGeneralAdmission ? selectedSeats.length : totalGaCount) > 0 && (
                    <span className="text-xs px-2 py-0.5 rounded-full bg-[#FAF6EE] text-[#7A1F2B] font-semibold border border-[#EDE3D5]">
                      {isGeneralAdmission ? totalGaCount : selectedSeats.length}{' '}
                      {isRtl ? 'تذاكر' : ((isGeneralAdmission ? totalGaCount : selectedSeats.length) === 1 ? 'Ticket' : 'Tickets')}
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
                  disabled={(isGeneralAdmission ? totalGaCount === 0 : selectedSeats.length === 0) || loadingSeats}
                  className="px-6 py-3.5 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] disabled:opacity-40 disabled:cursor-not-allowed transition-all flex items-center gap-2 text-sm uppercase tracking-wider cursor-pointer"
                >
                  {loadingSeats
                    ? (isRtl ? 'جاري الحجز...' : 'Reserving...')
                    : (holdReference ? 'Update Cart & Continue →' : (isRtl ? '← تأكيد المقاعد' : 'Confirm Seats →'))}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 2: CUSTOMER IDENTIFICATION */}
        {step === 'IDENTIFICATION' && (
          <div className="p-6 max-w-xl mx-auto">
            {user ? (
              <form onSubmit={handleCompleteProfileSubmit} className="space-y-4">
                <div className="bg-[#FAF7F2] p-4 rounded-2xl border border-[#EDE3D5]">
                  <span className="text-xs font-bold uppercase tracking-wider text-[#7A1F2B] block mb-1">
                    {isRtl ? 'أكمل ملفك الشخصي' : 'Complete Your Profile'}
                  </span>
                  <p className="text-xs text-neutral-600 leading-relaxed">
                    {isRtl
                      ? <>مسجل الدخول باسم <strong className="ltr-lock" dir="ltr">{user.email}</strong>. يرجى تأكيد اسمك ورقم هاتفك للمتابعة إلى ملخص الطلب.</>
                      : <>Signed in as <strong dir="ltr">{user.email}</strong>. Confirm your contact details below to proceed to Order Summary.</>}
                  </p>
                </div>

                {authError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs">
                    {authError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-bold text-neutral-700 block mb-1">First Name *</label>
                    <input
                      type="text"
                      required
                      value={customerInfo.firstName}
                      onChange={(e) => setCustomerInfo({ ...customerInfo, firstName: e.target.value, name: `${e.target.value} ${customerInfo.lastName || ''}`.trim() })}
                      placeholder="First Name"
                      autoComplete="given-name"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-bold text-neutral-700 block mb-1">Last Name *</label>
                    <input
                      type="text"
                      required
                      value={customerInfo.lastName}
                      onChange={(e) => setCustomerInfo({ ...customerInfo, lastName: e.target.value, name: `${customerInfo.firstName || ''} ${e.target.value}`.trim() })}
                      placeholder="Last Name"
                      autoComplete="family-name"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white"
                    />
                  </div>
                </div>

                <PhoneNumberInput
                  id="complete-profile-phone"
                  label="Mobile Number"
                  compact
                  required
                  value={customerInfo.phone}
                  onChange={(e164OrRaw) => setCustomerInfo((prev) => ({ ...prev, phone: e164OrRaw }))}
                />

                <button
                  type="submit"
                  disabled={authLoading}
                  className="w-full py-3.5 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] transition-all text-sm uppercase tracking-wider cursor-pointer disabled:opacity-60"
                >
                  {authLoading ? t('common.loading') : (isRtl ? 'حفظ البيانات والمتابعة ←' : 'Continue to Order Summary →')}
                </button>
              </form>
            ) : (
              <>
                <div className="text-center mb-5">
                  <h2 className="font-playfair text-2xl font-bold text-[#292725]">
                    {isRtl ? 'كيف ترغب في المتابعة؟' : 'How would you like to continue?'}
                  </h2>
                  <p className="text-xs text-neutral-500 mt-1">
                    {isRtl
                      ? `مقاعدك (${selectedSeats.length > 0 ? selectedSeats.join(', ') : `${totalGaCount} تذكرة`}) محجوزة بأمان.`
                      : `Your selection (${selectedSeats.length > 0 ? selectedSeats.join(', ') : `${totalGaCount} Ticket(s)`}) remains securely reserved while you choose how to check out.`}
                  </p>
                </div>

                {/* Three Explicit Checkout Options (QA #41 Req 6) */}
                <div className="grid grid-cols-3 gap-2 p-1.5 bg-[#FAF6EE] rounded-2xl mb-5 border border-[#EDE3D5]">
                  <button
                    type="button"
                    onClick={() => {
                      setIdMethod('quick');
                      setAuthError(null);
                      setAuthDuplicatePrompt(false);
                    }}
                    className={`py-2.5 px-2 rounded-xl transition-all text-center cursor-pointer ${
                      idMethod === 'quick' ? 'bg-[#7A1F2B] text-white shadow-sm' : 'text-neutral-700 hover:text-black'
                    }`}
                  >
                    <span className="text-xs font-bold block">{isRtl ? 'طلب سريع' : 'Quick Order'}</span>
                    <span className={`text-[10px] block leading-tight mt-0.5 ${idMethod === 'quick' ? 'text-white/80' : 'text-neutral-500'}`}>
                      Guest checkout
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIdMethod('signin');
                      setAuthError(null);
                      setAuthDuplicatePrompt(false);
                    }}
                    className={`py-2.5 px-2 rounded-xl transition-all text-center cursor-pointer ${
                      idMethod === 'signin' ? 'bg-[#7A1F2B] text-white shadow-sm' : 'text-neutral-700 hover:text-black'
                    }`}
                  >
                    <span className="text-xs font-bold block">{t('nav.signIn')}</span>
                    <span className={`text-[10px] block leading-tight mt-0.5 ${idMethod === 'signin' ? 'text-white/80' : 'text-neutral-500'}`}>
                      Existing account
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIdMethod('register');
                      setAuthError(null);
                      setAuthDuplicatePrompt(false);
                    }}
                    className={`py-2.5 px-2 rounded-xl transition-all text-center cursor-pointer ${
                      idMethod === 'register' ? 'bg-[#7A1F2B] text-white shadow-sm' : 'text-neutral-700 hover:text-black'
                    }`}
                  >
                    <span className="text-xs font-bold block">Create Account</span>
                    <span className={`text-[10px] block leading-tight mt-0.5 ${idMethod === 'register' ? 'text-white/80' : 'text-neutral-500'}`}>
                      Email or Google
                    </span>
                  </button>
                </div>

                {authError && (
                  <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs space-y-2">
                    <p>{authError}</p>
                    {authDuplicatePrompt && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setIdMethod('signin');
                            setLoginForm((prev) => ({ ...prev, email: normalizeEmailAddress(loginForm.email) }));
                            setAuthError(null);
                            setAuthDuplicatePrompt(false);
                          }}
                          className="px-3 py-1 bg-[#7A1F2B] text-white rounded-full font-bold text-[11px] cursor-pointer"
                        >
                          Sign In
                        </button>
                        <Link
                          to="/reset-password"
                          onClick={() => {
                            saveAuthReturnPath(`/events/${movie.slug || movie.id}?checkout=1`);
                          }}
                          className="px-3 py-1 bg-white border border-red-200 text-[#7A1F2B] rounded-full font-bold text-[11px]"
                        >
                          Reset Password
                        </Link>
                      </div>
                    )}
                  </div>
                )}

                {authInfoNotice && (
                  <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs">
                    {authInfoNotice}
                  </div>
                )}

                {/* OPTION 1: QUICK ORDER (GENUINE GUEST CHECKOUT — NO ACCOUNT OR PASSWORD REQUIRED) */}
                {idMethod === 'quick' && (
                  <form onSubmit={handleQuickOrderSubmit} className="space-y-4">
                    <div className="p-3 rounded-xl bg-[#FAF6EE] border border-[#EDE3D5] text-[11px] text-neutral-700">
                      Continue as a guest without creating an account. All major email providers (Gmail, Outlook, Yahoo, iCloud, corporate) and UAE/international mobile numbers are supported.
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">First Name *</label>
                        <div className="relative">
                          <User size={15} className={`absolute ${isRtl ? 'right-3.5' : 'left-3.5'} top-1/2 -translate-y-1/2 text-neutral-400`} />
                          <input
                            type="text"
                            required
                            placeholder="Alex"
                            autoComplete="given-name"
                            value={customerInfo.firstName}
                            onChange={(e) => setCustomerInfo({ ...customerInfo, firstName: e.target.value, name: `${e.target.value} ${customerInfo.lastName || ''}`.trim() })}
                            className={`w-full ${isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'} py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white`}
                          />
                        </div>
                      </div>
                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">Last Name *</label>
                        <input
                          type="text"
                          required
                          placeholder="Smith"
                          autoComplete="family-name"
                          value={customerInfo.lastName}
                          onChange={(e) => setCustomerInfo({ ...customerInfo, lastName: e.target.value, name: `${customerInfo.firstName || ''} ${e.target.value}`.trim() })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-neutral-700 block mb-1">{t('booking.email')} *</label>
                      <div className="relative">
                        <Mail size={16} className={`absolute ${isRtl ? 'right-3.5' : 'left-3.5'} top-1/2 -translate-y-1/2 text-neutral-400`} />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="name@company.com or name@outlook.com"
                          value={customerInfo.email}
                          onChange={(e) => setCustomerInfo({ ...customerInfo, email: e.target.value })}
                          className={`w-full ${isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'} py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white`}
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-xs font-bold text-neutral-700 block mb-1">Confirm Email Address *</label>
                      <div className="relative">
                        <Mail size={16} className={`absolute ${isRtl ? 'right-3.5' : 'left-3.5'} top-1/2 -translate-y-1/2 text-neutral-400`} />
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="Re-enter your email address"
                          value={customerInfo.confirmEmail}
                          onChange={(e) => setCustomerInfo({ ...customerInfo, confirmEmail: e.target.value })}
                          className={`w-full ${isRtl ? 'pr-10 pl-4' : 'pl-10 pr-4'} py-2.5 rounded-xl border border-[#EDE3D5] text-sm focus:outline-none focus:border-[#7A1F2B] bg-white`}
                        />
                      </div>
                      <span className="text-[11px] text-neutral-400 mt-1 block">
                        Your E-Tickets and secure access link will be sent directly to this email.
                      </span>
                    </div>

                    <PhoneNumberInput
                      id="quick-order-phone"
                      label={`${t('booking.phone')}`}
                      compact
                      required
                      value={customerInfo.phone}
                      onChange={(e164OrRaw) => setCustomerInfo((prev) => ({ ...prev, phone: e164OrRaw }))}
                    />

                    <button
                      type="submit"
                      className="w-full py-3.5 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] transition-all text-sm uppercase tracking-wider cursor-pointer"
                    >
                      {isRtl ? 'المتابعة إلى ملخص الطلب ←' : 'Continue to Order Summary →'}
                    </button>
                  </form>
                )}

                {/* OPTION 2: SIGN IN TO EXISTING ACCOUNT (EMAIL OR GOOGLE) */}
                {idMethod === 'signin' && (
                  <div className="space-y-4">
                    <form onSubmit={handleCheckoutSignIn} className="space-y-4">
                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">
                          {t('auth.emailLabel')} *
                        </label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="name@domain.com"
                          value={loginForm.email}
                          onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                          className="w-full px-4 py-2.5 rounded-xl border border-[#EDE3D5] text-sm bg-white focus:outline-none focus:border-[#7A1F2B]"
                        />
                      </div>
                      <PasswordField
                        id="checkout-signin-password"
                        label={t('auth.passwordLabel')}
                        value={loginForm.password}
                        onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                        autoComplete="current-password"
                      />

                      <button
                        type="submit"
                        disabled={authLoading}
                        className="w-full py-3 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] transition-all text-sm uppercase tracking-wider cursor-pointer disabled:opacity-60"
                      >
                        {authLoading ? t('auth.signingIn') : 'Sign In & Continue'}
                      </button>
                    </form>

                    <div className="relative my-3 flex items-center justify-center">
                      <div className="border-t border-[#EDE3D5] w-full" />
                      <span className="bg-[#FFFDF8] px-3 text-[11px] text-neutral-400 uppercase tracking-wider">or</span>
                      <div className="border-t border-[#EDE3D5] w-full" />
                    </div>

                    <button
                      type="button"
                      onClick={handleGoogleAuth}
                      disabled={authLoading}
                      className="w-full py-3 bg-white border border-[#EDE3D5] hover:border-[#7A1F2B] rounded-xl font-bold text-sm text-[#292725] shadow-xs flex items-center justify-center gap-3 transition-all cursor-pointer"
                    >
                      <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                      </svg>
                      {authLoading ? t('common.loading') : 'Continue with Google'}
                    </button>
                  </div>
                )}

                {/* OPTION 3: CREATE ACCOUNT (EMAIL/PASSWORD WITH STRONG POLICY OR GOOGLE) */}
                {idMethod === 'register' && (
                  <div className="space-y-4">
                    <button
                      type="button"
                      onClick={handleGoogleAuth}
                      disabled={authLoading}
                      className="w-full py-2.5 bg-white border border-[#EDE3D5] hover:border-[#7A1F2B] rounded-xl font-bold text-xs text-[#292725] shadow-xs flex items-center justify-center gap-2.5 transition-all cursor-pointer"
                    >
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                        <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                        <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                        <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                        <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
                      </svg>
                      Continue with Google
                    </button>

                    <div className="relative flex items-center justify-center">
                      <div className="border-t border-[#EDE3D5] w-full" />
                      <span className="bg-[#FFFDF8] px-3 text-[10px] text-neutral-400 uppercase tracking-wider">or register with email</span>
                      <div className="border-t border-[#EDE3D5] w-full" />
                    </div>

                    <form onSubmit={handleCheckoutCreateAccount} className="space-y-3.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="text-xs font-bold text-neutral-700 block mb-1">First Name *</label>
                          <input
                            type="text"
                            required
                            autoComplete="given-name"
                            value={loginForm.firstName}
                            onChange={(e) => setLoginForm({ ...loginForm, firstName: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#EDE3D5] text-sm bg-white focus:outline-none focus:border-[#7A1F2B]"
                          />
                        </div>
                        <div>
                          <label className="text-xs font-bold text-neutral-700 block mb-1">Last Name *</label>
                          <input
                            type="text"
                            required
                            autoComplete="family-name"
                            value={loginForm.lastName}
                            onChange={(e) => setLoginForm({ ...loginForm, lastName: e.target.value })}
                            className="w-full px-3.5 py-2.5 rounded-xl border border-[#EDE3D5] text-sm bg-white focus:outline-none focus:border-[#7A1F2B]"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="text-xs font-bold text-neutral-700 block mb-1">{t('auth.emailLabel')} *</label>
                        <input
                          type="email"
                          required
                          autoComplete="email"
                          placeholder="name@domain.com"
                          value={loginForm.email}
                          onChange={(e) => setLoginForm({ ...loginForm, email: e.target.value })}
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#EDE3D5] text-sm bg-white focus:outline-none focus:border-[#7A1F2B]"
                        />
                      </div>

                      <PhoneNumberInput
                        id="checkout-signup-phone"
                        label="Mobile Number"
                        compact
                        required
                        value={loginForm.phone}
                        onChange={(e164OrRaw) => setLoginForm((prev) => ({ ...prev, phone: e164OrRaw }))}
                      />

                      <div>
                        <PasswordField
                          id="checkout-signup-password"
                          label="Password"
                          value={loginForm.password}
                          onChange={(e) => setLoginForm({ ...loginForm, password: e.target.value })}
                          autoComplete="new-password"
                          minLength={MIN_PASSWORD_LENGTH}
                          maxLength={MAX_PASSWORD_LENGTH}
                        />
                        <PasswordStrengthMeter
                          password={loginForm.password}
                          email={loginForm.email}
                          fullName={`${loginForm.firstName} ${loginForm.lastName}`}
                        />
                      </div>

                      <PasswordField
                        id="checkout-signup-confirm-password"
                        label="Confirm Password"
                        value={loginForm.confirmPassword}
                        onChange={(e) => setLoginForm({ ...loginForm, confirmPassword: e.target.value })}
                        autoComplete="new-password"
                        minLength={MIN_PASSWORD_LENGTH}
                        maxLength={MAX_PASSWORD_LENGTH}
                      />

                      <label className="flex items-start gap-2 cursor-pointer text-xs text-neutral-600">
                        <input
                          type="checkbox"
                          checked={loginForm.agreeAccountTerms}
                          onChange={(e) => setLoginForm({ ...loginForm, agreeAccountTerms: e.target.checked })}
                          className="mt-0.5 w-4 h-4 rounded border-[#EDE3D5] text-[#7A1F2B]"
                        />
                        <span>
                          I agree to the{' '}
                          <button type="button" onClick={() => setPolicySheet('terms')} className="text-[#7A1F2B] font-semibold underline cursor-pointer">
                            Terms &amp; Conditions
                          </button>{' '}
                          and <Link to="/privacy" target="_blank" rel="noopener noreferrer" className="text-[#7A1F2B] font-semibold underline">Privacy Policy</Link>.
                        </span>
                      </label>

                      <button
                        type="submit"
                        disabled={authLoading}
                        className="w-full py-3 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] transition-all text-sm uppercase tracking-wider cursor-pointer disabled:opacity-60"
                      >
                        {authLoading ? t('common.loading') : 'Create Account & Continue'}
                      </button>
                    </form>
                  </div>
                )}
              </>
            )}
          </div>
        )}

        {/* STEP 3: ORDER SUMMARY */}
        {step === 'ORDER_SUMMARY' && (
          <div className="p-6">
            {cartConflict ? (
              <div className="bg-white p-6 rounded-2xl border border-[#EDE3D5] space-y-4">
                <h4 className="font-playfair text-xl font-bold text-[#292725]">
                  Choose Which Active Cart Reservation to Keep
                </h4>
                <p className="text-xs text-neutral-600">
                  Your account already has another active reservation. Select which reservation to proceed with so duplicate bookings cannot occur.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {cartConflict.guestCart && (
                    <button
                      type="button"
                      onClick={() => resolveConflict('keep_guest')}
                      className="p-4 rounded-xl border border-[#7A1F2B] bg-[#FAF6EE] text-left space-y-1 cursor-pointer"
                    >
                      <strong className="text-xs text-[#7A1F2B] uppercase block">Keep Current Selection</strong>
                      <span className="text-sm font-bold block">{cartConflict.guestCart.event?.title}</span>
                      <span className="text-xs text-neutral-600">AED {cartConflict.guestCart.pricing?.totalAed}</span>
                    </button>
                  )}
                  {cartConflict.accountCart && (
                    <button
                      type="button"
                      onClick={() => resolveConflict('keep_account')}
                      className="p-4 rounded-xl border border-[#EDE3D5] bg-white text-left space-y-1 cursor-pointer"
                    >
                      <strong className="text-xs text-neutral-500 uppercase block">Restore Account Cart</strong>
                      <span className="text-sm font-bold block">{cartConflict.accountCart.event?.title}</span>
                      <span className="text-xs text-neutral-600">AED {cartConflict.accountCart.pricing?.totalAed}</span>
                    </button>
                  )}
                </div>
              </div>
            ) : (!isActiveCartForThisEvent || !cart?.items?.length) ? (
              <div className="bg-white p-8 rounded-2xl border border-[#EDE3D5] text-center space-y-4 max-w-md mx-auto">
                <h4 className="font-playfair text-2xl font-bold text-[#292725]">
                  Your Next Experience Awaits
                </h4>
                <p className="text-xs text-neutral-500 leading-relaxed">
                  Your cart is currently empty. Select seats or explore upcoming events to continue.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center pt-1">
                  <button
                    type="button"
                    onClick={() => setStep('SEAT_SELECTION')}
                    className="px-5 py-2.5 bg-[#7A1F2B] text-white text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer"
                  >
                    Select Tickets
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate('/events');
                    }}
                    className="px-5 py-2.5 bg-[#FAF6EE] border border-[#EDE3D5] text-[#292725] text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer"
                  >
                    EXPLORE EVENTS
                  </button>
                </div>
              </div>
            ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">

              {/* Event Poster & Core Info + Cart Edit/Remove Controls */}
              <div className="md:col-span-5 space-y-3">
                <div className="bg-white p-4 rounded-2xl border border-[#EDE3D5] flex gap-4">
                  <img
                    src={movie.image}
                    alt={movie.title}
                    className="w-24 h-32 rounded-xl object-cover shrink-0 shadow-md border border-[#EDE3D5] no-mirror"
                  />
                  <div className="flex flex-col justify-between min-w-0">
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

                {/* Selected Tickets Breakdown with Individual Remove / GA Quantity Controls */}
                <div className="bg-white p-4 rounded-2xl border border-[#EDE3D5] space-y-3">
                  <div className="flex items-center justify-between border-b border-[#EDE3D5] pb-2">
                    <span className="text-xs font-bold uppercase tracking-wider text-[#292725]">
                      Selected Tickets ({cart.totalQuantity})
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setStep('SEAT_SELECTION')}
                        className="inline-flex items-center gap-1 text-[11px] font-bold text-[#7A1F2B] hover:underline cursor-pointer"
                      >
                        <Edit3 size={12} /> Edit Tickets
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearOpen(true)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 size={12} /> Remove All
                      </button>
                    </div>
                  </div>

                  {confirmClearOpen && (
                    <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs space-y-2">
                      <p className="font-bold text-red-900">Remove these tickets from your cart?</p>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          onClick={() => setConfirmClearOpen(false)}
                          className="px-2.5 py-1 bg-white border border-red-200 rounded-lg font-semibold cursor-pointer"
                        >
                          Keep
                        </button>
                        <button
                          type="button"
                          disabled={cartMutating}
                          onClick={handleConfirmClearAllInSummary}
                          className="px-2.5 py-1 bg-red-600 text-white rounded-lg font-bold cursor-pointer"
                        >
                          Remove All
                        </button>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
                    {cart.items.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-[#FAF6EE]/70 border border-[#EDE3D5]/70 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-bold text-[#292725]">{item.categoryName}</span>
                            {item.seat && (
                              <span className="px-1.5 py-0.5 rounded bg-[#7A1F2B] text-white font-mono text-[10px] font-bold ltr-lock" dir="ltr">
                                Seat {item.seat}
                              </span>
                            )}
                          </div>
                          <span className="text-[11px] text-neutral-500 block">
                            {item.section}{item.row ? ` · Row ${item.row}` : ''} · {formatPrice(item.unitPriceAed)}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {cart.seatingMode === 'general_admission' ? (
                            <div className="flex items-center gap-1 bg-white border border-[#EDE3D5] rounded-lg px-1 py-0.5">
                              <button
                                type="button"
                                disabled={cartMutating}
                                onClick={() => updateGaQuantity({ ticketTypeId: item.ticketTypeId, delta: -1 })}
                                className="p-0.5 hover:text-[#7A1F2B] cursor-pointer"
                              >
                                <Minus size={11} />
                              </button>
                              <span className="px-1 font-mono font-bold text-[11px]">{item.quantity}</span>
                              <button
                                type="button"
                                disabled={cartMutating || cart.totalQuantity >= (availability.maxTicketsPerBooking || 8)}
                                onClick={() => updateGaQuantity({ ticketTypeId: item.ticketTypeId, delta: 1 })}
                                className="p-0.5 hover:text-[#7A1F2B] cursor-pointer"
                              >
                                <Plus size={11} />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              disabled={cartMutating}
                              onClick={() => handleRemoveSingleSeatInSummary(item.seat)}
                              title={`Remove Seat ${item.seat}`}
                              aria-label={`Remove Seat ${item.seat}`}
                              className="p-1.5 rounded-lg bg-white border border-[#EDE3D5] text-neutral-500 hover:text-red-600 hover:border-red-200 transition-colors cursor-pointer"
                            >
                              <X size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Order Details & Pricing Table */}
              <div className="md:col-span-7 bg-white p-5 rounded-2xl border border-[#EDE3D5] space-y-4">
                <h5 className="font-playfair text-base font-bold text-[#292725] border-b border-[#EDE3D5] pb-2">
                  {isRtl ? 'تفاصيل الحجز وملخص الأسعار' : 'Reservation Breakdown'}
                </h5>

                {cart.promoNotice && (
                  <div className="p-3 bg-amber-50 border border-amber-200 rounded-xl text-amber-900 text-xs flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <span>{cart.promoNotice}</span>
                  </div>
                )}

                {seatConflictError && (
                  <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs flex items-start gap-2">
                    <AlertTriangle size={14} className="shrink-0 mt-0.5" />
                    <span>{seatConflictError}</span>
                  </div>
                )}

                <div className="space-y-2 text-xs">
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('booking.selectedSeats')}:</span>
                    <span className="font-bold text-[#7A1F2B] no-mirror" dir="ltr">
                      {cart.seats?.length > 0 ? cart.seats.join(', ') : `${cart.totalQuantity} Admission(s)`} ({cart.totalQuantity} {isRtl ? 'تذاكر' : 'Admissions'})
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('booking.fullName')}:</span>
                    <span className="font-semibold text-[#292725]">{customerInfo.name || cart.customerInfo?.name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-neutral-500">{t('booking.email')}:</span>
                    <span className="font-semibold text-[#292725] ltr-lock" dir="ltr">{customerInfo.email || cart.customerInfo?.email}</span>
                  </div>
                  {(customerInfo.phone || cart.customerInfo?.phone) && (
                    <div className="flex justify-between">
                      <span className="text-neutral-500">{t('booking.phone')}:</span>
                      <span className="font-semibold font-mono text-[#292725] ltr-lock" dir="ltr">
                        {normalizePhoneForDisplay(customerInfo.phone || cart.customerInfo?.phone)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-neutral-500">Checkout Type:</span>
                    <span className="font-semibold text-[#7A1F2B]">{user ? 'Registered Account' : 'Quick Order / Guest'}</span>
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
                      ✓ {isRtl ? 'تم تطبيق رمز الخصم بنجاح' : 'Promo code applied successfully.'} (<strong>{appliedPromo}</strong>)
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
                      {formatPrice(subtotal, { decimals: 2 })}
                      {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">({formatAed(subtotal)})</span>}
                    </span>
                  </div>
                  {promoDiscount > 0 && (
                    <div className="flex justify-between text-emerald-600 font-semibold">
                      <span>{t('booking.discount')} ({appliedPromo}):</span>
                      <span className="font-mono">
                        -{formatPrice(promoDiscount, { decimals: 2 })}
                        {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">(-{formatAed(promoDiscount)})</span>}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-neutral-600">
                    <span>{t('booking.bookingFee')}:</span>
                    <span className="font-mono font-semibold text-neutral-800">
                      {formatPrice(serviceFee, { decimals: 2 })}
                      {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">({formatAed(serviceFee)})</span>}
                    </span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>{isRtl ? 'المبلغ الخاضع للضريبة' : 'Taxable Amount'}:</span>
                    <span className="font-mono">
                      {formatPrice(taxableAmount, { decimals: 2 })}
                      {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">({formatAed(taxableAmount)})</span>}
                    </span>
                  </div>
                  <div className="flex justify-between text-neutral-600">
                    <span>
                      {vatInclusive
                        ? `${isRtl ? `ضريبة القيمة المضافة (${vatRatePct}% متضمنة)` : `VAT (${vatRatePct}% Included)`}:`
                        : `${isRtl ? `ضريبة القيمة المضافة (${vatRatePct}%)` : `VAT (${vatRatePct}%)`}:`}
                    </span>
                    <span className="font-mono">
                      {formatPrice(vat, { decimals: 2 })}
                      {isConverted && <span className="text-[11px] text-neutral-400 font-sans ml-1 mr-1">({formatAed(vat)})</span>}
                    </span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-[#292725] pt-2 border-t border-[#EDE3D5]">
                    <span>{isConverted ? t('booking.indicativeTotal') : t('booking.total')}:</span>
                    <div className="text-right">
                      <span className="text-[#7A1F2B] font-mono text-lg block">
                        {formatPrice(totalAmount, { decimals: 2 })}
                      </span>
                      {isConverted && (
                        <span className="text-xs font-mono text-neutral-500 font-normal">
                          Authoritative: {formatAed(totalAmount)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Booking & Cancellation Information (QA #43) */}
                {(() => {
                  const policy = buildEventPolicySummary(movie);
                  return (
                    <div className="p-3.5 bg-[#FAF6EE] rounded-xl border border-[#EDE3D5] text-xs space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#7A1F2B] flex items-center gap-1.5">
                          <Info size={14} className="shrink-0" />
                          <span>Booking &amp; Cancellation Information</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setPolicySheet('refund')}
                          className="text-[11px] font-bold text-[#7A1F2B] underline hover:text-[#52141c] cursor-pointer shrink-0"
                        >
                          View Refund &amp; Cancellation Policy
                        </button>
                      </div>
                      <p className="text-neutral-700 leading-relaxed text-[11px]">
                        {policy.cancellationEligibility}
                      </p>
                      {policy.deadlineSummary && (
                        <p className="text-[11px] font-semibold text-[#7A1F2B]">
                          {policy.deadlineSummary}
                        </p>
                      )}
                      {policy.hasEventSpecificPolicy && movie.refund_policy && (
                        <p className="text-[11px] text-neutral-600">
                          <strong>Refund Policy:</strong> {policy.refundEligibility}
                        </p>
                      )}
                    </div>
                  );
                })()}

                {/* Authoritative Currency & Controlled Demo Payment Notice */}
                <div className="p-3 bg-[#FAF6EE] rounded-xl border border-[#EDE3D5] text-[11px] text-[#7A1F2B] space-y-1">
                  <div className="font-bold flex items-center gap-1.5">
                    <ShieldCheck size={14} className="shrink-0" />
                    <span>{isRtl ? 'تنبيه الرسوم والعملة الرسمية:' : 'Authoritative Currency & Billing Notice:'}</span>
                  </div>
                  <p className="text-neutral-700 leading-relaxed text-[11px]">
                    {t('booking.actualChargeNotice')}
                  </p>
                  <p className="text-[11px] font-semibold text-[#92400E] bg-[#FEF3C7]/70 border border-[#FCD34D]/60 rounded-lg px-2.5 py-1.5 mt-1">
                    {DEMO_PAYMENT_NOTICE}
                  </p>
                </div>

                {/* Mandatory Terms & Conditions Checkbox (QA #42) */}
                <div className={`p-3.5 rounded-xl border transition-colors ${termsError ? 'bg-red-50/90 border-red-300' : 'bg-[#FFFDF8] border-[#EDE3D5]'}`}>
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      ref={termsCheckboxRef}
                      id="checkout-terms-checkbox"
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(e) => {
                        setTermsAccepted(e.target.checked);
                        if (e.target.checked) setTermsError(null);
                      }}
                      className="mt-0.5 w-4 h-4 rounded border-[#D8CBB8] text-[#7A1F2B] focus:ring-2 focus:ring-[#F5A300] focus:ring-offset-1 cursor-pointer shrink-0"
                    />
                    <span className="text-xs text-[#292725] leading-relaxed">
                      I have read and agree to the Ticket Mahal{' '}
                      <button
                        type="button"
                        onClick={() => setPolicySheet('terms')}
                        className="text-[#7A1F2B] font-semibold underline hover:text-[#52141c] cursor-pointer"
                      >
                        Terms &amp; Conditions
                      </button>{' '}
                      and acknowledge the applicable{' '}
                      <button
                        type="button"
                        onClick={() => setPolicySheet('refund')}
                        className="text-[#7A1F2B] font-semibold underline hover:text-[#52141c] cursor-pointer"
                      >
                        Refund &amp; Cancellation Policy
                      </button>
                      .
                    </span>
                  </label>
                  {termsError && (
                    <p role="alert" className="text-xs text-red-700 font-semibold mt-2 flex items-center gap-1.5">
                      <AlertTriangle size={13} className="shrink-0" />
                      <span>{termsError}</span>
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={handleCompleteDemoBooking}
                  disabled={isProcessingBooking}
                  className="w-full py-4 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-lg hover:bg-[#601822] disabled:opacity-50 transition-all text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
                >
                  <ShieldCheck size={18} />
                  {isProcessingBooking
                    ? t('booking.confirming')
                    : `${t('booking.completeBooking')} (Pay ${formatAed(totalAmount)})`}
                </button>
              </div>

            </div>
            )}
          </div>
        )}

        {/* STEP 4: BOOKING CONFIRMED */}
        {step === 'CONFIRMED' && confirmedBookingData && (() => {
          const emailStatus = confirmedBookingData.emailStatus || (confirmedBookingData.emailSent ? 'accepted' : 'failed');
          const isEmailAccepted = emailStatus === 'accepted' || emailStatus === 'delivered' || confirmedBookingData.emailSent;
          const isEmailQueued = !isEmailAccepted && (emailStatus === 'delayed' || emailStatus === 'pending' || emailStatus === 'retrying' || emailStatus === 'processing' || confirmedBookingData.emailQueuedForRetry);

          const handleConfirmationResend = async () => {
            if (resendingEmail || !confirmedBookingData.booking?.booking_number) return;
            setResendingEmail(true);
            setResendNotice(null);
            try {
              if (user) {
                const res = await customerResendTickets(confirmedBookingData.booking.booking_number);
                setResendNotice({
                  type: 'success',
                  text: `Your confirmation email has been accepted for delivery to ${res.maskedRecipient || customerInfo.email}.`
                });
              } else {
                const res = await fetch('/api/ticket-access?action=renew_link', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    email: customerInfo.email || confirmedBookingData.booking?.customer_email || '',
                    bookingNumber: confirmedBookingData.booking.booking_number,
                    token: confirmedBookingData.guestAccessToken || ''
                  })
                });
                const json = await res.json();
                if (!res.ok || !json.success) {
                  throw new Error(json.error || 'Unable to resend confirmation email right now.');
                }
                setResendNotice({
                  type: 'success',
                  text: json.message || 'If your email matches this booking, a confirmation email has been queued.'
                });
              }
            } catch (err) {
              setResendNotice({
                type: 'error',
                text: err.message || 'Unable to resend confirmation email right now.'
              });
            } finally {
              setResendingEmail(false);
            }
          };

          const handleOpenDigitalTickets = () => {
            onClose();
            if (confirmedBookingData.guestAccessToken) {
              navigate(`/tickets/access/${confirmedBookingData.guestAccessToken}`);
            } else if (confirmedBookingData.booking?.booking_number) {
              navigate(`/view-ticket/${confirmedBookingData.booking.booking_number}`);
            } else {
              navigate('/my-tickets');
            }
          };

          return (
          <div className="p-6 sm:p-8 text-center space-y-5 max-w-xl mx-auto">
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
            </div>

            {/* Honest Email Notification Status Banner (QA #65) */}
            <div
              role="status"
              className={`rounded-2xl border px-4 py-3 text-xs text-left flex items-start gap-2.5 ${
                isEmailAccepted
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : isEmailQueued
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-rose-50 border-rose-200 text-rose-900'
              }`}
            >
              <Mail size={16} className="shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-semibold">
                  {isEmailAccepted
                    ? 'Your confirmation email has been sent to your registered email address.'
                    : isEmailQueued
                      ? 'Your booking is confirmed. Your confirmation email is being prepared.'
                      : 'Your booking is confirmed, but we could not send your confirmation email. You can still access your tickets below or request another email.'}
                </p>
                {customerInfo.email && (
                  <p className="text-[11px] opacity-80">Recipient: {customerInfo.email}</p>
                )}
              </div>
            </div>

            {resendNotice && (
              <div className={`rounded-xl border px-3.5 py-2.5 text-xs ${
                resendNotice.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}>
                {resendNotice.text}
              </div>
            )}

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
                <span className="text-neutral-500">Ticket Quantity:</span>
                <span className="font-semibold">{confirmedBookingData.booking?.quantity || confirmedBookingData.tickets?.length || 1} Ticket(s)</span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.seats')}:</span>
                <span className="font-bold text-[#7A1F2B] ltr-lock" dir="ltr">
                  {confirmedBookingData.booking?.seats || selectedSeats.join(', ') || 'General Admission'}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-neutral-500">{t('booking.totalPaid')}:</span>
                <span className="font-bold text-emerald-700 font-mono">{formatAed(confirmedBookingData.booking?.total_amount ?? 0)}</span>
              </div>
            </div>

            {/* CTAs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={handleOpenDigitalTickets}
                className="py-3.5 px-4 bg-[#7A1F2B] text-white font-bold rounded-xl shadow-md hover:bg-[#601822] transition-all text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <ExternalLink size={14} />
                View Digital E-Tickets
              </button>

              <button
                type="button"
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
                className="py-3.5 px-4 bg-white border border-[#EDE3D5] hover:border-[#7A1F2B] text-[#292725] font-bold rounded-xl transition-all text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download size={14} />
                {downloadingPdf ? t('booking.generatingPdf') : 'Download Tickets'}
              </button>

              <button
                type="button"
                onClick={handleConfirmationResend}
                disabled={resendingEmail}
                className="py-3 px-4 bg-[#FAF6EE] border border-[#EDE3D5] hover:border-[#7A1F2B] text-[#7A1F2B] font-bold rounded-xl transition-all text-xs uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {resendingEmail ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
                {resendingEmail ? 'Sending...' : 'Resend Confirmation Email'}
              </button>

              {user && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate('/my-bookings');
                  }}
                  className="py-3 px-4 bg-white border border-[#EDE3D5] hover:border-[#7A1F2B] text-[#292725] font-bold rounded-xl transition-all text-xs uppercase tracking-wider cursor-pointer"
                >
                  My Bookings
                </button>
              )}
            </div>

            {!user && (
              <div className="p-4 rounded-2xl bg-[#FAF6EE] border border-[#EDE3D5] text-left space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="font-playfair text-base font-bold text-[#292725]">
                      Create an Account for Easier Access
                    </h4>
                    <p className="text-xs text-neutral-600 mt-0.5 leading-relaxed">
                      Optional: create a Ticket Mahal account to view and manage future bookings in one place. You can still access your tickets above anytime without an account.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPostPurchaseAuthModalOpen(true)}
                    className="px-4 py-2 rounded-full bg-white border border-[#7A1F2B]/30 hover:border-[#7A1F2B] text-[#7A1F2B] font-bold text-xs uppercase tracking-wider transition-colors cursor-pointer shrink-0"
                  >
                    Create Account (Optional)
                  </button>
                </div>
              </div>
            )}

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
              className="text-xs text-neutral-400 hover:text-black transition-colors underline cursor-pointer"
            >
              {t('booking.continueExploring')}
            </button>
          </div>
          );
        })()}

        {/* NON-DESTRUCTIVE POLICY READER OVERLAY (Preserves Cart & 10-Min Countdown — QA #42 & #43) */}
        {policySheet && (
          <div className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
            <div
              role="dialog"
              aria-modal="true"
              className="w-full max-w-2xl bg-[#FFFDF8] rounded-3xl border border-[#EDE3D5] shadow-2xl overflow-hidden max-h-[85vh] flex flex-col text-left"
            >
              <div className="px-6 py-4 bg-white border-b border-[#EDE3D5] flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <FileText size={18} className="text-[#7A1F2B]" />
                  <h4 className="font-playfair text-xl font-bold text-[#292725]">
                    {policySheet === 'terms' ? 'Terms & Conditions' : 'Refund & Cancellation Policy'}
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setPolicySheet(null)}
                  className="p-2 rounded-full hover:bg-[#FAF6EE] text-neutral-600 cursor-pointer"
                  aria-label="Return to checkout"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="p-6 overflow-y-auto space-y-4 text-xs text-neutral-700 leading-relaxed">
                {(() => {
                  const summary = buildEventPolicySummary(movie);
                  if (policySheet === 'terms') {
                    return (
                      <>
                        <p className="text-neutral-600">
                          <strong>Effective Version:</strong> {summary.termsVersion} &bull; Ticket Mahal (ticketmahal.com)
                        </p>
                        <p>
                          By confirming your reservation on <strong>ticketmahal.com</strong>, you agree to provide accurate contact details, abide by venue admission requirements, and review applicable event-specific policies.
                        </p>
                        {summary.eventTerms && (
                          <div className="p-3.5 rounded-xl bg-white border border-[#EDE3D5] space-y-1">
                            <span className="font-bold text-[#7A1F2B] block uppercase text-[10px]">Event-Specific Terms ({movie.title})</span>
                            <p>{summary.eventTerms}</p>
                          </div>
                        )}
                        <p>{TERMS_CHECKBOX_TEXT}</p>
                        <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
                          {DEMO_PAYMENT_NOTICE}
                        </p>
                      </>
                    );
                  }
                  return (
                    <>
                      <p className="text-neutral-600">
                        <strong>Policy Version:</strong> {summary.refundPolicyVersion} &bull; Ticket Mahal (ticketmahal.com)
                      </p>
                      <div className="p-3.5 rounded-xl bg-white border border-[#EDE3D5] space-y-1.5">
                        <span className="font-bold text-[#7A1F2B] block uppercase text-[10px]">Applicable Policy ({movie.title})</span>
                        <p><strong>Cancellation Policy:</strong> {summary.cancellationEligibility}</p>
                        <p><strong>Refund Policy:</strong> {summary.refundEligibility}</p>
                        {summary.deadlineSummary && <p><strong>Cancellation Deadline:</strong> {summary.deadlineSummary}</p>}
                      </div>
                      <p><strong>Event Cancellation:</strong> {summary.cancellationNote}</p>
                      <p><strong>Postponed Events:</strong> {summary.postponementNote}</p>
                      <p className="text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-3">
                        {DEMO_PAYMENT_NOTICE} Any simulated cancellations or refunds on demo bookings do not constitute bank card transfers.
                      </p>
                    </>
                  );
                })()}
              </div>
              <div className="px-6 py-4 bg-white border-t border-[#EDE3D5] flex flex-wrap items-center justify-between gap-3">
                <Link
                  to={policySheet === 'terms' ? '/terms' : '/refund-policy'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-[#7A1F2B] underline inline-flex items-center gap-1"
                >
                  Open Full Page in New Tab <ExternalLink size={12} />
                </Link>
                <button
                  type="button"
                  onClick={() => setPolicySheet(null)}
                  className="px-5 py-2.5 bg-[#7A1F2B] text-white font-bold text-xs rounded-xl uppercase tracking-wider cursor-pointer"
                >
                  Return to Checkout
                </button>
              </div>
            </div>
          </div>
        )}

      </motion.div>

      <AuthModal
        isOpen={postPurchaseAuthModalOpen}
        onClose={() => setPostPurchaseAuthModalOpen(false)}
        initialStep="signup"
      />
    </div>
  );
}
