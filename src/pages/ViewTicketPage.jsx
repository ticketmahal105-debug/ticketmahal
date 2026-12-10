import { useState, useEffect } from 'react';
import { useParams, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  Download, ChevronLeft, ChevronRight, ArrowLeft, Printer,
  Clock, AlertCircle, Lock, Mail, CheckCircle2, Ban
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getStaffAuthHeaders } from '../utils/adminApi';
import { QRCodeSVG } from 'qrcode.react';
import { downloadTicketPdf } from '../utils/ticketPdfGenerator';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { formatGstDate, formatGstTime, formatGstDateTime } from '../utils/dateUtils';
import { formatAed } from '../utils/pricingUtils';
import { evaluateEventAvailability } from '../utils/availabilityUtils';
import { usePageSeo } from '../utils/seoUtils';

/**
 * ViewTicketPage: Premium full digital E-Ticket view inspired directly by the reference format.
 * Features:
 * 1. Top Branding: Ticket Mahal logo
 * 2. Original Event Artwork: Wide banner preserving existing artwork
 * 3. Physical Ticket Shaped Body: Notched perforations, burgundy outline, 65% event details + 35% QR
 * 4. Second Bordered Panel: This Is Your E-Ticket + Important Information
 * 5. Multi-ticket Carousel navigation: Ticket 1 of N
 * 6. PDF download & Print actions
 */
