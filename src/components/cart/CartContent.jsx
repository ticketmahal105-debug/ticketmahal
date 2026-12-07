import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Clock,
  Trash2,
  Edit3,
  Ticket,
  ShoppingBag,
  AlertTriangle,
  Calendar,
  MapPin,
  Plus,
  Minus,
  ShieldCheck,
  ArrowRight,
  Tag,
  X
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCart } from '../../context/CartContext';
import { useCurrency } from '../../context/CurrencyContext';
import { formatGstDate, formatGstTime } from '../../utils/dateUtils';
import { formatAed } from '../../utils/pricingUtils';

function formatCountdown(secs) {
  const s = Math.max(0, Number(secs) || 0);
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export default function CartContent({
  compact = false,
  onCloseDrawer = null,
  onEditTickets = null,
  onProceedToCheckout = null
}) {
  const navigate = useNavigate();
  const { i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice, isConverted } = useCurrency();

  const {
    cart,
    remainingSeconds,
    expiredNotice,
    cartConflict,
    cartError,
    isMutating,
    clearExpiredNotice,
    clearError,
    removeSeat,
    updateGaQuantity,
    clearCart,
    applyPromo,
    removePromo,
    resolveConflict
  } = useCart();

  const [promoInput, setPromoInput] = useState('');
  const [promoMessage, setPromoMessage] = useState(null);
  const [confirmClearOpen, setConfirmClearOpen] = useState(false);

  const handleGoToEvents = () => {
    if (onCloseDrawer) onCloseDrawer();
    navigate('/events');
  };

  const handleEditTicketsClick = () => {
    if (!cart?.event) return;
    if (onEditTickets) {
      onEditTickets(cart);
      return;
    }
    if (onCloseDrawer) onCloseDrawer();
    navigate(`/events/${cart.event.slug || cart.event.id}?select=1`);
  };

  const handleCheckoutClick = () => {
    if (!cart || cart.totalQuantity <= 0 || remainingSeconds <= 0) return;
    if (onProceedToCheckout) {
      onProceedToCheckout(cart);
      return;
    }
    if (onCloseDrawer) onCloseDrawer();
    navigate(`/events/${cart.event.slug || cart.event.id}?checkout=1`);
  };

  const handleSelectAgain = () => {
    const slug = expiredNotice?.slug || expiredNotice?.id;
    clearExpiredNotice();
    if (onCloseDrawer) onCloseDrawer();
    navigate(slug ? `/events/${slug}?select=1` : '/events');
  };

  const handlePromoSubmit = async (e) => {
    e.preventDefault();
    if (!promoInput.trim()) return;
    setPromoMessage(null);
    const res = await applyPromo(promoInput.trim(), cart?.customerInfo?.email || null);
    if (!res.success || res.valid === false) {
      setPromoMessage({ type: 'error', text: res.error || 'This promo code is invalid. Please check the code and try again.' });
    } else {
      setPromoInput('');
      setPromoMessage({ type: 'success', text: res.message || 'Promo code applied successfully.' });
    }
  };

  const handleConfirmClearAll = async () => {
    await clearCart();
    setConfirmClearOpen(false);
    setPromoMessage(null);
  };

  // 1. Account vs Guest Cart Conflict Resolution UI (Requirement 23)
  if (cartConflict) {
    return (
      <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
            <AlertTriangle size={20} />
          </div>
          <div>
            <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
              Choose Which Active Reservation to Keep
            </h3>
            <p className="text-xs text-ticket-charcoal/70 mt-1 leading-relaxed">
              Your account already had an active reservation alongside the tickets you just selected. To prevent duplicate bookings or conflicting seat locks, please choose which reservation to keep active.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {cartConflict.guestCart && (
            <div className="p-4 rounded-2xl border border-ticket-burgundy/30 bg-ticket-ivory/70 space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-ticket-burgundy">
                Current Selected Tickets
              </span>
              <h4 className="font-playfair font-bold text-base text-ticket-charcoal">
                {cartConflict.guestCart.event?.title}
              </h4>
              <p className="text-xs text-ticket-charcoal/70">
                {cartConflict.guestCart.seats?.length > 0
                  ? `Seats: ${cartConflict.guestCart.seats.join(', ')}`
                  : `${cartConflict.guestCart.totalQuantity} Ticket(s)`}{' '}
                · Total: <strong>AED {cartConflict.guestCart.pricing?.totalAed}</strong>
              </p>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => resolveConflict('keep_guest')}
                className="w-full py-2.5 bg-ticket-burgundy text-white text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-[#601822] transition-colors cursor-pointer"
              >
                Keep Current Selection
              </button>
            </div>
          )}

          {cartConflict.accountCart && (
            <div className="p-4 rounded-2xl border border-ticket-beige bg-white space-y-3">
              <span className="text-[10px] font-bold uppercase tracking-wider text-ticket-charcoal/60">
                Saved Account Reservation
              </span>
              <h4 className="font-playfair font-bold text-base text-ticket-charcoal">
                {cartConflict.accountCart.event?.title}
              </h4>
              <p className="text-xs text-ticket-charcoal/70">
                {cartConflict.accountCart.seats?.length > 0
                  ? `Seats: ${cartConflict.accountCart.seats.join(', ')}`
                  : `${cartConflict.accountCart.totalQuantity} Ticket(s)`}{' '}
                · Total: <strong>AED {cartConflict.accountCart.pricing?.totalAed}</strong>
              </p>
              <button
                type="button"
                disabled={isMutating}
                onClick={() => resolveConflict('keep_account')}
                className="w-full py-2.5 bg-ticket-ivory border border-ticket-beige text-ticket-charcoal text-xs font-bold uppercase tracking-wider rounded-xl hover:border-ticket-burgundy transition-colors cursor-pointer"
              >
                Restore Account Cart
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  // 2. Reservation Expired State (Requirement 20)
  if (expiredNotice && !cart) {
    return (
      <div className="bg-ticket-white border border-amber-200 rounded-3xl p-8 text-center max-w-xl mx-auto shadow-sm space-y-5">
        <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200 text-amber-700 mx-auto flex items-center justify-center">
          <Clock size={28} />
        </div>
        <div className="space-y-2">
          <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal">
            Your Seat Reservation Has Expired
          </h3>
          <p className="text-sm text-ticket-charcoal/70 leading-relaxed max-w-md mx-auto">
            {expiredNotice.message || 'Your selected seats have been released. Please select your tickets again to continue.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleSelectAgain}
          className="px-7 py-3.5 bg-ticket-burgundy text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-md hover:bg-[#601822] transition-all inline-flex items-center gap-2 cursor-pointer"
        >
          <Ticket size={16} />
          <span>SELECT TICKETS AGAIN</span>
        </button>
      </div>
    );
  }

  // 3. Empty Cart State (Requirement 8)
  if (!cart || !cart.items || cart.items.length === 0) {
    return (
      <div className="bg-ticket-white border border-ticket-beige/80 rounded-3xl p-8 sm:p-10 text-center max-w-xl mx-auto shadow-sm space-y-6">
        <div className="w-16 h-16 rounded-full bg-ticket-ivory border border-ticket-beige text-ticket-burgundy mx-auto flex items-center justify-center">
          <ShoppingBag size={28} />
        </div>

        <div className="space-y-2">
          <h3 className="font-playfair text-2xl sm:text-3xl font-bold text-ticket-charcoal">
            {isRtl ? 'تجربتك القادمة بانتظارك' : 'Your Next Experience Awaits'}
          </h3>
          <p className="text-sm text-ticket-charcoal/65 leading-relaxed max-w-md mx-auto">
            {isRtl
              ? 'سلتك فارغة حالياً. استكشف أحدث الأفلام والعروض الحية والتجارب الاستثنائية.'
              : 'Your cart is currently empty. Explore upcoming movies, live shows and unforgettable experiences.'}
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
          <button
            type="button"
            onClick={handleGoToEvents}
            className="w-full sm:w-auto px-8 py-3.5 bg-ticket-burgundy text-white text-xs font-bold uppercase tracking-widest rounded-xl shadow-md hover:bg-[#601822] transition-all inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>EXPLORE EVENTS</span>
            <ArrowRight size={15} className="rtl:rotate-180" />
          </button>

          <button
            type="button"
            disabled
            aria-disabled="true"
            className="w-full sm:w-auto px-6 py-3.5 bg-neutral-100 text-neutral-400 border border-neutral-200 text-xs font-bold uppercase tracking-widest rounded-xl cursor-not-allowed"
          >
            Checkout Disabled
          </button>
        </div>
      </div>
    );
  }

  const isLowTime = remainingSeconds > 0 && remainingSeconds <= 120;
  const { event, items, pricing, appliedPromo, promoNotice, totalQuantity } = cart;
  const isAssignedSeating = cart.seatingMode !== 'general_admission';

  return (
    <div className="space-y-6">
      {/* Live Reservation Countdown Banner */}
      <div
        className={`rounded-2xl border p-4 flex flex-wrap items-center justify-between gap-3 ${
          isLowTime
            ? 'bg-red-50 border-red-200 text-red-900'
            : 'bg-amber-50/90 border-amber-200 text-amber-900'
        }`}
      >
        <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
          <Clock size={18} className={isLowTime ? 'text-red-600 animate-pulse' : 'text-amber-700'} />
          <span>
            {isRtl
              ? 'مقاعدك محجوزة لمدة:'
              : 'Tickets held exclusively while you complete checkout:'}
          </span>
        </div>
        <span className="font-mono text-sm sm:text-base font-extrabold px-3 py-1 rounded-full bg-white border border-current/20 shadow-2xs ltr-lock" dir="ltr">
          {formatCountdown(remainingSeconds)}
        </span>
      </div>

      {/* Inline Validation / Promo Revalidation Errors */}
      {(cartError || promoNotice) && (
        <div className="bg-amber-50 border border-amber-300 text-amber-900 rounded-2xl p-4 text-xs flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle size={16} className="shrink-0 mt-0.5 text-amber-700" />
            <span>{cartError || promoNotice}</span>
          </div>
          {cartError && (
            <button type="button" onClick={clearError} className="text-amber-700 hover:text-black">
              <X size={15} />
            </button>
          )}
        </div>
      )}

      {/* Main Layout: Responsive Grid (Side-by-side desktop on /cart, stacked on mobile or drawer) */}
      <div className={`grid grid-cols-1 ${compact ? '' : 'lg:grid-cols-12'} gap-6 items-start`}>
        {/* Left: Event Info & Selected Tickets List */}
        <div className={`${compact ? '' : 'lg:col-span-7'} space-y-4`}>
          {/* Event Header Card */}
          <div className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-4 sm:p-5 shadow-sm flex gap-4 items-start">
            <img
              src={event.image}
              alt={event.title}
              className="w-20 sm:w-24 h-28 sm:h-32 object-cover rounded-xl border border-ticket-beige shrink-0 shadow-sm no-mirror"
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-widest text-ticket-burgundy block">
                {event.category}
              </span>
              <h3 className="font-playfair text-lg sm:text-xl font-bold text-ticket-charcoal leading-snug">
                {event.title}
              </h3>
              <div className="text-xs text-ticket-charcoal/70 flex flex-wrap items-center gap-x-3 gap-y-1 pt-0.5">
                <span className="inline-flex items-center gap-1">
                  <Calendar size={13} className="text-ticket-burgundy shrink-0" />
                  {formatGstDate(event.date)} · {formatGstTime(event.showtime)} GST
                </span>
                <span className="inline-flex items-center gap-1">
                  <MapPin size={13} className="text-ticket-burgundy shrink-0" />
                  {event.venue}, {event.city}
                </span>
              </div>

              {/* Edit Tickets / Clear All Controls */}
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <button
                  type="button"
                  disabled={isMutating}
                  onClick={handleEditTicketsClick}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-ticket-ivory border border-ticket-burgundy/25 text-ticket-burgundy hover:bg-ticket-burgundy hover:text-white text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                >
                  <Edit3 size={13} />
                  <span>Edit Tickets</span>
                </button>

                <button
                  type="button"
                  disabled={isMutating}
                  onClick={() => setConfirmClearOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white border border-ticket-beige text-ticket-charcoal/65 hover:text-red-700 hover:border-red-200 hover:bg-red-50 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                >
                  <Trash2 size={13} />
                  <span>Remove All</span>
                </button>
              </div>
            </div>
          </div>

          {/* Remove Entire Event Confirmation Prompt (Requirement 7) */}
          <AnimatePresence>
            {confirmClearOpen && (
              <motion.div
                initial={{ opacity: 0, y: -6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                className="p-4 rounded-2xl bg-red-50 border border-red-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="text-xs text-red-900">
                  <strong className="block text-sm mb-0.5">Remove these tickets from your cart?</strong>
                  <span>All currently held seats and tickets for this event will be immediately released.</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmClearOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-white border border-red-200 text-xs font-semibold text-ticket-charcoal hover:bg-neutral-50 cursor-pointer"
                  >
                    Keep Tickets
                  </button>
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={handleConfirmClearAll}
                    className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-xs font-bold hover:bg-red-700 cursor-pointer disabled:opacity-50"
                  >
                    Yes, Remove All
                  </button>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Individual Ticket / Seat Line Items */}
          <div className="bg-ticket-white border border-ticket-beige/80 rounded-2xl divide-y divide-ticket-beige/50 shadow-sm overflow-hidden">
            {items.map((item) => (
              <motion.div
                layout
                key={item.id}
                className="p-4 sm:p-5 flex items-center justify-between gap-4 hover:bg-ticket-ivory/40 transition-colors"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-sm text-ticket-charcoal">
                      {item.categoryName}
                    </span>
                    {item.seat && (
                      <span className="px-2.5 py-0.5 rounded-full bg-ticket-burgundy text-white text-[11px] font-bold font-mono ltr-lock" dir="ltr">
                        Seat {item.seat}
                      </span>
                    )}
                    {item.section && (
                      <span className="text-[11px] px-2 py-0.5 rounded-full bg-ticket-ivory border border-ticket-beige text-ticket-charcoal/70">
                        {item.section}
                      </span>
                    )}
                  </div>

                  <div className="text-xs text-ticket-charcoal/60 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                    {item.row && <span>Row {item.row}</span>}
                    <span>Unit: {formatPrice(item.unitPriceAed, { decimals: 2 })}</span>
                    {isAssignedSeating ? (
                      <span>Qty: 1</span>
                    ) : (
                      <span className="font-medium text-ticket-charcoal">Qty: {item.quantity}</span>
                    )}
                  </div>
                </div>

                {/* Right Controls: GA Minus/Plus OR Assigned Seat Remove + Subtotal */}
                <div className="flex items-center gap-3 sm:gap-4 shrink-0">
                  {!isAssignedSeating && (
                    <div className="flex items-center gap-1.5 bg-ticket-ivory border border-ticket-beige rounded-xl p-1">
                      <button
                        type="button"
                        disabled={isMutating}
                        onClick={() => updateGaQuantity({ ticketTypeId: item.ticketTypeId, delta: -1 })}
                        aria-label={`Decrease quantity for ${item.categoryName}`}
                        className="w-7 h-7 rounded-lg bg-white text-ticket-charcoal hover:bg-ticket-beige/40 flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        <Minus size={13} />
                      </button>
                      <span className="w-6 text-center text-xs font-bold font-mono">{item.quantity}</span>
                      <button
                        type="button"
                        disabled={isMutating || totalQuantity >= (event.maxTicketsPerBooking || 8)}
                        onClick={() => updateGaQuantity({ ticketTypeId: item.ticketTypeId, delta: 1 })}
                        aria-label={`Increase quantity for ${item.categoryName}`}
                        className="w-7 h-7 rounded-lg bg-white text-ticket-charcoal hover:bg-ticket-beige/40 flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer"
                      >
                        <Plus size={13} />
                      </button>
                    </div>
                  )}

                  <div className={isRtl ? 'text-left' : 'text-right'}>
                    <span className="font-playfair font-bold text-sm sm:text-base text-ticket-burgundy block">
                      {formatPrice(item.subtotalAed, { decimals: 2 })}
                    </span>
                    {isConverted && (
                      <span className="text-[10px] font-mono text-ticket-charcoal/45">
                        AED {item.subtotalAed}
                      </span>
                    )}
                  </div>

                  {isAssignedSeating ? (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => removeSeat(item.seat)}
                      aria-label={`Remove Seat ${item.seat}`}
                      title={`Remove Seat ${item.seat}`}
                      className="p-2 rounded-xl border border-ticket-beige/80 text-ticket-charcoal/50 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 size={15} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isMutating}
                      onClick={() => updateGaQuantity({ ticketTypeId: item.ticketTypeId, quantity: 0 })}
                      aria-label={`Remove ${item.categoryName}`}
                      className="p-2 rounded-xl border border-ticket-beige/80 text-ticket-charcoal/50 hover:text-red-700 hover:border-red-200 hover:bg-red-50 transition-colors cursor-pointer disabled:opacity-40"
                    >
                      <Trash2 size={15} />
                    </button>
                  )}
                </div>
              </motion.div>
            ))}

            {isAssignedSeating && (
              <div className="px-4 py-3 bg-ticket-ivory/50 text-[11px] text-ticket-charcoal/65 flex items-center justify-between gap-2">
                <span>Need more seats or want a different section?</span>
                <button
                  type="button"
                  onClick={handleEditTicketsClick}
                  className="text-ticket-burgundy font-bold hover:underline cursor-pointer"
                >
                  + Add / Change Seats on Seat Map
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right: Promo Code & Dynamic Order Summary */}
        <div className={`${compact ? '' : 'lg:col-span-5'}`}>
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-5 sm:p-6 shadow-md space-y-5 sticky top-28">
            <h4 className="font-playfair text-xl font-bold text-ticket-charcoal border-b border-ticket-beige/60 pb-3">
              Order Summary
            </h4>

            {/* Promo Code Form */}
            <div className="space-y-2">
              <label className="text-[11px] uppercase tracking-wider font-bold text-ticket-charcoal/60 flex items-center gap-1.5">
                <Tag size={12} className="text-ticket-burgundy" /> Promo Code
              </label>
              <form onSubmit={handlePromoSubmit} className="flex gap-2">
                <input
                  type="text"
                  value={promoInput}
                  onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                  placeholder={appliedPromo || 'Enter code (e.g. WELCOME10)'}
                  disabled={Boolean(appliedPromo) || isMutating}
                  className="flex-1 px-3 py-2 text-xs font-mono uppercase border border-ticket-beige rounded-xl bg-ticket-ivory/60 focus:outline-none focus:border-ticket-burgundy"
                />
                {appliedPromo ? (
                  <button
                    type="button"
                    disabled={isMutating}
                    onClick={removePromo}
                    className="px-3 py-2 text-xs font-bold text-red-600 bg-red-50 hover:bg-red-100 rounded-xl transition-colors cursor-pointer"
                  >
                    Remove
                  </button>
                ) : (
                  <button
                    type="submit"
                    disabled={isMutating || !promoInput.trim()}
                    className="px-4 py-2 text-xs font-bold text-white bg-ticket-burgundy hover:bg-[#601822] disabled:opacity-40 rounded-xl transition-colors cursor-pointer"
                  >
                    Apply
                  </button>
                )}
              </form>
              {appliedPromo && (
                <p className="text-[11px] text-emerald-700 font-semibold">
                  ✓ Promo code applied successfully. (<strong>{appliedPromo}</strong>)
                </p>
              )}
              {promoMessage && (
                <p className={`text-[11px] font-medium ${promoMessage.type === 'error' ? 'text-red-600' : 'text-emerald-700'}`}>
                  {promoMessage.text}
                </p>
              )}
            </div>

            {/* Price Breakdown */}
            <div className="space-y-2.5 text-xs sm:text-sm border-t border-ticket-beige/60 pt-4">
              <div className="flex justify-between text-ticket-charcoal/75">
                <span>Tickets ({totalQuantity}) Subtotal</span>
                <span className="font-mono font-semibold">{formatPrice(pricing.subtotalAed, { decimals: 2 })}</span>
              </div>

              {pricing.discountAed > 0 && (
                <div className="flex justify-between text-emerald-700 font-semibold">
                  <span>Promo Discount ({appliedPromo})</span>
                  <span className="font-mono">-{formatPrice(pricing.discountAed, { decimals: 2 })}</span>
                </div>
              )}

              <div className="flex justify-between text-ticket-charcoal/75">
                <span>Service / Booking Fee</span>
                <span className="font-mono">{formatPrice(pricing.feeAed || 0, { decimals: 2 })}</span>
              </div>

              <div className="flex justify-between text-ticket-charcoal/75">
                <span>Taxable Amount</span>
                <span className="font-mono">
                  {formatPrice(
                    pricing.taxableAed ??
                      (pricing.vatInclusive
                        ? Math.max(0, Number(pricing.totalAed || 0) - Number(pricing.vatAed || 0))
                        : Math.max(0, Number(pricing.subtotalAed || 0) - Number(pricing.discountAed || 0) + Number(pricing.feeAed || 0))),
                    { decimals: 2 }
                  )}
                </span>
              </div>

              <div className="flex justify-between text-ticket-charcoal/75">
                <span>VAT ({Math.round(Number(pricing.vatRate ?? 0.05) * 100)}%{pricing.vatInclusive ? ' Included' : ''})</span>
                <span className="font-mono">{formatPrice(pricing.vatAed, { decimals: 2 })}</span>
              </div>

              <div className="flex justify-between items-baseline pt-3 border-t border-ticket-beige text-base font-bold text-ticket-charcoal">
                <span>{isConverted ? 'Indicative Total' : 'Total Payable'}</span>
                <div className={isRtl ? 'text-left' : 'text-right'}>
                  <span className="font-playfair text-2xl font-extrabold text-ticket-burgundy block">
                    {formatPrice(pricing.totalAed, { decimals: 2 })}
                  </span>
                  {isConverted && (
                    <span className="text-[11px] font-mono font-normal text-ticket-charcoal/55">
                      Authoritative Checkout: {formatAed(pricing.totalAed)}
                    </span>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              disabled={isMutating || totalQuantity <= 0 || remainingSeconds <= 0}
              onClick={handleCheckoutClick}
              className="w-full py-4 bg-ticket-burgundy text-white font-bold rounded-2xl shadow-lg hover:bg-[#601822] disabled:opacity-40 disabled:cursor-not-allowed transition-all text-xs sm:text-sm uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer"
            >
              <ShieldCheck size={18} />
              <span>Proceed to Checkout ({formatAed(pricing.totalAed)})</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
