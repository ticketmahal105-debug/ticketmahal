import { useState, useEffect } from 'react';
import { Mail, Phone, MapPin, Clock, Send, CheckCircle2, AlertCircle, HelpCircle, ArrowRight, MessageSquare, ExternalLink } from 'lucide-react';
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
  const [errorMsg, setErrorMsg] = useState('');
  const [deliveryStatus, setDeliveryStatus] = useState(null);

  useEffect(() => {
    document.title = 'Contact Concierge & Customer Support | Ticket Mahal UAE';
    window.scrollTo(0, 0);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://ticketmahal.com/contact');
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errorMsg) setErrorMsg('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    if (!formData.name.trim() || !formData.email.trim() || !formData.message.trim()) {
      setErrorMsg('Please complete all required fields (Name, Email, and Message).');
      return;
    }

    setLoading(true);

    try {
      const response = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData)
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok && data.success) {
        setDeliveryStatus(data.delivered ? 'delivered_email' : 'logged_system');
        setSubmitted(true);
      } else {
        setErrorMsg(data.error || 'Failed to dispatch message. Please use our direct email link below.');
      }
    } catch (err) {
      // In case offline or sandbox prevents network POST
      setErrorMsg('Network connection issue. Please contact us directly via support@ticketmahal.com or telephone.');
    } finally {
      setLoading(false);
    }
  };

  const mailtoUrl = `mailto:support@ticketmahal.com?subject=${encodeURIComponent(`[Ticket Mahal Support] ${formData.department}`)}&body=${encodeURIComponent(`Name: ${formData.name}\nPhone: ${formData.phone}\nBooking #: ${formData.bookingNumber}\n\nMessage:\n${formData.message}`)}`;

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
            <p className="text-sm sm:text-base text-ticket-charcoal/70 mt-3 max-w-3xl font-light leading-relaxed">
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
              <p className="text-xs text-ticket-charcoal/65 leading-relaxed font-light">
                Direct support for ticketing questions, refunds, or general queries.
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
                Concierge Hotline
              </h3>
              <p className="text-xs text-ticket-charcoal/65 leading-relaxed font-light">
                Telephone support for urgent booking or same-day admission queries.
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
              <p className="text-xs text-ticket-charcoal/65 leading-relaxed font-light">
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
              <p className="text-xs text-ticket-charcoal/65 leading-relaxed font-light">
                Monday to Sunday:
              </p>
              <span className="text-xs font-semibold text-ticket-charcoal block pt-1">
                9:00 AM – 11:00 PM GST
              </span>
            </div>

          </div>
        </div>

        {/* Main Grid: Contact Form & FAQ / Social links */}
        <div className="max-w-7xl mx-auto px-6 mb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 text-left">

            {/* Form Column */}
            <div className="lg:col-span-7 bg-ticket-white p-8 sm:p-12 rounded-3xl border border-ticket-beige/80 shadow-sm">
              <span className="text-xs uppercase tracking-widest font-bold text-ticket-burgundy block mb-2">
                Send a Message
              </span>
              <h2 className="font-playfair text-2xl sm:text-3xl font-bold text-ticket-charcoal mb-4">
                How May We Assist You?
              </h2>
              <p className="text-xs sm:text-sm text-ticket-charcoal/70 mb-8 font-light">
                Complete the inquiry form below and our guest concierge will attend to your request. For immediate assistance, feel free to use our direct phone hotline or email.
              </p>

              {submitted ? (
                <div className="bg-[#FAF6EE] border border-emerald-300 rounded-2xl p-8 text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 mx-auto flex items-center justify-center shadow-inner">
                    <CheckCircle2 size={32} />
                  </div>
                  <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                    Inquiry Received
                  </h3>
                  <p className="text-xs sm:text-sm text-ticket-charcoal/70 max-w-md mx-auto leading-relaxed">
                    Thank you, <strong>{formData.name}</strong>. Your message regarding <strong>{formData.department}</strong> has been logged with our customer support concierge. We typically respond within 2 to 4 business hours.
                  </p>
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setSubmitted(false);
                        setFormData({
                          name: '',
                          email: '',
                          phone: '',
                          department: 'Ticketing & Booking Support',
                          bookingNumber: '',
                          message: ''
                        });
                      }}
                      className="px-6 py-2.5 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-all"
                    >
                      Send Another Message
                    </button>
                  </div>
                </div>
              ) : (
                <form onSubmit={handleSubmit} className="space-y-6">

                  {errorMsg && (
                    <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-3 text-red-800 text-xs">
                      <AlertCircle size={16} className="shrink-0 mt-0.5" />
                      <div>
                        <p className="font-medium">{errorMsg}</p>
                        <a href={mailtoUrl} className="underline font-semibold block mt-1">
                          Click here to send an email directly &rarr;
                        </a>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-ticket-charcoal uppercase tracking-wider">
                        Full Name <span className="text-ticket-burgundy">*</span>
                      </label>
                      <input
                        type="text"
                        name="name"
                        value={formData.name}
                        onChange={handleChange}
                        required
                        placeholder="e.g. Fatima Al-Mansoor"
                        className="w-full px-4 py-3 bg-ticket-ivory/40 border border-ticket-beige rounded-xl text-xs sm:text-sm focus:outline-none focus:border-ticket-burgundy focus:ring-1 focus:ring-ticket-burgundy transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-ticket-charcoal uppercase tracking-wider">
                        Email Address <span className="text-ticket-burgundy">*</span>
                      </label>
                      <input
                        type="email"
                        name="email"
                        value={formData.email}
                        onChange={handleChange}
                        required
                        placeholder="fatima@example.ae"
                        className="w-full px-4 py-3 bg-ticket-ivory/40 border border-ticket-beige rounded-xl text-xs sm:text-sm focus:outline-none focus:border-ticket-burgundy focus:ring-1 focus:ring-ticket-burgundy transition-all"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-ticket-charcoal uppercase tracking-wider">
                        Contact Phone
                      </label>
                      <input
                        type="tel"
                        name="phone"
                        value={formData.phone}
                        onChange={handleChange}
                        placeholder="+971 50 123 4567"
                        className="w-full px-4 py-3 bg-ticket-ivory/40 border border-ticket-beige rounded-xl text-xs sm:text-sm focus:outline-none focus:border-ticket-burgundy focus:ring-1 focus:ring-ticket-burgundy transition-all"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-ticket-charcoal uppercase tracking-wider">
                        Booking Reference # (If Applicable)
                      </label>
                      <input
                        type="text"
                        name="bookingNumber"
                        value={formData.bookingNumber}
                        onChange={handleChange}
                        placeholder="e.g. TM-948210"
                        className="w-full px-4 py-3 bg-ticket-ivory/40 border border-ticket-beige rounded-xl text-xs sm:text-sm focus:outline-none focus:border-ticket-burgundy focus:ring-1 focus:ring-ticket-burgundy transition-all font-mono"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-ticket-charcoal uppercase tracking-wider">
                      Department / Query Type <span className="text-ticket-burgundy">*</span>
                    </label>
                    <select
                      name="department"
                      value={formData.department}
                      onChange={handleChange}
                      className="w-full px-4 py-3 bg-ticket-ivory/40 border border-ticket-beige rounded-xl text-xs sm:text-sm focus:outline-none focus:border-ticket-burgundy focus:ring-1 focus:ring-ticket-burgundy transition-all"
                    >
                      <option value="Ticketing & Booking Support">Ticketing & Booking Support</option>
                      <option value="Refund & Cancellation Request">Refund & Cancellation Request</option>
                      <option value="Event Organizer & Venue Inquiries">Event Organizer & Venue Inquiries</option>
                      <option value="VIP & Corporate Reservations">VIP & Corporate Reservations</option>
                      <option value="Press & Media Relations">Press & Media Relations</option>
                      <option value="General Inquiries">General Inquiries</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-ticket-charcoal uppercase tracking-wider">
                      Message <span className="text-ticket-burgundy">*</span>
                    </label>
                    <textarea
                      name="message"
                      rows={5}
                      value={formData.message}
                      onChange={handleChange}
                      required
                      placeholder="Please share the details of your inquiry..."
                      className="w-full px-4 py-3 bg-ticket-ivory/40 border border-ticket-beige rounded-xl text-xs sm:text-sm focus:outline-none focus:border-ticket-burgundy focus:ring-1 focus:ring-ticket-burgundy transition-all resize-none"
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full sm:w-auto px-8 py-3.5 bg-ticket-burgundy text-white font-semibold text-xs tracking-wider uppercase rounded-xl hover:bg-ticket-burgundy/90 disabled:opacity-50 transition-all flex items-center justify-center gap-2 shadow-md"
                    >
                      {loading ? (
                        <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                      ) : (
                        <>
                          <span>Submit Message</span>
                          <Send size={14} />
                        </>
                      )}
                    </button>

                    <a
                      href={mailtoUrl}
                      className="text-xs text-ticket-charcoal/60 hover:text-ticket-burgundy underline flex items-center gap-1"
                    >
                      <span>Or send email directly</span>
                      <ExternalLink size={12} />
                    </a>
                  </div>

                </form>
              )}
            </div>

            {/* Sidebar Column: Help & FAQs, Official Social Channels */}
            <div className="lg:col-span-5 space-y-6">

              {/* FAQ Quick Link */}
              <div className="bg-ticket-white p-6 sm:p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
                <div className="w-10 h-10 rounded-xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center">
                  <HelpCircle size={20} />
                </div>
                <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                  Frequently Asked Questions
                </h3>
                <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                  Find fast answers regarding booking confirmation, mobile QR codes, admission policies, and payment methods in our comprehensive knowledge center.
                </p>
                <div className="space-y-2 pt-2">
                  <Link
                    to="/faqs"
                    className="flex items-center justify-between p-3 bg-ticket-ivory/50 rounded-xl border border-ticket-beige/70 hover:border-ticket-burgundy transition-all text-xs font-medium text-ticket-charcoal group"
                  >
                    <span>How do I present my digital QR code?</span>
                    <ArrowRight size={14} className="text-ticket-burgundy group-hover:translate-x-1 transition-transform" />
                  </Link>
                  <Link
                    to="/refund-policy"
                    className="flex items-center justify-between p-3 bg-ticket-ivory/50 rounded-xl border border-ticket-beige/70 hover:border-ticket-burgundy transition-all text-xs font-medium text-ticket-charcoal group"
                  >
                    <span>What is the cancellation & refund policy?</span>
                    <ArrowRight size={14} className="text-ticket-burgundy group-hover:translate-x-1 transition-transform" />
                  </Link>
                  <Link
                    to="/faqs"
                    className="flex items-center justify-between p-3 bg-ticket-ivory/50 rounded-xl border border-ticket-beige/70 hover:border-ticket-burgundy transition-all text-xs font-medium text-ticket-charcoal group"
                  >
                    <span>View all FAQs</span>
                    <ArrowRight size={14} className="text-ticket-burgundy group-hover:translate-x-1 transition-transform" />
                  </Link>
                </div>
              </div>

              {/* Official Social Media */}
              <div className="bg-ticket-white p-6 sm:p-8 rounded-3xl border border-ticket-beige/80 shadow-sm space-y-4">
                <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                  Official Channels
                </h3>
                <p className="text-xs text-ticket-charcoal/70 leading-relaxed font-light">
                  Follow Ticket Mahal for real-time announcements, premiere updates, and exclusive presale codes:
                </p>
                <div className="grid grid-cols-3 gap-3 pt-1">
                  <a
                    href="https://instagram.com/ticketmahal"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center p-3 rounded-xl bg-ticket-ivory/50 border border-ticket-beige hover:border-ticket-burgundy text-ticket-charcoal hover:text-ticket-burgundy transition-all text-xs font-medium"
                  >
                    <span className="font-bold">Instagram</span>
                    <span className="text-[10px] text-ticket-charcoal/50">@ticketmahal</span>
                  </a>
                  <a
                    href="https://facebook.com/ticketmahal"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center p-3 rounded-xl bg-ticket-ivory/50 border border-ticket-beige hover:border-ticket-burgundy text-ticket-charcoal hover:text-ticket-burgundy transition-all text-xs font-medium"
                  >
                    <span className="font-bold">Facebook</span>
                    <span className="text-[10px] text-ticket-charcoal/50">ticketmahal</span>
                  </a>
                  <a
                    href="https://x.com/ticketmahal"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex flex-col items-center justify-center p-3 rounded-xl bg-ticket-ivory/50 border border-ticket-beige hover:border-ticket-burgundy text-ticket-charcoal hover:text-ticket-burgundy transition-all text-xs font-medium"
                  >
                    <span className="font-bold">X (Twitter)</span>
                    <span className="text-[10px] text-ticket-charcoal/50">@ticketmahal</span>
                  </a>
                </div>
              </div>

            </div>

          </div>
        </div>

      </main>

      <Footer />
    </div>
  );
}
