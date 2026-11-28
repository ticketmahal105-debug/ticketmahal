import { useState } from 'react';
import { motion } from 'framer-motion';
import { Mail, Phone, MapPin, Clock, Send, CheckCircle2, HelpCircle, ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function ContactPage() {
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    department: 'Ticketing & Booking Support',
    bookingNumber: '',
    message: ''
  });

  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubmit = (e) => {
    e.preventDefault();
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      setSubmitted(true);
    }, 500);
  };

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-32 pb-24">
        {/* Hero Header */}
        <div className="max-w-7xl mx-auto px-6 mb-12 text-left">
          <div className="pb-8 border-b border-ticket-beige/60">
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-ticket-burgundy" />
              <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy">
                Patron Care & Concierge
              </span>
            </div>
            <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
              Connect With Ticket Mahal
            </h1>
            <p className="text-sm sm:text-base text-ticket-charcoal/60 mt-3 max-w-3xl font-light leading-relaxed">
              Our dedicated guest services concierge is available 7 days a week to assist with ticket reservations, payment confirmations, venue directions, and bespoke entertainment arrangements.
            </p>
          </div>
        </div>

        {/* Contact Info Cards */}
        <div className="max-w-7xl mx-auto px-6 mb-16 text-left">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
            <div className="bg-ticket-white p-6 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <Mail size={20} />
              </div>
              <h3 className="font-playfair text-base font-bold text-ticket-charcoal">
                Direct Email Inquiries
              </h3>
              <p className="text-xs text-ticket-charcoal/60">
                Responses delivered within 2 hours during concierge operating periods.
              </p>
              <a
                href="mailto:support@ticketmahal.com"
                className="text-xs font-semibold text-ticket-burgundy hover:underline block pt-1"
              >
                support@ticketmahal.com
              </a>
            </div>

            <div className="bg-ticket-white p-6 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                <Phone size={20} />
              </div>
              <h3 className="font-playfair text-base font-bold text-ticket-charcoal">
                VIP Concierge Hotline
              </h3>
              <p className="text-xs text-ticket-charcoal/60">
                Direct telephone support for urgent booking or same-day admission queries.
              </p>
              <a
                href="tel:+971480062425"
                className="text-xs font-semibold text-ticket-burgundy hover:underline block pt-1"
              >
                +971 4 800 MAHAL (62425)
              </a>
            </div>

            <div className="bg-ticket-white p-6 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                <MapPin size={20} />
              </div>
              <h3 className="font-playfair text-base font-bold text-ticket-charcoal">
                Executive Offices
              </h3>
              <p className="text-xs text-ticket-charcoal/60">
                Boulevard Plaza, Tower 1, Level 14, Downtown Dubai, United Arab Emirates.
              </p>
              <span className="text-[11px] font-medium text-ticket-charcoal/50 block pt-1">
                Dubai, UAE
              </span>
            </div>

            <div className="bg-ticket-white p-6 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-3">
              <div className="w-10 h-10 rounded-xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                <Clock size={20} />
              </div>
              <h3 className="font-playfair text-base font-bold text-ticket-charcoal">
                Operating Hours
              </h3>
              <p className="text-xs text-ticket-charcoal/60">
                Monday to Sunday:
              </p>
              <span className="text-xs font-semibold text-ticket-charcoal block pt-1">
                9:00 AM – 11:00 PM GST
              </span>
            </div>
          </div>
        </div>

        {/* Main Form and FAQ Preview */}
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 text-left">
          
          {/* Form Column */}
          <div className="lg:col-span-7 bg-ticket-white border border-ticket-beige rounded-3xl p-8 sm:p-10 shadow-lg">
            <div className="mb-6 pb-4 border-b border-ticket-beige/60">
              <h2 className="font-playfair text-2xl font-bold text-ticket-charcoal">
                Send a Message to the Concierge
              </h2>
              <p className="text-xs text-ticket-charcoal/60 mt-1">
                Fill in the details below and an associate will assist you promptly.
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
                  Message Dispatched Successfully
                </h3>
                <p className="text-sm text-ticket-charcoal/70 max-w-md mx-auto leading-relaxed">
                  Thank you, <strong>{formData.name}</strong>. Your inquiry has been received by the Ticket Mahal team. A ticket reference has been logged and sent to <strong>{formData.email}</strong>.
                </p>
                <button
                  onClick={() => setSubmitted(false)}
                  className="px-6 py-2.5 rounded-full border border-ticket-burgundy text-ticket-burgundy text-xs font-semibold hover:bg-ticket-burgundy hover:text-white transition-all mt-4"
                >
                  Send Another Message
                </button>
              </motion.div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Your name"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      required
                      placeholder="you@domain.com"
                      value={formData.email}
                      onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Department / Query Category
                    </label>
                    <select
                      value={formData.department}
                      onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-xs font-medium outline-none focus:border-ticket-gold cursor-pointer"
                    >
                      <option value="Ticketing & Booking Support">Ticketing & Booking Support</option>
                      <option value="Venue & Arrival Inquiries">Venue & Arrival Inquiries</option>
                      <option value="Refund & Cancellation Request">Refund & Cancellation Request</option>
                      <option value="Organizer & Promoter Partnership">Organizer & Promoter Partnership</option>
                      <option value="Corporate / Group Bookings">Corporate / Group Bookings</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                      Booking Reference Number (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. TM-173000-001"
                      value={formData.bookingNumber}
                      onChange={(e) => setFormData({ ...formData, bookingNumber: e.target.value })}
                      className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-ticket-charcoal/80 mb-2">
                    Message / Request Details *
                  </label>
                  <textarea
                    rows={4}
                    required
                    placeholder="How may our concierge assist your experience today?"
                    value={formData.message}
                    onChange={(e) => setFormData({ ...formData, message: e.target.value })}
                    className="w-full px-4 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm outline-none focus:border-ticket-gold transition-colors resize-none"
                  />
                </div>

                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={loading}
                    className="px-8 py-3.5 bg-ticket-burgundy text-white font-semibold text-xs tracking-wider uppercase rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-md flex items-center gap-2 disabled:opacity-50"
                  >
                    <span>{loading ? 'Transmitting...' : 'Dispatch Inquiry'}</span>
                    <Send size={14} />
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* FAQ Link & Support Note */}
          <div className="lg:col-span-5 space-y-6">
            <div className="bg-ticket-cream border border-ticket-beige/80 rounded-3xl p-8 space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-ticket-gold/20 text-ticket-burgundy flex items-center justify-center">
                <HelpCircle size={24} />
              </div>
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Frequently Asked Questions
              </h3>
              <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                Looking for immediate guidance regarding digital ticket delivery, gate QR scanning, refund windows, or venue parking? Visit our detailed FAQ guide.
              </p>
              <Link
                to="/faqs"
                className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-ticket-burgundy hover:text-ticket-charcoal transition-colors pt-2"
              >
                <span>Browse Full FAQs</span>
                <ArrowRight size={14} />
              </Link>
            </div>

            <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-8 space-y-3">
              <h4 className="font-playfair text-lg font-bold text-ticket-charcoal">
                Direct Ticket Access
              </h4>
              <p className="text-xs text-ticket-charcoal/60 leading-relaxed font-light">
                Already booked your passes? You can access your verified digital tickets and download PDF receipts at any time under your account dashboard.
              </p>
              <div className="flex gap-4 pt-2">
                <Link
                  to="/my-tickets"
                  className="text-xs font-semibold text-ticket-burgundy hover:underline"
                >
                  My Tickets →
                </Link>
                <Link
                  to="/bookings"
                  className="text-xs font-semibold text-ticket-burgundy hover:underline"
                >
                  My Bookings →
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
