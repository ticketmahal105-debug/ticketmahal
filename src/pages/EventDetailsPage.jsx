import { useState, useEffect, useMemo } from 'react';
import { useParams, Link, useSearchParams } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Star, Clock, Calendar, Globe, Play, Film, User,
  MapPin, Ticket, ChevronLeft, X, ShieldCheck, AlertTriangle, FileText, ExternalLink
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../context/CurrencyContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import NotFoundPage from './NotFoundPage';
import { dummyMovies, getMovieBySlug } from '../data/dummyMovies';
import { resolveVenueDetails } from '../data/verifiedVenues';
import WishlistButton from '../components/wishlist/WishlistButton';
import ShareEventModal from '../components/events/ShareEventModal';
import VenueLocationMap from '../components/events/VenueLocationMap';
import { useAuth } from '../hooks/useAuth';
import UnifiedBookingModal from '../components/booking/UnifiedBookingModal';
import { getAdminEventById, getVenues } from '../services/eventsService';
import { getSeatStatus } from '../services/seatHoldService';
import { evaluateEventAvailability } from '../utils/availabilityUtils';
import { formatGstDate, formatGstTime } from '../utils/dateUtils';
import { buildPublicEventUrl, ensureAbsoluteHttpsImage, buildCleanEventDescription } from '../utils/shareUtils';
import { buildVenueMapLinks } from '../utils/mapUtils';
import { applyDocumentSeo, buildEventStructuredData } from '../utils/seoUtils';

