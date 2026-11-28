import { motion } from 'framer-motion';
import { Compass, Home, Sparkles, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function NotFoundPage() {
  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 flex items-center justify-center pt-28 pb-20 px-6">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.6 }}
          className="max-w-2xl w-full text-center space-y-8"
        >
          {/* Crest / Graphic */}
          <div className="relative inline-block">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full bg-ticket-cream border-2 border-ticket-gold/30 flex items-center justify-center mx-auto shadow-inner">
              <Compass className="text-ticket-burgundy animate-spin-slow" size={48} strokeWidth={1.5} />
            </div>
            <span className="absolute -bottom-2 left-1/2 -translate-x-1/2 px-3 py-0.5 bg-ticket-burgundy text-white text-[11px] font-bold tracking-widest uppercase rounded-full shadow-sm">
              404
            </span>
          </div>

          {/* Heading and Copy */}
          <div className="space-y-3">
            <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy block">
              Curtain Has Drawn
            </span>
            <h1 className="font-playfair text-3xl sm:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
              The Spectacle You Seek Is in Another Hall
            </h1>
            <p className="text-sm sm:text-base text-ticket-charcoal/60 max-w-lg mx-auto font-light leading-relaxed">
              We could not find the page or screening hall you requested. The URL may have expired, or the production has moved to our main stage.
            </p>
          </div>

          {/* Functional Actions required by Section 8 */}
          <div className="flex flex-col sm:flex-row items-center justify-center gap-4 pt-4">
            <Link
              to="/"
              className="w-full sm:w-auto px-8 py-3.5 bg-ticket-burgundy text-white text-xs font-semibold uppercase tracking-wider rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-md flex items-center justify-center gap-2 group"
            >
              <Home size={15} />
              <span>Back to Home</span>
            </Link>

            <Link
              to="/events"
              className="w-full sm:w-auto px-8 py-3.5 bg-ticket-white border border-ticket-beige text-ticket-charcoal text-xs font-semibold uppercase tracking-wider rounded-xl hover:border-ticket-gold hover:bg-ticket-cream transition-all shadow-sm flex items-center justify-center gap-2 group"
            >
              <Sparkles size={15} className="text-ticket-gold" />
              <span>Explore Events</span>
              <ArrowRight size={14} className="group-hover:translate-x-0.5 transition-transform" />
            </Link>
          </div>

          {/* Secondary Quick Navigation */}
          <div className="pt-8 border-t border-ticket-beige/60 flex flex-wrap justify-center gap-6 text-xs text-ticket-charcoal/60">
            <Link to="/categories" className="hover:text-ticket-burgundy transition-colors">
              Browse Categories
            </Link>
            <span>•</span>
            <Link to="/venues" className="hover:text-ticket-burgundy transition-colors">
              Our Venues
            </Link>
            <span>•</span>
            <Link to="/faqs" className="hover:text-ticket-burgundy transition-colors">
              Help & FAQs
            </Link>
            <span>•</span>
            <Link to="/contact" className="hover:text-ticket-burgundy transition-colors">
              Contact Concierge
            </Link>
          </div>
        </motion.div>
      </main>

      <Footer />
    </div>
  );
}
