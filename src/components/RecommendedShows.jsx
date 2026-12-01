import { useState, useRef, useEffect } from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useCurrency } from '../context/CurrencyContext';
import WishlistButton from './wishlist/WishlistButton';
import { usePublishedEvents } from '../hooks/usePublishedEvents';
import { formatGstDateBadge, formatGstTime } from '../utils/dateUtils';

const formatDate = (dateString) => formatGstDateBadge(dateString);
const formatTime = (timeString) => formatGstTime(timeString);

const RecommendedShows = () => {
  const { t } = useTranslation();
  const { formatPrice } = useCurrency();
  const liveEvents = usePublishedEvents();
  const recommendedShows = liveEvents.map((m) => ({
    ...m,
    date: m.event_date || m.releaseDate || '31 July 2026',
    time: m.start_time || '07:30 PM',
  }));
  const scrollRef = useRef(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(true);
  const [scrollProgress, setScrollProgress] = useState(0);

  const handleScroll = () => {
    if (scrollRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollRef.current;
      setCanScrollLeft(scrollLeft > 10);
      setCanScrollRight(scrollLeft + clientWidth < scrollWidth - 10);

      const maxScroll = scrollWidth - clientWidth;
      const progress = maxScroll > 0 ? scrollLeft / maxScroll : 0;
      setScrollProgress(progress);
    }
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.addEventListener('scroll', handleScroll);
      handleScroll();
      window.addEventListener('resize', handleScroll);
    }
    return () => {
      if (el) el.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', handleScroll);
    };
  }, []);

  const scroll = (direction) => {
    if (scrollRef.current) {
      const scrollAmount = 320;
      scrollRef.current.scrollBy({
        left: direction === 'left' ? -scrollAmount : scrollAmount,
        behavior: 'smooth',
      });
    }
  };

  return (
    <section className="bg-[#FFFDF8] pt-6 md:pt-10 pb-16 lg:pb-20 px-6 md:px-12 overflow-hidden">
      <div className="max-w-7xl w-full mx-auto">
        
        {/* Header Section */}
        <div className="flex flex-col md:flex-row md:items-end justify-between mb-8 sm:mb-10 gap-6">
          <div>
            <span 
              className="block text-[11px] font-bold tracking-[0.2em] mb-2 uppercase"
              style={{ color: '#7A1F2B' }}
            >
              {t('home.heroTag')}
            </span>
            <h2 className="font-playfair text-3xl md:text-4xl text-[#292725]">
              {t('home.recommended')}
            </h2>
            <p className="text-sm text-[#292725]/60 mt-1.5 font-light">
              {t('home.recommendedSub')}
            </p>
          </div>

          <div className="flex items-center justify-between md:justify-end gap-6">
            <Link
              to="/events"
              className="group flex items-center gap-1.5 text-sm font-medium text-[#292725] hover:text-[#7A1F2B] transition-colors duration-300"
            >
              <span>{t('home.exploreShows')}</span>
              <motion.div
                className="inline-block group-hover:text-[#7A1F2B]"
                whileHover={{ x: 4, y: -4 }}
                transition={{ duration: 0.2 }}
              >
                <ArrowUpRight size={16} strokeWidth={1.5} />
              </motion.div>
            </Link>

            {/* Scroll Navigation Arrows */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => scroll('left')}
                disabled={!canScrollLeft}
                aria-label="Previous shows"
                className={`w-10 h-10 rounded-full bg-white border border-[#EDE3D5] flex items-center justify-center text-[#292725] transition-all duration-300 shadow-sm ${
                  canScrollLeft
                    ? 'hover:bg-[#7A1F2B] hover:text-white hover:border-[#7A1F2B] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                <ChevronLeft size={18} />
              </button>
              <button
                onClick={() => scroll('right')}
                disabled={!canScrollRight}
                aria-label="Next shows"
                className={`w-10 h-10 rounded-full bg-white border border-[#EDE3D5] flex items-center justify-center text-[#292725] transition-all duration-300 shadow-sm ${
                  canScrollRight
                    ? 'hover:bg-[#7A1F2B] hover:text-white hover:border-[#7A1F2B] cursor-pointer'
                    : 'opacity-40 cursor-not-allowed'
                }`}
              >
                <ChevronRight size={18} />
              </button>
            </div>
          </div>
        </div>

        {/* UNIFORM CARD TRACK / CAROUSEL */}
        <div 
          ref={scrollRef}
          className="flex gap-5 sm:gap-6 overflow-x-auto scroll-smooth snap-x snap-mandatory scrollbar-hide py-3 -mx-6 px-6 lg:mx-0 lg:px-0"
          style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
        >
          {recommendedShows.map((show) => (
            <Link
              key={show.id}
              to={`/events/${show.slug}`}
              className="group flex-none w-[270px] sm:w-[290px] lg:w-[310px] snap-start"
            >
              <motion.div
                whileHover={{ y: -5 }}
                transition={{ duration: 0.3, ease: "easeOut" }}
                className="bg-white rounded-[24px] border border-[#EDE3D5]/80 p-3.5 shadow-xs hover:shadow-md transition-all duration-300"
              >
                {/* Poster Container - 3:4 Ratio with Uncropped Fit */}
                <div className="relative aspect-[3/4] w-full rounded-[18px] overflow-hidden bg-neutral-900/90 mb-3">
                  <img
                    src={show.image}
                    alt=""
                    className="absolute inset-0 w-full h-full object-cover blur-xl scale-110 opacity-40 pointer-events-none select-none"
                  />
                  <motion.img
                    src={show.image}
                    alt={show.title}
                    className="relative z-0 w-full h-full object-contain"
                    whileHover={{ scale: 1.04 }}
                    transition={{ duration: 0.4, ease: "easeOut" }}
                  />
                  
                  {/* Date Badge */}
                  <div className="absolute top-3 left-3 bg-[#FFFDF8] rounded-[10px] shadow-sm px-2.5 py-1 text-center border border-[#EDE3D5]/60 z-10">
                    <span className="block text-[9px] font-bold leading-tight" style={{ color: '#7A1F2B' }}>
                      {formatDate(show.date).month}
                    </span>
                    <span className="block text-sm font-black leading-tight" style={{ color: '#292725' }}>
                      {formatDate(show.date).day}
                    </span>
                  </div>

                  {/* Wishlist Button */}
                  <div className="absolute top-3 right-3 z-10">
                    <WishlistButton eventId={show.id} />
                  </div>

                  {/* Badge */}
                  {(show.isSoldOut || show.badge) && (
                    <div className="absolute bottom-3 left-3 z-10">
                      <span className={`text-[9px] font-bold tracking-wider px-2.5 py-1 rounded-full shadow-xs backdrop-blur-md border ${
                        show.isSoldOut
                          ? 'bg-red-700 text-white border-red-800'
                          : 'bg-white/95 text-[#7A1F2B] border-[#EDE3D5]/80'
                      }`}>
                        {show.isSoldOut ? 'SOLD OUT' : `✦ ${show.badge}`}
                      </span>
                    </div>
                  )}

                  {/* Subtle Perforated Ticket Edge */}
                  <div className="absolute bottom-0 left-0 w-full h-1.5 flex justify-evenly overflow-hidden opacity-30 z-10">
                    {[...Array(20)].map((_, i) => (
                      <div key={i} className="w-1 h-1.5 rounded-t-full bg-white" />
                    ))}
                  </div>
                </div>

                {/* Card Info Area */}
                <div className="px-1 pt-1">
                  <span className="block text-[10px] font-bold tracking-wider text-[#7A1F2B] uppercase mb-1">
                    {show.category}
                  </span>
                  
                  <h3 className="font-playfair text-lg font-semibold text-[#292725] group-hover:text-[#7A1F2B] transition-colors line-clamp-1 mb-1">
                    {show.title}
                  </h3>

                  <p className="text-xs text-[#292725]/60 line-clamp-1 mb-3">
                    {show.venue} • {formatTime(show.time)}
                  </p>

                  <div className="flex items-center justify-between pt-2 border-t border-[#EDE3D5]/60 text-xs">
                    {show.isSoldOut ? (
                      <span className="text-red-700 font-bold uppercase tracking-wider">SOLD OUT</span>
                    ) : (
                      <span className="text-[#292725]/60 font-light">
                        {t('home.from')} <strong className="font-semibold text-[#292725]">{formatPrice(show.startingPrice)}</strong>
                      </span>
                    )}
                    <span className="text-[#7A1F2B] font-semibold group-hover:translate-x-1 transition-transform inline-flex items-center gap-0.5">
                      {t('home.viewDetails')} ↗
                    </span>
                  </div>
                </div>

              </motion.div>
            </Link>
          ))}
        </div>

        {/* Progress Bar */}
        <div className="mt-8 w-full h-[2px] bg-[#EDE3D5] rounded-full overflow-hidden">
          <div 
            className="h-full bg-[#7A1F2B] transition-all duration-300 ease-out relative"
            style={{ 
              width: `${Math.max(15, ((scrollProgress * (recommendedShows.length - 1) + 1) / recommendedShows.length) * 100)}%`,
            }}
          >
            <div className="absolute right-0 top-0 bottom-0 w-2 bg-[#F5A300] rounded-full" />
          </div>
        </div>

      </div>
    </section>
  );
};

export default RecommendedShows;
