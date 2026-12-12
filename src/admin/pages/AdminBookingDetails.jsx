import { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft, User, Calendar, ShieldCheck, AlertTriangle, Clock,
  Send, Download, ExternalLink, XCircle, CheckCircle2, Mail, RotateCcw, X
} from 'lucide-react';
import { getAdminBookingDetails, getBookingTicketsAdmin } from '../../services/bookingsService';
import { formatGstDateTime } from '../../utils/dateUtils';
import { formatAed } from '../../utils/pricingUtils';
import { downloadTicketPdf } from '../../utils/ticketPdfGenerator';
import { adminFetch } from '../../utils/adminApi';
import { useAuth } from '../../hooks/useAuth';
import { hasPermission, isSuperAdminRole } from '../../utils/rbacUtils';
import { PRODUCTION_ORIGIN } from '../../utils/shareUtils';
import { normalizePhoneForDisplay } from '../../utils/phoneUtils';

const AdminBookingDetails = () => {
  const { bookingNumber } = useParams();
  const navigate = useNavigate();
  const { staffProfile } = useAuth();

  const canCancel = hasPermission(staffProfile, 'cancel_bookings');
  const canResend = hasPermission(staffProfile, 'resend_tickets');
  const canRequestRefund = hasPermission(staffProfile, ['request_refund', 'approve_refund']);
  const canApproveRefund = hasPermission(staffProfile, 'approve_refund');
  const isSuper = isSuperAdminRole(staffProfile?.role);

  const [booking, setBooking] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [emailLogs, setEmailLogs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);

  // Cancellation modal state
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [releaseInventory, setReleaseInventory] = useState(true);
  const [simulateDemoRefund, setSimulateDemoRefund] = useState(false);
  const [notifyCustomer, setNotifyCustomer] = useState(true);
  const [overrideCheckedIn, setOverrideCheckedIn] = useState(false);

  // Resend modal state
  const [showResendModal, setShowResendModal] = useState(false);

  // Reject cancellation modal state
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [rejectReason, setRejectReason] = useState('');

  // Refund status panel
  const [refundStatusInput, setRefundStatusInput] = useState('requested');
  const [refundNotes, setRefundNotes] = useState('');

  const fetchDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: bData, emailLogs: logs = [], error: bErr } = await getAdminBookingDetails(bookingNumber);
      if (bErr) throw bErr;
      setBooking(bData);
      setEmailLogs(logs);

      if (bData?.booking_number || bData?.id) {
        const { data: tData } = await getBookingTicketsAdmin(bData.booking_number || bData.id);
        setTickets(tData || []);
      }
    } catch (err) {
      console.error(err);
      setError('Failed to fetch booking details.');
    } finally {
      setLoading(false);
    }
  }, [bookingNumber]);

  useEffect(() => {
    fetchDetails();
  }, [fetchDetails]);

  const isDemoBooking = Boolean(
    booking &&
    (booking.payment_status === 'demo_paid' ||
      booking.payment_provider === 'demo' ||
      booking.payment_mode === 'demo')
  );

  const hasCheckedInTickets = tickets.some(
    (t) => t.status === 'used' || t.status === 'checked_in' || Boolean(t.checked_in_at || t.used_at)
  );

  const handleConfirmCancel = async (e) => {
    e.preventDefault();
    if (!cancelReason.trim()) {
      setFeedback({ type: 'error', text: 'Please provide a cancellation reason.' });
      return;
    }
    setUpdating(true);
    setFeedback(null);
    try {
      const res = await adminFetch('/api/admin-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancel_booking',
          booking_number: booking.booking_number,
          reason: cancelReason.trim(),
          releaseInventory,
          simulateDemoRefund: isDemoBooking && simulateDemoRefund,
          notifyCustomer,
          overrideCheckedIn,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Cancellation failed.');
      }
      setShowCancelModal(false);
      setCancelReason('');
      setFeedback({
        type: 'success',
        text: `Booking ${booking.booking_number} cancelled. QR passes invalidated.${json.emailResult?.sent ? ' Cancellation notice dispatched via Resend.' : ''}`,
      });
      await fetchDetails();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setUpdating(false);
    }
  };

  const handleConfirmResend = async () => {
    setUpdating(true);
    setFeedback(null);
    try {
      const res = await adminFetch('/api/admin-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resend_tickets',
          booking_number: booking.booking_number,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Resend failed.');
      }
      setShowResendModal(false);
      setFeedback({
        type: 'success',
        text: `Original E-Tickets resent to ${booking.customer_email || booking.profiles?.email}. Resend ID: ${json.resendMessageId || 'Accepted'}.`,
      });
      await fetchDetails();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setUpdating(false);
    }
  };

  const handleConfirmRejectCancellation = async (e) => {
    e.preventDefault();
    if (!rejectReason.trim()) {
      setFeedback({ type: 'error', text: 'Please provide a reason for rejecting this cancellation request.' });
      return;
    }
    setUpdating(true);
    setFeedback(null);
    try {
      const res = await adminFetch('/api/admin-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'reject_cancellation',
          booking_number: booking.booking_number,
          reason: rejectReason.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Failed to reject cancellation request.');
      }
      setShowRejectModal(false);
      setRejectReason('');
      setFeedback({
        type: 'success',
        text: `Cancellation request for ${booking.booking_number} declined and customer notified.`,
      });
      await fetchDetails();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setUpdating(false);
    }
  };

  const handleRefundStatusUpdate = async (e) => {
    e.preventDefault();
    setUpdating(true);
    setFeedback(null);
    try {
      const res = await adminFetch('/api/admin-bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'manage_refund',
          booking_number: booking.booking_number,
          nextStatus: refundStatusInput,
          notes: refundNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Refund status update failed.');
      }
      setFeedback({ type: 'success', text: `Refund tracking state updated to "${json.booking?.refund_status}".` });
      await fetchDetails();
    } catch (err) {
      setFeedback({ type: 'error', text: err.message });
    } finally {
      setUpdating(false);
    }
  };

  const handleDownloadReceipt = async () => {
    if (!booking || tickets.length === 0) return;
    await downloadTicketPdf({
      ticket: tickets[0],
      booking,
      user: {
        email: booking.customer_email || booking.profiles?.email,
        user_metadata: { full_name: booking.customer_name },
      },
    });
  };

  if (loading) {
    return (
      <div className="flex justify-center py-20">
        <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="text-center py-20 bg-ticket-white border border-ticket-beige/60 rounded-3xl shadow-sm">
        <p className="text-red-500 font-medium mb-4">{error || 'Booking not found'}</p>
        <button onClick={() => navigate('/admin/bookings')} className="px-5 py-2.5 bg-ticket-charcoal text-ticket-white rounded-full text-sm">
          Back to Bookings
        </button>
      </div>
    );
  }

  const recipientEmail = booking.customer_email || booking.profiles?.email || '—';
  const ticketPortalUrl = booking.access_token
    ? `${typeof window !== 'undefined' && window.location.hostname === 'localhost' ? window.location.origin : PRODUCTION_ORIGIN}/tickets/access/${booking.access_token}`
    : null;

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/admin/bookings')}
            className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all"
          >
            <ArrowLeft size={16} />
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide">
                Booking #{booking.booking_number}
              </h1>
              {isDemoBooking ? (
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
                  DEMO BOOKING
                </span>
              ) : booking.payment_status === 'paid' ? (
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                  REAL PAID BOOKING
                </span>
              ) : null}
              {booking.booking_status === 'cancelled' && (
                <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-red-100 text-red-700 border border-red-300">
                  CANCELLED
                </span>
              )}
            </div>
            <p className="text-ticket-charcoal/60 text-sm mt-0.5">
              Central order dossier, email audit logs, and cancellation/refund controls.
            </p>
          </div>
        </div>

        {/* Top Quick Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {ticketPortalUrl && booking.booking_status !== 'cancelled' && (
            <a
              href={ticketPortalUrl}
              target="_blank"
              rel="noreferrer"
              className="px-4 py-2 bg-white border border-ticket-beige hover:border-ticket-burgundy rounded-xl text-xs font-bold text-ticket-charcoal flex items-center gap-1.5"
            >
              <ExternalLink size={14} /> View Digital E-Tickets
            </a>
          )}
          {tickets.length > 0 && (
            <button
              type="button"
              onClick={handleDownloadReceipt}
              className="px-4 py-2 bg-white border border-ticket-beige hover:border-ticket-burgundy rounded-xl text-xs font-bold text-ticket-charcoal flex items-center gap-1.5 cursor-pointer"
            >
              <Download size={14} /> Download Receipt
            </button>
          )}
          {canResend && booking.booking_status !== 'cancelled' && booking.booking_status !== 'refunded' && (
            <button
              type="button"
              onClick={() => setShowResendModal(true)}
              className="px-4 py-2 bg-ticket-burgundy text-white hover:bg-[#601822] rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Send size={14} /> Resend E-Tickets
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div className={`p-4 rounded-2xl border text-sm flex items-start gap-2.5 ${
          feedback.type === 'error'
            ? 'bg-red-50 border-red-200 text-red-700'
            : 'bg-emerald-50 border-emerald-200 text-emerald-800'
        }`}>
          {feedback.type === 'error' ? <AlertTriangle size={18} className="shrink-0 mt-0.5" /> : <CheckCircle2 size={18} className="shrink-0 mt-0.5" />}
          <span>{feedback.text}</span>
        </div>
      )}

      {booking.cancellation_status === 'requested' && booking.booking_status !== 'cancelled' && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-3xl p-5 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-amber-900">
              Customer Cancellation Request Pending Review
            </div>
            <p className="text-sm text-amber-950 font-medium">
              Reason: &ldquo;{booking.cancellation_reason || 'Customer requested cancellation'}&rdquo;
            </p>
            {booking.cancellation_requested_at && (
              <p className="text-xs font-mono text-amber-800">
                Requested At: {formatGstDateTime(booking.cancellation_requested_at)}
              </p>
            )}
          </div>
          {canCancel && (
            <div className="flex flex-wrap gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowRejectModal(true)}
                className="px-4 py-2 bg-white border border-amber-400 text-amber-900 hover:bg-amber-100 rounded-xl text-xs font-bold cursor-pointer"
              >
                Decline Request
              </button>
              <button
                type="button"
                onClick={() => {
                  setCancelReason(booking.cancellation_reason || 'Customer cancellation approved');
                  if (isDemoBooking) setSimulateDemoRefund(true);
                  setShowCancelModal(true);
                }}
                className="px-4 py-2 bg-red-600 text-white hover:bg-red-700 rounded-xl text-xs font-bold cursor-pointer"
              >
                Approve &amp; Cancel Booking
              </button>
            </div>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left 2 Cols */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          {/* Event & Customer Profile */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="flex gap-4">
              {booking.events?.event_image && (
                <img
                  src={booking.events.event_image}
                  alt={booking.events?.event_name}
                  className="w-16 h-24 object-cover rounded-xl border border-ticket-beige shrink-0"
                />
              )}
              <div>
                <div className="flex items-center gap-2 text-ticket-burgundy text-xs font-semibold uppercase tracking-wider mb-2">
                  <Calendar size={14} />
                  <span>Event Schedule</span>
                </div>
                <h3 className="font-playfair text-xl font-bold text-ticket-charcoal mb-2">{booking.events?.event_name}</h3>
                <div className="space-y-1 text-xs text-ticket-charcoal/70">
                  <p><strong className="text-ticket-charcoal">Event Date:</strong> {booking.events?.event_date || 'Upcoming'}</p>
                  <p><strong className="text-ticket-charcoal">Showtime:</strong> {booking.showtime || '07:30 PM'} GST</p>
                  <p><strong className="text-ticket-charcoal">Venue:</strong> {booking.events?.venue_name || 'Dubai'}, {booking.events?.city || 'UAE'}</p>
                </div>
              </div>
            </div>

            <div className="md:border-l border-ticket-beige/40 md:pl-6">
              <div className="flex items-center gap-2 text-ticket-burgundy text-xs font-semibold uppercase tracking-wider mb-2">
                <User size={14} />
                <span>Customer Information</span>
              </div>
              <h3 className="font-semibold text-ticket-charcoal text-base">
                {booking.customer_name || `${booking.profiles?.first_name || ''} ${booking.profiles?.last_name || ''}`.trim() || 'Guest Customer'}
              </h3>
              <p className="text-sm text-ticket-charcoal/70">{recipientEmail}</p>
              {normalizePhoneForDisplay(booking.customer_phone || booking.profiles?.phone) !== '—' && (
                <p className="text-xs text-ticket-charcoal/60 mt-1 font-mono">
                  Mobile: {normalizePhoneForDisplay(booking.customer_phone || booking.profiles?.phone)}
                </p>
              )}
              <div className="text-xs text-ticket-charcoal/65 mt-2 space-y-1">
                <p>
                  <strong>Checkout Mode:</strong>{' '}
                  {booking.checkout_type === 'guest' || !booking.user_id
                    ? 'Quick Order / Guest Checkout'
                    : `Registered Account (${booking.auth_provider || 'Email/Password'})`}
                </p>
                <p>
                  <strong>Terms &amp; Policy Consent:</strong>{' '}
                  {booking.terms_accepted === true
                    ? `Accepted (${booking.terms_accepted_at ? formatGstDateTime(booking.terms_accepted_at) : 'Recorded'} · Terms ${booking.terms_version || '2026-11-v1'} / Refund ${booking.refund_policy_version || '2026-11-v1'})`
                    : 'Not Recorded (Historical Booking)'}
                </p>
              </div>
            </div>
          </div>

          {/* Booking Activity Timeline */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center gap-2 text-ticket-burgundy text-xs font-semibold uppercase tracking-wider mb-4 border-b border-ticket-beige/40 pb-2">
              <Clock size={15} />
              <span>Booking Lifecycle Timeline (Asia/Dubai · GST)</span>
            </div>

            <div className="relative pl-6 space-y-5 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-ticket-beige/60">
              {booking.created_at && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-ticket-burgundy ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase text-ticket-charcoal">Booking Created</div>
                  <div className="text-xs text-ticket-charcoal/60 font-mono">{formatGstDateTime(booking.created_at)}</div>
                </div>
              )}

              {(booking.purchased_at || booking.confirmed_at) && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-emerald-600 ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase text-emerald-800">
                    {isDemoBooking ? 'Demo Payment Confirmed' : 'Payment Confirmed'}
                  </div>
                  <div className="text-xs text-ticket-charcoal/60 font-mono">
                    {formatGstDateTime(booking.purchased_at || booking.confirmed_at)}
                  </div>
                </div>
              )}

              {tickets.length > 0 && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-ticket-gold ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase text-ticket-charcoal">
                    Tickets Issued ({tickets.length} Pass{tickets.length > 1 ? 'es' : ''})
                  </div>
                  <div className="text-xs text-ticket-charcoal/60 font-mono">
                    {formatGstDateTime(tickets[0]?.created_at || booking.purchased_at || booking.created_at)}
                  </div>
                </div>
              )}

              {booking.cancelled_at && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-red-600 ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase text-red-700">
                    Cancelled by {booking.cancelled_by || 'Admin'}
                  </div>
                  <div className="text-xs text-ticket-charcoal/70 mt-0.5">Reason: {booking.cancellation_reason || '—'}</div>
                  <div className="text-xs text-ticket-charcoal/60 font-mono">{formatGstDateTime(booking.cancelled_at)}</div>
                </div>
              )}
            </div>
          </div>

          {/* Issued Tickets & Check-In State */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-4 border-b border-ticket-beige/40 pb-2">
              Issued Tickets ({tickets.length})
            </h3>
            {tickets.length === 0 ? (
              <p className="text-sm text-ticket-charcoal/50">No tickets generated for this booking.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {tickets.map((ticket) => (
                  <div key={ticket.id || ticket.ticket_number} className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-ticket-ivory/35 border border-ticket-beige/50 rounded-2xl gap-3">
                    <div>
                      <div className="text-sm font-mono font-bold text-ticket-charcoal">{ticket.ticket_number}</div>
                      <div className="text-xs text-ticket-burgundy font-semibold mt-0.5">
                        {ticket.ticket_type || 'Standard'} &bull; {ticket.seat ? `Seat ${ticket.seat}` : 'General Admission'}
                      </div>
                      {(ticket.checked_in_at || ticket.used_at) && (
                        <div className="text-[11px] font-mono text-sky-800 mt-1">
                          Checked in: {formatGstDateTime(ticket.checked_in_at || ticket.used_at)}
                        </div>
                      )}
                    </div>
                    <span className={`px-3 py-1 rounded-full border text-xs font-bold uppercase ${
                      ticket.status === 'cancelled'
                        ? 'bg-red-50 text-red-700 border-red-200'
                        : ticket.status === 'used' || ticket.status === 'checked_in'
                          ? 'bg-sky-50 text-sky-800 border-sky-200'
                          : 'bg-green-50 text-green-700 border-green-200'
                    }`}>
                      {ticket.status || 'valid'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Email Delivery Audit Tracking */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-ticket-burgundy text-xs font-semibold uppercase tracking-wider">
                <Mail size={14} />
                <span>Email Delivery Tracking (Resend · Asia/Dubai GST)</span>
              </div>
              <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${
                (booking.last_email_delivery_status || booking.confirmation_email_status || booking.last_email_status) === 'delivered' ||
                (booking.confirmation_email_status || booking.last_email_status) === 'accepted'
                  ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                  : (booking.confirmation_email_status || booking.last_email_status) === 'bounced' ||
                    (booking.confirmation_email_status || booking.last_email_status) === 'failed'
                    ? 'bg-red-50 text-red-700 border-red-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}>
                {booking.last_email_delivery_status || booking.confirmation_email_status || booking.last_email_status || 'pending'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-ticket-ivory/50 border border-ticket-beige/50 rounded-2xl p-3.5 text-xs">
              <div>
                <span className="text-[10px] uppercase text-ticket-charcoal/50 font-semibold block">Original Send (GST)</span>
                <span className="font-mono text-ticket-charcoal">
                  {booking.confirmation_email_sent_at ? formatGstDateTime(booking.confirmation_email_sent_at) : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-ticket-charcoal/50 font-semibold block">Delivered (GST)</span>
                <span className="font-mono text-ticket-charcoal">
                  {booking.confirmation_email_delivered_at ? formatGstDateTime(booking.confirmation_email_delivered_at) : 'Awaiting Webhook'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-ticket-charcoal/50 font-semibold block">Last Resend (GST)</span>
                <span className="font-mono text-ticket-charcoal">
                  {booking.last_email_sent_at ? formatGstDateTime(booking.last_email_sent_at) : '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase text-ticket-charcoal/50 font-semibold block">Attempts / Resends</span>
                <span className="font-mono font-bold text-ticket-charcoal">
                  {booking.confirmation_email_attempts || 1} / {booking.resend_count || 0}
                </span>
              </div>
            </div>

            {booking.confirmation_email_error && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800">
                <strong>Last Failure Reason:</strong> {booking.confirmation_email_error}
              </div>
            )}

            {emailLogs.length === 0 ? (
              <p className="text-xs text-ticket-charcoal/55">
                Detailed email log entries and Resend provider message IDs appear below once recorded.
              </p>
            ) : (
              <div className="space-y-2 text-xs">
                {emailLogs.map((log) => (
                  <div key={log.id} className="p-3 bg-ticket-ivory/50 border border-ticket-beige/50 rounded-xl flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-bold uppercase text-ticket-charcoal">{log.type?.replace(/_/g, ' ')}</span>
                      <span className="text-ticket-charcoal/60 ml-2">to {log.recipient} (by {log.requested_by})</span>
                      {log.resend_message_id && (
                        <div className="font-mono text-[10px] text-ticket-charcoal/50">Resend ID: {log.resend_message_id}</div>
                      )}
                      {log.failure_reason && (
                        <div className="text-red-600 text-[11px]">{log.failure_reason}</div>
                      )}
                    </div>
                    <div className="text-right">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        log.status === 'accepted' || log.status === 'delivered'
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-red-100 text-red-700'
                      }`}>
                        {log.status === 'accepted' ? 'Accepted by Provider' : log.status}
                      </span>
                      <div className="font-mono text-[10px] text-ticket-charcoal/50 mt-1">{formatGstDateTime(log.created_at)}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Actions, Refund Controls & Pricing */}
        <div className="flex flex-col gap-6">
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal border-b border-ticket-beige/40 pb-2">
              Order & Refund Status
            </h3>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-ticket-charcoal/55 uppercase font-semibold block">Booking State</span>
                <span className="text-base font-bold text-ticket-charcoal capitalize">{booking.booking_status}</span>
              </div>
              <div>
                <span className="text-ticket-charcoal/55 uppercase font-semibold block">Payment State</span>
                <span className="text-base font-bold text-ticket-charcoal capitalize">{booking.payment_status || 'demo_paid'}</span>
              </div>
              <div>
                <span className="text-ticket-charcoal/55 uppercase font-semibold block">Refund State</span>
                <span className="text-sm font-bold font-mono text-ticket-burgundy">{booking.refund_status || 'not_requested'}</span>
              </div>
              <div>
                <span className="text-ticket-charcoal/55 uppercase font-semibold block">Purchased (GST)</span>
                <span className="text-xs font-mono text-ticket-charcoal">{formatGstDateTime(booking.purchased_at || booking.confirmed_at || booking.created_at)}</span>
              </div>
            </div>

            {canCancel && booking.booking_status !== 'cancelled' && booking.booking_status !== 'refunded' && (
              <button
                type="button"
                disabled={updating}
                onClick={() => setShowCancelModal(true)}
                className="w-full py-3 border border-red-300 bg-red-50/50 text-red-700 hover:bg-red-100 font-bold rounded-xl text-xs uppercase tracking-wider flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <XCircle size={15} /> Cancel Booking & Invalidate QR
              </button>
            )}

            {/* Refund Tracking Controls */}
            {canRequestRefund && (
              <form onSubmit={handleRefundStatusUpdate} className="pt-4 border-t border-ticket-beige/50 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal flex items-center gap-1.5">
                  <RotateCcw size={13} className="text-ticket-burgundy" />
                  <span>Refund Workflow</span>
                </div>
                <select
                  value={refundStatusInput}
                  onChange={(e) => setRefundStatusInput(e.target.value)}
                  className="w-full px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold"
                >
                  <option value="not_requested">Not Requested</option>
                  <option value="requested">Requested</option>
                  <option value="pending">Pending Review</option>
                  <option value="failed">Failed</option>
                  {isDemoBooking && canApproveRefund && (
                    <option value="demo_refunded">Demo Refund (Simulated Only)</option>
                  )}
                </select>
                <input
                  type="text"
                  value={refundNotes}
                  onChange={(e) => setRefundNotes(e.target.value)}
                  placeholder="Refund reference or notes..."
                  className="w-full px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs"
                />
                <button
                  type="submit"
                  disabled={updating}
                  className="w-full py-2.5 bg-ticket-charcoal text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:bg-black transition-all cursor-pointer"
                >
                  Update Refund Tracking
                </button>
                <div className="p-3 bg-amber-50/90 border border-amber-200 rounded-xl text-[11px] text-amber-900 leading-relaxed">
                  <strong>N-Genius Gateway ON HOLD:</strong> Live card refunds are not automated here. Live payments cannot be marked as refunded without verified N-Genius gateway settlement evidence.
                </div>
              </form>
            )}
          </div>

          {/* Complete Authoritative Pricing & Tax Breakdown */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-1 border-b border-ticket-beige/40 pb-2">
              Pricing & Tax Breakdown
            </h3>
            <div className="flex flex-col gap-2 text-xs sm:text-sm text-ticket-charcoal/75">
              <div className="flex justify-between">
                <span>Seats / Quantity</span>
                <span className="font-mono font-semibold text-ticket-charcoal">
                  {Array.isArray(booking.seats) ? booking.seats.join(', ') : (booking.seats || 'General')} ({booking.quantity || tickets.length || 1})
                </span>
              </div>
              <div className="flex justify-between">
                <span>Ticket Subtotal</span>
                <span className="font-mono">{formatAed(booking.subtotal ?? booking.total_amount)}</span>
              </div>
              <div className="flex justify-between">
                <span>Discount {booking.promo_code ? `(${booking.promo_code})` : ''}</span>
                <span className={`font-mono ${Number(booking.discount_amount) > 0 ? 'text-emerald-700 font-semibold' : ''}`}>
                  {Number(booking.discount_amount || 0) > 0 ? `-${formatAed(booking.discount_amount)}` : formatAed(0)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Service Fee</span>
                <span className="font-mono">{formatAed(booking.service_fee ?? 0)}</span>
              </div>
              <div className="flex justify-between">
                <span>Taxable Amount</span>
                <span className="font-mono">
                  {booking.taxable_amount !== undefined && booking.taxable_amount !== null ? formatAed(booking.taxable_amount) : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>VAT ({Math.round(Number(booking.vat_rate ?? 0.05) * 100)}%{booking.vat_inclusive ? ' Included' : ''})</span>
                <span className="font-mono">
                  {booking.vat !== undefined && booking.vat !== null ? formatAed(booking.vat) : 'Historical (Not Recorded)'}
                </span>
              </div>
              <div className="flex justify-between font-bold text-ticket-charcoal text-base border-t border-ticket-beige/40 pt-2.5 mt-1">
                <span>Final Total ({booking.currency || 'AED'})</span>
                <span className="font-mono text-ticket-burgundy">{formatAed(booking.total_amount)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Explicit Confirmation Modal: Cancel Booking */}
      {showCancelModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleConfirmCancel} className="bg-ticket-white border border-ticket-beige rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-ticket-beige/50 pb-3">
              <h3 className="font-playfair text-xl font-bold text-ticket-burgundy">Confirm Booking Cancellation</h3>
              <button type="button" onClick={() => setShowCancelModal(false)}><X size={18} /></button>
            </div>
            <div className="bg-ticket-ivory p-4 rounded-2xl border border-ticket-beige text-xs space-y-1">
              <p><strong>Booking Reference:</strong> {booking.booking_number}</p>
              <p><strong>Customer:</strong> {booking.customer_name || recipientEmail}</p>
              <p><strong>Event:</strong> {booking.events?.event_name}</p>
              <p><strong>Affected Tickets:</strong> {tickets.length} ticket(s) — QR passes will be permanently invalidated.</p>
              <p><strong>Original Amount:</strong> {formatAed(booking.total_amount)}</p>
              <p><strong>Refund Policy Note:</strong> {isDemoBooking ? 'Demo transaction (no real funds captured).' : 'Live booking (N-Genius ON HOLD — does not auto-refund bank card).'}</p>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase text-ticket-charcoal/60 mb-1">Cancellation Reason *</label>
              <textarea
                required
                rows={2}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="e.g. Customer requested cancellation / Event rescheduled..."
                className="w-full px-3 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm outline-none"
              />
            </div>

            <div className="space-y-2 text-xs">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={releaseInventory} onChange={(e) => setReleaseInventory(e.target.checked)} />
                <span>Release eligible seats / ticket capacity back to available inventory</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={notifyCustomer} onChange={(e) => setNotifyCustomer(e.target.checked)} />
                <span>Send cancellation notification email via Resend</span>
              </label>
              {isDemoBooking && (
                <label className="flex items-center gap-2 cursor-pointer text-amber-800 font-semibold">
                  <input type="checkbox" checked={simulateDemoRefund} onChange={(e) => setSimulateDemoRefund(e.target.checked)} />
                  <span>Record simulated Demo Refund status (clearly labeled non-financial)</span>
                </label>
              )}
              {hasCheckedInTickets && isSuper && (
                <label className="flex items-center gap-2 cursor-pointer text-red-700 font-bold">
                  <input type="checkbox" checked={overrideCheckedIn} onChange={(e) => setOverrideCheckedIn(e.target.checked)} />
                  <span>Super Admin Override: Ticket(s) already checked in — authorize exceptional cancellation</span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setShowCancelModal(false)} className="px-4 py-2 border border-ticket-beige rounded-xl text-xs font-bold">
                Keep Booking
              </button>
              <button type="submit" disabled={updating} className="px-5 py-2 bg-red-600 text-white rounded-xl text-xs font-bold hover:bg-red-700">
                {updating ? 'Cancelling...' : 'Confirm Cancel Booking'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Explicit Confirmation Modal: Resend E-Tickets */}
      {showResendModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-ticket-beige/50 pb-3">
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <ShieldCheck size={18} className="text-ticket-burgundy" /> Confirm Resend E-Tickets
              </h3>
              <button type="button" onClick={() => setShowResendModal(false)}><X size={18} /></button>
            </div>
            <div className="bg-ticket-ivory p-4 rounded-2xl border border-ticket-beige text-xs space-y-1.5">
              <p><strong>Booking Reference:</strong> {booking.booking_number}</p>
              <p><strong>Recipient Email:</strong> {recipientEmail}</p>
              <p><strong>Tickets Included:</strong> {tickets.length} original E-Ticket(s) (preserves original IDs & QR passes)</p>
              <p><strong>Last Email Sent:</strong> {booking.last_email_sent_at ? formatGstDateTime(booking.last_email_sent_at) : formatGstDateTime(booking.purchased_at || booking.created_at)}</p>
              <p><strong>Last Status:</strong> {booking.last_email_status || 'Confirmed at purchase'}</p>
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowResendModal(false)} className="px-4 py-2 border border-ticket-beige rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button type="button" disabled={updating} onClick={handleConfirmResend} className="px-5 py-2 bg-ticket-burgundy text-white rounded-xl text-xs font-bold hover:bg-[#601822]">
                {updating ? 'Sending...' : 'Send E-Tickets Now'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Modal: Decline Cancellation Request */}
      {showRejectModal && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={handleConfirmRejectCancellation} className="bg-ticket-white border border-ticket-beige rounded-3xl max-w-md w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-ticket-beige/50 pb-3">
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Decline Cancellation Request
              </h3>
              <button type="button" onClick={() => setShowRejectModal(false)}><X size={18} /></button>
            </div>
            <p className="text-xs text-ticket-charcoal/70">
              Booking <strong>#{booking.booking_number}</strong> will remain confirmed and original E-Tickets will remain valid for admission.
            </p>
            <div>
              <label className="block text-xs font-bold uppercase text-ticket-charcoal/50 mb-1">
                Reason for Declining (Sent to Customer) *
              </label>
              <textarea
                rows={3}
                required
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Outside event organizer cancellation deadline..."
                className="w-full px-3.5 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-burgundy resize-none"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowRejectModal(false)} className="px-4 py-2 border border-ticket-beige rounded-xl text-xs font-bold">
                Cancel
              </button>
              <button type="submit" disabled={updating} className="px-5 py-2 bg-ticket-burgundy text-white rounded-xl text-xs font-bold hover:bg-[#601822]">
                {updating ? 'Updating...' : 'Decline & Notify Customer'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

export default AdminBookingDetails;
