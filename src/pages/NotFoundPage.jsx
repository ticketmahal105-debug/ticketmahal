import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Home, Sparkles, ArrowRight, Film } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function NotFoundPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');

  useEffect(() => {
    document.title = '404 — Looks Like This Show Isn\'t Playing | Ticket Mahal';
    window.scrollTo(0, 0);

    // Set noindex metadata for search engines
    let robotsMeta = document.querySelector('meta[name="robots"]');
    let createdRobotsMeta = false;
    if (!robotsMeta) {
      robotsMeta = document.createElement('meta');
      robotsMeta.setAttribute('name', 'robots');
      document.head.appendChild(robotsMeta);
      createdRobotsMeta = true;
    }
    const previousRobots = robotsMeta.getAttribute('content');
    robotsMeta.setAttribute('content', 'noindex, nofollow');

    return () => {
      if (createdRobotsMeta) {
        robotsMeta.remove();
      } else if (previousRobots) {
        robotsMeta.setAttribute('content', previousRobots);
      } else {
        robotsMeta.removeAttribute('content');
      }
    };
  }, []);

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 flex items-center justify-center pt-32 sm:pt-36 pb-20 px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="max-w-2xl w-full text-center space-y-8"
        >

          {/* VINTAGE CINEMA TICKET GRAPHIC (Perforated Ticket Stubs) */}
          <div className="relative inline-block max-w-md w-full mx-auto">
            <div className="relative bg-ticket-white border-2 border-ticket-burgundy/20 rounded-3xl p-6 sm:p-8 shadow-xl overflow-hidden">

              {/* Decorative Left & Right Ticket Notches */}
              <div className="absolute -left-3.5 top-1/2 -translate-y-1/2 w-7 h-7 bg-ticket-ivory rounded-full border-r-2 border-ticket-burgundy/20" />
              <div className="absolute -right-3.5 top-1/2 -translate-y-1/2 w-7 h-7 bg-ticket-ivory rounded-full border-l-2 border-ticket-burgundy/20" />

              {/* Top Bar of Ticket */}
              <div className="flex items-center justify-between border-b border-dashed border-ticket-beige/90 pb-4 mb-5 text-[11px] font-mono tracking-widest text-ticket-charcoal/50 uppercase">
                <span className="flex items-center gap-1.5 text-ticket-burgundy font-bold">
                  <Film size={14} />
                  TICKET MAHAL
                </span>
                <span className="text-ticket-gold font-bold">{t('notFound.void')}</span>
                <span>{t('notFound.hall')}</span>
              </div>

              {/* Large Ticket 404 Display */}
              <div className="py-2 space-y-1">
                <div className="font-playfair text-6xl sm:text-7xl font-extrabold text-ticket-burgundy tracking-tight">
                  404
                </div>
                <div className="inline-block px-3 py-0.5 rounded-full bg-ticket-gold/15 border border-ticket-gold/30 text-[10px] font-bold text-ticket-charcoal tracking-widest uppercase">
                  {t('notFound.unavailable')}
                </div>
              </div>

              {/* Decorative Perforation & Barcode */}
              <div className="border-t border-dashed border-ticket-beige/90 pt-4 mt-5 flex items-center justify-between text-[10px] font-mono text-ticket-charcoal/40" dir="ltr">
                <span>ROW: NONE &bull; SEAT: 00</span>
                <div className="flex items-center gap-1">
                  <span className="h-4 w-0.5 bg-ticket-charcoal/30 inline-block" />
                  <span className="h-4 w-1 bg-ticket-charcoal/40 inline-block" />
                  <span className="h-4 w-0.5 bg-ticket-charcoal/20 inline-block" />
                  <span className="h-4 w-1.5 bg-ticket-charcoal/50 inline-block" />
                  <span className="h-4 w-0.5 bg-ticket-charcoal/30 inline-block" />
                  <span className="h-4 w-1 bg-ticket-charcoal/40 inline-block" />
                  <span className="h-4 w-0.5 bg-ticket-charcoal/20 inline-block" />
                  <span className="h-4 w-1.5 bg-ticket-charcoal/50 inline-block" />
                </div>
                <span>TM-404-ERR</span>
              </div>

            </div>
          </div>

          {/* HEADINGS & EXPLANATORY COPY */}
          <div className="space-y-3">
            <h1 className="font-playfair text-3xl sm:text-4xl md:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
              {t('notFound.title')}
            </h1>
            <p className="text-sm sm:text-base text-ticket-charcoal/70 max-w-lg mx-auto font-light leading-relaxed">
              {t('notFound.subtitle')}
            </p>
          </div>

          {/* PRIMARY & SECONDARY FUNCTIONAL BUTTONS */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-2">
            <Link
              to="/"
              className="w-full sm:w-auto px-8 py-3.5 bg-ticket-burgundy text-white text-xs sm:text-sm font-semibold uppercase tracking-wider rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-md hover:shadow-lg flex items-center justify-center gap-2 group"
            >
              <Home size={16} />
              <span>{t('notFound.backHome')}</span>
            </Link>

            <Link
              to="/events"
              className="w-full sm:w-auto px-8 py-3.5 bg-ticket-white border border-ticket-beige text-ticket-charcoal text-xs sm:text-sm font-semibold uppercase tracking-wider rounded-xl hover:border-ticket-gold hover:bg-ticket-cream transition-all shadow-sm flex items-center justify-center gap-2 group"
            >
              <Sparkles size={16} className="text-ticket-gold" />
              <span>{t('notFound.exploreEvents')}</span>
              <ArrowRight size={14} className={`group-hover:translate-x-0.5 transition-transform ${isRtl ? 'rotate-180' : ''}`} />
            </Link>
          </div>

          {/* HELPFUL QUICK LINKS */}
          <div className="pt-6 border-t border-ticket-beige/60 flex flex-wrap justify-center items-center gap-4 text-xs text-ticket-charcoal/60">
            <Link to="/categories" className="hover:text-ticket-burgundy transition-colors">
              Categories
            </Link>
            <span>&bull;</span>
            <Link to="/venues" className="hover:text-ticket-burgundy transition-colors">
              Venues
            </Link>
            <span>&bull;</span>
            <Link to="/faqs" className="hover:text-ticket-burgundy transition-colors">
              FAQs
            </Link>
            <span>&bull;</span>
            <Link to="/contact" className="hover:text-ticket-burgundy transition-colors">
              Contact Us
            </Link>
          </div>

        </motion.div>
      </main>

      <Footer />
    </div>
  );
}
