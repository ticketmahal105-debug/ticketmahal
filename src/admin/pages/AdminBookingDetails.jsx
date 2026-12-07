import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, User, Calendar, Tag, ShieldCheck, RefreshCcw, AlertTriangle, Clock } from 'lucide-react';
import { getAdminBookingDetails, getBookingTickets } from '../../services/bookingsService';
import { updateEvent } from '../../services/eventsService';
import { supabase } from '../../lib/supabase';
import { formatGstDateTime, formatGstFull } from '../../utils/dateUtils';
import { formatAed } from '../../utils/pricingUtils';

const AdminBookingDetails = () => {
  const { bookingNumber } = useParams();
  const navigate = useNavigate();

  const [booking, setBooking] = useState(null);
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    fetchDetails();
  }, [bookingNumber]);

  const fetchDetails = async () => {
    setLoading(true);
    setError(null);
    try {
      const { data: bData, error: bErr } = await getAdminBookingDetails(bookingNumber);
      if (bErr) throw bErr;
      setBooking(bData);

      if (bData?.id) {
        const { data: tData } = await getBookingTickets(bData.id);
        setTickets(tData || []);
      }
    } catch (err) {
      console.error(err);
      setError("Failed to fetch booking details.");
    } finally {
      setLoading(false);
    }
  };

  const handleUpdateStatus = async (newStatus) => {
    setUpdating(true);
    try {
      const { error: patchErr } = await supabase
        .from('bookings')
        .update({ booking_status: newStatus })
        .eq('id', booking.id);

      if (patchErr) throw patchErr;
      
      // Also update related tickets status if cancelled/refunded
      if (newStatus === 'cancelled' || newStatus === 'refunded') {
        await supabase
          .from('tickets')
          .update({ status: 'cancelled' })
          .eq('booking_id', booking.id);
      }

      setBooking(prev => ({ ...prev, booking_status: newStatus }));
      fetchDetails();
    } catch (err) {
      console.error(err);
      alert("Failed to update status.");
    } finally {
      setUpdating(false);
    }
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
        <p className="text-red-500 font-medium mb-4">{error || "Booking not found"}</p>
        <button onClick={() => navigate('/admin/bookings')} className="px-5 py-2.5 bg-ticket-charcoal text-ticket-white rounded-full text-sm">
          Back to Bookings
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <button
          onClick={() => navigate('/admin/bookings')}
          className="p-2 border border-ticket-beige hover:border-ticket-burgundy hover:text-ticket-burgundy text-ticket-charcoal/60 rounded-xl transition-all"
        >
          <ArrowLeft size={16} />
        </button>
        <div>
          <div className="flex items-center gap-3">
            <h1 className="font-playfair text-3xl font-semibold text-ticket-charcoal tracking-wide mb-1">
              Booking #{booking.booking_number}
            </h1>
            {(booking.payment_status === 'demo_paid' || booking.payment_provider === 'demo' || booking.payment_mode === 'demo') ? (
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-amber-100 text-amber-800 border border-amber-300">
                DEMO BOOKING
              </span>
            ) : booking.payment_status === 'paid' ? (
              <span className="px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider bg-emerald-100 text-emerald-800 border border-emerald-300">
                REAL PAID BOOKING
              </span>
            ) : null}
          </div>
          <p className="text-ticket-charcoal/60 text-sm">Review transaction details, manage states, and view ticket barcodes.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        
        {/* Left Column: Details */}
        <div className="lg:col-span-2 flex flex-col gap-6">
          
          {/* Card: Event & Customer Info */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* Event info */}
            <div>
              <div className="flex items-center gap-2 text-ticket-burgundy text-xs font-semibold uppercase tracking-wider mb-3">
                <Calendar size={14} />
                <span>Event Information</span>
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal mb-2">{booking.events?.event_name}</h3>
              <div className="space-y-1 text-xs text-ticket-charcoal/70">
                <p><strong className="text-ticket-charcoal">Event Date:</strong> {booking.events?.event_date || 'Upcoming'}</p>
                <p><strong className="text-ticket-charcoal">Event Showtime:</strong> {booking.showtime || '07:30 PM'}</p>
                <p><strong className="text-ticket-charcoal">Venue:</strong> {booking.events?.venue_name}, {booking.events?.city}</p>
              </div>
            </div>

            {/* Customer Info */}
            <div className="md:border-l border-ticket-beige/40 md:pl-6">
              <div className="flex items-center gap-2 text-ticket-burgundy text-xs font-semibold uppercase tracking-wider mb-3">
                <User size={14} />
                <span>Customer Profile</span>
              </div>
              <h3 className="font-semibold text-ticket-charcoal text-base">
                {booking.profiles?.first_name} {booking.profiles?.last_name}
              </h3>
              <p className="text-sm text-ticket-charcoal/60">{booking.profiles?.email}</p>
              {booking.customer_phone && (
                <p className="text-xs text-ticket-charcoal/60 mt-1">Mobile: {booking.customer_phone}</p>
              )}
              <p className="text-xs text-ticket-charcoal/40 mt-2">ID: {booking.profiles?.id || 'Guest Profile'}</p>
            </div>

          </div>

          {/* Dedicated Booking Lifecycle Timeline */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm">
            <div className="flex items-center gap-2 text-ticket-burgundy text-xs font-semibold uppercase tracking-wider mb-4 border-b border-ticket-beige/40 pb-2">
              <Clock size={15} />
              <span>Booking Lifecycle Timeline (Asia/Dubai · GST)</span>
            </div>
            
            <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-ticket-beige/60">
              {/* 1. Booking Created */}
              {booking.created_at && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-ticket-burgundy ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal">
                    BOOKING CREATED
                  </div>
                  <div className="text-xs text-ticket-charcoal/70 font-mono mt-0.5">
                    {formatGstDateTime(booking.created_at)}
                  </div>
                </div>
              )}

              {/* 2. Payment Confirmed */}
              {(booking.purchased_at || booking.confirmed_at) && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-emerald-600 ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase tracking-wider text-emerald-800">
                    {(booking.payment_status === 'demo_paid' || booking.payment_provider === 'demo' || booking.payment_mode === 'demo')
                      ? 'DEMO PAYMENT CONFIRMED'
                      : 'PAYMENT CONFIRMED'}
                  </div>
                  <div className="text-xs text-ticket-charcoal/70 font-mono mt-0.5">
                    {formatGstDateTime(booking.purchased_at || booking.confirmed_at)}
                  </div>
                </div>
              )}

              {/* 3. Tickets Issued */}
              {tickets.length > 0 && (tickets[0]?.created_at || booking.purchased_at || booking.created_at) && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-ticket-gold ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal">
                    TICKETS ISSUED ({tickets.length} Pass{tickets.length > 1 ? 'es' : ''})
                  </div>
                  <div className="text-xs text-ticket-charcoal/70 font-mono mt-0.5">
                    {formatGstDateTime(tickets[0]?.created_at || booking.purchased_at || booking.created_at)}
                  </div>
                </div>
              )}

              {/* 4. Confirmation Email Sent */}
              {(booking.purchased_at || booking.confirmed_at) && (
                <div className="relative">
                  <div className="absolute -left-6 top-1 w-3 h-3 rounded-full bg-sky-600 ring-4 ring-white" />
                  <div className="text-xs font-bold uppercase tracking-wider text-sky-900">
                    CONFIRMATION EMAIL SENT
                  </div>
                  <div className="text-xs text-ticket-charcoal/70 font-mono mt-0.5">
                    {formatGstDateTime(booking.purchased_at || booking.confirmed_at)}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Card: Tickets Issued */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-4 border-b border-ticket-beige/40 pb-2">
              Issued Tickets ({tickets.length})
            </h3>
            
            {tickets.length === 0 ? (
              <p className="text-sm text-ticket-charcoal/50">No tickets generated for this booking.</p>
            ) : (
              <div className="flex flex-col gap-3">
                {tickets.map((ticket) => (
                  <div key={ticket.id} className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-ticket-ivory/30 border border-ticket-beige/40 rounded-2xl gap-3">
                    <div>
                      <div className="text-sm font-semibold text-ticket-charcoal">{ticket.ticket_number}</div>
                      <div className="text-xs text-ticket-burgundy font-medium uppercase tracking-wider mt-0.5">
                        {ticket.ticket_type || 'General'} Tier
                      </div>
                    </div>
                    <div className="flex items-center gap-4 w-full sm:w-auto justify-between sm:justify-end">
                      <span className="text-xs text-ticket-charcoal/50">Qty: {ticket.quantity || 1}</span>
                      <span className={`inline-flex items-center justify-center px-3 py-1 rounded-full border text-xs font-semibold capitalize whitespace-nowrap shadow-2xs ${
                        ticket.status === 'active' || ticket.status === 'valid'
                          ? 'bg-green-50 text-green-700 border-green-200' 
                          : 'bg-red-50 text-red-700 border-red-200'
                      }`}>
                        {ticket.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

        </div>

        {/* Right Column: Actions & Timeline */}
        <div className="flex flex-col gap-6">
          
          {/* Card: Order Status */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-2 border-b border-ticket-beige/40 pb-2">
              Order Status
            </h3>

            <div>
              <span className="text-xs text-ticket-charcoal/60 uppercase font-semibold">Booking State</span>
              <div className="text-xl font-bold text-ticket-charcoal capitalize mt-1">{booking.booking_status}</div>
            </div>

            <div>
              <span className="text-xs text-ticket-charcoal/60 uppercase font-semibold">Payment State</span>
              <div className="text-xl font-bold text-ticket-charcoal capitalize mt-1">{booking.payment_status || 'Paid'}</div>
            </div>

            <div className="p-3 bg-ticket-ivory rounded-xl border border-ticket-beige/60">
              <span className="text-[11px] text-ticket-charcoal/60 uppercase font-bold block mb-1">
                PURCHASED AT (GST)
              </span>
              <div className="text-sm font-bold text-ticket-burgundy font-mono">
                {formatGstDateTime(booking.purchased_at || booking.confirmed_at || booking.created_at)}
              </div>
            </div>

            <div className="border-t border-beige/45 pt-4 flex flex-col gap-2">
              {booking.booking_status === 'pending' && (
                <button
                  onClick={() => handleUpdateStatus('confirmed')}
                  disabled={updating}
                  className="w-full py-3 bg-green-600 hover:bg-green-700 text-ticket-white font-semibold rounded-xl text-sm transition-all"
                >
                  Confirm Booking
                </button>
              )}
              {booking.booking_status !== 'cancelled' && booking.booking_status !== 'refunded' && (
                <>
                  <button
                    onClick={() => {
                      if (window.confirm(`Are you sure you want to cancel booking ${booking.booking_number}? This will invalidate related ticket admissions.`)) {
                        handleUpdateStatus('cancelled');
                      }
                    }}
                    disabled={updating}
                    className="w-full py-3 border border-red-200 text-red-600 hover:bg-red-50 font-semibold rounded-xl text-sm transition-all"
                  >
                    Cancel Booking
                  </button>
                  <div className="p-3 bg-amber-50/80 border border-amber-200/60 rounded-xl text-[11px] text-amber-800 leading-relaxed">
                    <strong>Payment Gateway Notice:</strong> System is operating under Demo Checkout mode. Merchant refunds through N-Genius are held until merchant gateway goes operational.
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Card: Complete Authoritative Pricing & Tax Breakdown */}
          <div className="bg-ticket-white border border-ticket-beige/60 rounded-3xl p-6 shadow-sm flex flex-col gap-4">
            <h3 className="font-playfair text-lg font-semibold text-ticket-charcoal mb-1 border-b border-ticket-beige/40 pb-2">
              Pricing & Tax Breakdown
            </h3>

            <div className="flex flex-col gap-2 text-xs sm:text-sm text-ticket-charcoal/75">
              <div className="flex justify-between">
                <span>Seats / Quantity</span>
                <span className="font-mono font-semibold text-ticket-charcoal">
                  {booking.seats || 'General'} ({booking.quantity || tickets.length || 1})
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
                  {booking.taxable_amount !== undefined && booking.taxable_amount !== null
                    ? formatAed(booking.taxable_amount)
                    : '—'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>
                  VAT ({Math.round(Number(booking.vat_rate ?? 0.05) * 100)}%
                  {booking.vat_inclusive ? ' Included' : ''})
                </span>
                <span className="font-mono">
                  {booking.vat !== undefined && booking.vat !== null
                    ? formatAed(booking.vat)
                    : 'Not recorded (Historical)'}
                </span>
              </div>
              <div className="flex justify-between font-bold text-ticket-charcoal text-base border-t border-ticket-beige/40 pt-2.5 mt-1">
                <span>Final Total ({booking.currency || 'AED'})</span>
                <span className="font-mono text-ticket-burgundy">{formatAed(booking.total_amount)}</span>
              </div>
            </div>

            {(booking.vat === undefined || booking.vat === null) && (
              <p className="text-[11px] bg-amber-50 text-amber-800 border border-amber-200 rounded-xl p-3">
                Historical booking created without stored tax fields. Flagged for review; original total preserved without recalculation.
              </p>
            )}
          </div>

        </div>

      </div>
    </div>
  );
};

export default AdminBookingDetails;
