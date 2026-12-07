import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, MapPin, Calendar, Clock, ArrowUpRight, X, Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../context/CurrencyContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import WishlistButton from '../components/wishlist/WishlistButton';
import EventFilterBar from '../components/events/EventFilterBar';
import {
  getSearchableEvents,
  searchEvents,
  sanitizeSearchQuery,
  MAX_SEARCH_QUERY_LENGTH
} from '../services/searchService';
import {
  extractAvailableCategories,
  extractAvailableCities,
  extractPriceBoundsAed,
  filterEvents,
  sortEvents,
  parseFiltersFromUrl,
  buildUpdatedSearchParams
} from '../utils/eventFilterSort';
import { formatGstDate, formatGstTime } from '../utils/dateUtils';
import { usePageSeo } from '../utils/seoUtils';

export default function EventsPage() {
  usePageSeo({
    title: 'Explore Upcoming Events & Shows | Ticket Mahal',
    description: 'Browse upcoming movies, concerts, comedy shows, theatre productions, festivals, and curated experiences across the UAE on Ticket Mahal.',
    canonicalPath: '/events',
  });
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice } = useCurrency();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawQuery = searchParams.get('search') || searchParams.get('q') || '';
  const urlSearchQuery = sanitizeSearchQuery(rawQuery);

  // Default sorting for upcoming event listings: Date Soonest First (QA #19)
  const filters = useMemo(
    () => parseFiltersFromUrl(searchParams, 'date-asc'),
    [searchParams]
  );

  const [events, setEvents] = useState([]);
  const [searchInput, setSearchInput] = useState(urlSearchQuery);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(null);

  useEffect(() => {
    setSearchInput(urlSearchQuery);
  }, [urlSearchQuery]);

  // Load published upcoming events (excludes completed/expired/cancelled/drafts)
  useEffect(() => {
    window.scrollTo(0, 0);
    let isMounted = true;

    const loadEvents = async () => {
      setLoading(true);
      setFetchError(null);
      try {
        if (urlSearchQuery) {
          const res = await searchEvents(urlSearchQuery, { includeEnded: false });
          if (isMounted) {
            if (res.error) setFetchError(res.error);
            setEvents(res.results || []);
          }
        } else {
          const data = await getSearchableEvents(false, { includeEnded: false });
          if (isMounted) {
            setEvents(Array.isArray(data) ? data : []);
          }
        }
      } catch (err) {
        if (isMounted) {
          setFetchError('Unable to load events right now. Please try again.');
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    loadEvents();
    return () => {
      isMounted = false;
    };
  }, [urlSearchQuery]);

  const availableCategories = useMemo(() => extractAvailableCategories(events), [events]);
  const availableCities = useMemo(() => extractAvailableCities(events), [events]);
  const priceBounds = useMemo(() => extractPriceBoundsAed(events), [events]);

  const filteredEvents = useMemo(() => {
    const filtered = filterEvents(events, filters);
    return sortEvents(filtered, filters.sort);
  }, [events, filters]);

  const handleFilterChange = (updates) => {
    const next = buildUpdatedSearchParams(searchParams, updates, 'date-asc');
    setSearchParams(next);
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    const clean = sanitizeSearchQuery(searchInput);
    const next = new URLSearchParams(searchParams);
    next.delete('search');
    if (clean) next.set('q', clean);
    else next.delete('q');
    setSearchParams(next);
  };

  const handleClearSearch = () => {
    setSearchInput('');
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    next.delete('search');
    setSearchParams(next);
  };

  const handleClearAllFilters = () => {
    const next = new URLSearchParams();
    if (urlSearchQuery) next.set('q', urlSearchQuery);
    setSearchParams(next);
  };

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-32 pb-24">
        {/* Page Hero Header */}
        <div className="max-w-7xl mx-auto px-6 mb-8 text-left">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-ticket-beige/60">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-ticket-burgundy" />
                <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy">
                  Curated Repertoire
                </span>
              </div>
              <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
                All Events & Premieres
              </h1>
              <p className="text-sm sm:text-base text-ticket-charcoal/60 mt-3 max-w-2xl font-light leading-relaxed">
                Explore Dubai and the UAE's most celebrated cinematic releases, musical concerts, theatrical productions, and cultural spectacles.
              </p>
            </div>

            <div className="text-right flex md:flex-col items-center md:items-end justify-between text-xs text-ticket-charcoal/60">
              <span className="font-semibold text-ticket-burgundy text-lg md:text-xl font-playfair">
                {filteredEvents.length} {filteredEvents.length === 1 ? 'Experience' : 'Experiences'}
              </span>
              <span>Showing active UAE listings</span>
            </div>
          </div>
        </div>

        {/* In-Page Search + Unified Filter & Sort Toolbar */}
        <div className="max-w-7xl mx-auto px-6 mb-10 space-y-4">
          <form onSubmit={handleSearchSubmit} className="relative flex items-center gap-2 bg-ticket-white border border-ticket-beige/80 rounded-2xl p-2 shadow-xs">
            <div className="relative flex-1 flex items-center">
              <Search className="absolute left-3.5 text-ticket-charcoal/40" size={17} />
              <input
                type="text"
                maxLength={MAX_SEARCH_QUERY_LENGTH}
                placeholder="Search by event, artist, or venue..."
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="w-full pl-10 pr-8 py-2 bg-ticket-ivory/50 border border-ticket-beige/70 rounded-xl text-sm font-medium text-ticket-charcoal placeholder-ticket-charcoal/40 outline-none focus:border-ticket-gold transition-all"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={handleClearSearch}
                  aria-label="Clear search"
                  className="absolute right-2.5 text-ticket-charcoal/40 hover:text-ticket-charcoal p-1"
                >
                  <X size={14} />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-5 py-2.5 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-colors shrink-0"
            >
              Search
            </button>
          </form>

          <EventFilterBar
            filters={filters}
            onFilterChange={handleFilterChange}
            onClearAllFilters={handleClearAllFilters}
            availableCategories={availableCategories}
            availableCities={availableCities}
            priceBounds={priceBounds}
            showRelevanceSort={Boolean(urlSearchQuery)}
            totalResultsCount={filteredEvents.length}
          />
        </div>

        {/* Events Grid */}
        <div className="max-w-7xl mx-auto px-6">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-[420px] rounded-3xl bg-ticket-white border border-ticket-beige/60 animate-pulse p-6" />
              ))}
            </div>
          ) : fetchError ? (
            <div className="bg-ticket-white rounded-3xl border border-amber-200 p-12 text-center shadow-sm">
              <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal mb-2">Unable to load events</h3>
              <p className="text-sm text-ticket-charcoal/60 mb-6">{fetchError}</p>
              <button
                onClick={() => window.location.reload()}
                className="px-6 py-2.5 bg-ticket-burgundy text-white text-xs font-semibold rounded-full"
              >
                Try Again
              </button>
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="bg-ticket-white rounded-3xl border border-ticket-beige/60 p-12 text-center shadow-sm">
              <div className="w-14 h-14 rounded-full bg-ticket-burgundy/5 flex items-center justify-center mx-auto mb-4 text-ticket-burgundy">
                <Compass size={26} />
              </div>
              <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal mb-2">No events found</h3>
              <p className="text-sm text-ticket-charcoal/60 mb-6 max-w-md mx-auto">
                We couldn't find any events matching your selected criteria. Try clearing your filters or adjusting your date and price range.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                {urlSearchQuery && (
                  <button
                    onClick={handleClearSearch}
                    className="px-6 py-2.5 bg-ticket-ivory border border-ticket-beige text-ticket-charcoal text-xs font-semibold rounded-full hover:bg-white transition-all"
                  >
                    Clear Search
                  </button>
                )}
                <button
                  onClick={handleClearAllFilters}
                  className="px-6 py-2.5 bg-ticket-burgundy text-white text-xs font-semibold rounded-full hover:bg-ticket-burgundy/90 transition-all shadow-sm"
                >
                  Clear All Filters
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 text-left">
              {filteredEvents.map((event, idx) => {
                const isSoldOut = Boolean(event.isSoldOut);
                return (
                  <motion.div
                    key={event.id || idx}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: Math.min(idx * 0.05, 0.3) }}
                    className="group bg-ticket-white rounded-3xl border border-ticket-beige/70 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative aspect-[16/10] overflow-hidden bg-ticket-charcoal/5">
                        <img
                          src={event.image}
                          alt={event.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 no-mirror"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                        <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
                          <span className={`px-3 py-1 backdrop-blur-md text-white text-[10px] font-bold tracking-widest uppercase rounded-full shadow-sm ${
                            isSoldOut ? 'bg-red-700/95' : 'bg-ticket-burgundy/90'
                          }`}>
                            {isSoldOut ? 'SOLD OUT' : (event.badge || event.category || 'PREMIERE')}
                          </span>
                          <div className="bg-white/80 backdrop-blur-md rounded-full p-1 shadow-sm">
                            <WishlistButton
                              event={{
                                id: event.id,
                                title: event.title,
                                slug: event.slug,
                                image: event.image,
                                venue: event.venue,
                                startingPrice: event.startingPrice,
                                category: event.category
                              }}
                            />
                          </div>
                        </div>

                        <div className="absolute bottom-4 left-4 right-4 text-white">
                          <span className="text-[11px] font-medium tracking-wide text-white/80 uppercase block">
                            {event.category || 'Live Experience'}
                          </span>
                          <h3 className="font-playfair text-xl font-bold text-white drop-shadow-sm line-clamp-1">
                            {event.title}
                          </h3>
                        </div>
                      </div>

                      <div className="p-5 sm:p-6 space-y-4">
                        <div className="flex items-start gap-2.5 text-xs text-ticket-charcoal/70">
                          <MapPin size={16} className="text-ticket-burgundy shrink-0 mt-0.5" />
                          <span className="line-clamp-1">{event.venue} • {event.city || 'Dubai'}</span>
                        </div>

                        <div className="flex items-center gap-4 text-xs text-ticket-charcoal/60">
                          <div className="flex items-center gap-1.5">
                            <Calendar size={14} className="text-ticket-gold" />
                            <span>{formatGstDate(event.event_date || event.releaseDate)}</span>
                          </div>
                          {event.start_time && (
                            <div className="flex items-center gap-1.5">
                              <Clock size={14} className="text-ticket-charcoal/40" />
                              <span>{formatGstTime(event.start_time)} GST</span>
                            </div>
                          )}
                        </div>

                        <p className="text-xs text-ticket-charcoal/60 line-clamp-2 leading-relaxed font-light">
                          {event.shortDescription || 'Experience unmatched live entertainment with reserved luxury seating.'}
                        </p>
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 pt-0 border-t border-ticket-beige/40 mt-4 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-ticket-charcoal/40 font-semibold block">
                          {isSoldOut ? 'Status' : t('home.from')}
                        </span>
                        <span className="text-base font-bold text-ticket-burgundy">
                          {isSoldOut ? 'SOLD OUT' : formatPrice(event.startingPrice)}
                        </span>
                      </div>

                      <Link
                        to={`/events/${event.slug || event.id}`}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl transition-all duration-200 shadow-sm group/btn ${
                          isSoldOut
                            ? 'bg-neutral-200 text-neutral-600 hover:bg-neutral-300'
                            : 'bg-ticket-burgundy text-white hover:bg-ticket-burgundy/90'
                        }`}
                      >
                        <span>{isSoldOut ? 'View Details' : t('booking.selectTickets')}</span>
                        <ArrowUpRight size={14} className={`group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 transition-transform ${isRtl ? 'rotate-[-90deg]' : ''}`} />
                      </Link>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