export default function ViewTicketPage() {
  usePageSeo({ title: 'Digital E-Ticket | Ticket Mahal', noindex: true });
  const params = useParams();
  const lookupToken = params.token || params.bookingNumber || params.bookingOrTicketId;
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [tickets, setTickets] = useState([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorState, setErrorState] = useState(null); // { code, message }
  const [eventCompleted, setEventCompleted] = useState(false);
  const [downloading, setDownloading] = useState(false);

  // Guest expired/recovery link form state
  const [renewEmail, setRenewEmail] = useState('');
  const [renewSubmitting, setRenewSubmitting] = useState(false);
  const [renewMessage, setRenewMessage] = useState(null);
  const [renewError, setRenewError] = useState(null);

  useEffect(() => {
    if (authLoading) return;

    async function loadTickets() {
      if (!lookupToken) {
        setErrorState({ code: 'TICKET_NOT_FOUND', message: 'We couldn\'t find that ticket.' });
        setLoading(false);
        return;
      }
      setLoading(true);
      setErrorState(null);

      try {
        let loaded = [];
        const headers = await getStaffAuthHeaders();
        let apiFailedNetwork = false;

        try {
          const res = await fetch(`/api/ticket-access?token=${encodeURIComponent(lookupToken)}`, {
            headers,
          });
          const data = await res.json().catch(() => ({}));

          if (res.ok && data.success && data.tickets && data.tickets.length > 0) {
            const apiTickets = data.tickets.map((t) => ({
              ...t,
              bookings: data.booking,
              events: data.event || t.events,
            }));
            loaded = apiTickets;
            setEventCompleted(Boolean(data.eventCompleted));

            if (typeof window !== 'undefined') {
              try {
                const existingLocal = JSON.parse(localStorage.getItem('tm_local_tickets') || '[]');
                const nonDuplicates = existingLocal.filter(
                  (el) => !apiTickets.some((nt) => nt.ticket_number === el.ticket_number)
                );
                localStorage.setItem('tm_local_tickets', JSON.stringify([...apiTickets, ...nonDuplicates]));
              } catch (_) {}
            }
          } else {
            const code = data?.code || (
              res.status === 410 ? 'ACCESS_LINK_EXPIRED'
                : res.status === 401 ? 'AUTH_REQUIRED_FOR_REFERENCE'
                  : res.status === 403 ? 'FORBIDDEN_TICKET_ACCESS'
                    : 'TICKET_NOT_FOUND'
            );
            setErrorState({
              code,
              message: data?.error || 'We couldn\'t find your ticket.',
            });
            setLoading(false);
            return;
          }
        } catch (apiErr) {
          console.warn('[ViewTicketPage] Server API fetch notice:', apiErr.message);
          apiFailedNetwork = true;
        }

        // Strict offline-only fallback scoped ONLY to authenticated owner's cached passes
        if (loaded.length === 0 && apiFailedNetwork && user && typeof window !== 'undefined') {
          try {
            const local = JSON.parse(localStorage.getItem('tm_local_tickets') || '[]');
            const matching = local.filter(
              (t) =>
                (t.user_id === user.id || t.bookings?.user_id === user.id) &&
                (t.ticket_number === lookupToken ||
                  t.booking_reference === lookupToken ||
                  t.booking_id === lookupToken)
            );
            if (matching.length > 0) loaded = matching;
          } catch (_) {}
        }

        if (loaded.length === 0) {
          setErrorState({
            code: 'TICKET_NOT_FOUND',
            message: 'We couldn\'t find your ticket. Please check your booking confirmation email or contact Ticket Mahal support.',
          });
          setLoading(false);
          return;
        }

        setTickets(loaded);
        const targetIdx = loaded.findIndex((t) => t.ticket_number === lookupToken);
        if (targetIdx !== -1) setCurrentIndex(targetIdx);
      } catch (err) {
        console.error('Error loading ticket:', err);
        setErrorState({
          code: 'TICKET_NOT_FOUND',
          message: 'We couldn\'t load this ticket right now. Please try again later.',
        });
      } finally {
        setLoading(false);
      }
    }

    loadTickets();
  }, [lookupToken, user, authLoading]);

  const handleRequestNewLink = async (e) => {
    e.preventDefault();
    if (renewSubmitting) return;
    setRenewSubmitting(true);
    setRenewError(null);
    setRenewMessage(null);
    try {
      const res = await fetch('/api/ticket-access?action=renew_link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: renewEmail.trim(), token: lookupToken }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.error || 'Unable to process recovery request.');
      }
      setRenewMessage(json.message);
      setRenewEmail('');
    } catch (err) {
      setRenewError(err.message);
    } finally {
      setRenewSubmitting(false);
    }
  };

  const currentTicket = tickets[currentIndex] || null;
  const event = currentTicket?.events || {};
  const booking = currentTicket?.bookings || {};

  const isDemo = currentTicket?.payment_mode === 'demo' ||
    booking?.payment_mode === 'demo' ||
    currentTicket?.booking_reference?.startsWith('DEMO');

  const customerName = currentTicket?.customer_name ||
    booking?.customer_name ||
    (user?.user_metadata?.first_name ? `${user.user_metadata.first_name} ${user.user_metadata.last_name || ''}`.trim() : null) ||
    'Valued Guest';

  const handleDownload = async () => {
    if (!currentTicket) return;
    setDownloading(true);
    try {
      await downloadTicketPdf({ ticket: currentTicket, booking, user });
    } catch (e) {
      alert('Error generating PDF: ' + e.message);
    } finally {
      setDownloading(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const isCancelledTicket = Boolean(
    currentTicket?.status === 'cancelled' ||
    currentTicket?.status === 'refunded' ||
    booking?.booking_status === 'cancelled' ||
    booking?.booking_status === 'refunded'
  );
  const isCompletedEvent = Boolean(
    eventCompleted || (event && (event.event_date || event.status) && evaluateEventAvailability(event).isPastOrEnded)
  );

  if (loading || authLoading) {
    return (
      <div className="bg-[#FAF8F5] min-h-screen pt-32 pb-20 flex flex-col items-center justify-center">
        <Navbar />
        <div className="w-10 h-10 border-3 border-amber-500/30 border-t-[#7A1F2B] rounded-full animate-spin" />
        <p className="mt-4 text-sm text-[#1C1C1C]/60 font-medium">Verifying ticket access...</p>
      </div>
    );
  }

  if (errorState || !currentTicket) {
    const code = errorState?.code || 'TICKET_NOT_FOUND';
    const isExpired = code === 'ACCESS_LINK_EXPIRED';
    const isAuthRequired = code === 'AUTH_REQUIRED_FOR_REFERENCE';
    const isForbidden = code === 'FORBIDDEN_TICKET_ACCESS';

    return (
      <div className="bg-[#FAF8F5] min-h-screen pt-32 pb-20 px-4 flex flex-col justify-between">
        <Navbar />
        <div className="max-w-md w-full mx-auto text-center py-10 bg-white rounded-3xl border border-[#EDE3D5] p-7 shadow-sm space-y-4">
          <div className="w-14 h-14 rounded-2xl mx-auto flex items-center justify-center bg-[#FAF6EE] border border-[#EDE3D5] text-[#7A1F2B]">
            {isExpired ? <Clock size={26} /> : (isAuthRequired || isForbidden) ? <Lock size={26} /> : <AlertCircle size={26} />}
          </div>
          <h1 className="font-playfair text-2xl font-bold text-[#7A1F2B]">
            {isExpired
              ? 'Your Ticket Link Has Expired'
              : isAuthRequired
                ? 'Sign In to View Ticket'
                : isForbidden
                  ? 'Ticket Access Restricted'
                  : 'We Couldn\'t Find Your Ticket'}
          </h1>
          <p className="text-sm text-[#1C1C1C]/65 leading-relaxed">
            {isExpired
              ? 'Your booking may still be available. Sign in to your Ticket Mahal account or request a new secure access link without changing your tickets.'
              : isAuthRequired
                ? 'For your security, viewing tickets via booking reference requires signing in or opening the private link from your booking confirmation email.'
                : isForbidden
                  ? 'You do not have permission to view this ticket.'
                  : 'Please check your booking confirmation email or contact Ticket Mahal support.'}
          </p>

          {(isExpired || isAuthRequired) && (
            <form onSubmit={handleRequestNewLink} className="pt-2 border-t border-[#F0EBE1] text-left space-y-2.5">
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#1C1C1C]/60">
                Request New Ticket Access Link
              </label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="email"
                  required
                  value={renewEmail}
                  onChange={(e) => setRenewEmail(e.target.value)}
                  placeholder="Enter booking email address"
                  className="flex-1 px-3.5 py-2.5 bg-[#FAF8F5] border border-[#EDE3D5] rounded-xl text-xs outline-none focus:border-[#7A1F2B]"
                />
                <button
                  type="submit"
                  disabled={renewSubmitting}
                  className="px-4 py-2.5 bg-[#7A1F2B] text-white rounded-xl text-xs font-semibold hover:bg-[#601822] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Mail size={13} />
                  {renewSubmitting ? 'Sending...' : 'Request New Ticket Link'}
                </button>
              </div>
              {renewMessage && (
                <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl p-2.5 flex items-start gap-1.5">
                  <CheckCircle2 size={14} className="shrink-0 mt-0.5" /> <span>{renewMessage}</span>
                </p>
              )}
              {renewError && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                  {renewError}
                </p>
              )}
            </form>
          )}

          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            {!user && (
              <button
                type="button"
                onClick={() => navigate('/', { state: { openAuth: true, from: location } })}
                className="px-5 py-2.5 bg-[#7A1F2B] text-white rounded-full text-xs font-semibold hover:bg-[#601822] transition-colors cursor-pointer"
              >
                Sign In
              </button>
            )}
            {user && (
              <Link
                to="/my-tickets"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-[#7A1F2B] text-white rounded-full text-xs font-semibold hover:bg-[#601822] transition-colors"
              >
                <ArrowLeft size={14} /> My Tickets
              </Link>
            )}
            <Link
              to="/contact"
              className="px-5 py-2.5 border border-[#EDE3D5] bg-[#FAF8F5] text-[#1C1C1C] rounded-full text-xs font-semibold hover:border-[#7A1F2B] transition-colors"
            >
              Contact Support
            </Link>
          </div>
        </div>
        <Footer />
      </div>
    );
  }

  return (
    <div className="bg-[#FAF8F5] min-h-screen selection:bg-[#7A1F2B]/20 text-[#1C1C1C] flex flex-col justify-between pt-28 pb-16">
      <Navbar />

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6">
        {/* Navigation & Actions Top Bar (hidden in print) */}
        <div className="flex items-center justify-between gap-4 mb-6 print:hidden">
          <button
            onClick={() => navigate('/my-tickets')}
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#1C1C1C]/70 hover:text-[#7A1F2B] transition-colors cursor-pointer"
          >
            <ArrowLeft size={16} /> Back to My Tickets
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={handlePrint}
              title="Print E-Ticket"
              className="px-4 py-2 bg-white border border-[#EDE3D5] hover:border-[#7A1F2B] text-[#1C1C1C] rounded-full text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Printer size={14} /> Print
            </button>
            <button
              onClick={handleDownload}
              disabled={downloading || isCancelledTicket}
              title={isCancelledTicket ? 'Cancelled tickets cannot be downloaded as valid passes' : 'Download official PDF pass'}
              className="px-5 py-2 bg-[#7A1F2B] hover:bg-[#631822] text-white rounded-full text-xs font-semibold transition-all inline-flex items-center gap-1.5 cursor-pointer shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <Download size={14} /> {downloading ? 'Preparing PDF...' : isCancelledTicket ? 'Cancelled' : 'Download E-Ticket'}
            </button>
          </div>
        </div>

        {/* Multi-Ticket Navigation (if booking has >1 ticket) */}
        {tickets.length > 1 && (
          <div className="flex items-center justify-between bg-white border border-[#EDE3D5] rounded-2xl px-4 py-2.5 mb-6 shadow-sm print:hidden">
            <button
              onClick={() => setCurrentIndex((prev) => (prev > 0 ? prev - 1 : tickets.length - 1))}
              className="p-1.5 rounded-lg hover:bg-[#FAF8F5] text-[#1C1C1C]/70 hover:text-[#7A1F2B] transition-all cursor-pointer"
              aria-label="Previous ticket"
            >
              <ChevronLeft size={18} />
            </button>
            <span className="text-xs font-semibold tracking-wide text-[#7A1F2B]">
              Ticket {currentIndex + 1} of {tickets.length} &bull; {currentTicket.seat ? `Seat ${currentTicket.seat}` : 'Admission'}
            </span>
            <button
              onClick={() => setCurrentIndex((prev) => (prev < tickets.length - 1 ? prev + 1 : 0))}
              className="p-1.5 rounded-lg hover:bg-[#FAF8F5] text-[#1C1C1C]/70 hover:text-[#7A1F2B] transition-all cursor-pointer"
              aria-label="Next ticket"
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}

        {/* ============================================================== */}
        {/* MASTER DIGITAL E-TICKET (Exact Reference Structure) */}
        {/* ============================================================== */}
        <div className="bg-white border-2 border-[#7A1F2B] rounded-2xl shadow-xl overflow-hidden p-6 sm:p-8 print:border-none print:shadow-none print:p-0">

          {/* SECTION 1: TOP BRANDING AREA */}
          <div className="flex items-center justify-between pb-5 border-b border-[#F0EBE1]">
            <div className="flex items-center gap-2">
              <span className="font-playfair text-2xl sm:text-3xl font-extrabold tracking-wider text-[#7A1F2B]">
                TICKET MAHAL
              </span>
            </div>
            <div className="text-right flex flex-wrap items-center justify-end gap-2">
              {isCancelledTicket && (
                <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase bg-rose-100 text-rose-800 border border-rose-300">
                  CANCELLED
                </span>
              )}
              {!isCancelledTicket && isCompletedEvent && (
                <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase bg-stone-100 text-stone-700 border border-stone-300">
                  EVENT COMPLETED
                </span>
              )}
              {isDemo ? (
                <span className="inline-block px-3 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase bg-amber-100 text-amber-900 border border-amber-300">
                  DEMO BOOKING
                </span>
              ) : !isCancelledTicket && (
                <span className="text-[11px] font-semibold text-[#8F877C] uppercase tracking-widest">
                  OFFICIAL ADMISSION
                </span>
              )}
            </div>
          </div>

          {isCancelledTicket && (
            <div className="mt-4 bg-rose-50 border border-rose-200 rounded-xl p-4 text-xs text-rose-900 flex items-start gap-2.5">
              <Ban size={18} className="shrink-0 text-rose-700 mt-0.5" />
              <div>
                <div className="font-bold uppercase tracking-wider">Ticket Cancelled — Invalid for Admission</div>
                <p className="mt-0.5 leading-relaxed">
                  This ticket has been cancelled and its QR admission pass has been deactivated. It cannot be scanned or used for entry.
                </p>
              </div>
            </div>
          )}

          {/* SECTION 2: ORIGINAL EVENT POSTER (Full Artwork - No Cropping) */}
          <div className="mt-5 w-full rounded-xl overflow-hidden bg-[#FAF7F2] border border-[#F0EBE1] flex items-center justify-center shadow-sm">
            {(event?.event_image || event?.image || event?.poster) ? (
              <img
                src={event.event_image || event.image || event.poster}
                alt={event?.event_name || event?.title || 'Event Poster'}
                className="block w-full h-auto max-h-[520px] object-contain object-center rounded-xl mx-auto"
              />
            ) : (
              <div className="w-full h-44 flex items-center justify-center bg-gradient-to-r from-[#2D181E] to-[#7A1F2B]">
                <span className="font-playfair text-3xl font-bold text-[#F5A300]">
                  {event?.event_name || event?.title || 'Ticket Mahal'}
                </span>
              </div>
            )}
          </div>

          {/* SECTION 3: PHYSICAL-TICKET SHAPED MAIN BODY */}
          <div className="mt-6 relative border-2 border-[#7A1F2B] rounded-2xl bg-white overflow-hidden">
            {/* Left and Right Notched Cutouts (Perforation Effect) */}
            <div className="hidden sm:block absolute left-[65%] -top-3 w-6 h-6 rounded-full bg-[#FAF8F5] border-b-2 border-[#7A1F2B] -translate-x-1/2 z-20" />
            <div className="hidden sm:block absolute left-[65%] -bottom-3 w-6 h-6 rounded-full bg-[#FAF8F5] border-t-2 border-[#7A1F2B] -translate-x-1/2 z-20" />

            <div className="flex flex-col sm:flex-row">
              {/* LEFT 65%: Event Information */}
              <div className="sm:w-[65%] p-5 sm:p-6 flex flex-col justify-between">
                <div>
                  <h2 className="font-playfair text-xl sm:text-2xl font-bold text-[#7A1F2B] leading-tight mb-2">
                    {event?.event_name || 'Event'}
                  </h2>

                  <div className="mb-4">
                    <span className="text-[10px] uppercase font-semibold text-[#8F877C] tracking-wider block">
                      Our Dear Guest
                    </span>
                    <span className="text-sm sm:text-base font-bold text-[#1C1C1C]">
                      {customerName}
                    </span>
                  </div>
                </div>

                {/* Structured Metadata Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-4 border-t border-[#F0EBE1] text-xs">
                  {currentTicket.row && (
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-[#8F877C] block">Door</span>
                      <span className="font-bold text-[#1C1C1C]">Door {currentTicket.row}</span>
                    </div>
                  )}

                  {currentTicket.ticket_type && (
                    <div>
                      <span className="text-[10px] uppercase font-semibold text-[#8F877C] block">Section</span>
                      <span className="font-bold text-[#1C1C1C]">{currentTicket.ticket_type}</span>
                    </div>
                  )}

                  <div>
                    <span className="text-[10px] uppercase font-semibold text-[#8F877C] block">Seat</span>
                    <span className="font-bold text-[#7A1F2B] text-sm">
                      {currentTicket.seat || 'General Admission'}
                    </span>
                  </div>

                  <div className="col-span-2">
                    <span className="text-[10px] uppercase font-semibold text-[#8F877C] block">Event Date & Time</span>
                    <span className="font-semibold text-[#1C1C1C]">
                      {formatGstDate(event?.event_date || event?.date)} &bull; {formatGstTime(event?.start_time || booking?.showtime || '07:30 PM')} GST
                    </span>
                  </div>

                  <div>
                    <span className="text-[10px] uppercase font-semibold text-[#8F877C] block">Seat Price</span>
                    <span className="font-bold text-[#1C1C1C] font-mono">
                      {formatAed(currentTicket.price ?? booking?.total_amount ?? 0)}
                    </span>
                  </div>
                </div>
              </div>

              {/* VERTICAL PERFORATED LINE (Desktop) */}
              <div className="hidden sm:block border-l-2 border-dashed border-[#7A1F2B]/40 relative" />

              {/* HORIZONTAL PERFORATED LINE (Mobile) */}
              <div className="block sm:hidden border-t-2 border-dashed border-[#7A1F2B]/40 my-1" />

              {/* RIGHT 35%: QR Code + Ticket Credential Area */}
              <div className="sm:w-[35%] bg-[#FFFDF9] p-5 sm:p-6 flex flex-col items-center justify-center text-center">
                {/* Category Pill above QR */}
                <span className="mb-2 px-3 py-1 rounded-md text-[10px] font-bold uppercase tracking-wider bg-[#7A1F2B] text-white">
                  {currentTicket.ticket_type || 'STANDARD'}
                </span>

                {/* MACHINE-READABLE QR CODE (Hidden/Voided on Cancelled Tickets) */}
                {isCancelledTicket || !currentTicket.qr_token ? (
                  <div className="w-[148px] h-[148px] bg-rose-50 border-2 border-dashed border-rose-300 rounded-xl my-1 flex flex-col items-center justify-center p-3 text-rose-800">
                    <Ban size={32} className="mb-1.5 text-rose-600" />
                    <span className="text-[11px] font-extrabold uppercase tracking-wider">CANCELLED</span>
                    <span className="text-[9px] text-rose-700 mt-0.5">Invalid for Entry</span>
                  </div>
                ) : (
                  <div
                    className="p-3 bg-white border border-[#EDE3D5] rounded-xl shadow-inner my-1"
                    role="img"
                    aria-label={`QR Code for Ticket ${currentTicket.ticket_number}`}
                  >
                    <QRCodeSVG
                      value={currentTicket.qr_token || `https://ticketmahal.com/verify-ticket/${currentTicket.ticket_number}`}
                      size={140}
                      bgColor="#FFFFFF"
                      fgColor="#1C1C1C"
                      level="M"
                      marginSize={1}
                    />
                  </div>
                )}

                {/* Ticket ID below QR */}
                <div className="mt-2 text-center">
                  <span className="text-[10px] uppercase font-semibold text-[#8F877C] tracking-wider block">
                    Ticket ID
                  </span>
                  <span className="font-mono text-xs font-bold text-[#7A1F2B] tracking-wider">
                    {currentTicket.ticket_number}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* SECTION 4: SECOND BORDERED INFORMATION PANEL */}
          <div className="mt-6 border-2 border-[#7A1F2B] rounded-2xl bg-white p-5 sm:p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">

              {/* LEFT: This Is Your E-Ticket */}
              <div className="space-y-3">
                <div className="inline-block px-3 py-1 bg-[#7A1F2B] text-white text-[11px] font-bold uppercase tracking-wider rounded-md">
                  THIS IS YOUR E-TICKET
                </div>

                <h3 className="font-playfair text-lg font-bold text-[#1C1C1C]">
                  Event Information
                </h3>

                <ul className="space-y-1.5 text-xs text-[#1C1C1C]/80">
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span><strong>Venue:</strong> {event?.venue_name || 'Ticket Mahal Main Stage'}, {event?.city || 'Dubai'}</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span><strong>Schedule:</strong> {formatGstDate(event?.event_date || event?.date)} | {formatGstTime(event?.start_time || booking?.showtime || '07:30 PM')} GST</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span><strong>Booking Ref:</strong> #{currentTicket.booking_reference || booking?.booking_number}</span>
                  </li>
                  {currentTicket.seat && (
                    <li className="flex items-start gap-1.5">
                      <span className="font-bold text-[#7A1F2B]">&bull;</span>
                      <span><strong>Seat Assignment:</strong> {currentTicket.seat} ({currentTicket.ticket_type})</span>
                    </li>
                  )}
                </ul>
              </div>

              {/* RIGHT: Important Information (Configurable & Informative) */}
              <div className="space-y-3 border-t md:border-t-0 md:border-l md:pl-6 border-[#F0EBE1] pt-4 md:pt-0">
                <div className="flex items-center gap-2">
                  <span className="w-5 h-5 rounded-full border border-[#7A1F2B] text-[#7A1F2B] flex items-center justify-center text-[11px] font-bold">
                    i
                  </span>
                  <h3 className="font-playfair text-base font-bold text-[#1C1C1C]">
                    Important Information
                  </h3>
                </div>

                <ul className="space-y-1.5 text-[11px] text-[#1C1C1C]/75 leading-relaxed">
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span>Arrive at least 30 minutes before the scheduled start time.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span>Present this valid digital or printed E-Ticket for entry at the gate.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span>A valid photo ID may be required upon check-in.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span>Tickets are non-transferable and subject to event terms.</span>
                  </li>
                  <li className="flex items-start gap-1.5">
                    <span className="font-bold text-[#7A1F2B]">&bull;</span>
                    <span>Late admission is governed by the venue's entry schedule.</span>
                  </li>
                </ul>

                <div className="pt-2 text-[11px] flex flex-wrap items-center gap-4">
                  <Link
                    to="/terms"
                    className="text-[#7A1F2B] hover:underline font-semibold"
                  >
                    Terms & Conditions &rarr;
                  </Link>
                  <Link
                    to="/refund-policy"
                    className="text-[#7A1F2B] hover:underline font-semibold"
                  >
                    Refund Policy &rarr;
                  </Link>
                  <Link
                    to="/contact"
                    className="text-[#7A1F2B] hover:underline font-semibold"
                  >
                    Contact Concierge &rarr;
                  </Link>
                </div>
              </div>

            </div>

            {/* BOOKING RECEIPT & TAX BREAKDOWN (Preserves approved ticket above, adds tax transparency) */}
            <div className="mt-5 pt-4 border-t border-[#F0EBE1]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <h4 className="font-playfair text-sm font-bold text-[#7A1F2B] uppercase tracking-wider">
                  Booking Receipt & Tax Summary ({booking?.currency || 'AED'})
                </h4>
                <span className="text-[11px] font-mono text-[#8F877C]">
                  Purchased: {formatGstDateTime(booking?.purchased_at || booking?.confirmed_at || booking?.created_at || currentTicket.created_at)}
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-2.5 text-xs bg-[#FAF7F2] border border-[#EDE3D5] rounded-xl p-3">
                <div>
                  <span className="text-[10px] uppercase text-[#8F877C] font-semibold block">Subtotal</span>
                  <span className="font-mono font-bold text-[#1C1C1C]">
                    {formatAed(booking?.subtotal ?? booking?.total_amount ?? currentTicket.price ?? 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#8F877C] font-semibold block">
                    Discount{booking?.promo_code ? ` (${booking.promo_code})` : ''}
                  </span>
                  <span className="font-mono font-bold text-emerald-700">
                    {Number(booking?.discount_amount || 0) > 0 ? `-${formatAed(booking.discount_amount)}` : formatAed(0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#8F877C] font-semibold block">Service Fee</span>
                  <span className="font-mono font-bold text-[#1C1C1C]">
                    {formatAed(booking?.service_fee ?? 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#8F877C] font-semibold block">Taxable</span>
                  <span className="font-mono font-bold text-[#1C1C1C]">
                    {booking?.taxable_amount !== undefined && booking?.taxable_amount !== null
                      ? formatAed(booking.taxable_amount)
                      : formatAed(booking?.subtotal ?? booking?.total_amount ?? currentTicket.price ?? 0)}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#8F877C] font-semibold block">
                    {booking?.vat_inclusive
                      ? `VAT (${Math.round(Number(booking?.vat_rate ?? 0.05) * 100)}% Incl.)`
                      : `VAT (${Math.round(Number(booking?.vat_rate ?? 0.05) * 100)}%)`}
                  </span>
                  <span className="font-mono font-bold text-[#1C1C1C]">
                    {booking?.vat !== undefined && booking?.vat !== null
                      ? formatAed(booking.vat)
                      : 'Not recorded'}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase text-[#8F877C] font-semibold block">Booking Total</span>
                  <span className="font-mono font-extrabold text-[#7A1F2B]">
                    {formatAed(booking?.total_amount ?? currentTicket.price ?? 0)}
                  </span>
                </div>
              </div>
              {booking?.vat_inclusive && booking?.vat !== undefined && booking?.vat !== null && (
                <p className="text-[11px] text-[#7A1F2B] font-medium mt-2">
                  VAT included in total: {formatAed(booking.vat)}
                </p>
              )}
            </div>
          </div>

          {/* SECTION 5: MINIMAL TICKET MAHAL FOOTER */}
          <div className="mt-8 pt-5 border-t border-[#F0EBE1] text-center text-xs text-[#8F877C]">
            <p className="font-playfair font-bold text-[#7A1F2B] tracking-wider text-sm">
              TICKET MAHAL
            </p>
            <p className="text-[11px] mt-0.5">Your Ticket. Your Experience. &bull; ticketmahal.com</p>
          </div>

        </div>
      </main>

      <Footer />
    </div>
  );
}