function upsertHeadMeta(selector, createAttrs, content) {
  if (typeof document === 'undefined' || !content) return;
  let el = document.head.querySelector(selector);
  if (!el) {
    el = document.createElement('meta');
    Object.entries(createAttrs).forEach(([k, v]) => el.setAttribute(k, v));
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export default function EventDetailsPage() {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice, isConverted } = useCurrency();

  const [movie, setMovie] = useState(null);
  const [liveVenues, setLiveVenues] = useState([]);
  const [seatStatusData, setSeatStatusData] = useState({ soldSeats: [], heldSeats: [] });
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [selectedShowtime, setSelectedShowtime] = useState('07:30 PM');
  const [ticketQuantity, setTicketQuantity] = useState(2);
  const [showTrailerModal, setShowTrailerModal] = useState(false);
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(false);
  const [bookingInitialMode, setBookingInitialMode] = useState(null);

  // Auto-open booking modal cleanly when redirected back from /cart or Google Auth checkout flow
  useEffect(() => {
    const modeCheckout = searchParams.get('checkout') === '1';
    const modeSelect = searchParams.get('select') === '1';
    if ((modeCheckout || modeSelect) && !loading && movie) {
      setBookingInitialMode(modeCheckout ? 'checkout' : 'select');
      setIsCheckoutOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('checkout');
      next.delete('select');
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams, loading, movie]);

  useEffect(() => {
    window.scrollTo(0, 0);
    const initialMovie = getMovieBySlug(slug) || dummyMovies.find((m) => m.id === slug);
    if (initialMovie) {
      setMovie(initialMovie);
      setLoading(false);
      document.title = initialMovie.seoTitle || `${initialMovie.title} – Tickets & Details | TicketMahal`;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) {
        metaDesc.setAttribute('content', initialMovie.seoDescription || initialMovie.shortDescription || '');
      }
    }

    // Fetch live event details and live admin venues simultaneously
    Promise.all([getAdminEventById(slug), getVenues()])
      .then(([{ data }, { data: venuesList }]) => {
        if (Array.isArray(venuesList)) setLiveVenues(venuesList);

        if (data) {
          setMovie((prev) => {
            const merged = {
              ...(prev || {}),
              ...data,
              title: data.event_name || prev?.title || 'Event Details',
              image: data.event_image || prev?.image,
              backdrop: data.backdrop_image || prev?.backdrop || data.event_image,
              venue: data.venue_name || prev?.venue,
              city: data.city || prev?.city,
              releaseDate: data.event_date || prev?.releaseDate,
              event_date: data.event_date || prev?.releaseDate,
              startingPrice: Number(data.starting_price ?? prev?.startingPrice ?? 120),
              category: data.category || prev?.category || 'Movies',
              shortDescription: data.description || data.short_description || prev?.shortDescription,
              duration: data.duration || prev?.runtime,
              runtime: data.duration || prev?.runtime,
              language: data.language || prev?.language,
              certificate: data.age_restriction || prev?.certificate,
              doors_open: data.doors_open || prev?.doors_open,
              start_time: data.start_time || prev?.start_time || '07:30 PM',
              end_time: data.end_time || prev?.end_time,
            };
            if (data.start_time && !prev?.start_time) {
              setSelectedShowtime(formatGstTime(data.start_time));
            }
            document.title = `${merged.title} – Tickets & Details | TicketMahal`;
            return merged;
          });
          setNotFound(false);
        } else if (!initialMovie) {
          setNotFound(true);
        }
        setLoading(false);
      })
      .catch(() => {
        if (!initialMovie) setNotFound(true);
        setLoading(false);
      });
  }, [slug]);

  // Fetch live sold/held inventory for the selected showtime
  useEffect(() => {
    if (!movie?.id && !movie?.slug) return;
    getSeatStatus({
      eventId: movie.id || movie.slug,
      showtime: selectedShowtime,
      date: movie.event_date || movie.releaseDate,
    }).then((res) => {
      if (res && res.success) {
        setSeatStatusData({
          soldSeats: res.soldSeats || [],
          heldSeats: res.heldSeats || [],
        });
      }
    }).catch(() => {});
  }, [movie?.id, movie?.slug, movie?.event_date, movie?.releaseDate, selectedShowtime, isCheckoutOpen]);

  const resolvedVenue = useMemo(
    () => resolveVenueDetails(movie, liveVenues),
    [movie, liveVenues]
  );

  const venueMapLinks = useMemo(
    () => buildVenueMapLinks({ venueName: movie?.venue, venueDetails: resolvedVenue, city: movie?.city }),
    [movie?.venue, resolvedVenue, movie?.city]
  );

  const availability = useMemo(
    () =>
      evaluateEventAvailability(movie, {
        soldSeats: seatStatusData.soldSeats,
        activeHeldSeats: seatStatusData.heldSeats,
        showtime: selectedShowtime,
      }),
    [movie, seatStatusData, selectedShowtime]
  );

  // Synchronize client-side Open Graph, Twitter Card, canonical URL, noindex, & Schema.org Event JSON-LD cleanly
  useEffect(() => {
    if (!movie || notFound) return;
    const status = String(movie.status || 'published').trim().toLowerCase();
    const isPrivateOrUnpublished = ['draft', 'archived', 'unpublished', 'private', 'deleted', 'hidden'].includes(status) || movie.is_private === true;

    if (isPrivateOrUnpublished) {
      applyDocumentSeo({ noindex: true });
      return () => {
        const scriptEl = document.getElementById('tm-structured-data');
        if (scriptEl) scriptEl.remove();
      };
    }

    const pageTitle = movie.seoTitle || `${movie.title} – Tickets & Details | Ticket Mahal`;
    const desc = buildCleanEventDescription(movie);
    const canonicalUrl = buildPublicEventUrl(movie);
    const ogImage = ensureAbsoluteHttpsImage(movie.image || movie.event_image);
    const jsonLd = buildEventStructuredData(movie, resolvedVenue, availability);

    applyDocumentSeo({
      title: pageTitle,
      description: desc,
      canonicalUrl,
      noindex: false,
      jsonLd,
    });
    upsertHeadMeta('meta[property="og:title"]', { property: 'og:title' }, pageTitle);
    upsertHeadMeta('meta[property="og:description"]', { property: 'og:description' }, desc);
    upsertHeadMeta('meta[property="og:image"]', { property: 'og:image' }, ogImage);
    upsertHeadMeta('meta[property="og:image:alt"]', { property: 'og:image:alt' }, `${movie.title} Official Poster`);
    upsertHeadMeta('meta[property="og:url"]', { property: 'og:url' }, canonicalUrl);
    upsertHeadMeta('meta[property="og:type"]', { property: 'og:type' }, 'website');
    upsertHeadMeta('meta[property="og:site_name"]', { property: 'og:site_name' }, 'Ticket Mahal');
    upsertHeadMeta('meta[name="twitter:card"]', { name: 'twitter:card' }, 'summary_large_image');
    upsertHeadMeta('meta[name="twitter:title"]', { name: 'twitter:title' }, pageTitle);
    upsertHeadMeta('meta[name="twitter:description"]', { name: 'twitter:description' }, desc);
    upsertHeadMeta('meta[name="twitter:image"]', { name: 'twitter:image' }, ogImage);

    return () => {
      const scriptEl = document.getElementById('tm-structured-data');
      if (scriptEl) scriptEl.remove();
    };
  }, [movie, notFound, resolvedVenue, availability]);

  if (loading) {
    return (
      <div className="bg-ticket-ivory min-h-screen flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-ticket-gold/30 border-t-ticket-burgundy rounded-full animate-spin" />
      </div>
    );
  }

  if (notFound || !movie) {
    return <NotFoundPage />;
  }

  const isCinemaOrShowtimes = (movie.category || '').toLowerCase().includes('movie') || movie.schedule_type === 'ongoing_cinema';
  const showtimes = isCinemaOrShowtimes
    ? ['04:15 PM', '07:30 PM', '09:45 PM', '11:15 PM']
    : [formatGstTime(movie.start_time || '07:30 PM')];

  const effectiveStartingPrice = availability.lowestPurchasablePrice;
  const isDisabledBooking = !availability.isBookable;

  const handleBookTickets = () => {
    if (isDisabledBooking) return;
    setIsCheckoutOpen(true);
  };

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-36 sm:pt-40 md:pt-44 lg:pt-36 pb-16">
        {/* Breadcrumb Header */}
        <div className="max-w-7xl mx-auto px-6 mb-6 relative z-10 flex items-center justify-between gap-4">
          <Link
            to="/events"
            className="inline-flex items-center gap-2 px-4 py-2 bg-ticket-white/90 backdrop-blur-sm border border-ticket-beige rounded-full text-xs font-bold tracking-wider uppercase text-ticket-charcoal/80 hover:text-ticket-burgundy hover:bg-white hover:border-ticket-gold/50 shadow-xs transition-all duration-300"
          >
            <ChevronLeft size={16} /> Back to Events
          </Link>

          {availability.statusBadge && (
            <span className={`px-4 py-1.5 rounded-full text-xs font-extrabold uppercase tracking-widest border shadow-xs ${
              availability.isSoldOut || availability.isCancelled
                ? 'bg-red-50 text-red-700 border-red-200'
                : availability.isPastOrEnded || availability.isSalesClosed
                  ? 'bg-neutral-100 text-neutral-700 border-neutral-300'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
            }`}>
              {availability.statusBadge}
            </span>
          )}
        </div>

        {/* HERO BANNER & EVENT HEADER */}
        <div className="relative w-full overflow-hidden bg-ticket-charcoal text-white">
          <div className="absolute inset-0 z-0">
            <img
              src={movie.backdrop || movie.image}
              alt={movie.title}
              className="w-full h-full object-cover opacity-25 filter blur-sm scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-ticket-charcoal via-ticket-charcoal/80 to-transparent" />
          </div>

          <div className="relative z-10 max-w-7xl mx-auto px-6 py-12 lg:py-16 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            {/* Poster Card - Preserves original proportions cleanly */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6 }}
              className="lg:col-span-4 flex justify-center"
            >
              <div className="relative group w-64 sm:w-72 md:w-80 rounded-2xl overflow-hidden shadow-2xl border border-white/10 bg-black/30">
                <img
                  src={movie.image}
                  alt={movie.title}
                  className="w-full h-auto object-contain transform group-hover:scale-105 transition-transform duration-500 no-mirror"
                />

                <div className="absolute top-4 left-4 bg-ticket-burgundy text-white text-[10px] font-bold tracking-widest uppercase px-3 py-1.5 rounded-full shadow-lg">
                  {availability.statusBadge || movie.badge || movie.category || 'FEATURED'}
                </div>

                {movie.trailer && (
                  <button
                    onClick={() => setShowTrailerModal(true)}
                    className="absolute inset-0 flex items-center justify-center bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity duration-300"
                    aria-label="Watch Trailer"
                  >
                    <div className="w-16 h-16 rounded-full bg-ticket-gold/90 text-ticket-charcoal flex items-center justify-center shadow-xl transform group-hover:scale-110 transition-transform">
                      <Play size={28} className="fill-current ml-1" />
                    </div>
                  </button>
                )}
              </div>
            </motion.div>

            {/* Event Details Summary */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, delay: 0.1 }}
              className="lg:col-span-8 text-left space-y-6"
            >
              <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                <span className="bg-ticket-burgundy/90 text-white px-3 py-1 rounded-full uppercase tracking-wider">
                  {movie.category}
                </span>
                {movie.year && (
                  <span className="bg-ticket-gold/20 text-ticket-gold px-3 py-1 rounded-full border border-ticket-gold/30">
                    {movie.year}
                  </span>
                )}
                {movie.certificate && (
                  <span className="bg-white/10 text-white/90 px-3 py-1 rounded-full border border-white/10">
                    {movie.certificate}
                  </span>
                )}
                {(movie.runtime || movie.duration) && (
                  <span className="bg-white/10 text-white/90 px-3 py-1 rounded-full border border-white/10 flex items-center gap-1.5">
                    <Clock size={13} /> {movie.runtime || movie.duration}
                  </span>
                )}
                {movie.imdbRating && (
                  <span className="bg-amber-400/20 text-amber-300 px-3 py-1 rounded-full border border-amber-400/30 flex items-center gap-1.5">
                    <Star size={13} className="fill-amber-300 text-amber-300" /> IMDb {movie.imdbRating}
                  </span>
                )}
              </div>

              <h1 className="font-playfair text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-white leading-tight">
                {movie.title}
              </h1>

              {movie.genre && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {movie.genre.split(',').map((g) => (
                    <span key={g} className="text-xs uppercase tracking-wider px-3 py-1 bg-white/5 border border-white/10 rounded-md text-white/80 font-medium">
                      {g.trim()}
                    </span>
                  ))}
                </div>
              )}

              <p className="text-base sm:text-lg text-white/80 font-light leading-relaxed max-w-3xl">
                {movie.shortDescription || movie.description}
              </p>

              {/* Quick Verified Specs Row */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 border-t border-b border-white/10 py-4 text-xs">
                <div>
                  <span className="text-white/40 block font-semibold uppercase tracking-wider mb-1">
                    {isCinemaOrShowtimes ? 'Release / Schedule' : 'Event Date'}
                  </span>
                  <span className="text-white font-medium">{formatGstDate(movie.event_date || movie.releaseDate)}</span>
                </div>
                <div>
                  <span className="text-white/40 block font-semibold uppercase tracking-wider mb-1">UAE Time (GST)</span>
                  <span className="text-white font-medium">{formatGstTime(movie.start_time || '07:30 PM')} GST</span>
                </div>
                <div>
                  <span className="text-white/40 block font-semibold uppercase tracking-wider mb-1">Language</span>
                  <span className="text-white font-medium">{movie.language || 'English'}</span>
                </div>
                <div>
                  <span className="text-white/40 block font-semibold uppercase tracking-wider mb-1">Venue</span>
                  {venueMapLinks.searchUrl ? (
                    <a
                      href={venueMapLinks.searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Open ${movie.venue} in Google Maps`}
                      className="text-ticket-gold font-medium hover:underline inline-flex items-center gap-1"
                    >
                      <span>{movie.venue}</span>
                      <ExternalLink size={11} className="shrink-0 opacity-80" />
                    </a>
                  ) : (
                    <span className="text-ticket-gold font-medium">{movie.venue}</span>
                  )}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-4 pt-2">
                {movie.trailer && (
                  <button
                    onClick={() => setShowTrailerModal(true)}
                    className="px-6 py-3 bg-ticket-gold text-ticket-charcoal font-semibold rounded-xl shadow-lg hover:bg-amber-300 transition-all duration-300 flex items-center gap-2 text-sm"
                  >
                    <Play size={18} className="fill-current" /> Watch Trailer
                  </button>
                )}

                <WishlistButton
                  event={{
                    id: movie.id,
                    title: movie.title,
                    slug: movie.slug,
                    image: movie.image,
                    venue: movie.venue,
                    startingPrice: effectiveStartingPrice,
                    category: movie.category,
                  }}
                  className="bg-white/10 text-white hover:bg-white/20 p-3 rounded-xl border border-white/10"
                />

                <ShareEventModal event={movie} />
              </div>
            </motion.div>
          </div>
        </div>

        {/* MAIN CONTENT GRID */}
        <div className="max-w-7xl mx-auto px-6 mt-12 grid grid-cols-1 lg:grid-cols-12 gap-12 text-left">
          {/* Left Column: Complete Metadata, Ticket Categories, Getting There Map & Terms */}
          <div className="lg:col-span-7 space-y-8">
            {/* Available Ticket Categories & Live Inventory (QA #24 & #23) */}
            <section className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-5">
              <div className="flex items-center justify-between border-b border-ticket-beige/60 pb-3">
                <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal flex items-center gap-2">
                  <Ticket size={22} className="text-ticket-burgundy" /> Available Ticket Categories
                </h3>
                <span className="text-[11px] font-mono text-ticket-charcoal/50">
                  Authoritative Currency: AED
                </span>
              </div>

              <div className="space-y-3">
                {availability.categories.map((cat) => (
                  <div
                    key={cat.id}
                    className={`flex items-center justify-between p-4 rounded-2xl border transition-all ${
                      cat.permanentlySoldOut
                        ? 'bg-neutral-50 border-neutral-200 opacity-75'
                        : cat.temporarilyHeldOnly
                          ? 'bg-amber-50/60 border-amber-200'
                          : 'bg-ticket-ivory/60 border-ticket-beige/70'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-bold text-sm text-ticket-charcoal">{cat.name}</h4>
                        {cat.section && (
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-white border border-ticket-beige text-ticket-charcoal/60">
                            {cat.section}
                          </span>
                        )}
                      </div>
                      <p className={`text-xs mt-1 font-medium ${
                        cat.permanentlySoldOut
                          ? 'text-red-700 font-bold'
                          : cat.temporarilyHeldOnly
                            ? 'text-amber-800'
                            : 'text-emerald-700'
                      }`}>
                        {cat.permanentlySoldOut
                          ? 'SOLD OUT'
                          : cat.temporarilyHeldOnly
                            ? 'All seats temporarily held (10m timeout)'
                            : `${cat.remainingAvailable} of ${cat.capacity} available`}
                      </p>
                    </div>

                    <div className="text-right">
                      <span className="font-playfair text-lg font-bold text-ticket-burgundy block">
                        {formatPrice(cat.price)}
                      </span>
                      {isConverted && (
                        <span className="text-[10px] font-mono text-ticket-charcoal/50">
                          AED {cat.price}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-ticket-charcoal/55">
                {movie.vat_inclusive
                  ? 'Ticket prices include 5% UAE VAT.'
                  : '5% UAE VAT is calculated at checkout on the taxable subtotal.'}{' '}
                {Number(movie.service_fee) > 0
                  ? `Service Fee: AED ${Number(movie.service_fee)}`
                  : 'Booking Fee: Free (No hidden service charges).'}
              </p>
            </section>

            {/* Getting There — Venue & Embedded Location Map (QA #20) */}
            <VenueLocationMap
              venueName={movie.venue}
              venueDetails={resolvedVenue}
              city={movie.city}
              doorsOpen={movie.doors_open}
              entryInstructions={movie.entry_instructions}
            />

            {/* Cast & Crew (Only rendered if event has actual cast/director records) */}
            {(movie.director || movie.writers || movie.cast) && (
              <div className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
                <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal border-b border-ticket-beige/60 pb-3 flex items-center gap-2">
                  <User size={22} className="text-ticket-burgundy" /> Cast & Key Crew
                </h3>

                {movie.director && (
                  <div>
                    <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-1">Director</span>
                    <span className="text-base font-semibold text-ticket-charcoal">{movie.director}</span>
                  </div>
                )}

                {movie.writers && (
                  <div>
                    <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-1">Writers</span>
                    <span className="text-sm font-medium text-ticket-charcoal/90">{movie.writers}</span>
                  </div>
                )}

                {movie.basedOn && (
                  <div>
                    <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-1">Based On</span>
                    <span className="text-sm font-medium text-ticket-charcoal/80 italic">{movie.basedOn}</span>
                  </div>
                )}

                {movie.cast && (
                  <div>
                    <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-3">Starring Cast</span>
                    <div className="flex flex-wrap gap-2">
                      {movie.cast.split(',').map((actor) => (
                        <span
                          key={actor}
                          className="px-3.5 py-1.5 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold text-ticket-charcoal hover:border-ticket-burgundy/40 transition-colors"
                        >
                          {actor.trim()}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Production & Reference Info (Never fabricates missing fields) */}
            {(movie.productionCompany || movie.distributor || movie.certificate) && (
              <div className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
                <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal border-b border-ticket-beige/60 pb-3 flex items-center gap-2">
                  <Film size={22} className="text-ticket-burgundy" /> Event & Production Specifications
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-sm">
                  {movie.productionCompany && (
                    <div>
                      <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-1">Production Company</span>
                      <span className="font-semibold text-ticket-charcoal">{movie.productionCompany}</span>
                    </div>
                  )}

                  {movie.distributor && (
                    <div>
                      <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-1">Distributor</span>
                      <span className="font-semibold text-ticket-charcoal">{movie.distributor}</span>
                    </div>
                  )}

                  {movie.imdbId && movie.imdbId !== '—' && (
                    <div>
                      <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-1">IMDb Reference</span>
                      <span className="font-mono text-xs text-ticket-burgundy bg-ticket-burgundy/5 px-2.5 py-1 rounded border border-ticket-burgundy/20 inline-block">
                        {movie.imdbId}
                      </span>
                    </div>
                  )}

                  {movie.certificate && (
                    <div>
                      <span className="text-xs uppercase tracking-wider text-ticket-charcoal/50 font-bold block mb-1">Age Restriction / Rating</span>
                      <span className="font-semibold text-ticket-charcoal">{movie.certificate}</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Event-Specific Entry Requirements & Terms & Conditions (QA #20) */}
            <section className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-4">
              <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal border-b border-ticket-beige/60 pb-3 flex items-center gap-2">
                <FileText size={22} className="text-ticket-burgundy" /> Entry Requirements & Event Terms
              </h3>
              <ul className="space-y-2.5 text-xs sm:text-sm text-ticket-charcoal/75 leading-relaxed list-disc pl-5">
                <li>
                  <strong>Entry Pass:</strong>{' '}
                  {movie.entry_instructions || resolvedVenue?.entry_instructions || 'Present your official Ticket Mahal digital QR E-Ticket upon arrival at the venue entrance.'}
                </li>
                {movie.certificate && (
                  <li>
                    <strong>Age Policy:</strong> Rated <strong>{movie.certificate}</strong>. Valid photo ID may be required at admission.
                  </li>
                )}
                <li>
                  <strong>Event Terms:</strong>{' '}
                  {movie.terms_and_conditions || 'Tickets are valid only for the selected event, date, and showtime. Re-entry is subject to venue policy.'}
                </li>
              </ul>
              <div className="pt-2 flex flex-wrap gap-4 text-xs font-semibold">
                <Link to="/terms" className="text-ticket-burgundy hover:underline inline-flex items-center gap-1">
                  <ShieldCheck size={14} /> Ticket Mahal Terms & Conditions
                </Link>
                <Link to="/refund-policy" className="text-ticket-burgundy hover:underline inline-flex items-center gap-1">
                  <ShieldCheck size={14} /> Refund & Cancellation Policy
                </Link>
              </div>
            </section>
          </div>

          {/* Right Column: Sticky Showtime & Booking Card */}
          <div className="lg:col-span-5">
            <div className="sticky top-28 bg-ticket-white border border-ticket-beige rounded-3xl p-6 sm:p-8 shadow-xl space-y-6">
              <div className="flex items-center justify-between border-b border-ticket-beige/60 pb-4">
                <div>
                  <span className="text-xs uppercase tracking-wider text-ticket-burgundy font-bold block">
                    {isRtl ? 'حجز المقاعد' : 'Reserve Seats'}
                  </span>
                  <h4 className="font-playfair text-2xl font-extrabold text-ticket-charcoal">
                    {isCinemaOrShowtimes ? (isRtl ? 'مواعيد العرض' : 'Book Showtimes') : 'Reserve Tickets'}
                  </h4>
                </div>
                <div className={isRtl ? 'text-left' : 'text-right'}>
                  <span className="text-xs text-ticket-charcoal/50 block">
                    {availability.isSoldOut ? 'Status' : t('home.from')}
                  </span>
                  <span className="font-playfair text-2xl font-bold text-ticket-burgundy">
                    {availability.isSoldOut ? 'SOLD OUT' : formatPrice(effectiveStartingPrice)}
                  </span>
                </div>
              </div>

              {/* Availability Status Notice (Ended / Sold Out / Held / Sales Window) */}
              {availability.message && (
                <div className={`p-4 rounded-2xl border text-xs flex items-start gap-3 ${
                  availability.isSoldOut || availability.isCancelled
                    ? 'bg-red-50 border-red-200 text-red-800'
                    : availability.isPastOrEnded || availability.isSalesClosed
                      ? 'bg-neutral-100 border-neutral-300 text-neutral-700'
                      : 'bg-amber-50 border-amber-200 text-amber-800'
                }`}>
                  <AlertTriangle size={18} className="shrink-0 mt-0.5" />
                  <div>
                    <strong className="uppercase tracking-wider block mb-0.5">{availability.statusBadge}</strong>
                    <p className="leading-relaxed">{availability.message}</p>
                  </div>
                </div>
              )}

              {/* Location venue */}
              <div className="flex items-start gap-3 bg-ticket-ivory p-3.5 rounded-2xl border border-ticket-beige/60">
                <MapPin size={20} className="text-ticket-burgundy mt-0.5 flex-shrink-0" />
                <div>
                  {venueMapLinks.searchUrl ? (
                    <a
                      href={venueMapLinks.searchUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title={`Open ${movie.venue} in Google Maps`}
                      className="text-xs font-bold text-ticket-charcoal hover:text-ticket-burgundy hover:underline inline-flex items-center gap-1.5 transition-colors"
                    >
                      <span>{movie.venue}</span>
                      <ExternalLink size={12} className="text-ticket-burgundy shrink-0" />
                    </a>
                  ) : (
                    <span className="text-xs font-bold text-ticket-charcoal block">{movie.venue}</span>
                  )}
                  <span className="text-xs text-ticket-charcoal/60 block">{resolvedVenue?.address ? `${resolvedVenue.address}, ` : ''}{movie.city}, UAE</span>
                </div>
              </div>

              {/* Showtimes Picker */}
              <div>
                <label className="text-xs uppercase tracking-wider font-bold text-ticket-charcoal/60 block mb-3">
                  {isRtl
                    ? `اختر موعد العرض (${formatGstDate(movie.event_date || movie.releaseDate)})`
                    : `Select Showtime (${formatGstDate(movie.event_date || movie.releaseDate)} · GST)`}
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {showtimes.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={isDisabledBooking}
                      onClick={() => setSelectedShowtime(st)}
                      className={`py-2.5 px-3 rounded-xl text-xs font-bold tracking-wider transition-all duration-200 ${
                        isDisabledBooking
                          ? 'bg-neutral-100 text-neutral-400 border border-neutral-200 cursor-not-allowed'
                          : selectedShowtime === st
                            ? 'bg-ticket-burgundy text-white shadow-md'
                            : 'bg-ticket-ivory text-ticket-charcoal border border-ticket-beige hover:border-ticket-burgundy/40'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Quantity Picker */}
              <div>
                <label className="text-xs uppercase tracking-wider font-bold text-ticket-charcoal/60 block mb-3">
                  {isRtl ? 'عدد التذاكر' : 'Number of Tickets'}
                </label>
                <div className="flex items-center justify-between bg-ticket-ivory border border-ticket-beige rounded-xl p-2">
                  <button
                    type="button"
                    disabled={isDisabledBooking}
                    onClick={() => setTicketQuantity(Math.max(1, ticketQuantity - 1))}
                    className="w-10 h-10 rounded-lg bg-ticket-white text-ticket-charcoal font-bold text-lg hover:bg-ticket-beige/50 disabled:opacity-40 transition-colors flex items-center justify-center shadow-sm"
                  >
                    -
                  </button>
                  <span className="font-bold text-ticket-charcoal text-base">
                    {ticketQuantity} {isRtl ? 'تذاكر' : 'Tickets'}
                  </span>
                  <button
                    type="button"
                    disabled={isDisabledBooking}
                    onClick={() => setTicketQuantity(Math.min(availability.maxTicketsPerBooking || 8, availability.totalRemaining > 0 ? availability.totalRemaining : (availability.maxTicketsPerBooking || 8), ticketQuantity + 1))}
                    className="w-10 h-10 rounded-lg bg-ticket-white text-ticket-charcoal font-bold text-lg hover:bg-ticket-beige/50 disabled:opacity-40 transition-colors flex items-center justify-center shadow-sm"
                  >
                    +
                  </button>
                </div>
              </div>

              {/* Total Calculation Preview */}
              <div className="bg-ticket-ivory/80 p-4 rounded-2xl border border-ticket-beige/60 flex items-center justify-between text-sm">
                <span className="font-medium text-ticket-charcoal/70">
                  {isConverted ? t('booking.indicativeTotal') : 'Estimated Subtotal'}
                </span>
                <div className={isRtl ? 'text-left' : 'text-right'}>
                  <span className="font-playfair text-xl font-bold text-ticket-burgundy block">
                    {availability.isSoldOut ? 'SOLD OUT' : formatPrice(effectiveStartingPrice * ticketQuantity, { decimals: 2 })}
                  </span>
                  {isConverted && !availability.isSoldOut && (
                    <span className="text-[11px] font-mono text-ticket-charcoal/50">
                      (AED {(effectiveStartingPrice * ticketQuantity).toFixed(2)})
                    </span>
                  )}
                </div>
              </div>

              {/* Book Button — Disabled when Sold Out, Ended, Cancelled or Temporarily Held */}
              <button
                type="button"
                onClick={handleBookTickets}
                disabled={isDisabledBooking}
                className={`w-full py-4 font-bold rounded-2xl shadow-lg transition-all duration-300 flex items-center justify-center gap-2 text-base tracking-wide uppercase ${
                  isDisabledBooking
                    ? 'bg-neutral-300 text-neutral-600 cursor-not-allowed shadow-none'
                    : 'bg-ticket-burgundy text-white hover:bg-ticket-burgundy/90'
                }`}
              >
                <Ticket size={20} />
                {availability.isSoldOut
                  ? 'SOLD OUT'
                  : availability.isPastOrEnded
                    ? 'EVENT ENDED'
                    : availability.isCancelled
                      ? 'EVENT CANCELLED'
                      : availability.isAllTemporarilyHeld
                        ? 'SEATS TEMPORARILY HELD'
                        : t('booking.selectTickets')}
              </button>
            </div>
          </div>
        </div>
      </main>

      {/* TRAILER MODAL */}
      <AnimatePresence>
        {showTrailerModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="relative max-w-4xl w-full bg-ticket-charcoal rounded-3xl overflow-hidden shadow-2xl p-6 text-white border border-white/10"
            >
              <div className="flex justify-between items-center border-b border-white/10 pb-4 mb-6">
                <div>
                  <span className="text-xs uppercase tracking-widest text-ticket-gold font-semibold">Official Trailer</span>
                  <h3 className="font-playfair text-2xl font-bold">{movie.title}</h3>
                </div>
                <button
                  onClick={() => setShowTrailerModal(false)}
                  className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="relative aspect-video bg-black rounded-2xl flex flex-col items-center justify-center p-8 text-center border border-white/5">
                <Play size={48} className="text-ticket-gold mb-4 animate-pulse" />
                <h4 className="text-lg font-bold mb-2">{movie.trailer}</h4>
                <p className="text-xs text-white/60 max-w-md">
                  Demonstration stream for {movie.title} ({movie.year}).
                </p>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* UNIFIED DYNAMIC BOOKING & SEAT SELECTION MODAL */}
      <UnifiedBookingModal
        isOpen={isCheckoutOpen}
        onClose={() => {
          setIsCheckoutOpen(false);
          setBookingInitialMode(null);
        }}
        movie={movie}
        selectedShowtime={selectedShowtime}
        user={user}
        initialMode={bookingInitialMode}
        initialQuantity={ticketQuantity}
      />

      <Footer />
    </div>
  );
}
