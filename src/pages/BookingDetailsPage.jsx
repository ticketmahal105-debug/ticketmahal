import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, MapPin, Calendar, Clock, User, Download, Mail, Phone, MessageCircle,
  Send, XCircle, Loader2, CheckCircle2, AlertCircle, ShieldAlert
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { CONTACT_CONFIG } from '../config/contactConfig';
import {
  getBookingByNumber,
  getBookingTickets,
  customerResendTickets,
  requestCustomerCancellation,
} from '../services/bookingsService';
import Navbar from '../components/Navbar';
import BookingStatusBadge from '../components/bookings/BookingStatusBadge';
import PaymentStatusBadge from '../components/bookings/PaymentStatusBadge';
import PriceBreakdown from '../components/bookings/PriceBreakdown';
import BookingTickets from '../components/bookings/BookingTickets';
import { formatGstDate, formatGstTime, formatGstFull } from '../utils/dateUtils';
import { formatAed } from '../utils/pricingUtils';
import { evaluateCancellationEligibility } from '../utils/cancellationUtils';
import { usePageSeo } from '../utils/seoUtils';

const CANCELLATION_REASONS = [
  'Change of plans / Schedule conflict',
  'Booked wrong date, showtime, or seats',
  'Unable to attend due to travel / emergency',
  'Duplicate booking submitted',
  'Other reason',
];

