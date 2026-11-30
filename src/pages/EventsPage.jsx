import { useState, useEffect, useMemo } from 'react';
import { useLocation, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Search, MapPin, Calendar, Clock, ArrowUpRight, SlidersHorizontal, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../context/CurrencyContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import WishlistButton from '../components/wishlist/WishlistButton';
import { dummyMovies } from '../data/dummyMovies';
import { getAdminEvents } from '../services/eventsService';

const CATEGORIES = [
  'All',
  'Movies',
  'Concerts',
  'Theatre & Plays',
  'Comedy',
  'Attractions',
  'Dining',
  'Festivals'
];

const CITIES = ['All Cities', 'Dubai', 'Abu Dhabi', 'Sharjah'];

export default function EventsPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice } = useCurrency();
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  
  const initialCategory = searchParams.get('category') || 'All';
  const initialSearch = searchParams.get('search') || searchParams.get('q') || '';
  const initialVenue = searchParams.get('venue') || '';
  const initialSort = searchParams.get('sort') || 'popular';

  const [events, setEvents] = useState(dummyMovies);
  const [selectedCategory, setSelectedCategory] = useState(initialCategory);
  const [searchQuery, setSearchQuery] = useState(initialSearch);
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [selectedVenue, setSelectedVenue] = useState(initialVenue);
  const [sortBy, setSortBy] = useState(initialSort);
  const [loading, setLoading] = useState(true);

  // Sync with URL query parameters when navigation happens
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const cat = params.get('category');
    const q = params.get('search') || params.get('q');
    const ven = params.get('venue');
    const s = params.get('sort');

    if (cat) setSelectedCategory(cat);
    if (q !== null && q !== undefined) setSearchQuery(q);
    if (ven) setSelectedVenue(ven);
    if (s) setSortBy(s);
  }, [location.search]);

  // Load events from service with fallback to dummyMovies
  useEffect(() => {
    window.scrollTo(0, 0);
    const loadEvents = async () => {
      setLoading(true);
      try {
        const { data } = await getAdminEvents();
        if (data && data.length > 0) {
          // Map to standard frontend event shape if needed
          const formatted = data.map(ev => ({
            id: ev.id,
            title: ev.event_name || ev.title,
            slug: ev.slug,
            image: ev.event_image || ev.image || 'https://res.cloudinary.com/tejjggbw/image/upload/1.png',
            category: ev.category || 'Movies',
            venue: ev.venue_name || ev.venue || 'Vox Cinemas, Mall of the Emirates',
            city: ev.city || 'Dubai',
            releaseDate: ev.event_date || ev.releaseDate || '2026-07-31',
            startingPrice: ev.starting_price || ev.startingPrice || 120,
            runtime: ev.runtime || '2h 15m',
            genre: ev.genre || ev.category || 'Feature Experience',
            badge: ev.badge || (ev.starting_price > 150 ? 'PREMIERE' : 'FEATURED'),
            shortDescription: ev.description || ev.shortDescription || 'Experience premier live entertainment.'
          }));
          setEvents(formatted);
        }
      } catch (err) {
        console.warn('Events loading fallback to catalog:', err);
        setEvents(dummyMovies);
      } finally {
        setLoading(false);
      }
    };
    loadEvents();
  }, []);

  const filteredEvents = useMemo(() => {
    return events.filter(ev => {
      // Category filter
      if (selectedCategory !== 'All') {
        const catLower = selectedCategory.toLowerCase();
        const evCatLower = (ev.category || '').toLowerCase();
        const evGenreLower = (ev.genre || '').toLowerCase();
        const matchCat = evCatLower.includes(catLower) || evGenreLower.includes(catLower);
        if (!matchCat) return false;
      }

      // City filter
      if (selectedCity !== 'All Cities') {
        if ((ev.city || '').toLowerCase() !== selectedCity.toLowerCase()) {
          return false;
        }
      }

      // Venue filter
      if (selectedVenue) {
        if (!(ev.venue || '').toLowerCase().includes(selectedVenue.toLowerCase())) {
          return false;
        }
      }

      // Search query
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const matchTitle = (ev.title || '').toLowerCase().includes(query);
        const matchVenue = (ev.venue || '').toLowerCase().includes(query);
        const matchGenre = (ev.genre || '').toLowerCase().includes(query);
        const matchCity = (ev.city || '').toLowerCase().includes(query);
        if (!matchTitle && !matchVenue && !matchGenre && !matchCity) {
          return false;
        }
      }

      return true;
    }).sort((a, b) => {
      if (sortBy === 'price-low') {
        return (Number(a.startingPrice) || 0) - (Number(b.startingPrice) || 0);
      }
      if (sortBy === 'price-high') {
        return (Number(b.startingPrice) || 0) - (Number(a.startingPrice) || 0);
      }
      if (sortBy === 'title') {
        return (a.title || '').localeCompare(b.title || '');
      }
      // default: popular / featured
      return 0;
    });
  }, [events, selectedCategory, selectedCity, selectedVenue, searchQuery, sortBy]);

  const clearFilters = () => {
    setSelectedCategory('All');
    setSearchQuery('');
    setSelectedCity('All Cities');
    setSelectedVenue('');
    setSortBy('popular');
  };

  const hasActiveFilters = selectedCategory !== 'All' || searchQuery !== '' || selectedCity !== 'All Cities' || selectedVenue !== '' || sortBy !== 'popular';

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

        {/* Filter Controls Bar */}
        <div className="max-w-7xl mx-auto px-6 mb-10">
          <div className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
            
            {/* Row 1: Search & City & Sort */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
              {/* Search Bar */}
              <div className="md:col-span-5 relative">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" size={18} />
                <input
                  type="text"
                  placeholder="Search by event, artist, or venue..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-11 pr-4 py-2.5 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm font-medium text-ticket-charcoal placeholder-ticket-charcoal/40 outline-none focus:border-ticket-gold focus:ring-1 focus:ring-ticket-gold/30 transition-all"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-ticket-charcoal/40 hover:text-ticket-charcoal p-1"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* City Selector */}
              <div className="md:col-span-3">
                <div className="relative">
                  <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 text-ticket-burgundy" size={16} />
                  <select
                    value={selectedCity}
                    onChange={(e) => setSelectedCity(e.target.value)}
                    className="w-full pl-9 pr-8 py-2.5 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-xs font-semibold text-ticket-charcoal outline-none focus:border-ticket-gold appearance-none cursor-pointer"
                  >
                    {CITIES.map(city => (
                      <option key={city} value={city}>{city}</option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Sort By Selector */}
              <div className="md:col-span-3">
                <div className="relative">
                  <SlidersHorizontal className="absolute left-3 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" size={16} />
                  <select
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className="w-full pl-9 pr-8 py-2.5 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-xs font-semibold text-ticket-charcoal outline-none focus:border-ticket-gold appearance-none cursor-pointer"
                  >
                    <option value="popular">Sort: Featured & Popular</option>
                    <option value="price-low">Price: Low to High</option>
                    <option value="price-high">Price: High to Low</option>
                    <option value="title">Alphabetical (A - Z)</option>
                  </select>
                </div>
              </div>

              {/* Reset Filters Button */}
              {hasActiveFilters && (
                <div className="md:col-span-1 flex justify-end">
                  <button
                    onClick={clearFilters}
                    className="text-xs font-semibold text-ticket-burgundy hover:text-ticket-charcoal transition-colors px-2 py-2 flex items-center gap-1"
                  >
                    <X size={14} /> Reset
                  </button>
                </div>
              )}
            </div>

            {/* Row 2: Category Pills */}
            <div className="pt-3 border-t border-ticket-beige/40 flex items-center gap-2 overflow-x-auto scrollbar-hide py-1">
              <span className="text-[11px] uppercase tracking-wider text-ticket-charcoal/50 font-bold mr-2 hidden sm:inline-block">
                Categories:
              </span>
              {CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-300 ${
                    selectedCategory === cat
                      ? 'bg-ticket-burgundy text-white shadow-sm'
                      : 'bg-ticket-ivory text-ticket-charcoal/70 border border-ticket-beige hover:border-ticket-burgundy/40 hover:text-ticket-charcoal'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>

            {selectedVenue && (
              <div className="pt-2 text-xs text-ticket-burgundy flex items-center gap-2">
                <span>Filtering by Venue: <strong>{selectedVenue}</strong></span>
                <button
                  onClick={() => setSelectedVenue('')}
                  className="underline hover:text-ticket-charcoal"
                >
                  Clear venue filter
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Events Grid */}
        <div className="max-w-7xl mx-auto px-6">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {[1, 2, 3, 4, 5, 6].map(i => (
                <div key={i} className="animate-pulse bg-ticket-white rounded-3xl h-96 border border-ticket-beige/40 p-4" />
              ))}
            </div>
          ) : filteredEvents.length === 0 ? (
            <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-16 text-center max-w-xl mx-auto my-12">
              <div className="w-16 h-16 rounded-full bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center mx-auto mb-4">
                <Search size={28} />
              </div>
              <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal mb-2">
                No Experiences Found
              </h3>
              <p className="text-sm text-ticket-charcoal/60 mb-6 leading-relaxed">
                We could not find any active events matching your filter criteria. Try searching with a broader term or reset your filters.
              </p>
              <button
                onClick={clearFilters}
                className="px-6 py-2.5 rounded-full bg-ticket-burgundy text-white text-xs font-semibold hover:bg-ticket-burgundy/90 transition-all shadow-sm"
              >
                Reset All Filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 text-left">
              {filteredEvents.map((event, idx) => (
                <motion.div
                  key={event.id || idx}
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.4, delay: idx * 0.05 }}
                  className="group bg-ticket-white rounded-3xl border border-ticket-beige/70 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
                >
                  <div>
                    {/* Event Poster Header with Wishlist Button */}
                    <div className="relative aspect-[16/10] overflow-hidden bg-ticket-charcoal/5">
                      <img
                        src={event.image}
                        alt={event.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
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
                          {event.title}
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
                        {t('home.from')}
                      </span>
                      <span className="text-base font-bold text-ticket-burgundy">
                        {formatPrice(event.startingPrice)}
                      </span>
                    </div>

                    <Link
                      to={`/events/${event.slug || event.id}`}
                      className="inline-flex items-center gap-2 px-5 py-2.5 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-all duration-200 shadow-sm group/btn"
                    >
                      <span>{t('booking.selectTickets')}</span>
                      <ArrowUpRight size={14} className={`group-hover/btn:translate-x-0.5 group-hover/btn:-translate-y-0.5 transition-transform ${isRtl ? 'rotate-[-90deg]' : ''}`} />
                    </Link>
                  </div>
                </motion.div>
              ))}
            </div>
          )}
        </div>
      </main>

      <Footer />
    </div>
  );
}
