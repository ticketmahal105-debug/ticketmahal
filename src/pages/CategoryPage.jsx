import { useState, useEffect, useMemo } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Star, ChevronRight, Search, Compass, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../context/CurrencyContext';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import NotFoundPage from './NotFoundPage';
import WishlistButton from '../components/wishlist/WishlistButton';
import EventFilterBar from '../components/events/EventFilterBar';
import { getSearchableEvents, sanitizeSearchQuery, MAX_SEARCH_QUERY_LENGTH } from '../services/searchService';
import {
  extractAvailableCities,
  extractPriceBoundsAed,
  filterEvents,
  sortEvents,
  parseFiltersFromUrl,
  buildUpdatedSearchParams
} from '../utils/eventFilterSort';
import { usePageSeo } from '../utils/seoUtils';

const allCategoriesList = [
  { id: 'all', name: 'All Categories' },
  { id: 'movies-cinema', name: 'Movies & Cinema', matchKeys: ['movies', 'cinema', 'film'] },
  { id: 'concerts', name: 'Concerts', matchKeys: ['concerts', 'live in rhythm', 'music'] },
  { id: 'theatre-shows', name: 'Theatre & Shows', matchKeys: ['theatre', 'plays', 'theatre & plays'] },
  { id: 'comedy', name: 'Comedy', matchKeys: ['comedy', 'the laugh lounge'] },
  { id: 'sports', name: 'Sports', matchKeys: ['sports'] },
  { id: 'family-attractions', name: 'Family Attractions', matchKeys: ['family', 'attractions', 'experiences & attractions'] },
  { id: 'dining-experiences', name: 'Dining Experiences', matchKeys: ['dining', 'experiences'] },
  { id: 'festivals', name: 'Festivals', matchKeys: ['festivals', 'beyond the walls'] },
  { id: 'arabic-events', name: 'Arabic Events', matchKeys: ['arabic'] },
  { id: 'exhibitions', name: 'Exhibitions', matchKeys: ['exhibition'] },
  { id: 'workshops', name: 'Workshops', matchKeys: ['workshop'] },
];

function normalizeCategorySlug(slug) {
  if (!slug || slug === 'all') return 'all';
  const clean = slug.toLowerCase().trim();
  if (clean === 'music') return 'concerts';
  if (clean === 'theatre' || clean === 'plays') return 'theatre-shows';
  if (clean === 'attractions' || clean === 'family') return 'family-attractions';
  if (clean === 'dining' || clean === 'food') return 'dining-experiences';
  if (clean === 'movies' || clean === 'cinema') return 'movies-cinema';
  return clean;
}