const BookingDetailsPage = () => {
  usePageSeo({ title: 'Booking Details | Ticket Mahal', noindex: true });
  const { bookingNumber } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  
  const [booking, setBooking] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [ticketsLoading, setTicketsLoading] = useState(true);
  const [error, setError] = useState(null);

  const [resending, setResending] = useState(false);
  const [actionFeedback, setActionFeedback] = useState(null);

  // Cancellation request modal state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReasonPreset, setCancelReasonPreset] = useState(CANCELLATION_REASONS[0]);
  const [cancelReasonNotes, setCancelReasonNotes] = useState('');
  const [submittingCancel, setSubmittingCancel] = useState(false);

  useEffect(() => {
    const fetchDetails = async () => {
      if (!user || !bookingNumber) return;
      try {
        setLoading(true);
        const { data, error: fetchError } = await getBookingByNumber(bookingNumber, user.id);
        if (fetchError) throw fetchError;
        if (!data) throw new Error('Booking not found');
        
        setBooking(data);
        
        // Fetch related tickets
        setTicketsLoading(true);
        const { data: ticketsData } = await getBookingTickets(data.id);
        setTickets(ticketsData || []);
      } catch (err) {
        console.error('Error fetching booking details:', err);
        setError('We couldn\'t load your booking details.');
      } finally {
        setLoading(false);
        setTicketsLoading(false);
      }
    };
    
    fetchDetails();
  }, [user, bookingNumber]);

  if (loading) {
    return (
      <div className="bg-premium-noise min-h-screen pt-32 px-6 flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="bg-premium-noise min-h-screen pt-32 px-6 flex flex-col items-center justify-center text-center">
        <h2 className="font-playfair text-2xl text-ticket-charcoal font-semibold mb-2">Booking Not Found</h2>
        <p className="text-ticket-charcoal/60 mb-6">{error || 'This booking does not exist or you do not have access to it.'}</p>
        <button onClick={() => navigate('/bookings')} className="px-6 py-2.5 bg-ticket-charcoal text-ticket-white rounded-full text-sm font-medium hover:bg-ticket-charcoal/90">
          Back to My Bookings
        </button>
      </div>
    );
  }

  const event = booking.events;
  const eligibility = evaluateCancellationEligibility(booking, tickets, event);
  const canCustomerResend = booking.booking_status !== 'cancelled' && booking.booking_status !== 'refunded';

  const handleResendTickets = async () => {
    if (resending || !canCustomerResend) return;
    setResending(true);
    setActionFeedback(null);
    try {
      const res = await customerResendTickets(booking.booking_number);
      setActionFeedback({
        type: 'success',
        text: `Your original E-Tickets have been accepted for delivery to ${res.maskedRecipient || 'your email address'}. (Status: ${res.emailStatus || 'accepted'})`,
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err.message || 'Unable to resend your E-Tickets right now.',
      });
    } finally {
      setResending(false);
    }
  };

  const handleSubmitCancellationRequest = async (e) => {
    e.preventDefault();
    if (submittingCancel) return;
    const composedReason = cancelReasonNotes.trim()
      ? `${cancelReasonPreset}: ${cancelReasonNotes.trim()}`
      : cancelReasonPreset;
    setSubmittingCancel(true);
    setActionFeedback(null);
    try {
      const res = await requestCustomerCancellation(booking.booking_number, composedReason);
      if (res.booking) setBooking(res.booking);
      setShowCancelModal(false);
      setCancelReasonNotes('');
      setActionFeedback({
        type: 'success',
        text: 'Your cancellation request has been submitted for administrator review. Your booking remains pending until confirmed by email.',
      });
    } catch (err) {
      setActionFeedback({
        type: 'error',
        text: err.message || 'Unable to submit cancellation request.',
      });
    } finally {
      setSubmittingCancel(false);
    }
  };

  const formatDate = (dateStr) => formatGstDate(dateStr);
  const formatTime = (timeStr) => (timeStr ? `${formatGstTime(timeStr)} GST` : null);
  
  const getFullName = () => {
    const first = user?.user_metadata?.first_name || '';
    const last = user?.user_metadata?.last_name || '';
    return `${first} ${last}`.trim() || user?.email?.split('@')[0] || 'Guest';
  };

  return (
    <div className="bg-premium-noise min-h-screen selection:bg-ticket-burgundy/30 selection:text-charcoal pt-36 sm:pt-40 md:pt-44 px-6 pb-24 font-sans">
      <Navbar />
      <div className="max-w-4xl mx-auto">
        
        {/* Header */}
        <div className="mb-8 flex flex-col gap-4">
          <button onClick={() => navigate('/bookings')} className="flex items-center gap-2 text-sm text-ticket-charcoal/60 hover:text-ticket-burgundy transition-colors w-fit">
            <ArrowLeft size={16} /> Back to My Bookings
          </button>
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide">
                Booking <span className="font-mono text-2xl">{booking.booking_number}</span>
              </h1>
              <p className="text-sm text-ticket-charcoal/50 mt-1 font-mono">
                Booked on {formatGstFull(booking.purchased_at || booking.created_at)}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <BookingStatusBadge status={booking.booking_status} />
              <PaymentStatusBadge status={booking.payment_status} />
              {booking.cancellation_status === 'requested' && booking.booking_status !== 'cancelled' && (
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold uppercase tracking-wider bg-amber-50 text-amber-800 border border-amber-200">
                  Cancellation Pending Review
                </span>
              )}
            </div>
          </div>

          {actionFeedback && (
            <div
              role="status"
              className={`px-4 py-3 rounded-2xl border text-xs sm:text-sm flex items-start gap-2.5 ${
                actionFeedback.type === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
              }`}
            >
              {actionFeedback.type === 'success' ? (
                <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-700" />
              ) : (
                <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-700" />
              )}
              <span>{actionFeedback.text}</span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          
          {/* Main Column */}
          <div className="md:col-span-2 flex flex-col gap-8">
            
            {/* Event Info */}
            <div className="bg-ticket-white border border-ticket-beige rounded-3xl overflow-hidden shadow-sm">
              <div className="h-48 w-full bg-ticket-beige/30">
                {event?.event_image && (
                  <img src={event.event_image} alt={event.event_name} className="w-full h-full object-cover" />
                )}
              </div>
              <div className="p-6">
                <h2 className="font-playfair text-2xl font-semibold text-ticket-charcoal mb-4">{event?.event_name}</h2>
                <div className="flex flex-col gap-3 text-sm text-ticket-charcoal/70">
                  <div className="flex items-center gap-3"><Calendar size={16} className="text-ticket-burgundy" /> {formatDate(event?.event_date)}</div>
                  <div className="flex items-center gap-3"><Clock size={16} className="text-ticket-burgundy" /> {formatTime(event?.start_time)} {event?.end_time ? `– ${formatTime(event.end_time)}` : ''}</div>
                  <div className="flex items-center gap-3"><MapPin size={16} className="text-ticket-burgundy" /> {event?.venue_name}{event?.city ? `, ${event.city}` : ''}</div>
                </div>
              </div>
            </div>

            {/* Related Tickets */}
            <BookingTickets tickets={tickets} loading={ticketsLoading} />

            {/* Customer Info */}
            <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-6 shadow-sm">
              <h3 className="font-playfair text-xl font-semibold text-ticket-charcoal mb-4">Customer Information</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="flex items-center gap-3 text-ticket-charcoal/70"><User size={16} className="text-ticket-charcoal/40" /> <span className="font-medium text-ticket-charcoal">{getFullName()}</span></div>
                <div className="flex items-center gap-3 text-ticket-charcoal/70"><Mail size={16} className="text-ticket-charcoal/40" /> <span>{user?.email}</span></div>
                {user?.user_metadata?.phone && (
                  <div className="flex items-center gap-3 text-ticket-charcoal/70"><Phone size={16} className="text-ticket-charcoal/40" /> <span>{user.user_metadata.phone}</span></div>
                )}
              </div>
            </div>

          </div>

          {/* Sidebar Column */}
          <div className="flex flex-col gap-6">
            <PriceBreakdown booking={booking} />
            
            {/* Payment Info */}
            <div className="bg-ticket-ivory border border-ticket-beige/60 rounded-2xl p-5 shadow-sm">
              <h4 className="font-playfair text-lg text-ticket-charcoal font-semibold mb-3">Payment Info</h4>
              <div className="flex flex-col gap-2 text-sm text-ticket-charcoal/70">
                <div className="flex justify-between"><span>Method</span> <span className="font-medium text-ticket-charcoal">{booking.payment_provider || 'Credit Card'}</span></div>
                <div className="flex justify-between"><span>Status</span> <span className="font-medium text-ticket-charcoal capitalize">{booking.payment_status}</span></div>
                {booking.payment_reference && (
                  <div className="flex justify-between"><span>Ref</span> <span className="font-mono text-xs">{booking.payment_reference}</span></div>
                )}
              </div>
            </div>

            {/* E-Tickets, Resend & Cancellation Actions */}
            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={() => navigate(`/my-tickets/${booking.booking_number}`)}
                className="w-full flex items-center justify-center gap-2 py-3 bg-ticket-burgundy text-white rounded-2xl text-sm font-semibold hover:bg-[#601822] transition-colors cursor-pointer shadow-sm"
              >
                <Download size={16} /> View / Download E-Tickets
              </button>

              {canCustomerResend && (
                <button
                  type="button"
                  onClick={handleResendTickets}
                  disabled={resending}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-ticket-white border border-ticket-beige rounded-2xl text-sm font-medium text-ticket-burgundy hover:bg-ticket-ivory transition-colors cursor-pointer disabled:opacity-50"
                >
                  {resending ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
                  {resending ? 'Sending E-Ticket...' : 'Resend E-Ticket'}
                </button>
              )}

              {eligibility.eligible ? (
                <button
                  type="button"
                  onClick={() => setShowCancelModal(true)}
                  className="w-full flex items-center justify-center gap-2 py-2.5 bg-ticket-white border border-rose-200 rounded-2xl text-sm font-medium text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                >
                  <XCircle size={15} /> Request Cancellation
                </button>
              ) : booking.booking_status !== 'cancelled' && (
                <div className="bg-ticket-ivory border border-ticket-beige/70 rounded-2xl p-4 text-xs text-ticket-charcoal/70 space-y-1">
                  <div className="font-semibold text-ticket-charcoal flex items-center gap-1.5">
                    <ShieldAlert size={14} className="text-ticket-burgundy shrink-0" />
                    <span>
                      {booking.cancellation_status === 'requested'
                        ? 'Cancellation Request Pending'
                        : 'Cancellation Unavailable'}
                    </span>
                  </div>
                  <p className="leading-relaxed">{eligibility.reason}</p>
                </div>
              )}

              {booking.cancellation_status === 'rejected' && booking.cancellation_rejection_reason && (
                <div className="bg-stone-50 border border-stone-200 rounded-2xl p-4 text-xs text-stone-700 space-y-1">
                  <div className="font-semibold text-stone-900">Previous Cancellation Request Declined</div>
                  <p>{booking.cancellation_rejection_reason}</p>
                </div>
              )}
            </div>

            {/* Support Concierge */}
            <div className="bg-ticket-white border border-ticket-beige/70 rounded-2xl p-5 shadow-sm space-y-2 text-xs">
              <h4 className="font-playfair text-base font-semibold text-ticket-charcoal">Need Assistance?</h4>
              <p className="text-ticket-charcoal/65 font-light">Our concierge is here to assist with your booking.</p>
              <div className="pt-2 flex flex-col gap-2 font-medium">
                <a href={CONTACT_CONFIG.phoneTel} className="flex items-center gap-2 text-ticket-burgundy hover:underline">
                  <Phone size={14} /> <span>{CONTACT_CONFIG.phoneCleanDisplay}</span>
                </a>
                <a href={CONTACT_CONFIG.supportEmailMailto} className="flex items-center gap-2 text-ticket-burgundy hover:underline">
                  <Mail size={14} /> <span>{CONTACT_CONFIG.supportEmail}</span>
                </a>
                <a href={CONTACT_CONFIG.whatsAppUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-emerald-700 hover:underline">
                  <MessageCircle size={14} /> <span>Chat on WhatsApp</span>
                </a>
              </div>
            </div>

          </div>

        </div>
      </div>

      {/* Request Booking Cancellation Dialog */}
      {showCancelModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="cancel-req-title"
        >
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="cancel-req-title" className="font-playfair text-2xl font-bold text-ticket-burgundy">
                  Request Booking Cancellation
                </h2>
                <p className="text-xs text-ticket-charcoal/60 mt-1">
                  Booking #{booking.booking_number} &bull; Pending administrator approval
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowCancelModal(false)}
                className="text-xs text-ticket-charcoal/50 hover:text-ticket-charcoal px-2 py-1 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="bg-ticket-ivory border border-ticket-beige/70 rounded-2xl p-4 text-xs space-y-1.5 text-ticket-charcoal/80">
              <div><strong>Event:</strong> {event?.event_name || 'Ticket Mahal Event'}</div>
              <div>
                <strong>Selected Tickets:</strong>{' '}
                {tickets.length > 0
                  ? tickets.map((t) => `${t.ticket_number}${t.seat ? ` (${t.seat})` : ''}`).join(', ')
                  : `${booking.quantity || 1} ticket(s)`}
              </div>
              <div><strong>Original Booking Amount:</strong> {formatAed(booking.total_amount)}</div>
              <div className="pt-1.5 border-t border-ticket-beige/60 text-ticket-burgundy leading-relaxed">
                <strong>Policy &amp; Refund Disclosure:</strong> {eligibility.refundNote}
              </div>
            </div>

            <form onSubmit={handleSubmitCancellationRequest} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-ticket-charcoal/60 mb-1">
                  Cancellation Reason
                </label>
                <select
                  value={cancelReasonPreset}
                  onChange={(e) => setCancelReasonPreset(e.target.value)}
                  className="w-full px-3.5 py-2.5 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-burgundy"
                >
                  {CANCELLATION_REASONS.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-ticket-charcoal/60 mb-1">
                  Additional Details (Optional)
                </label>
                <textarea
                  rows={3}
                  value={cancelReasonNotes}
                  onChange={(e) => setCancelReasonNotes(e.target.value)}
                  placeholder="Share any context for the support team..."
                  maxLength={350}
                  className="w-full px-3.5 py-2.5 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-burgundy resize-none"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCancelModal(false)}
                  disabled={submittingCancel}
                  className="px-4 py-2 border border-ticket-beige rounded-xl text-xs font-semibold text-ticket-charcoal hover:bg-ticket-ivory cursor-pointer"
                >
                  Keep Booking
                </button>
                <button
                  type="submit"
                  disabled={submittingCancel}
                  className="px-5 py-2 bg-rose-700 hover:bg-rose-800 text-white rounded-xl text-xs font-bold uppercase tracking-wider inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {submittingCancel && <Loader2 size={14} className="animate-spin" />}
                  {submittingCancel ? 'Submitting...' : 'Submit Cancellation Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default BookingDetailsPage;
