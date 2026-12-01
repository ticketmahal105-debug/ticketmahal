import { useState, useEffect, useMemo } from 'react';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, MapPin, Calendar, Clock, ArrowUpRight, SlidersHorizontal, X, ArrowLeft, RefreshCw, Compass } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../context/CurrencyContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import WishlistButton from '../components/wishlist/WishlistButton';
import { searchEvents, highlightMatch, getSearchableEvents } from '../services/searchService';

const CATEGORIES = [
  'All',
  'Movies',
  'Concerts',
  'Theatre & Plays',
  'Comedy',
  'Attractions'
];

const CITIES = ['All UAE Locations', 'Dubai', 'Abu Dhabi', 'Sharjah', 'Ras Al Khaimah', 'Ajman', 'Al Ain'];

export default function SearchResultsPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice } = useCurrency();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const urlQuery = searchParams.get('q') || searchParams.get('search') || '';
  const urlLocation = searchParams.get('location') || 'All UAE Locations';
  const urlCategory = searchParams.get('category') || 'All';
  const urlSort = searchParams.get('sort') || 'relevance';

  const [inputQuery, setInputQuery] = useState(urlQuery);
  const [selectedCategory, setSelectedCategory] = useState(urlCategory);
  const [selectedCity, setSelectedCity] = useState(urlLocation);
  const [sortBy, setSortBy] = useState(urlSort);

  const [allMatchedEvents, setAllMatchedEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [totalMatchesAcrossAllLocations, setTotalMatchesAcrossAllLocations] = useState(0);

  // Sync state when URL params change
  useEffect(() => {
    const q = searchParams.get('q') || searchParams.get('search') || '';
    const loc = searchParams.get('location') || 'All UAE Locations';
    const cat = searchParams.get('category') || 'All';
    const s = searchParams.get('sort') || 'relevance';

    setInputQuery(q);
    setSelectedCity(loc);
    setSelectedCategory(cat);
    setSortBy(s);
  }, [searchParams]);

  // Execute search when URL query changes
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });

    let isMounted = true;
    const fetchResults = async () => {
      setLoading(true);
      try {
        const queryToSearch = (searchParams.get('q') || searchParams.get('search') || '').trim();
        // Fetch all matching events without location restriction first to know cross-location count
        const globalRes = await searchEvents(queryToSearch, {
          location: null,
          category: null
        });

        if (isMounted) {
          setAllMatchedEvents(globalRes.results || []);
          setTotalMatchesAcrossAllLocations(globalRes.totalCount || 0);
        }
      } catch (err) {
        console.error('[SearchResultsPage] Search failed:', err);
        if (isMounted) {
          setAllMatchedEvents([]);
          setTotalMatchesAcrossAllLocations(0);
        }
      } finally {
        if (isMounted) setLoading(false);
      }
    };

    fetchResults();

    return () => {
      isMounted = false;
    };
  }, [searchParams]);

  // Handle in-page search input submission
  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    const nextParams = new URLSearchParams(searchParams);
    if (inputQuery.trim()) {
      nextParams.set('q', inputQuery.trim());
      nextParams.delete('search');
    } else {
      nextParams.delete('q');
      nextParams.delete('search');
    }
    setSearchParams(nextParams);
  };

  const handleClearInput = () => {
    setInputQuery('');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('q');
    nextParams.delete('search');
    setSearchParams(nextParams);
  };

  const handleCategorySelect = (cat) => {
    setSelectedCategory(cat);
    const nextParams = new URLSearchParams(searchParams);
    if (cat === 'All') {
      nextParams.delete('category');
    } else {
      nextParams.set('category', cat);
    }
    setSearchParams(nextParams);
  };

  const handleCitySelect = (city) => {
    setSelectedCity(city);
    const nextParams = new URLSearchParams(searchParams);
    if (city === 'All UAE Locations' || city === 'All Cities') {
      nextParams.delete('location');
    } else {
      nextParams.set('location', city);
    }
    setSearchParams(nextParams);
  };

  const handleSortSelect = (sort) => {
    setSortBy(sort);
    const nextParams = new URLSearchParams(searchParams);
    if (sort === 'relevance') {
      nextParams.delete('sort');
    } else {
      nextParams.set('sort', sort);
    }
    setSearchParams(nextParams);
  };

  // Filter and sort events
  const displayedEvents = useMemo(() => {
    let list = [...allMatchedEvents];

    // Filter by category
    if (selectedCategory !== 'All') {
      const catNorm = selectedCategory.toLowerCase();
      list = list.filter(ev => {
        const evCat = (ev.category || '').toLowerCase();
        return evCat.includes(catNorm) || catNorm.includes(evCat);
      });
    }

    // Filter by city/location
    if (selectedCity !== 'All UAE Locations' && selectedCity !== 'All Cities') {
      const cityNorm = selectedCity.toLowerCase();
      list = list.filter(ev => {
        const evCity = (ev.city || '').toLowerCase();
        return evCity.includes(cityNorm) || cityNorm.includes(evCity);
      });
    }

    // Sort events
    if (sortBy === 'price-low') {
      list.sort((a, b) => (Number(a.startingPrice) || 0) - (Number(b.startingPrice) || 0));
    } else if (sortBy === 'price-high') {
      list.sort((a, b) => (Number(b.startingPrice) || 0) - (Number(a.startingPrice) || 0));
    } else if (sortBy === 'date') {
      list.sort((a, b) => new Date(a.releaseDate || '2099-01-01') - new Date(b.releaseDate || '2099-01-01'));
    }
    // 'relevance' maintains the intelligent score ordering from searchEvents

    return list;
  }, [allMatchedEvents, selectedCategory, selectedCity, sortBy]);

  // Check if location filter is causing 0 results when results exist in other locations
  const isLocationFilteredOut = 
    selectedCity !== 'All UAE Locations' &&
    selectedCity !== 'All Cities' &&
    displayedEvents.length === 0 &&
    allMatchedEvents.length > 0;

  const currentQuery = searchParams.get('q') || searchParams.get('search') || '';

  return (
    <div className="bg-premium-noise min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-32 pb-24">
        <div className="max-w-7xl mx-auto px-6">
          
          {/* Breadcrumb & Navigation */}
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

          {/* Heading Section */}
          <div className="mb-8">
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
              ) : (
                <>
                  Found <strong className="text-ticket-burgundy font-semibold">{displayedEvents.length}</strong>{' '}
                  {displayedEvents.length === 1 ? 'event' : 'events'}
                  {selectedCity !== 'All UAE Locations' && selectedCity !== 'All Cities' && (
                    <span> in <strong className="text-ticket-charcoal">{selectedCity}</strong></span>
                  )}
                  {selectedCategory !== 'All' && (
                    <span> under <strong className="text-ticket-charcoal">{selectedCategory}</strong></span>
                  )}
                </>
              )}
            </p>
          </div>

          {/* Search Bar & Filters Control Center */}
          <div className="bg-ticket-white rounded-3xl border border-ticket-beige/80 p-5 sm:p-6 mb-10 shadow-[0_4px_24px_rgba(0,0,0,0.03)] space-y-4">
            
            {/* Row 1: Search Input & Direct City / Sort Controls */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              
              {/* Search Input Box */}
              <div className="md:col-span-6 relative flex items-center">
                <Search className="absolute left-4 rtl:left-auto rtl:right-4 text-ticket-charcoal/40" size={18} />
                <form onSubmit={handleSearchSubmit} className="w-full">
                  <input
                    type="text"
                    value={inputQuery}
                    onChange={(e) => setInputQuery(e.target.value)}
                    placeholder="Search by event title, artist, venue, or movie..."
                    className="w-full pl-11 pr-10 rtl:pl-10 rtl:pr-11 py-3 bg-ticket-ivory/60 border border-ticket-beige rounded-2xl text-sm font-medium text-ticket-charcoal placeholder-ticket-charcoal/40 outline-none focus:border-ticket-gold focus:ring-1 focus:ring-ticket-gold/30 transition-all"
                  />
                </form>
                {inputQuery && (
                  <button
                    type="button"
                    onClick={handleClearInput}
                    aria-label="Clear search input"
                    className="absolute right-3 rtl:right-auto rtl:left-3 text-ticket-charcoal/40 hover:text-ticket-charcoal p-1 rounded-full hover:bg-ticket-beige/40 transition-colors"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {/* City Filter Dropdown */}
              <div className="md:col-span-3 relative">
                <MapPin className="absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 text-ticket-burgundy pointer-events-none" size={16} />
                <select
                  value={selectedCity}
                  onChange={(e) => handleCitySelect(e.target.value)}
                  className="w-full pl-10 pr-8 rtl:pl-8 rtl:pr-10 py-3 bg-ticket-ivory/60 border border-ticket-beige rounded-2xl text-xs font-semibold text-ticket-charcoal outline-none focus:border-ticket-gold cursor-pointer appearance-none"
                >
                  {CITIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              {/* Sort Dropdown */}
              <div className="md:col-span-3 relative">
                <SlidersHorizontal className="absolute left-3.5 rtl:left-auto rtl:right-3.5 top-1/2 -translate-y-1/2 text-ticket-charcoal/40 pointer-events-none" size={16} />
                <select
                  value={sortBy}
                  onChange={(e) => handleSortSelect(e.target.value)}
                  className="w-full pl-10 pr-8 rtl:pl-8 rtl:pr-10 py-3 bg-ticket-ivory/60 border border-ticket-beige rounded-2xl text-xs font-semibold text-ticket-charcoal outline-none focus:border-ticket-gold cursor-pointer appearance-none"
                >
                  <option value="relevance">Sort: Most Relevant</option>
                  <option value="price-low">Price: Low to High</option>
                  <option value="price-high">Price: High to Low</option>
                  <option value="date">Date: Soonest to Latest</option>
                </select>
              </div>
            </div>

            {/* Row 2: Category Filter Pills */}
            <div className="pt-3 border-t border-ticket-beige/50 flex items-center gap-2 overflow-x-auto pb-1 scrollbar-hide">
              <span className="text-[11px] uppercase tracking-wider text-ticket-charcoal/50 font-bold mr-2 hidden sm:inline-block">
                Categories:
              </span>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => handleCategorySelect(cat)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-300 ${
                    selectedCategory === cat
                      ? 'bg-ticket-burgundy text-white shadow-sm'
                      : 'bg-ticket-ivory text-ticket-charcoal/70 border border-ticket-beige hover:border-ticket-burgundy/40 hover:text-ticket-charcoal'
                  }`}
                >
                  {cat}
                </button>
              ))}

              {(selectedCategory !== 'All' || (selectedCity !== 'All UAE Locations' && selectedCity !== 'All Cities') || currentQuery) && (
                <button
                  type="button"
                  onClick={() => {
                    handleClearInput();
                    handleCategorySelect('All');
                    handleCitySelect('All UAE Locations');
                    handleSortSelect('relevance');
                  }}
                  className="text-xs font-semibold text-ticket-burgundy hover:underline ml-auto shrink-0 flex items-center gap-1"
                >
                  <RefreshCw size={12} />
                  <span>Reset All</span>
                </button>
              )}
            </div>
          </div>

          {/* Location Mismatch Alert Banner */}
          {isLocationFilteredOut && (
            <motion.div
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className="bg-ticket-gold/10 border border-ticket-gold/30 rounded-2xl p-4 sm:p-5 mb-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3">
                <MapPin className="text-ticket-burgundy shrink-0" size={20} />
                <p className="text-xs sm:text-sm text-ticket-charcoal">
                  No events found in <strong className="font-bold">{selectedCity}</strong> for "{currentQuery}", but{' '}
                  <strong className="text-ticket-burgundy font-bold">{totalMatchesAcrossAllLocations}</strong> matching{' '}
                  {totalMatchesAcrossAllLocations === 1 ? 'event is' : 'events are'} available in other UAE locations.
                </p>
              </div>
              <button
                type="button"
                onClick={() => handleCitySelect('All UAE Locations')}
                className="shrink-0 px-4 py-2 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-sm"
              >
                View all UAE locations
              </button>
            </motion.div>
          )}

          {/* Results Grid / Loading / Empty States */}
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
          ) : displayedEvents.length === 0 ? (
            /* Empty State */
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
                We couldn't find that event.
              </h2>
              <p className="text-sm text-ticket-charcoal/60 leading-relaxed mb-8 max-w-md mx-auto">
                {currentQuery ? (
                  <>
                    No events matched <strong className="text-ticket-charcoal">"{currentQuery}"</strong>. Check the spelling, try searching with general keywords, or explore our full catalog of shows, movies, and experiences.
                  </>
                ) : (
                  'No events currently match your selected filters. Please adjust your category or location settings.'
                )}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-4">
                {currentQuery && (
                  <button
                    type="button"
                    onClick={handleClearInput}
                    className="px-6 py-3 bg-ticket-ivory border border-ticket-beige rounded-2xl text-xs font-semibold text-ticket-charcoal hover:bg-ticket-white hover:border-ticket-gold/50 transition-all shadow-sm"
                  >
                    Clear Search
                  </button>
                )}
                <Link
                  to="/events"
                  className="px-6 py-3 bg-ticket-burgundy text-white rounded-2xl text-xs font-semibold hover:bg-ticket-burgundy/90 transition-all shadow-sm inline-flex items-center gap-2"
                >
                  <span>Explore Events</span>
                  <ArrowUpRight size={14} className="rtl:rotate-[-90deg]" />
                </Link>
              </div>
            </motion.div>
          ) : (
            /* Responsive Events Grid */
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 text-left rtl:text-right">
              {displayedEvents.map((event, idx) => {
                const highlightedTitle = highlightMatch(event.title, currentQuery);
                return (
                  <motion.div
                    key={event.id || idx}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: Math.min(idx * 0.05, 0.4) }}
                    className="group bg-ticket-white rounded-3xl border border-ticket-beige/80 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
                  >
                    <div>
                      {/* Poster Image with Wishlist Button */}
                      <div className="relative aspect-[16/10] overflow-hidden bg-ticket-charcoal/5">
                        <img
                          src={event.image}
                          alt={event.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500 no-mirror"
                          loading="lazy"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                        {/* Top Badges */}
                        <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
                          <span className="px-3 py-1 bg-ticket-burgundy/90 backdrop-blur-md text-white text-[10px] font-bold tracking-widest uppercase rounded-full shadow-sm">
                            {event.badge || event.category || 'PREMIERE'}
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

                        {/* Bottom Info on Poster */}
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

                      {/* Event Details Content */}
                      <div className="p-5 sm:p-6 space-y-4">
                        {/* Venue and City */}
                        <div className="flex items-start gap-2.5 text-xs text-ticket-charcoal/70">
                          <MapPin size={16} className="text-ticket-burgundy shrink-0 mt-0.5" />
                          <span className="line-clamp-1">{event.venue} • {event.city || 'Dubai'}</span>
                        </div>

                        {/* Date & Showtime */}
                        <div className="flex items-center gap-4 text-xs text-ticket-charcoal/60">
                          <div className="flex items-center gap-1.5">
                            <Calendar size={14} className="text-ticket-gold" />
                            <span>{event.releaseDate || 'Daily Showtimes'}</span>
                          </div>
                          {event.runtime && (
                            <div className="flex items-center gap-1.5">
                              <Clock size={14} className="text-ticket-charcoal/40" />
                              <span>{event.runtime}</span>
                            </div>
                          )}
                        </div>

                        {/* Short Description */}
                        <p className="text-xs text-ticket-charcoal/60 line-clamp-2 leading-relaxed font-light">
                          {event.shortDescription || 'Experience unmatched cinematic entertainment with reserved luxury seating.'}
                        </p>
                      </div>
                    </div>

                    {/* Card Footer: Price & CTA */}
                    <div className="p-5 sm:p-6 pt-0 border-t border-ticket-beige/40 mt-4 flex items-center justify-between">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-ticket-charcoal/40 font-semibold block">
                          {t('home.from') || 'From'}
                        </span>
                        <span className="text-base font-bold text-ticket-burgundy">
                          {formatPrice(event.startingPrice)}
                        </span>
                      </div>

                      <Link
                        to={`/events/${event.slug || event.id}`}
                        className="inline-flex items-center gap-2 px-5 py-2.5 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-all duration-200 shadow-sm group/btn"
                      >
                        <span>{t('booking.selectTickets') || 'Select Tickets'}</span>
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
