import { motion } from 'framer-motion';
import { Crown, Sparkles, ShieldCheck, HeartHandshake, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function AboutPage() {
  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-32 pb-24">
        {/* Hero Banner */}
        <div className="max-w-7xl mx-auto px-6 mb-16 text-left">
          <div className="pb-8 border-b border-ticket-beige/60">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-ticket-burgundy" />
              <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy">
                Our Story & Philosophy
              </span>
            </div>
            <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
              Experiences Worthy of You
            </h1>
            <p className="text-sm sm:text-base text-ticket-charcoal/60 mt-3 max-w-3xl font-light leading-relaxed">
              Ticket Mahal was founded in the United Arab Emirates with a singular purpose: to elevate the discovery and acquisition of entertainment into an experience as refined as the performances themselves.
            </p>
          </div>
        </div>

        {/* Brand Origin Story */}
        <div className="max-w-7xl mx-auto px-6 mb-20">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center text-left">
            <div className="space-y-6">
              <span className="text-xs uppercase tracking-widest font-bold text-ticket-burgundy">
                The Heritage
              </span>
              <h2 className="font-playfair text-3xl sm:text-4xl font-bold text-ticket-charcoal leading-snug">
                Where Timeless Splendour Meets Modern UAE Innovation
              </h2>
              <p className="text-sm text-ticket-charcoal/70 leading-relaxed font-light">
                Inspired by the regal palaces of historic dynasties and the bold architectural ambition of the Emirates, Ticket Mahal serves as Dubai and Abu Dhabi’s premiere digital gateway to live spectacles.
              </p>
              <p className="text-sm text-ticket-charcoal/70 leading-relaxed font-light">
                We believe that the excitement of an evening begins the moment you select your seat. From premier blockbuster cinema releases at Vox and Roxy to symphony galas at Dubai Opera, we deliver uncompromising luxury, speed, and discretion.
              </p>
              
              <div className="pt-2 flex items-center gap-6">
                <div>
                  <span className="block font-playfair text-3xl font-extrabold text-ticket-burgundy">100%</span>
                  <span className="text-xs text-ticket-charcoal/60 font-medium">Verified Tickets</span>
                </div>
                <div className="w-[1px] h-10 bg-ticket-beige" />
                <div>
                  <span className="block font-playfair text-3xl font-extrabold text-ticket-gold">8+</span>
                  <span className="text-xs text-ticket-charcoal/60 font-medium">Landmark Venues</span>
                </div>
                <div className="w-[1px] h-10 bg-ticket-beige" />
                <div>
                  <span className="block font-playfair text-3xl font-extrabold text-ticket-burgundy">50k+</span>
                  <span className="text-xs text-ticket-charcoal/60 font-medium">Patrons Welcomed</span>
                </div>
              </div>
            </div>

            <div className="relative">
              <div className="aspect-[4/3] rounded-3xl overflow-hidden shadow-2xl border border-ticket-beige/80">
                <img
                  src="https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=1200"
                  alt="Ticket Mahal Splendour"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="absolute -bottom-6 -left-6 bg-ticket-white p-6 rounded-2xl shadow-xl border border-ticket-beige/80 max-w-xs text-left hidden sm:block">
                <Crown className="text-ticket-gold mb-2" size={24} />
                <p className="font-playfair text-sm font-semibold text-ticket-charcoal">
                  "Ticketing reimagined as an art form."
                </p>
                <span className="text-[10px] text-ticket-charcoal/50 uppercase tracking-widest mt-1 block">
                  Ticket Mahal Concierge
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Three Pillars */}
        <div className="max-w-7xl mx-auto px-6 mb-20 text-left">
          <div className="text-center max-w-xl mx-auto mb-12">
            <span className="text-xs uppercase tracking-widest text-ticket-burgundy font-bold block mb-1">
              Our Core Commitments
            </span>
            <h2 className="font-playfair text-3xl font-bold text-ticket-charcoal">
              The Three Royal Pillars
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <Sparkles size={22} />
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                1. Curated Excellence
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                We do not list every event; we curate only the extraordinary. Every film, concert, theatrical work, and family exhibition undergoes rigorous quality curation before appearing in our halls.
              </p>
            </div>

            <div className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                <ShieldCheck size={22} />
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                2. Flawless Security
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Backed by domestic UAE N-Genius merchant rails, cryptographic anti-scalping QR barcodes, and direct API seat reservation engines, your admission is always 100% genuine and guaranteed.
              </p>
            </div>

            <div className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <HeartHandshake size={22} />
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                3. Royal Hospitality
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Our support team functions as your personal entertainment concierge. From seamless digital wallet downloads to swift booking assistance, our patrons enjoy white-glove care.
              </p>
            </div>
          </div>
        </div>

        {/* CTA Section */}
        <div className="max-w-7xl mx-auto px-6">
          <div className="bg-ticket-burgundy rounded-3xl p-10 sm:p-14 text-white text-center relative overflow-hidden shadow-2xl">
            <div className="max-w-2xl mx-auto space-y-6 relative z-10">
              <span className="text-xs uppercase tracking-[0.25em] text-ticket-gold font-bold">
                Your Night Awaits
              </span>
              <h2 className="font-playfair text-3xl sm:text-4xl font-extrabold tracking-tight">
                Discover Current Premieres & Reserved Seating
              </h2>
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed font-light">
                Explore our hand-picked repertoire of feature cinema, musical concerts, and immersive live spectacles across Dubai and Abu Dhabi.
              </p>
              <div className="pt-2">
                <Link
                  to="/events"
                  className="inline-flex items-center gap-2 px-8 py-3.5 bg-ticket-gold text-ticket-charcoal font-semibold text-xs tracking-wider uppercase rounded-xl hover:bg-white transition-all shadow-lg"
                >
                  <span>Explore All Events</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
