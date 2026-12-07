import { useState } from 'react';
import { motion } from 'framer-motion';
import { ShieldCheck, BarChart3, QrCode, CreditCard, Send, CheckCircle2 } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { usePageSeo } from '../utils/seoUtils';

export default function OrganizersPage() {
  usePageSeo({
    title: 'List Your Event with Ticket Mahal | Organizers',
    description: 'Partner with Ticket Mahal to manage event ticketing, seat mapping, and QR verification across the UAE.',
    canonicalPath: '/become-an-organizer',
  });
  const [formData, setFormData] = useState({
    organizationName: '',
    contactName: '',
    email: '',
    phone: '',
    category: 'Cinema / Premiere',
    expectedCapacity: '500 - 2,000',
    venue: '',
    details: ''
  });

  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setSubmitted(true);
    }, 600);
  };

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-32 pb-24">
        {/* Page Hero */}
        <div className="max-w-7xl mx-auto px-6 mb-16 text-left">
          <div className="pb-8 border-b border-ticket-beige/60">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-ticket-burgundy" />
              <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy">
                Enterprise & Cultural Partnerships
              </span>
            </div>
            <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
              Partner With Ticket Mahal
            </h1>
            <p className="text-sm sm:text-base text-ticket-charcoal/60 mt-3 max-w-3xl font-light leading-relaxed">
              Power your blockbuster cinema releases, arena concerts, and theatrical productions with the UAE's most sophisticated white-glove ticketing and admissions technology.
            </p>
          </div>
        </div>

        {/* Value Pillars Grid */}
        <div className="max-w-7xl mx-auto px-6 mb-20 text-left">
          <div className="text-center max-w-2xl mx-auto mb-12">
            <span className="text-xs uppercase tracking-widest text-ticket-burgundy font-bold block mb-1">
              Why Premier Producers Choose Us
            </span>
            <h2 className="font-playfair text-3xl md:text-4xl font-bold text-ticket-charcoal">
              Engineered for Prestige & Performance
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-ticket-white p-7 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <CreditCard size={24} />
              </div>
              <h3 className="font-playfair text-lg font-bold text-ticket-charcoal">
                UAE N-Genius Processing
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Zero-friction domestic dirham checkouts with Apple Pay, Google Pay, and Network International enterprise fraud protection.
              </p>
            </div>

            <div className="bg-ticket-white p-7 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                <QrCode size={24} />
              </div>
              <h3 className="font-playfair text-lg font-bold text-ticket-charcoal">
                Dynamic Anti-Fraud QR
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Cryptographically signed access tokens and high-speed gate scanning prevent counterfeiting, duplicate entries, and unauthorized scalping.
              </p>
            </div>

            <div className="bg-ticket-white p-7 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <BarChart3 size={24} />
              </div>
              <h3 className="font-playfair text-lg font-bold text-ticket-charcoal">
                Real-Time Admin Analytics
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Live seat inventory monitoring, custom promo code engines, attendee export reports, and automated settlement breakdowns.
              </p>
            </div>

            <div className="bg-ticket-white p-7 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                <ShieldCheck size={24} />
              </div>
              <h3 className="font-playfair text-lg font-bold text-ticket-charcoal">
                Dedicated Concierge
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                White-glove account managers assist with seating chart configuration, VIP guest ticketing, and on-site gate operational support.
              </p>
            </div>
          </div>
        </div>

        {/* Trusted Partners Banner */}
        <div className="max-w-7xl mx-auto px-6 mb-20 text-left">
          <div className="bg-ticket-cream border border-ticket-beige/80 rounded-3xl p-8 sm:p-12 text-center">
            <span className="text-[11px] uppercase tracking-widest text-ticket-charcoal/50 font-bold block mb-4">
              Trusted Across Flagship Exhibition Halls & Venues
            </span>
            <div className="flex flex-wrap justify-center items-center gap-8 sm:gap-14 text-sm font-bold tracking-wider text-ticket-charcoal/60 uppercase">
              <span>Vox Cinemas</span>
              <span>•</span>
              <span>Roxy Cinemas</span>
              <span>•</span>
              <span>Reel Cinemas</span>
              <span>•</span>
              <span>Cinema City</span>
              <span>•</span>
              <span>Novo Cinemas</span>
              <span>•</span>
              <span>Dubai Opera</span>
            </div>
          </div>
        </div>

        {/* Application Form Section */}
        <div id="apply" className="max-w-4xl mx-auto px-6 text-left">
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-8 sm:p-12 shadow-xl">
            <div className="mb-8 border-b border-ticket-beige/60 pb-6">
              <span className="text-xs uppercase tracking-[0.2em] font-bold text-ticket-burgundy block mb-1">
                Organizer Onboarding
              </span>
              <h2 className="font-playfair text-2xl sm:text-3xl font-extrabold text-ticket-charcoal">
                Submit Your Event or Partnership Request
              </h2>
              <p className="text-xs sm:text-sm text-ticket-charcoal/60 mt-1">
                Our partnerships division will evaluate your request and respond within 24 business hours.
              </p>
            </div>

            {submitted ? (
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="py-12 text-center space-y-4"
              >
                <div className="w-16 h-16 bg-ticket-burgundy/10 text-ticket-burgundy rounded-full flex items-center justify-center mx-auto">
                  <CheckCircle2 size={32} />
                </div>
                <h3 className="font-playfair text-2xl font-bold text-ticket-charcoal">
                  Partnership Inquiry Received
                </h3>
                <p className="text-sm text-ticket-charcoal/70 max-w-md mx-auto leading-relaxed">
                  Thank you for connecting with Ticket Mahal. A dedicated partnership director has been notified and will reach out to <strong>{formData.email}</strong> shortly.
                </p>
                <button
                  onClick={() => setSubmitted(false)}
                  className="px-6 py-2.5 rounded-full border border-ticket-burgundy text-ticket-burgundy text-xs font-semibold hover:bg-ticket-burgundy hover:text-white transition-all mt-4"
                >
                  Submit Another Inquiry
                </button>
              </motion.div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Organization / Production Company *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Royal Arts Entertainment UAE"
                      value={formData.organizationName}
                      onChange={(e) => setFormData({ ...formData, organizationName: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Primary Contact Person *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Full name"
                      value={formData.contactName}
                      onChange={(e) => setFormData({ ...formData, contactName: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Official Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="name@company.com"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Phone / WhatsApp Number *
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="+971 50 000 0000"
                      value={formData.phone}
                      onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Event Category
                    </label>
                    <select
                      value={formData.category}
                      onChange={(e) => setFormData({ ...formData, category: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-xs font-medium outline-none focus:border-ticket-gold cursor-pointer"
                    >
                      <option value="Cinema / Premiere">Cinema / Premiere Screenings</option>
                      <option value="Concert / Music Festival">Live Concert / Music Festival</option>
                      <option value="Theatre / Performing Arts">Theatre & Performing Arts</option>
                      <option value="Comedy & Stand-up">Comedy & Stand-up Showcase</option>
                      <option value="Family Attractions">Family Attractions & Exhibitions</option>
                      <option value="Dining & Gala">Gala & Culinary Experience</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Projected Attendance
                    </label>
                    <select
                      value={formData.expectedCapacity}
                      onChange={(e) => setFormData({ ...formData, expectedCapacity: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-xs font-medium outline-none focus:border-ticket-gold cursor-pointer"
                    >
                      <option value="Under 500">Under 500 Attendees</option>
                      <option value="500 - 2,000">500 - 2,000 Attendees</option>
                      <option value="2,000 - 10,000">2,000 - 10,000 Attendees</option>
                      <option value="10,000+">10,000+ Major Arena Spectacle</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                    Event Overview / Specific Requirements
                  </label>
                  <textarea
                    rows={4}
                    placeholder="Briefly describe your event concept, proposed dates, and any custom seating or ticketing requirements..."
                    value={formData.details}
                    onChange={(e) => setFormData({ ...formData, details: e.target.value })}
                    className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors resize-none"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-8 py-3.5 bg-ticket-burgundy text-white font-semibold text-xs tracking-wider uppercase rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-md flex items-center gap-2 disabled:opacity-50"
                  >
                    <span>{loading ? 'Submitting Application...' : 'Submit Partnership Application'}</span>
                    <Send size={14} />
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
