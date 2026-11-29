import { useEffect } from 'react';
import { ArrowLeft, ShieldAlert, RefreshCw, Clock, AlertTriangle, CheckCircle, Mail, Phone, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function RefundPolicyPage() {
  useEffect(() => {
    document.title = 'Refund & Cancellation Policy | Ticket Mahal UAE';
    window.scrollTo(0, 0);

    // Dynamic canonical link
    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://ticketmahal.com/refund-policy');
  }, []);

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-32 pb-24">
        <div className="max-w-4xl mx-auto px-6 text-left">

          {/* Header */}
          <div className="pb-8 border-b border-ticket-beige/60 mb-10">
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-ticket-burgundy hover:underline mb-4"
            >
              <ArrowLeft size={14} /> Back to Home
            </Link>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2 h-2 rounded-full bg-ticket-burgundy" />
              <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy">
                Customer Protection & Ticketing Policies
              </span>
            </div>
            <h1 className="font-playfair text-3xl sm:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
              Refund & Cancellation Policy
            </h1>
            <p className="text-xs sm:text-sm text-ticket-charcoal/60 mt-2 font-light">
              Effective Date: November 2026 &bull; Primary Domain: ticketmahal.com &bull; United Arab Emirates
            </p>
          </div>

          {/* Notice Box: Legal & Operational Status */}
          <div className="bg-[#FAF6EE] border border-ticket-gold/30 rounded-2xl p-6 mb-10 space-y-2">
            <div className="flex items-center gap-2 text-ticket-burgundy font-semibold text-sm">
              <AlertTriangle size={18} className="text-ticket-gold shrink-0" />
              <span>Important Merchant Notice & Operational Disclosure</span>
            </div>
            <p className="text-xs text-ticket-charcoal/80 leading-relaxed font-light">
              Ticket Mahal operates under the commercial and consumer protection laws of the United Arab Emirates. Please note that while our Network International N-Genius payment gateway integration is completing merchant onboarding, current demo transactions do not capture funds. For live events, ticket purchases are subject to organizer-specific cancellation parameters as outlined below.
            </p>
            <p className="text-[11px] text-ticket-charcoal/60 italic">
              [Note for Platform Owner: Specific refund timelines and merchant penalty clauses contained herein are subject to final legal counsel sign-off prior to commercial activation.]
            </p>
          </div>

          {/* Policy Document Body */}
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-8 sm:p-12 shadow-sm space-y-10 text-xs sm:text-sm text-ticket-charcoal/80 leading-relaxed font-light">

            {/* Section 1 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">01.</span>
                Core Ticketing & Refund Principles
              </h2>
              <p>
                At Ticket Mahal (<strong>ticketmahal.com</strong>), we strive to deliver an exceptional ticketing experience across the UAE. Because tickets grant access to limited-capacity live events, cinema screenings, theatrical performances, and attractions, all ticket sales are considered final and non-refundable once confirmed, except under the explicit circumstances described in this Policy.
              </p>
              <p>
                By completing an order on Ticket Mahal, patrons acknowledge and accept that their ticket reservation secures a specific time, date, venue seat, or entry pass that cannot be repurposed once booked.
              </p>
            </section>

            {/* Section 2 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">02.</span>
                Event Cancellation by the Organizer or Venue
              </h2>
              <p>
                If an event, concert, theatrical show, or film screening is officially cancelled by the artist, organizer, venue, or UAE regulatory authorities:
              </p>
              <div className="space-y-2 pl-4 border-l-2 border-ticket-burgundy/30">
                <div className="flex items-start gap-2">
                  <CheckCircle size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>100% Face Value Refund:</strong> Patrons are entitled to a full 100% refund of the ticket face value.</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>Automatic Processing:</strong> Where automated payment rails are active, refunds are issued directly to the original card used at purchase. In demo/manual periods, our concierge coordinates directly with affected ticket holders.</span>
                </div>
                <div className="flex items-start gap-2">
                  <CheckCircle size={15} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span><strong>Notification Dispatch:</strong> Immediate email notifications will be sent to the customer email associated with the booking via our transactional notification service.</span>
                </div>
              </div>
            </section>

            {/* Section 3 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">03.</span>
                Postponement and Rescheduled Events
              </h2>
              <p>
                If an event is postponed or rescheduled to a new date, time, or venue:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Your existing digital E-Tickets and cryptographic QR codes will automatically remain valid for the newly announced date and time without requiring reissue.</li>
                <li>If a customer is unable to attend the rescheduled performance, a refund request may be submitted within the official refund window (typically fourteen (14) calendar days following announcement of the new date).</li>
                <li>Requests received after the designated window will not be eligible for a refund, and tickets will remain valid for the rescheduled performance.</li>
              </ul>
            </section>

            {/* Section 4 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">04.</span>
                Customer-Initiated Cancellation Requests
              </h2>
              <p>
                Because ticket allocations are real-time and seats are held exclusively for the purchaser:
              </p>
              <div className="space-y-2">
                <p>
                  <strong>Cinema Screenings & Recurring Shows:</strong> In select partner cinemas, cancellations requested at least twenty-four (24) hours before the scheduled showtime may be eligible for booking credit or venue vouchers, subject to partner terms and platform service fee deductions.
                </p>
                <p>
                  <strong>Live Concerts, Festivals & VIP Galas:</strong> Due to organizer contracts, tickets for live concerts, one-off festivals, and VIP gala events are strictly non-refundable once purchased.
                </p>
                <p>
                  <strong>Failure to Attend:</strong> No refunds, credits, or exchanges will be provided for late arrivals, failure to attend, missed showtimes, or refusal of venue entry due to age rating non-compliance or failure to show valid Emirates ID.
                </p>
              </div>
            </section>

            {/* Section 5 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">05.</span>
                Duplicate Charges & Technical Billing Errors
              </h2>
              <p>
                In the rare event of a technical error resulting in duplicate charges or an order being billed without issuing confirmed E-Tickets:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Our automated booking reconciliation service audits unfulfilled transactions periodically.</li>
                <li>Customers should contact <a href="mailto:support@ticketmahal.com" className="text-ticket-burgundy underline font-medium">support@ticketmahal.com</a> immediately with their transaction reference number and bank alert screenshot.</li>
                <li>Verified duplicate charges will be refunded in full without any administrative deduction.</li>
              </ul>
            </section>

            {/* Section 6 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">06.</span>
                Refund Processing Timelines & Methods
              </h2>
              <p>
                Approved refunds are processed subject to banking clearing cycles:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
                <div className="bg-ticket-ivory/50 p-4 rounded-2xl border border-ticket-beige/70">
                  <span className="text-xs uppercase font-bold text-ticket-burgundy block mb-1">Method</span>
                  <p className="font-medium text-ticket-charcoal">Original Card</p>
                  <p className="text-[11px] text-ticket-charcoal/60 mt-1">Returned directly to the card used at checkout.</p>
                </div>
                <div className="bg-ticket-ivory/50 p-4 rounded-2xl border border-ticket-beige/70">
                  <span className="text-xs uppercase font-bold text-ticket-burgundy block mb-1">Standard Window</span>
                  <p className="font-medium text-ticket-charcoal">7 – 14 Business Days</p>
                  <p className="text-[11px] text-ticket-charcoal/60 mt-1">Subject to UAE and international card issuing bank clearing.</p>
                </div>
                <div className="bg-ticket-ivory/50 p-4 rounded-2xl border border-ticket-beige/70">
                  <span className="text-xs uppercase font-bold text-ticket-burgundy block mb-1">Store Credit Option</span>
                  <p className="font-medium text-ticket-charcoal">Instant Credit</p>
                  <p className="text-[11px] text-ticket-charcoal/60 mt-1">Available immediately for applicable re-bookings upon request.</p>
                </div>
              </div>
            </section>

            {/* Section 7 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">07.</span>
                How to Request a Refund or Review
              </h2>
              <p>
                To request an eligible refund or raise a billing inquiry, follow these simple steps:
              </p>
              <ol className="list-decimal pl-5 space-y-2">
                <li>Send an email to <a href="mailto:support@ticketmahal.com" className="text-ticket-burgundy underline font-medium">support@ticketmahal.com</a> with the subject line: <code>[Refund Request] - Booking Reference #</code>.</li>
                <li>Include your full name, email registered on Ticket Mahal, phone number, and event name.</li>
                <li>State the specific reason for your request (e.g., event cancelled, duplicate charge, rescheduling conflict).</li>
                <li>Attach any relevant supporting documentation (e.g. medical emergency note, duplicate charge statement).</li>
              </ol>
              <p className="text-[11px] text-ticket-charcoal/60 italic pt-1">
                Our patron support concierge will evaluate your request against the organizer agreement and issue an official response within two (2) business days.
              </p>
            </section>

            {/* Section 8 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal flex items-center gap-2.5">
                <span className="text-ticket-burgundy font-mono text-base font-bold">08.</span>
                Anti-Scalping, Fraud & Ticket Transfer Rules
              </h2>
              <p>
                Tickets purchased through Ticket Mahal are encrypted with dynamic single-scan QR credentials. Unauthorized resale, street scalping, or commercial markups violate UAE consumer protection mandates. Any ticket identified as resold on secondary grey-market channels without authorization will be cancelled without refund or compensation, and entry will be refused at the turnstiles.
              </p>
            </section>

            {/* Section 9: Concierge Contact */}
            <section className="space-y-3 pt-4 border-t border-ticket-beige/60">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Customer Support & Concierge Assistance
              </h2>
              <p>
                For urgent inquiries regarding same-day performances or assistance with your digital tickets, our concierge is at your service:
              </p>
              <div className="bg-ticket-ivory/60 p-5 rounded-2xl border border-ticket-beige flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="font-semibold text-ticket-charcoal">Ticket Mahal Concierge Services</p>
                  <p className="text-xs text-ticket-charcoal/70 flex items-center gap-1.5">
                    <Mail size={13} className="text-ticket-burgundy" />
                    <span>Email:</span>
                    <a href="mailto:support@ticketmahal.com" className="text-ticket-burgundy underline font-medium">support@ticketmahal.com</a>
                  </p>
                  <p className="text-xs text-ticket-charcoal/70 flex items-center gap-1.5">
                    <Phone size={13} className="text-ticket-burgundy" />
                    <span>Hotline:</span>
                    <a href="tel:+971480062425" className="text-ticket-burgundy underline font-medium">+971 4 800 MAHAL (62425)</a>
                  </p>
                  <p className="text-[11px] text-ticket-charcoal/50">Downtown Dubai, United Arab Emirates &bull; 9:00 AM – 11:00 PM GST</p>
                </div>
                <div>
                  <Link
                    to="/contact"
                    className="inline-flex items-center gap-1.5 px-5 py-2.5 bg-ticket-burgundy text-white font-medium text-xs rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-sm"
                  >
                    <span>Contact Support</span>
                    <ArrowLeft size={12} className="rotate-180" />
                  </Link>
                </div>
              </div>
            </section>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
