import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import {
  Search, MapPin, Calendar, Clock, ArrowUpRight, X, ArrowLeft, RefreshCw, Compass, AlertTriangle
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../context/CurrencyContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import WishlistButton from '../components/wishlist/WishlistButton';
import EventFilterBar from '../components/events/EventFilterBar';
import {
  searchEvents,
  getSearchableEvents,
  highlightMatch,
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

export default function SearchResultsPage() {
  usePageSeo({ title: 'Search Events | Ticket Mahal', noindex: true });
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice } = useCurrency();
  const [searchParams, setSearchParams] = useSearchParams();

  const rawUrlQuery = searchParams.get('q') || searchParams.get('search') || '';
  const currentQuery = sanitizeSearchQuery(rawUrlQuery);

  const filters = useMemo(
    () => parseFiltersFromUrl(searchParams, currentQuery ? 'relevance' : 'date-asc'),
    [searchParams, currentQuery]
  );

  const [inputQuery, setInputQuery] = useState(currentQuery);
  const [allCatalogEvents, setAllCatalogEvents] = useState([]);
  const [allMatchedEvents, setAllMatchedEvents] = useState([]);
  const [totalMatchesAcrossAllLocations, setTotalMatchesAcrossAllLocations] = useState(0);
  const [loading, setLoading] = useState(true);
  const [searchError, setSearchError] = useState(null);

  // Sync search input with URL changes (e.g. browser back/forward)
  useEffect(() => {
    setInputQuery(currentQuery);
  }, [currentQuery]);

  // Execute search & load catalog metadata
  const runSearch = async () => {
    setLoading(true);
    setSearchError(null);
    try {
      const [catalog, res] = await Promise.all([
        getSearchableEvents(false, { includeEnded: false }),
        searchEvents(currentQuery, { location: null, category: null })
      ]);

      if (res.error) {
        setSearchError(res.error);
        setAllMatchedEvents([]);
        setTotalMatchesAcrossAllLocations(0);
      } else {
        setAllCatalogEvents(Array.isArray(catalog) ? catalog : []);
        setAllMatchedEvents(res.results || []);
        setTotalMatchesAcrossAllLocations(res.totalCount || 0);
      }
    } catch (_) {
      setSearchError('We encountered a network issue while searching events. Please try again.');
      setAllMatchedEvents([]);
      setTotalMatchesAcrossAllLocations(0);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
    runSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentQuery]);

  // Dynamic filter options extracted strictly from published events
  const availableCategories = useMemo(() => extractAvailableCategories(allCatalogEvents), [allCatalogEvents]);
  const availableCities = useMemo(() => extractAvailableCities(allCatalogEvents), [allCatalogEvents]);
  const priceBounds = useMemo(() => extractPriceBoundsAed(allCatalogEvents), [allCatalogEvents]);

  // Apply multi-criteria filters then sort across complete dataset
  const displayedEvents = useMemo(() => {
    const filtered = filterEvents(allMatchedEvents, filters);
    return sortEvents(filtered, filters.sort);
  }, [allMatchedEvents, filters]);

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    const cleaned = sanitizeSearchQuery(inputQuery);
    const next = new URLSearchParams(searchParams);
    next.delete('search');
    if (cleaned) {
      next.set('q', cleaned);
    } else {
      next.delete('q');
    }
    setSearchParams(next);
  };

  const handleClearSearch = () => {
    setInputQuery('');
    const next = new URLSearchParams(searchParams);
    next.delete('q');
    next.delete('search');
    setSearchParams(next);
  };

  const handleFilterChange = (updates) => {
    const next = buildUpdatedSearchParams(
      searchParams,
      updates,
      currentQuery ? 'relevance' : 'date-asc'
    );
    setSearchParams(next);
  };

  // Clear All Filters while PRESERVING the customer's search query (QA #18)
  const handleClearAllFilters = () => {
    const next = new URLSearchParams();
    if (currentQuery) next.set('q', currentQuery);
    setSearchParams(next);
  };

  const isCityFilteredOut =
    !searchError &&
    filters.city &&
    filters.city !== 'All Cities' &&
    filters.city !== 'All UAE Locations' &&
    displayedEvents.length === 0 &&
    allMatchedEvents.length > 0;

  return (
    <div className="bg-premium-noise min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-32 pb-24">
        <div className="max-w-7xl mx-auto px-6">
          {/* Breadcrumb */}
          <div className="mb-6 flex items-center justify-between text-xs text-ticket-charcoal/60">
            <Link
              to="/events"
              className="inline-flex items-center gap-1.5 hover:text-ticket-burgundy transition-colors font-medium"
            >
              <ArrowLeft size={14} className="rtl:rotate-180" />
              <span>Back to All Events</span>
            </Link>
            <span className="font-mono text-[11px] uppercase tracking-wider text-ticket-charcoal/40">
              Ticket Mahal Search
            </span>
          </div>

          {/* Heading & Exact Result Count */}
          <div className="mb-6">
            <h1 className="font-playfair text-3xl sm:text-4xl md:text-5xl font-bold text-ticket-charcoal tracking-tight">
              {currentQuery ? (
                <>
                  Search results for{' '}
                  <span className="text-ticket-burgundy italic">"{currentQuery}"</span>
                </>
              ) : (
                'All Upcoming Events'
              )}
            </h1>
            <p className="mt-2 text-sm text-ticket-charcoal/60">
              {loading ? (
                'Searching available events...'
              ) : searchError ? (
                'Search encountered a connectivity error.'
              ) : (
                <>
                  Found <strong className="text-ticket-burgundy font-semibold">{displayedEvents.length}</strong>{' '}
                  {displayedEvents.length === 1 ? 'event' : 'events'}
                  {filters.city && filters.city !== 'All Cities' && (
                    <span> in <strong className="text-ticket-charcoal">{filters.city}</strong></span>
                  )}
                </>
              )}
            </p>
          </div>

          {/* Top In-Page Search Box */}
          <div className="bg-ticket-white rounded-2xl border border-ticket-beige/80 p-3 sm:p-4 mb-4 shadow-xs">
            <div className="relative flex items-center">
              <Search className="absolute left-4 rtl:left-auto rtl:right-4 text-ticket-charcoal/40" size={18} />
              <form onSubmit={handleSearchSubmit} className="w-full flex gap-2">
                <input
                  type="text"
                  maxLength={MAX_SEARCH_QUERY_LENGTH}
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  placeholder="Search by event title, artist, venue, or movie..."
                  className="flex-1 pl-11 pr-10 rtl:pl-10 rtl:pr-11 py-2.5 bg-ticket-ivory/60 border border-ticket-beige rounded-xl text-sm font-medium text-ticket-charcoal placeholder-ticket-charcoal/40 outline-none focus:border-ticket-gold focus:ring-1 focus:ring-ticket-gold/30 transition-all"
                />
                {inputQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    aria-label="Clear search input"
                    className="text-ticket-charcoal/50 hover:text-ticket-charcoal px-2.5 rounded-xl hover:bg-ticket-beige/30 transition-colors"
                  >
                    <X size={16} />
                  </button>
                )}
                <button
                  type="submit"
                  className="px-5 py-2.5 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-colors shrink-0"
                >
                  Search
                </button>
              </form>
            </div>
          </div>

          {/* Advanced Multi-Filter & Sort Toolbar (QA #18 & #19) */}
          <div className="mb-8">
            <EventFilterBar
              filters={filters}
              onFilterChange={handleFilterChange}
              onClearAllFilters={handleClearAllFilters}
              availableCategories={availableCategories}
              availableCities={availableCities}
              priceBounds={priceBounds}
              showRelevanceSort={Boolean(currentQuery)}
              totalResultsCount={displayedEvents.length}
            />
          </div>

          {/* Location Mismatch Alert Banner */}
          {isCityFilteredOut && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-ticket-gold/10 border border-ticket-gold/30 rounded-2xl p-4 sm:p-5 mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <MapPin className="text-ticket-burgundy shrink-0" size={20} />
                <p className="text-xs sm:text-sm text-ticket-charcoal">
                  No events found in <strong className="font-bold">{filters.city}</strong> for "{currentQuery}", but{' '}
                  <strong className="text-ticket-burgundy font-bold">{totalMatchesAcrossAllLocations}</strong> matching{' '}
                  {totalMatchesAcrossAllLocations === 1 ? 'event is' : 'events are'} available across all UAE locations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleFilterChange({ city: 'All Cities' })}
                className="shrink-0 px-4 py-2 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-sm"
              >
                Show All UAE Cities
              </button>
            </motion.div>
          )}

          {/* Results / Error / Empty / Loading States */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="bg-ticket-white rounded-3xl border border-ticket-beige/60 overflow-hidden shadow-sm animate-pulse">
                  <div className="aspect-[16/10] bg-ticket-beige/40" />
                  <div className="p-6 space-y-3">
                    <div className="h-4 bg-ticket-beige/40 rounded w-1/3" />
                    <div className="h-6 bg-ticket-beige/40 rounded w-4/5" />
                    <div className="h-4 bg-ticket-beige/40 rounded w-2/3" />
                    <div className="h-10 bg-ticket-beige/40 rounded-xl w-full mt-4" />
                  </div>
                </div>
              ))}
            </div>
          ) : searchError ? (
            /* Network Failure State (Distinct from zero matching results - QA #16) */
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              className="bg-ticket-white rounded-3xl border border-amber-200 p-12 md:p-16 text-center max-w-2xl mx-auto shadow-sm my-8"
            >
              <div className="w-16 h-16 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto mb-5 text-amber-600">
                <AlertTriangle size={28} />
              </div>
              <h2 className="font-playfair text-2xl sm:text-3xl font-bold text-ticket-charcoal mb-3">
                Unable to load search results
              </h2>
              <p className="text-sm text-ticket-charcoal/70 leading-relaxed mb-8 max-w-md mx-auto">
                {searchError}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                <button
                  type="button"
                  onClick={runSearch}
                  className="px-6 py-3 bg-ticket-burgundy text-white rounded-2xl text-xs font-semibold hover:bg-ticket-burgundy/90 transition-all shadow-sm inline-flex items-center gap-2"
                >
                  <RefreshCw size={14} />
                  <span>Try Again</span>
                </button>
                <Link
                  to="/events"
                  className="px-6 py-3 bg-ticket-ivory border border-ticket-beige rounded-2xl text-xs font-semibold text-ticket-charcoal hover:bg-white transition-all"
                >
                  Explore All Events
                </Link>
              </div>
            </motion.div>
          ) : displayedEvents.length === 0 ? (
            /* QA #16 Friendly Empty State */
            <motion.div
              initial={{ opacity: 0, scale: 0.98 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.3 }}
              className="bg-ticket-white rounded-3xl border border-ticket-beige/80 p-12 md:p-16 text-center max-w-2xl mx-auto shadow-sm my-8"
            >
              <div className="w-16 h-16 rounded-full bg-ticket-burgundy/5 border border-ticket-burgundy/10 flex items-center justify-center mx-auto mb-5 text-ticket-burgundy">
                <Compass size={28} />
              </div>
              <h2 className="font-playfair text-2xl sm:text-3xl font-bold text-ticket-charcoal mb-3">
                No events found
              </h2>
              <p className="text-sm text-ticket-charcoal/60 leading-relaxed mb-8 max-w-md mx-auto">
                We couldn't find any events matching your search
                {currentQuery ? (
                  <> for <strong className="text-ticket-charcoal">"{currentQuery}"</strong></>
                ) : null}
                . Try a different event name, venue or category.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                {currentQuery && (
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className="px-6 py-3 bg-ticket-ivory border border-ticket-beige rounded-2xl text-xs font-semibold text-ticket-charcoal hover:bg-ticket-white hover:border-ticket-gold/50 transition-all shadow-sm"
                  >
                    Clear Search
                  </button>
                )}
                {(filters.categories?.length > 0 || filters.city !== 'All Cities' || filters.datePreset !== 'all' || filters.minPriceAed !== '' || filters.maxPriceAed !== '') && (
                  <button
                    type="button"
                    onClick={handleClearAllFilters}
                    className="px-6 py-3 bg-ticket-ivory border border-ticket-beige rounded-2xl text-xs font-semibold text-ticket-burgundy hover:bg-ticket-white transition-all shadow-sm"
                  >
                    Clear All Filters
                  </button>
                )}
                <Link
                  to="/events"
                  className="px-6 py-3 bg-ticket-burgundy text-white rounded-2xl text-xs font-semibold hover:bg-ticket-burgundy/90 transition-all shadow-sm inline-flex items-center gap-2"
                >
                  <span>Explore All Events</span>
                  <ArrowUpRight size={14} className="rtl:rotate-[-90deg]" />
                </Link>
              </div>
            </motion.div>
          ) : (
            /* Responsive Events Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 text-left rtl:text-right">
              {displayedEvents.map((event, idx) => {
                const highlightedTitle = highlightMatch(event.title, currentQuery);
                const isSoldOut = Boolean(event.isSoldOut);
                const isEnded = Boolean(event.isPastOrEnded);

                return (
                  <motion.div
                    key={event.id || idx}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: Math.min(idx * 0.05, 0.4) }}
                    className="group bg-ticket-white rounded-3xl border border-ticket-beige/80 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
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
                            isSoldOut
                              ? 'bg-red-700/95'
                              : isEnded
                                ? 'bg-neutral-700/95'
                                : 'bg-ticket-burgundy/90'
                          }`}>
                            {isSoldOut ? 'SOLD OUT' : isEnded ? 'EVENT ENDED' : (event.badge || event.category || 'FEATURED')}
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
                            {highlightedTitle.map((part, pIdx) =>
                              part.match ? (
                                <span key={pIdx} className="text-ticket-gold font-bold underline decoration-ticket-gold/50">
                                  {part.text}
                                </span>
                              ) : (
                                <span key={pIdx}>{part.text}</span>
                              )
                            )}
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
                          {event.shortDescription || 'Experience curated live entertainment with reserved seating.'}
                        </p>
                      </div>
                    </div>

                    <div className="p-5 sm:p-6 pt-0 border-t border-ticket-beige/40 mt-4 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-ticket-charcoal/40 font-semibold block">
                          {isSoldOut ? 'Status' : (t('home.from') || 'From')}
                        </span>
                        <span className="text-base font-bold text-ticket-burgundy">
                          {isSoldOut ? 'SOLD OUT' : formatPrice(event.startingPrice)}
                        </span>
                      </div>

                      <Link
                        to={`/events/${event.slug || event.id}`}
                        className={`inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold rounded-xl transition-all duration-200 shadow-sm group/btn ${
                          isSoldOut || isEnded
                            ? 'bg-neutral-200 text-neutral-600 hover:bg-neutral-300'
                            : 'bg-ticket-burgundy text-white hover:bg-ticket-burgundy/90'
                        }`}
                      >
                        <span>{isSoldOut ? 'View Event' : isEnded ? 'Event Ended' : (t('booking.selectTickets') || 'Select Tickets')}</span>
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
