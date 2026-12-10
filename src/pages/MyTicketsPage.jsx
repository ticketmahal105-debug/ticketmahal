import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { AnimatePresence } from 'framer-motion';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { getUserTickets } from '../services/ticketsService';
import { customerResendTickets } from '../services/bookingsService';
import Navbar from '../components/Navbar';
import ProfileSidebar from '../components/profile/ProfileSidebar';
import TicketCard from '../components/tickets/TicketCard';
import TicketDetailsModal from '../components/tickets/TicketDetailsModal';
import TicketsEmptyState from '../components/tickets/TicketsEmptyState';
import TicketsSkeleton from '../components/tickets/TicketsSkeleton';
import { evaluateEventAvailability } from '../utils/availabilityUtils';
import { usePageSeo } from '../utils/seoUtils';

const FILTERS = ['all', 'upcoming', 'past', 'cancelled'];

const MyTicketsPage = () => {
  usePageSeo({ title: 'My E-Tickets | Ticket Mahal', noindex: true });
  const { user } = useAuth();
  const navigate = useNavigate();
  const [tickets, setTickets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [filter, setFilter] = useState('all');
  const [selectedTicket, setSelectedTicket] = useState(null);
  const [resendingBookingRef, setResendingBookingRef] = useState(null);
  const [resendFeedback, setResendFeedback] = useState(null);

  const handleResendTicket = async (ticket) => {
    const ref = ticket.booking_reference || ticket.ticket_number;
    if (!ref || resendingBookingRef) return;
    setResendingBookingRef(ref);
    setResendFeedback(null);
    try {
      const res = await customerResendTickets(ref);
      setResendFeedback({
        type: 'success',
        text: `Your original E-Tickets have been accepted for delivery to ${res.maskedRecipient || 'your registered email'}. (Status: ${res.emailStatus || 'accepted'})`,
      });
    } catch (err) {
      setResendFeedback({
        type: 'error',
        text: err.message || 'Unable to resend E-Ticket right now. Please try again shortly.',
      });
    } finally {
      setResendingBookingRef(null);
    }
  };

  const fetchTickets = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: fetchError } = await getUserTickets(user.id);
      if (fetchError) throw fetchError;
      setTickets(data || []);
    } catch (err) {
      console.error('Error fetching tickets:', err);
      setError('We couldn\'t load your tickets. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    fetchTickets();
  }, [fetchTickets]);

  // Close modal on Escape
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') setSelectedTicket(null);
    };
    if (selectedTicket) document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [selectedTicket]);

  const getFilteredTickets = () => {
    switch (filter) {
      case 'upcoming':
        return tickets.filter((t) => {
          if (t.status !== 'active' && t.status !== 'valid') return false;
          if (t.events) {
            const avail = evaluateEventAvailability(t.events);
            if (avail.isPastOrEnded || avail.isCancelled) return false;
          }
          return true;
        }).sort((a, b) => {
          const dA = new Date(a.events?.event_date || a.created_at || 0);
          const dB = new Date(b.events?.event_date || b.created_at || 0);
          return dB - dA;
        });

      case 'past':
        return tickets.filter((t) => {
          if (t.status === 'cancelled' || t.status === 'refunded') return false;
          if (t.status === 'used' || t.status === 'expired' || t.status === 'checked_in') return true;
          if (t.events) {
            const avail = evaluateEventAvailability(t.events);
            if (avail.isPastOrEnded) return true;
          }
          return false;
        });

      case 'cancelled':
        return tickets.filter((t) => t.status === 'cancelled' || t.status === 'refunded');

      default:
        return tickets;
    }
  };

  const filteredTickets = getFilteredTickets();

  const FILTER_LABELS = {
    all: 'All',
    upcoming: 'Upcoming',
    past: 'Past',
    cancelled: 'Cancelled',
  };

  return (
    <div className="bg-premium-noise min-h-screen selection:bg-ticket-burgundy/30 selection:text-charcoal pt-32 px-6 pb-24 font-sans">
      <Navbar />

      <div className="max-w-7xl mx-auto">
        {/* Page Header */}
        <div className="mb-8">
          <h1 className="font-playfair text-3xl md:text-4xl text-ticket-charcoal font-semibold tracking-wide">
            My Tickets
          </h1>
          <p className="text-ticket-charcoal/60 mt-2">View and manage your event tickets.</p>
        </div>

        <div className="flex flex-col md:flex-row gap-8">
          {/* Sidebar */}
          <div className="w-full md:w-[280px] shrink-0">
            <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-4 shadow-sm sticky top-32">
              <ProfileSidebar />
            </div>
          </div>

          {/* Main Content */}
          <div className="flex-1 min-w-0">
            {/* Filter Pills */}
            <div className="flex gap-2 flex-wrap mb-6">
              {FILTERS.map((f) => (
                <button
                  key={f}
                  onClick={() => setFilter(f)}
                  className={`px-5 py-2 rounded-full text-sm font-medium transition-all duration-200 ${
                    filter === f
                      ? 'bg-ticket-burgundy/10 text-ticket-burgundy border border-ticket-gold/25'
                      : 'bg-ticket-white text-ticket-charcoal/60 border border-ticket-beige hover:bg-ivory hover:text-ticket-charcoal'
                  }`}
                >
                  {FILTER_LABELS[f]}
                </button>
              ))}
            </div>

            {resendFeedback && (
              <div
                role="status"
                className={`mb-5 px-4 py-3 rounded-2xl border text-xs sm:text-sm flex items-start gap-2.5 ${
                  resendFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                    : 'bg-rose-50 border-rose-200 text-rose-800'
                }`}
              >
                {resendFeedback.type === 'success' ? (
                  <CheckCircle2 size={16} className="shrink-0 mt-0.5 text-emerald-700" />
                ) : (
                  <AlertCircle size={16} className="shrink-0 mt-0.5 text-rose-700" />
                )}
                <span>{resendFeedback.text}</span>
              </div>
            )}

            {/* Content Area */}
            {loading ? (
              <TicketsSkeleton />
            ) : error ? (
              <div className="flex flex-col items-center justify-center py-20 text-center gap-4">
                <p className="text-ticket-charcoal/60">{error}</p>
                <button
                  onClick={fetchTickets}
                  className="flex items-center gap-2 px-5 py-2.5 border border-ticket-beige rounded-full text-sm font-medium text-ticket-charcoal hover:bg-ivory transition-colors"
                >
                  <RefreshCw size={14} />
                  Try Again
                </button>
              </div>
            ) : filteredTickets.length === 0 ? (
              <TicketsEmptyState filter={tickets.length === 0 ? 'all' : filter} />
            ) : (
              <div className="flex flex-col gap-4">
                {filteredTickets.map((ticket) => (
                  <TicketCard
                    key={ticket.id}
                    ticket={ticket}
                    resending={Boolean(resendingBookingRef && resendingBookingRef === (ticket.booking_reference || ticket.ticket_number))}
                    onResend={handleResendTicket}
                    onView={(t) => {
                      if (t.booking_reference || t.ticket_number) {
                        navigate(`/view-ticket/${t.booking_reference || t.ticket_number}`);
                      } else {
                        setSelectedTicket(t);
                      }
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Ticket Details Modal */}
      <AnimatePresence>
        {selectedTicket && (
          <TicketDetailsModal
            ticket={selectedTicket}
            user={user}
            onClose={() => setSelectedTicket(null)}
          />
        )}
      </AnimatePresence>
    </div>
  );
};

export default MyTicketsPage;
