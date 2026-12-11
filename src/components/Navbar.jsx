import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Search, MapPin, ChevronDown, X, Globe, ArrowRight, Loader2, AlertTriangle, ShoppingBag } from 'lucide-react';
import { useLocation, useNavigate, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../hooks/useAuth';
import { useCurrency } from '../context/CurrencyContext';
import { useLocationContext } from '../context/LocationContext';
import { useCart } from '../context/CartContext';
import { searchEvents, highlightMatch, sanitizeSearchQuery, MAX_SEARCH_QUERY_LENGTH } from '../services/searchService';
import { isSafeRelativeRedirectPath } from '../utils/cancellationUtils';
import { isStaffRole, canAccessAdminPath } from '../utils/rbacUtils';
import AuthModal from './auth/AuthModal';
import UserMenu from './UserMenu';
import LanguageCurrencySelector from './LanguageCurrencySelector';
import { CONTACT_CONFIG } from '../config/contactConfig';

const Navbar = () => {
  const [scrolled, setScrolled] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [locationOpen, setLocationOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [burgerOpen, setBurgerOpen] = useState(false);
  const [returnPath, setReturnPath] = useState(null);

  // Search autocomplete state
  const [suggestions, setSuggestions] = useState([]);
  const [totalSearchCount, setTotalSearchCount] = useState(0);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [selectedIndex, setSelectedIndex] = useState(-1);
  const [mobileSearchFocused, setMobileSearchFocused] = useState(false);

  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  const { user, loading, staffProfile, staffLoading } = useAuth();
  const { formatPrice } = useCurrency();
  const { selectedLocation, setSelectedLocation, locations } = useLocationContext();
  const { cart, remainingSeconds, openDrawer } = useCart();
  const location = useLocation();
  const navigate = useNavigate();

  const searchRef = useRef(null);
  const desktopInputRef = useRef(null);
  const mobileSearchRef = useRef(null);
  const mobileInputRef = useRef(null);
  const locationRef = useRef(null);
  const debounceTimerRef = useRef(null);

  useEffect(() => {
    const handleScroll = () => {
      setScrolled(window.scrollY > 20);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Debounced live search autocomplete
  useEffect(() => {
    const trimmed = sanitizeSearchQuery(searchQuery);
    if (!trimmed) {
      setSuggestions([]);
      setTotalSearchCount(0);
      setSearchLoading(false);
      setSearchError(null);
      setSelectedIndex(-1);
      return;
    }

    setSearchLoading(true);
    setSearchError(null);
    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    debounceTimerRef.current = setTimeout(async () => {
      try {
        const res = await searchEvents(trimmed, {
          location: selectedLocation,
          limit: 6
        });
        if (res.error) {
          setSearchError(res.error);
          setSuggestions([]);
          setTotalSearchCount(0);
        } else {
          setSuggestions(res.results || []);
          setTotalSearchCount(res.allLocationCount || res.totalCount || 0);
        }
        setSelectedIndex(-1);
      } catch (err) {
        console.error('[Navbar] Autocomplete search error:', err);
        setSearchError('Unable to reach search service right now. Please try again.');
        setSuggestions([]);
      } finally {
        setSearchLoading(false);
      }
    }, 280);

    return () => {
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, [searchQuery, selectedLocation]);

  // Handle auto-open auth modal from protected routes and preserve return path
  useEffect(() => {
    if (location.state?.openAuth && !user && !loading) {
      const candidate = (location.state?.from?.pathname || '') + (location.state?.from?.search || '');
      if (isSafeRelativeRedirectPath(candidate)) {
        setReturnPath(candidate);
      }
      setAuthOpen(true);
      // Clear the state so it doesn't reopen on refresh
      navigate(location.pathname, { replace: true, state: {} });
    }
  }, [location, user, loading, navigate]);

  // Listen to SessionTimeoutController re-auth event anywhere in the app
  useEffect(() => {
    const onOpenAuthModal = (evt) => {
      const nextReturn = evt?.detail?.returnPath;
      if (isSafeRelativeRedirectPath(nextReturn)) {
        setReturnPath(nextReturn);
      }
      setAuthOpen(true);
    };
    window.addEventListener('tm-open-auth-modal', onOpenAuthModal);
    return () => window.removeEventListener('tm-open-auth-modal', onOpenAuthModal);
  }, []);

  // Once authenticated, redirect back to the intended destination (only redirect back to /admin if verified permitted staff)
  useEffect(() => {
    if (user && returnPath) {
      if (returnPath.startsWith('/admin')) {
        if (staffLoading) return;
        const allowedAdmin = Boolean(
          staffProfile &&
          isStaffRole(staffProfile.role) &&
          !staffProfile.is_disabled &&
          canAccessAdminPath(staffProfile, returnPath)
        );
        const destination = allowedAdmin ? returnPath : '/';
        setReturnPath(null);
        navigate(destination, { replace: true });
        return;
      }
      const destination = isSafeRelativeRedirectPath(returnPath) ? returnPath : '/';
      setReturnPath(null);
      navigate(destination, { replace: true });
    }
  }, [user, returnPath, staffLoading, staffProfile, navigate]);

  // Close dropdowns on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setSearchFocused(false);
      }
      if (mobileSearchRef.current && !mobileSearchRef.current.contains(event.target)) {
        setMobileSearchFocused(false);
      }
      if (locationRef.current && !locationRef.current.contains(event.target)) {
        setLocationOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleKeyDown = (e) => {
    if (!searchFocused && !mobileSearchFocused) return;

    if (e.key === 'ArrowDown') {
      if (suggestions.length === 0) return;
      e.preventDefault();
      setSelectedIndex((prev) => (prev < suggestions.length - 1 ? prev + 1 : 0));
    } else if (e.key === 'ArrowUp') {
      if (suggestions.length === 0) return;
      e.preventDefault();
      setSelectedIndex((prev) => (prev > 0 ? prev - 1 : suggestions.length - 1));
    } else if (e.key === 'Enter') {
      if (selectedIndex >= 0 && suggestions[selectedIndex]) {
        e.preventDefault();
        const ev = suggestions[selectedIndex];
        setSearchFocused(false);
        setMobileSearchFocused(false);
        navigate(`/events/${ev.slug || ev.id}`);
      } else {
        handleSearchSubmit(e);
      }
    } else if (e.key === 'Escape') {
      setSearchFocused(false);
      setMobileSearchFocused(false);
      setSelectedIndex(-1);
    }
  };

  const handleSearchSubmit = (e) => {
    if (e) e.preventDefault();
    const q = sanitizeSearchQuery(searchQuery);
    if (q) {
      setSearchFocused(false);
      setMobileSearchFocused(false);
      const cityParam = selectedLocation && selectedLocation !== 'All UAE Locations'
        ? `&location=${encodeURIComponent(selectedLocation)}`
        : '';
      navigate(`/search?q=${encodeURIComponent(q)}${cityParam}`);
    }
  };

  const handleSelectSuggestion = (ev) => {
    setSearchFocused(false);
    setMobileSearchFocused(false);
    navigate(`/events/${ev.slug || ev.id}`);
  };

  const handleQuickSearch = (term) => {
    const safeTerm = sanitizeSearchQuery(term);
    setSearchQuery(safeTerm);
    setSearchFocused(false);
    setMobileSearchFocused(false);
    const cityParam = selectedLocation && selectedLocation !== 'All UAE Locations'
      ? `&location=${encodeURIComponent(selectedLocation)}`
      : '';
    navigate(`/search?q=${encodeURIComponent(safeTerm)}${cityParam}`);
  };

  const handleClearSearch = (isMobile = false) => {
    setSearchQuery('');
    setSuggestions([]);
    setTotalSearchCount(0);
    setSearchError(null);
    setSelectedIndex(-1);
    if (isMobile && mobileInputRef.current) {
      mobileInputRef.current.focus();
    } else if (desktopInputRef.current) {
      desktopInputRef.current.focus();
    }
  };

  const handleCategoryClick = (categorySlug) => {
    setSearchFocused(false);
    setMobileSearchFocused(false);
    navigate(`/category/${categorySlug}`);
  };

  const handleLocationSelect = (loc) => {
    setSelectedLocation(loc, true);
    setLocationOpen(false);
    if (location.pathname === '/search' || location.pathname === '/events') {
      const next = new URLSearchParams(location.search);
      next.delete('location');
      if (loc && loc !== 'All UAE Locations' && loc !== 'All Cities') {
        next.set('city', loc);
      } else {
        next.delete('city');
      }
      navigate(`${location.pathname}?${next.toString()}`, { replace: true });
    }
  };

  const menuItems = [
    { label: t('nav.home'), path: '/' },
    { label: t('nav.events'), path: '/events' },
    { label: t('nav.categories'), path: '/categories' },
    { label: t('nav.venues'), path: '/venues' },
    { label: t('nav.organizers'), path: '/organizers' },
    { label: t('nav.about'), path: '/about' },
    { label: t('nav.contact'), path: '/contact' },
    { label: t('nav.faqs'), path: '/faqs' },
  ];

  const isRouteActive = (itemPath) => {
    if (itemPath === '/') return location.pathname === '/';
    return location.pathname === itemPath || location.pathname.startsWith(itemPath + '/');
  };

  // Reusable search suggestions content renderer
  const renderSuggestionsContent = (isMobile = false) => {
    const hasQuery = searchQuery.trim().length > 0;

    return (
      <div className="text-left rtl:text-right">
        {hasQuery ? (
          <div>
            {searchLoading && suggestions.length === 0 ? (
              <div className="py-8 flex flex-col items-center justify-center text-ticket-charcoal/50 text-xs gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-ticket-gold" />
                <span>Searching events...</span>
              </div>
            ) : searchError ? (
              <div className="py-6 px-4 text-center space-y-2">
                <AlertTriangle className="w-6 h-6 text-amber-500 mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-ticket-charcoal">
                  Search temporarily unavailable
                </p>
                <p className="text-[11px] text-ticket-charcoal/60 max-w-xs mx-auto">
                  {searchError}
                </p>
              </div>
            ) : suggestions.length > 0 ? (
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase font-bold tracking-wider text-ticket-charcoal/40 px-2 py-0.5 flex items-center justify-between">
                  <span>Matching Events ({totalSearchCount})</span>
                  <span className="text-[9px] font-normal lowercase text-ticket-charcoal/40 hidden sm:inline">
                    Use ↑↓ to select, Enter to open
                  </span>
                </div>

                <div className="space-y-1 max-h-[320px] overflow-y-auto pr-1">
                  {suggestions.map((item, idx) => {
                    const isSelected = selectedIndex === idx;
                    const highlightedParts = highlightMatch(item.title, searchQuery);

                    return (
                      <div
                        key={item.id || idx}
                        onClick={() => handleSelectSuggestion(item)}
                        onMouseEnter={() => setSelectedIndex(idx)}
                        className={`group flex items-center justify-between gap-3 p-2 rounded-xl cursor-pointer transition-all ${
                          isSelected
                            ? 'bg-ticket-burgundy/10 border border-ticket-gold/50 shadow-sm'
                            : 'hover:bg-ticket-ivory border border-transparent'
                        }`}
                      >
                        {/* Poster Thumbnail */}
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-12 h-16 rounded-lg overflow-hidden shrink-0 bg-ticket-charcoal/5 border border-ticket-beige/60 shadow-sm">
                            <img
                              src={item.image}
                              alt={item.title}
                              className="w-full h-full object-cover no-mirror"
                              loading="lazy"
                            />
                          </div>

                          {/* Details */}
                          <div className="min-w-0">
                            <h5 className="text-xs sm:text-sm font-semibold text-ticket-charcoal truncate">
                              {highlightedParts.map((part, pIdx) =>
                                part.match ? (
                                  <span
                                    key={pIdx}
                                    className="text-ticket-burgundy font-bold bg-ticket-gold/25 px-0.5 rounded"
                                  >
                                    {part.text}
                                  </span>
                                ) : (
                                  <span key={pIdx}>{part.text}</span>
                                )
                              )}
                            </h5>
                            <div className="flex items-center gap-2 mt-1 text-[11px] text-ticket-charcoal/60">
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider uppercase bg-ticket-ivory border border-ticket-beige text-ticket-burgundy shrink-0">
                                {item.category}
                              </span>
                              {item.isSoldOut && (
                                <span className="px-1.5 py-0.5 rounded text-[9px] font-bold tracking-wider uppercase bg-red-100 text-red-700 border border-red-200 shrink-0">
                                  SOLD OUT
                                </span>
                              )}
                              <span className="truncate">{item.releaseDate}</span>
                            </div>
                            <div className="flex items-center gap-1 mt-0.5 text-[11px] text-ticket-charcoal/50 truncate">
                              <MapPin size={11} className="text-ticket-burgundy shrink-0" />
                              <span className="truncate">{item.venue} • {item.city}</span>
                            </div>
                          </div>
                        </div>

                        {/* Price & Arrow */}
                        <div className="shrink-0 text-right rtl:text-left pl-2 rtl:pl-0 rtl:pr-2">
                          <span className="text-[10px] uppercase font-semibold text-ticket-charcoal/40 block">
                            {t('home.from') || 'From'}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-ticket-burgundy">
                            {formatPrice(item.startingPrice)}
                          </span>
                          <ArrowRight size={13} className="text-ticket-charcoal/30 inline ml-1 rtl:rotate-180 group-hover:text-ticket-burgundy group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Bottom View All Button */}
                <div className="border-t border-ticket-beige/60 pt-2 mt-2">
                  <button
                    type="button"
                    onClick={handleSearchSubmit}
                    className="w-full py-2 px-3 text-xs font-semibold text-ticket-burgundy hover:text-white hover:bg-ticket-burgundy rounded-xl transition-all flex items-center justify-center gap-1.5 border border-ticket-burgundy/20"
                  >
                    <span>View All Results ({totalSearchCount})</span>
                    <ArrowRight size={13} className="rtl:rotate-180" />
                  </button>
                </div>
              </div>
            ) : (
              <div className="py-6 px-4 text-center space-y-2">
                <p className="text-xs sm:text-sm font-bold text-ticket-charcoal">
                  No events found
                </p>
                <p className="text-[11px] text-ticket-charcoal/60 max-w-xs mx-auto leading-relaxed">
                  We couldn't find any events matching "<span className="font-semibold text-ticket-charcoal">{sanitizeSearchQuery(searchQuery)}</span>". Try a different event name, venue or category.
                </p>
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => handleClearSearch(isMobile)}
                    className="px-3 py-1.5 rounded-xl bg-ticket-ivory border border-ticket-beige text-xs font-semibold text-ticket-charcoal hover:border-ticket-gold/60 transition-colors"
                  >
                    Clear Search
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchFocused(false);
                      setMobileSearchFocused(false);
                      navigate('/events');
                    }}
                    className="px-3 py-1.5 rounded-xl bg-ticket-burgundy text-white text-xs font-semibold hover:bg-ticket-burgundy/90 transition-colors inline-flex items-center gap-1"
                  >
                    <span>Explore All Events</span>
                    <ArrowRight size={12} className="rtl:rotate-180" />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Empty query: Quick Discovery Panel */
          <div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
              <div>
                <h4 className="text-[11px] uppercase tracking-wider text-ticket-charcoal/40 font-semibold mb-2.5">
                  Popular Searches
                </h4>
                <ul className="space-y-1.5 text-xs text-ticket-charcoal/70">
                  {['Spider-Man: Brand New Day', 'The Odyssey', 'Toy Story 5', 'Christopher Nolan'].map((term) => (
                    <li
                      key={term}
                      onClick={() => handleQuickSearch(term)}
                      className="hover:text-ticket-burgundy cursor-pointer transition-colors py-0.5 flex items-center gap-1.5"
                    >
                      <Search size={11} className="text-ticket-charcoal/30" />
                      <span>{term}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h4 className="text-[11px] uppercase tracking-wider text-ticket-charcoal/40 font-semibold mb-2.5">
                  Top Venues
                </h4>
                <ul className="space-y-1.5 text-xs text-ticket-charcoal/70">
                  {['Vox Cinemas', 'Dubai Opera', 'Coca-Cola Arena'].map((venue) => (
                    <li
                      key={venue}
                      onClick={() => handleQuickSearch(venue)}
                      className="hover:text-ticket-burgundy cursor-pointer transition-colors py-0.5 flex items-center gap-1.5"
                    >
                      <MapPin size={11} className="text-ticket-charcoal/30" />
                      <span>{venue}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="border-t border-ticket-beige/40 mt-3 pt-3">
              <h4 className="text-[11px] uppercase tracking-wider text-ticket-charcoal/40 font-semibold mb-2">
                Explore Categories
              </h4>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { name: 'Movies', slug: 'movies' },
                  { name: 'Concerts', slug: 'concerts' },
                  { name: 'Theatre & Plays', slug: 'theatre-shows' },
                  { name: 'Comedy', slug: 'comedy' },
                  { name: 'Attractions', slug: 'dining-experiences' }
                ].map((c) => (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => handleCategoryClick(c.slug)}
                    className="text-xs px-2.5 py-1 bg-ticket-ivory rounded-full text-ticket-charcoal/70 hover:text-ticket-charcoal hover:border-ticket-gold/50 cursor-pointer transition-colors border border-ticket-beige"
                  >
                    {c.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <motion.header
        initial={{ y: -100, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
        className={`fixed top-0 left-0 right-0 z-40 transition-all duration-300 ${scrolled
            ? 'py-3 bg-ivory/95 backdrop-blur-md shadow-[0_4px_30px_rgba(0,0,0,0.03)] border-b border-ticket-beige'
            : 'py-5 bg-ivory/90 backdrop-blur-sm border-b border-ticket-beige/40'
          }`}
      >
        <div className="max-w-7xl mx-auto px-6 flex flex-col gap-4">
          {/* Main Desktop and Mobile Header Row 1 */}
          <div className="flex items-center justify-between gap-6">
            {/* 1. LOGO */}
            <div className="flex-shrink-0">
              <Link to="/" className="flex items-center">
                <img
                  src="https://res.cloudinary.com/tejjggbw/image/upload/Untitled_design_-_2026-08-21T182953.259"
                  alt="Ticket Mahal Logo"
                  className="h-14 md:h-18 w-auto object-contain"
                />
              </Link>
            </div>

            {/* 2. DESKTOP LARGE SEARCH BAR */}
            <div ref={searchRef} className="hidden md:block flex-1 max-w-2xl relative">
              <form onSubmit={handleSearchSubmit} className="relative flex items-center">
                <Search className="absolute left-4 rtl:left-auto rtl:right-4 text-ticket-charcoal/40" size={18} />
                <input
                  ref={desktopInputRef}
                  type="text"
                  maxLength={MAX_SEARCH_QUERY_LENGTH}
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={t('nav.searchEvents') || "Search events, artists, venues or experiences"}
                  onFocus={() => setSearchFocused(true)}
                  className="w-full pl-11 pr-10 rtl:pl-10 rtl:pr-11 py-3 bg-ticket-white border border-ticket-charcoal/10 rounded-2xl text-sm font-medium text-ticket-charcoal placeholder-ticket-charcoal/40 outline-none focus:border-ticket-gold focus:ring-1 focus:ring-ticket-gold/30 transition-all duration-300 shadow-sm"
                />
                {searchLoading ? (
                  <Loader2 className="absolute right-4 rtl:right-auto rtl:left-4 text-ticket-gold animate-spin" size={16} />
                ) : searchQuery ? (
                  <button
                    type="button"
                    onClick={() => handleClearSearch(false)}
                    aria-label="Clear search"
                    className="absolute right-3.5 rtl:right-auto rtl:left-3.5 text-ticket-charcoal/40 hover:text-ticket-charcoal p-1 rounded-full hover:bg-ticket-ivory transition-colors"
                  >
                    <X size={15} />
                  </button>
                ) : null}
              </form>

              {/* Suggestions Panel */}
              <AnimatePresence>
                {searchFocused && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 10 }}
                    transition={{ duration: 0.2 }}
                    className="absolute top-[calc(100%+8px)] left-0 right-0 bg-ticket-white border border-ticket-beige/80 rounded-2xl shadow-2xl p-5 z-50 text-left"
                  >
                    {renderSuggestionsContent(false)}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Right Side Items (Language, Currency, Location, Auth, Burger) */}
            <div className="flex items-center gap-3 md:gap-4">

              {/* DESKTOP LANGUAGE & CURRENCY SELECTOR */}
              <div className="hidden lg:block">
                <LanguageCurrencySelector variant="desktop" />
              </div>

              {/* 3. DESKTOP LOCATION SELECTOR */}
              <div ref={locationRef} className="hidden md:block relative">
                <button
                  onClick={() => setLocationOpen(!locationOpen)}
                  className="flex items-center gap-2 px-4 py-2.5 bg-ticket-ivory border border-ticket-beige rounded-2xl text-sm font-medium text-ticket-charcoal hover:bg-white hover:border-ticket-gold/40 transition-all duration-300"
                >
                  <MapPin size={16} className="text-ticket-burgundy" />
                  <span>{selectedLocation}</span>
                  <ChevronDown size={14} className={`text-ticket-charcoal/40 transition-transform duration-300 ${locationOpen ? 'rotate-180' : ''}`} />
                </button>

                <AnimatePresence>
                  {locationOpen && (
                    <motion.div
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 8 }}
                      transition={{ duration: 0.2 }}
                      className="absolute top-[calc(100%+8px)] right-0 w-56 bg-ticket-white border border-ticket-beige/80 rounded-2xl shadow-xl py-2 z-50 text-left"
                    >
                      <button
                        onClick={() => handleLocationSelect('Dubai')}
                        className="w-full text-left px-4 py-2.5 text-xs font-semibold text-ticket-burgundy hover:bg-ivory transition-colors flex items-center gap-2 border-b border-ticket-beige/40"
                      >
                        <MapPin size={12} /> Use my current location
                      </button>
                      {locations.map((loc) => (
                        <button
                          key={loc}
                          onClick={() => handleLocationSelect(loc)}
                          className={`w-full text-left px-4 py-2 text-sm transition-colors hover:bg-ivory ${selectedLocation === loc ? 'text-ticket-burgundy font-semibold' : 'text-ticket-charcoal/70'
                            }`}
                        >
                          {loc}
                        </button>
                      ))}
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* 4. SIGN UP / LOGIN OR USER MENU */}
              {!loading && (
                user ? (
                  <UserMenu />
                ) : (
                  <>
                    <button
                      onClick={() => setAuthOpen(true)}
                      className="hidden md:block text-sm font-medium text-ticket-charcoal hover:text-ticket-burgundy transition-colors"
                    >
                      {t('nav.signIn')}
                    </button>
                    <button
                      onClick={() => setAuthOpen(true)}
                      className="md:hidden text-xs font-medium text-ticket-charcoal border border-ticket-beige bg-white/80 px-3 py-1.5 rounded-full hover:bg-white transition-colors"
                    >
                      {t('nav.signIn')}
                    </button>
                  </>
                )
              )}
              {loading && <div className="w-16 h-8 animate-pulse bg-ticket-beige/30 rounded-full" />}

              {/* CART DRAWER TRIGGER */}
              <button
                type="button"
                onClick={openDrawer}
                aria-label="Open Ticket Cart"
                className="relative flex items-center gap-1.5 px-3 py-2 rounded-full border border-ticket-beige bg-white/70 hover:bg-white hover:border-ticket-gold/60 text-ticket-charcoal transition-all duration-200 cursor-pointer"
              >
                <ShoppingBag size={16} className="text-ticket-burgundy" />
                {cart?.totalQuantity > 0 && (
                  <>
                    <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-ticket-burgundy text-white text-[11px] font-bold flex items-center justify-center">
                      {cart.totalQuantity}
                    </span>
                    <span className="hidden xl:inline text-[11px] font-mono font-bold text-amber-800 ltr-lock" dir="ltr">
                      {Math.floor(remainingSeconds / 60)}:{String(remainingSeconds % 60).padStart(2, '0')}
                    </span>
                  </>
                )}
              </button>

              {/* 5. THREE-LINE BURGER MENU */}
              <button
                onClick={() => setBurgerOpen(true)}
                aria-label="Open Discovery Navigation Menu"
                className="flex flex-col justify-center items-center gap-1.5 w-10 h-10 rounded-full border border-ticket-beige bg-white/40 hover:bg-white hover:border-ticket-gold/40 transition-all duration-300"
              >
                <span className="w-5 h-[1px] bg-ticket-charcoal"></span>
                <span className="w-5 h-[1px] bg-ticket-charcoal"></span>
                <span className="w-5 h-[1px] bg-ticket-charcoal"></span>
              </button>

            </div>
          </div>

          {/* MOBILE SEARCH ROW 2 */}
          <div ref={mobileSearchRef} className="md:hidden flex flex-col gap-2 relative">
            <form onSubmit={handleSearchSubmit} className="relative flex items-center">
              <Search className="absolute left-4 rtl:left-auto rtl:right-4 text-ticket-charcoal/40" size={16} />
              <input
                ref={mobileInputRef}
                type="text"
                maxLength={MAX_SEARCH_QUERY_LENGTH}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={t('nav.searchEvents') || "Search events, movies, artists, venues"}
                onFocus={() => setMobileSearchFocused(true)}
                className="w-full pl-10 pr-9 rtl:pl-9 rtl:pr-10 py-2.5 bg-ticket-white border border-ticket-charcoal/10 rounded-2xl text-xs font-medium text-ticket-charcoal outline-none focus:border-ticket-gold transition-colors"
              />
              {searchLoading ? (
                <Loader2 className="absolute right-3 rtl:right-auto rtl:left-3 text-ticket-gold animate-spin" size={14} />
              ) : searchQuery ? (
                <button
                  type="button"
                  onClick={() => handleClearSearch(true)}
                  aria-label="Clear search"
                  className="absolute right-2.5 rtl:right-auto rtl:left-2.5 text-ticket-charcoal/40 hover:text-ticket-charcoal p-1 rounded-full hover:bg-ticket-ivory"
                >
                  <X size={13} />
                </button>
              ) : null}
            </form>

            {/* Mobile Autocomplete Suggestions Dropdown */}
            <AnimatePresence>
              {mobileSearchFocused && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 8 }}
                  transition={{ duration: 0.2 }}
                  className="absolute top-[calc(100%+6px)] left-0 right-0 bg-ticket-white border border-ticket-beige/80 rounded-2xl shadow-2xl p-3 z-50 text-left max-h-[380px] overflow-y-auto"
                >
                  {renderSuggestionsContent(true)}
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex items-center justify-between gap-2 relative">
              {/* Mobile Compact Location */}
              <div className="relative">
                <button
                  onClick={() => setLocationOpen(!locationOpen)}
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-medium text-ticket-charcoal"
                >
                  <MapPin size={12} className="text-ticket-burgundy" />
                  <span>{selectedLocation}</span>
                  <ChevronDown size={10} />
                </button>
                {locationOpen && (
                  <div className="absolute left-0 top-[calc(100%+6px)] w-52 bg-ticket-white border border-ticket-beige rounded-2xl shadow-xl py-1.5 z-50 text-left">
                    {locations.map((loc) => (
                      <button
                        key={loc}
                        onClick={() => handleLocationSelect(loc)}
                        className={`w-full text-left px-3.5 py-2 text-xs transition-colors hover:bg-ivory ${
                          selectedLocation === loc ? 'text-ticket-burgundy font-bold' : 'text-ticket-charcoal/70'
                        }`}
                      >
                        {loc}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Mobile Compact Language & Currency */}
              <div className="lg:hidden">
                <LanguageCurrencySelector variant="desktop" />
              </div>
            </div>
          </div>
        </div>
      </motion.header>

      {/* AUTHENTICATION MODAL */}
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />

      {/* SLIDE-OUT DRAWER */}
      <AnimatePresence>
        {burgerOpen && (
          <div className="fixed inset-0 z-50 overflow-hidden">
            {/* Drawer Overlay */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setBurgerOpen(false)}
              className="absolute inset-0 bg-ticket-charcoal/20 backdrop-blur-sm"
            />

            {/* Slide-out Menu Panel */}
            <motion.div
              initial={{ x: isRtl ? '-100%' : '100%' }}
              animate={{ x: 0 }}
              exit={{ x: isRtl ? '-100%' : '100%' }}
              transition={{ type: 'tween', duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
              className={`absolute top-0 bottom-0 w-full max-w-md bg-ticket-ivory shadow-2xl p-10 flex flex-col justify-between border-ticket-beige/40 overflow-y-auto ${
                isRtl ? 'left-0 border-r text-right' : 'right-0 border-l text-left'
              }`}
            >
              <div>
                <div className="flex justify-between items-center mb-10">
                  <span className="font-playfair text-xl font-semibold text-ticket-charcoal tracking-wide">{t('nav.discoveryMenu')}</span>
                  <button
                    onClick={() => setBurgerOpen(false)}
                    aria-label="Close Discovery Menu"
                    className="text-ticket-charcoal/50 hover:text-ticket-charcoal transition-colors border border-ticket-beige p-2 rounded-full hover:bg-white"
                  >
                    <X size={20} />
                  </button>
                </div>

                {/* Nav Links with Active State & Automatic Closure */}
                <nav className="flex flex-col gap-5 text-left">
                  {menuItems.map((item) => {
                    const active = isRouteActive(item.path);
                    return (
                      <Link
                        key={item.label}
                        to={item.path}
                        onClick={() => setBurgerOpen(false)}
                        className={`font-playfair text-2xl transition-all duration-200 flex items-center justify-between ${active
                            ? 'text-ticket-burgundy font-bold pl-3 border-l-2 border-ticket-burgundy'
                            : 'text-ticket-charcoal/80 hover:text-ticket-burgundy'
                          }`}
                      >
                        <span>{item.label}</span>
                        {active && (
                          <span className="w-2 h-2 rounded-full bg-ticket-gold mr-2" />
                        )}
                      </Link>
                    );
                  })}

                  <div className="h-[1px] bg-ticket-burgundy/20 my-2" />

                  <Link
                    to="/become-an-organizer"
                    onClick={() => setBurgerOpen(false)}
                    className={`text-sm font-semibold tracking-wider hover:text-ticket-charcoal transition-colors flex items-center gap-2 uppercase ${location.pathname === '/become-an-organizer' || location.pathname === '/organizers'
                        ? 'text-ticket-charcoal font-bold'
                        : 'text-ticket-burgundy'
                      }`}
                  >
                    Become an Organizer <ArrowRight size={14} />
                  </Link>
                </nav>
              </div>

              <div className="mt-10 space-y-6 text-left border-t border-ticket-beige/40 pt-6">
                {/* Language & Currency Selector in Drawer */}
                <div>
                  <LanguageCurrencySelector variant="mobile" onSelect={() => setBurgerOpen(false)} />
                </div>

                {/* Socials */}
                <div className="flex gap-5 text-xs font-medium text-ticket-charcoal/50">
                  <a href={CONTACT_CONFIG.socialMedia.instagram.url} target="_blank" rel="noopener noreferrer" className="hover:text-ticket-burgundy transition-colors">Instagram</a>
                  <a href={CONTACT_CONFIG.socialMedia.twitter.url} target="_blank" rel="noopener noreferrer" className="hover:text-ticket-burgundy transition-colors">Twitter</a>
                  <a href={CONTACT_CONFIG.socialMedia.facebook.url} target="_blank" rel="noopener noreferrer" className="hover:text-ticket-burgundy transition-colors">Facebook</a>
                </div>

                {/* Brand Tagline */}
                <div>
                  <p className="font-playfair italic text-ticket-charcoal/50 text-sm">"Experiences Worthy of You"</p>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </>
  );
};

export default Navbar;