export default function CategoryPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { formatPrice } = useCurrency();
  const { categorySlug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const normalizedSlug = categorySlug ? normalizeCategorySlug(categorySlug) : 'all';
  const isValidCategory = !categorySlug || normalizedSlug === 'all' || allCategoriesList.some((c) => c.id === normalizedSlug);

  const [activeTab, setActiveTab] = useState(normalizedSlug);
  const [searchQuery, setSearchQuery] = useState('');
  const [allEvents, setAllEvents] = useState([]);
  const [loading, setLoading] = useState(true);

  const filters = useMemo(() => parseFiltersFromUrl(searchParams, 'date-asc'), [searchParams]);

  useEffect(() => {
    window.scrollTo(0, 0);
    setActiveTab(normalizedSlug);
  }, [categorySlug, normalizedSlug]);

  useEffect(() => {
    let mounted = true;
    getSearchableEvents(false, { includeEnded: false })
      .then((list) => {
        if (mounted) setAllEvents(Array.isArray(list) ? list : []);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  const availableCities = useMemo(() => extractAvailableCities(allEvents), [allEvents]);
  const priceBounds = useMemo(() => extractPriceBoundsAed(allEvents), [allEvents]);

  const activeCategoryObj = allCategoriesList.find((c) => c.id === activeTab) || allCategoriesList[0];

  usePageSeo({
    title: isValidCategory ? `${activeCategoryObj.name} | Ticket Mahal` : 'Page Not Found | Ticket Mahal',
    description: `Explore upcoming ${activeCategoryObj.name} tickets and experiences across Dubai, Abu Dhabi, and the UAE on Ticket Mahal.`,
    canonicalPath: isValidCategory ? (normalizedSlug === 'all' ? '/categories' : `/category/${normalizedSlug}`) : undefined,
    noindex: !isValidCategory,
  });

  const categoryScopedEvents = useMemo(() => {
    const cleanQ = sanitizeSearchQuery(searchQuery).toLowerCase();
    return allEvents.filter((ev) => {
      if (activeTab !== 'all') {
        const keys = activeCategoryObj.matchKeys || [activeCategoryObj.name.toLowerCase()];
        const evCat = (ev.category || '').toLowerCase();
        const evGenre = (ev.genre || '').toLowerCase();
        const catMatch = keys.some((k) => evCat.includes(k) || evGenre.includes(k));
        if (!catMatch) return false;
      }

      if (cleanQ) {
        const hit =
          (ev.title || '').toLowerCase().includes(cleanQ) ||
          (ev.genre || '').toLowerCase().includes(cleanQ) ||
          (ev.cast || '').toLowerCase().includes(cleanQ) ||
          (ev.venue || '').toLowerCase().includes(cleanQ);
        if (!hit) return false;
      }
      return true;
    });
  }, [allEvents, activeTab, activeCategoryObj, searchQuery]);

  const filteredMovies = useMemo(() => {
    const filtered = filterEvents(categoryScopedEvents, { ...filters, categories: [] });
    return sortEvents(filtered, filters.sort);
  }, [categoryScopedEvents, filters]);

  if (!isValidCategory) {
    return <NotFoundPage />;
  }

  const handleFilterChange = (updates) => {
    const next = buildUpdatedSearchParams(searchParams, updates, 'date-asc');
    setSearchParams(next);
  };

  const handleClearAllFilters = () => {
    setSearchParams(new URLSearchParams());
  };

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 pb-20">
        {/* Category Hero Header */}
        <div className="max-w-7xl mx-auto px-6 mb-8 text-left">
          <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy mb-2 block">
            Category Showcase
          </span>
          <h1 className="font-playfair text-4xl sm:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
            {activeCategoryObj.name}
          </h1>
          <p className="text-sm sm:text-base text-ticket-charcoal/60 mt-2 max-w-2xl font-light">
            Explore curated upcoming shows and experiences in {activeCategoryObj.name}.
          </p>
        </div>

        {/* Category Tabs & Quick Category Search */}
        <div className="max-w-7xl mx-auto px-6 mb-6 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex gap-2 overflow-x-auto scrollbar-hide py-2 w-full md:w-auto">
            {allCategoriesList.map((cat) => (
              <Link
                key={cat.id}
                to={`/category/${cat.id}`}
                onClick={() => setActiveTab(cat.id)}
                className={`px-4 py-2.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-300 ${
                  activeTab === cat.id
                    ? 'bg-ticket-burgundy text-white shadow-md'
                    : 'bg-ticket-white text-ticket-charcoal/70 border border-ticket-beige hover:border-ticket-burgundy/40'
                }`}
              >
                {cat.name}
              </Link>
            ))}
          </div>

          <div className="relative w-full md:w-72">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" size={16} />
            <input
              type="text"
              maxLength={MAX_SEARCH_QUERY_LENGTH}
              placeholder="Search in category..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-10 pr-8 py-2.5 bg-ticket-white border border-ticket-beige rounded-2xl text-xs font-medium outline-none focus:border-ticket-burgundy transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ticket-charcoal/40 hover:text-ticket-charcoal"
              >
                <X size={14} />
              </button>
            )}
          </div>
        </div>

        {/* Integrated Reusable Filter & Sort Bar (QA #18 & #19) */}
        <div className="max-w-7xl mx-auto px-6 mb-10">
          <EventFilterBar
            filters={filters}
            onFilterChange={handleFilterChange}
            onClearAllFilters={handleClearAllFilters}
            hideCategoryFilter={true}
            availableCities={availableCities}
            priceBounds={priceBounds}
            showRelevanceSort={false}
            totalResultsCount={filteredMovies.length}
          />
        </div>

        {/* EVENTS GRID */}
        <div className="max-w-7xl mx-auto px-6">
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-[460px] rounded-2xl bg-ticket-white border border-ticket-beige/60 animate-pulse" />
              ))}
            </div>
          ) : filteredMovies.length === 0 ? (
            <div className="bg-ticket-white rounded-3xl border border-ticket-beige/70 p-12 text-center max-w-2xl mx-auto shadow-sm">
              <div className="w-14 h-14 rounded-full bg-ticket-burgundy/5 flex items-center justify-center mx-auto mb-4 text-ticket-burgundy">
                <Compass size={26} />
              </div>
              <h2 className="font-playfair text-2xl font-bold text-ticket-charcoal mb-2">
                No events found
              </h2>
              <p className="text-sm text-ticket-charcoal/60 mb-6">
                No upcoming listings currently match your filters in {activeCategoryObj.name}.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  onClick={handleClearAllFilters}
                  className="px-5 py-2.5 bg-ticket-ivory border border-ticket-beige rounded-full text-xs font-semibold text-ticket-charcoal"
                >
                  Clear All Filters
                </button>
                <Link
                  to="/events"
                  className="px-5 py-2.5 bg-ticket-burgundy text-white rounded-full text-xs font-semibold"
                >
                  Explore All Events
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-8 text-left">
              {filteredMovies.map((movie, idx) => {
                const isSoldOut = Boolean(movie.isSoldOut);
                return (
                  <motion.div
                    key={movie.id}
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.4, delay: Math.min(idx * 0.08, 0.3) }}
                    className="group bg-ticket-white rounded-2xl overflow-hidden border border-ticket-beige/80 shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
                  >
                    <div className="relative aspect-[3/4] overflow-hidden bg-neutral-900">
                      <img
                        src={movie.image}
                        alt=""
                        className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-40 pointer-events-none select-none"
                      />
                      <img
                        src={movie.image}
                        alt={movie.title}
                        className="relative z-0 w-full h-full object-contain group-hover:scale-105 transition-transform duration-500 no-mirror"
                      />
                      <div className="absolute inset-0 z-1 pointer-events-none bg-gradient-to-t from-black/70 via-transparent to-transparent" />

                      <span className={`absolute top-3 left-3 text-white text-[10px] font-bold uppercase tracking-widest px-2.5 py-1 rounded-full shadow ${
                        isSoldOut ? 'bg-red-700' : 'bg-ticket-burgundy'
                      }`}>
                        {isSoldOut ? 'SOLD OUT' : (movie.badge || 'FEATURED')}
                      </span>

                      <div className="absolute top-3 right-3">
                        <WishlistButton eventId={movie.id} className="bg-black/40 text-white p-2 rounded-full hover:bg-black/60" />
                      </div>

                      {movie.imdbRating && (
                        <div className="absolute bottom-3 left-3 flex items-center gap-1.5 text-xs text-amber-300 font-bold bg-black/60 backdrop-blur-sm px-2.5 py-1 rounded-lg border border-white/10">
                          <Star size={13} className="fill-amber-300" /> IMDb {movie.imdbRating}
                        </div>
                      )}

                      {movie.runtime && (
                        <div className="absolute bottom-3 right-3 text-[11px] text-white/90 font-medium bg-black/60 backdrop-blur-sm px-2 py-1 rounded-md">
                          {movie.runtime}
                        </div>
                      )}
                    </div>

                    <div className="p-6 flex-1 flex flex-col justify-between space-y-4">
                      <div>
                        <div className="flex items-center gap-2 text-[11px] font-semibold text-ticket-burgundy uppercase tracking-wider mb-1">
                          <span>{movie.certificate || movie.category}</span>
                          {movie.year && (
                            <>
                              <span>•</span>
                              <span>{movie.year}</span>
                            </>
                          )}
                        </div>

                        <h3 className="font-playfair text-xl font-bold text-ticket-charcoal group-hover:text-ticket-burgundy transition-colors leading-snug">
                          {movie.title}
                        </h3>

                        <p className="text-xs text-ticket-charcoal/60 mt-2 line-clamp-2 leading-relaxed">
                          {movie.shortDescription}
                        </p>
                      </div>

                      {(movie.director || movie.cast) && (
                        <div className="border-t border-ticket-beige/60 pt-3 text-xs space-y-1 text-ticket-charcoal/70">
                          {movie.director && <div><strong className="text-ticket-charcoal">Director:</strong> {movie.director}</div>}
                          {movie.cast && <div className="truncate"><strong className="text-ticket-charcoal">Cast:</strong> {movie.cast}</div>}
                        </div>
                      )}

                      <div className="flex items-center justify-between pt-2 border-t border-ticket-beige/40">
                        <div>
                          <span className="text-[10px] text-ticket-charcoal/50 block font-semibold uppercase">
                            {isSoldOut ? 'Status' : t('home.from')}
                          </span>
                          <span className="font-playfair text-lg font-bold text-ticket-burgundy">
                            {isSoldOut ? 'SOLD OUT' : formatPrice(movie.startingPrice)}
                          </span>
                        </div>

                        <Link
                          to={`/events/${movie.slug}`}
                          className={`px-4 py-2 text-xs font-bold rounded-xl border transition-all duration-300 flex items-center gap-1.5 shadow-sm ${
                            isSoldOut
                              ? 'bg-neutral-100 text-neutral-600 border-neutral-200'
                              : 'bg-ticket-ivory hover:bg-ticket-burgundy text-ticket-charcoal hover:text-white border-ticket-beige'
                          }`}
                        >
                          <span>{isSoldOut ? 'View Event' : t('home.viewDetails')}</span>
                          <ChevronRight size={14} className={isRtl ? 'rotate-180' : ''} />
                        </Link>
                      </div>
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
