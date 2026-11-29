import { useEffect } from 'react';
import { Crown, Sparkles, ShieldCheck, HeartHandshake, ArrowRight, Compass, Film, Music, Users, Award, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function AboutPage() {
  useEffect(() => {
    document.title = 'About Us — The Ticket Mahal Story & Vision | Ticket Mahal';
    window.scrollTo(0, 0);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://ticketmahal.com/about');
  }, []);

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-32 pb-24">

        {/* 1. INTRODUCTION TO TICKET MAHAL */}
        <section className="max-w-7xl mx-auto px-6 mb-16 text-left">
          <div className="pb-8 border-b border-ticket-beige/60">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-ticket-burgundy" />
              <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy">
                About Ticket Mahal
              </span>
            </div>
            <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
              Experiences Worthy of You
            </h1>
            <p className="text-sm sm:text-base text-ticket-charcoal/70 mt-3 max-w-3xl font-light leading-relaxed">
              Ticket Mahal is a UAE-based digital entertainment and ticketing platform founded to connect patrons across the Emirates with unforgettable cinema screenings, live concerts, theatrical productions, comedy, and cultural attractions.
            </p>
          </div>
        </section>

        {/* 2. WHO WE ARE */}
        <section className="max-w-7xl mx-auto px-6 mb-20">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-12 items-center text-left">
            <div className="space-y-6">
              <span className="text-xs uppercase tracking-widest font-bold text-ticket-burgundy">
                Who We Are
              </span>
              <h2 className="font-playfair text-3xl sm:text-4xl font-bold text-ticket-charcoal leading-snug">
                Where Timeless Hospitality Meets Modern UAE Ticketing
              </h2>
              <p className="text-sm text-ticket-charcoal/75 leading-relaxed font-light">
                Named after the grandeur of timeless pavilions, Ticket Mahal was created in the United Arab Emirates to elevate entertainment booking into an intuitive, seamless, and elegant journey.
              </p>
              <p className="text-sm text-ticket-charcoal/75 leading-relaxed font-light">
                From Dubai’s vibrant metropolitan hubs to Abu Dhabi’s cultural stages and the Northern Emirates, we partner with premier venues, organizers, and artists. We provide event enthusiasts with direct access to verified tickets, real-time seat selection, and immediate digital delivery.
              </p>
              
              <div className="grid grid-cols-2 gap-4 pt-2">
                <div className="bg-ticket-white p-4 rounded-2xl border border-ticket-beige/70">
                  <span className="block font-playfair text-lg font-bold text-ticket-burgundy">100% Digital</span>
                  <span className="text-xs text-ticket-charcoal/65 font-light">Instant paperless E-Tickets & dynamic QR codes.</span>
                </div>
                <div className="bg-ticket-white p-4 rounded-2xl border border-ticket-beige/70">
                  <span className="block font-playfair text-lg font-bold text-ticket-gold">UAE-Focused</span>
                  <span className="text-xs text-ticket-charcoal/65 font-light">Tailored for Emirates residents and global visitors.</span>
                </div>
              </div>
            </div>

            <div className="relative">
              <div className="aspect-[4/3] rounded-3xl overflow-hidden shadow-2xl border border-ticket-beige/80">
                <img
                  src="https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=1200"
                  alt="Ticket Mahal Live Spectacle"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="absolute -bottom-6 -left-6 bg-ticket-white p-6 rounded-2xl shadow-xl border border-ticket-beige/80 max-w-xs text-left hidden sm:block">
                <Crown className="text-ticket-gold mb-2" size={24} />
                <p className="font-playfair text-sm font-semibold text-ticket-charcoal">
                  "Your digital gateway to the UAE’s premier live entertainment."
                </p>
                <span className="text-[10px] text-ticket-charcoal/50 uppercase tracking-widest mt-1 block">
                  Ticket Mahal Concierge
                </span>
              </div>
            </div>
          </div>
        </section>

        {/* 3 & 4. OUR VISION & OUR MISSION */}
        <section className="max-w-7xl mx-auto px-6 mb-20 text-left">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div className="bg-ticket-white p-8 sm:p-10 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <Compass size={24} />
              </div>
              <span className="text-xs uppercase tracking-widest font-bold text-ticket-burgundy block">
                Guiding Direction
              </span>
              <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal">
                Our Vision
              </h3>
              <p className="text-xs sm:text-sm text-ticket-charcoal/70 leading-relaxed font-light">
                To become the Middle East’s most trusted, elegant, and customer-centric ticketing platform—setting a gold standard for digital access, patron security, and live event celebration.
              </p>
            </div>

            <div className="bg-ticket-white p-8 sm:p-10 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                <Award size={24} />
              </div>
              <span className="text-xs uppercase tracking-widest font-bold text-ticket-burgundy block">
                Purpose & Commitment
              </span>
              <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal">
                Our Mission
              </h3>
              <p className="text-xs sm:text-sm text-ticket-charcoal/70 leading-relaxed font-light">
                To simplify and elevate how audiences discover, choose, and experience live spectacles. We empower venues and promoters with robust ticketing technology while giving every attendee effortless bookings and peace of mind.
              </p>
            </div>
          </div>
        </section>

        {/* 5. CONNECTING PEOPLE THROUGH EXPERIENCES */}
        <section className="max-w-7xl mx-auto px-6 mb-20 text-left">
          <div className="bg-[#FAF6EE] border border-ticket-beige rounded-3xl p-8 sm:p-12">
            <div className="max-w-3xl space-y-4">
              <span className="text-xs uppercase tracking-widest font-bold text-ticket-burgundy block">
                Community & Culture
              </span>
              <h2 className="font-playfair text-2xl sm:text-3xl font-bold text-ticket-charcoal">
                Connecting People Through Unforgettable Experiences
              </h2>
              <p className="text-xs sm:text-sm text-ticket-charcoal/75 leading-relaxed font-light">
                Live performance possesses a unique power: to bring communities together, ignite emotions, and forge lifelong memories. Whether it is families attending holiday theatre, friends sharing the thrill of an acoustic concert, or film lovers experiencing an international premiere, Ticket Mahal stands at the intersection of cultural celebration and digital convenience.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 pt-4">
                <div className="flex items-start gap-3">
                  <Film size={20} className="text-ticket-burgundy shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-ticket-charcoal uppercase tracking-wider">Premieres & Cinema</h4>
                    <p className="text-[11px] text-ticket-charcoal/65 mt-0.5">Showcasing the latest releases with premium seating.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Music size={20} className="text-ticket-burgundy shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-ticket-charcoal uppercase tracking-wider">Concerts & Shows</h4>
                    <p className="text-[11px] text-ticket-charcoal/65 mt-0.5">Direct access to headline musicians and theatrical productions.</p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Users size={20} className="text-ticket-burgundy shrink-0 mt-0.5" />
                  <div>
                    <h4 className="text-xs font-bold text-ticket-charcoal uppercase tracking-wider">Shared Moments</h4>
                    <p className="text-[11px] text-ticket-charcoal/65 mt-0.5">Simple seat-sharing and instant digital wallet access.</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 6. WHY CHOOSE TICKET MAHAL */}
        <section className="max-w-7xl mx-auto px-6 mb-20 text-left">
          <div className="text-center max-w-xl mx-auto mb-12">
            <span className="text-xs uppercase tracking-widest text-ticket-burgundy font-bold block mb-1">
              The Ticket Mahal Difference
            </span>
            <h2 className="font-playfair text-3xl font-bold text-ticket-charcoal">
              Why Choose Ticket Mahal
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <Sparkles size={22} />
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                1. Curated Repertoire
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Every event listed on Ticket Mahal is carefully verified with official venues and promoters, ensuring high standards of entertainment and authentic admission.
              </p>
            </div>

            <div className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                <ShieldCheck size={22} />
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                2. Authenticated Security
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Encrypted single-scan QR tokens and real-time seat reservation engines prevent fraud, duplicate ticketing, and unauthorized secondary scalping.
              </p>
            </div>

            <div className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <HeartHandshake size={22} />
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                3. Dedicated Concierge
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Our UAE guest services team is on standby 7 days a week to provide responsive support, ticket reissues, and personalized customer care.
              </p>
            </div>
          </div>
        </section>

        {/* CAREERS & PRESS MEDIA ANCHORS */}
        <section className="max-w-7xl mx-auto px-6 mb-20 text-left">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
            <div id="careers" className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 space-y-3">
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Careers at Ticket Mahal
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                We are continually looking for passionate engineers, event curators, and hospitality specialists based in the UAE to join our expanding team.
              </p>
              <p className="text-xs text-ticket-charcoal/70">
                Interested candidates are welcome to send their CV and portfolio to: <a href="mailto:careers@ticketmahal.com" className="text-ticket-burgundy underline font-medium">careers@ticketmahal.com</a>
              </p>
            </div>

            <div id="press" className="bg-ticket-white p-8 rounded-3xl border border-ticket-beige/80 space-y-3">
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Press & Media Inquiries
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                For media kits, brand assets, press releases, or official partnerships, our communications department is at your disposal.
              </p>
              <p className="text-xs text-ticket-charcoal/70">
                Direct media outreach to: <a href="mailto:press@ticketmahal.com" className="text-ticket-burgundy underline font-medium">press@ticketmahal.com</a>
              </p>
            </div>
          </div>
        </section>

        {/* 7. EXPLORE EVENTS CTA */}
        <section className="max-w-7xl mx-auto px-6">
          <div className="bg-ticket-burgundy rounded-3xl p-10 sm:p-14 text-white text-center relative overflow-hidden shadow-2xl">
            <div className="max-w-2xl mx-auto space-y-6 relative z-10">
              <span className="text-xs uppercase tracking-[0.25em] text-ticket-gold font-bold">
                Your Next Experience Awaits
              </span>
              <h2 className="font-playfair text-3xl sm:text-4xl font-extrabold tracking-tight">
                Discover Current Premieres & Live Performances
              </h2>
              <p className="text-xs sm:text-sm text-white/80 leading-relaxed font-light">
                Explore our hand-picked repertoire of feature cinema, musical concerts, comedy showcases, and immersive live spectacles across the UAE.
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
        </section>

      </main>

      <Footer />
    </div>
  );
}
