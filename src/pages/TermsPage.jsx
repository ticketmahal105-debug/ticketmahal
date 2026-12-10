import { useEffect } from 'react';
import { ArrowLeft, AlertTriangle } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function TermsPage() {
  useEffect(() => {
    document.title = 'Terms & Conditions | Ticket Mahal UAE';
    window.scrollTo(0, 0);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://ticketmahal.com/terms');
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
                Legal & Governance
              </span>
            </div>
            <h1 className="font-playfair text-3xl sm:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
              Terms & Conditions
            </h1>
            <p className="text-xs sm:text-sm text-ticket-charcoal/60 mt-2 font-light">
              Effective Date: November 2026 &bull; Primary Domain: ticketmahal.com &bull; United Arab Emirates
            </p>
          </div>

          {/* Legal Review Disclaimer */}
          <div className="bg-[#FAF6EE] border border-ticket-gold/30 rounded-2xl p-6 mb-10 space-y-2">
            <div className="flex items-center gap-2 text-ticket-burgundy font-semibold text-sm">
              <AlertTriangle size={18} className="text-ticket-gold shrink-0" />
              <span>Legal Advisory & Operational Scope</span>
            </div>
            <p className="text-xs text-ticket-charcoal/80 leading-relaxed font-light">
              These Terms and Conditions govern the access to and use of <strong>ticketmahal.com</strong>. While our platform is engineered in compliance with UAE Federal Law on Consumer Protection and E-Commerce, operational payment processing is currently operating under sandbox/demo configuration pending final commercial onboarding with Network International.
            </p>
            <p className="text-[11px] text-ticket-charcoal/60 italic">
              [Notice for Platform Management: Clauses governing merchant liability limits and partner venue indemnities require final sign-off from licensed UAE legal counsel prior to full commercial rollout.]
            </p>
          </div>

          {/* Terms Content Body */}
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-8 sm:p-12 shadow-sm space-y-10 text-xs sm:text-sm text-ticket-charcoal/80 leading-relaxed font-light">

            {/* Section 1 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">1.</span>
                Acceptance of Terms & Platform Usage
              </h2>
              <p>
                By accessing, browsing, registering an account on, or purchasing tickets via <strong>ticketmahal.com</strong> (referred to as "Ticket Mahal", "we", "us", or "our"), you ("the Customer", "Patron", or "User") agree to be bound by these Terms and Conditions and our accompanying <Link to="/privacy" className="text-ticket-burgundy underline">Privacy Policy</Link> and <Link to="/refund-policy" className="text-ticket-burgundy underline">Refund & Cancellation Policy</Link>.
              </p>
              <p>
                If you do not agree to these terms, you must discontinue your use of our platform immediately. Ticket Mahal reserves the right to amend these terms at any time with revised dates posted on this page.
              </p>
            </section>

            {/* Section 2 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">2.</span>
                User Accounts & Authentication
              </h2>
              <p>
                Customers may browse events as guests, but completing ticket purchases and retrieving digital passes requires account verification via Supabase authentication (email/password or Google Single Sign-On).
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>You agree to provide true, accurate, current, and complete personal and contact information during checkout and registration.</li>
                <li>You are solely responsible for safeguarding your login credentials and for all activities conducted under your authenticated account.</li>
                <li>Ticket Mahal reserves the right to suspend or terminate accounts that provide misleading contact information or engage in suspicious booking attempts.</li>
              </ul>
            </section>

            {/* Section 3 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">3.</span>
                Ticket Pricing, Currencies & UAE VAT
              </h2>
              <p>
                All prices quoted on Ticket Mahal are processed in <strong>United Arab Emirates Dirhams (AED)</strong>. Applicable 5% UAE Value Added Tax (VAT) is clearly itemized prior to checkout (or explicitly labeled as included where configured for VAT-inclusive events) in accordance with UAE Federal Tax Authority (FTA) guidelines.
              </p>
              <p>
                Any applicable booking fees, venue facility charges, or payment handling fees are transparently itemized prior to final payment submission. Ticket Mahal does not add undisclosed surcharges at checkout.
              </p>
            </section>

            {/* Section 4 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">4.</span>
                Seat Reservations & Temporary Hold Timers
              </h2>
              <p>
                When selecting specific reserved seating (Standard, Premium, or VIP Royal Box), seats are temporarily reserved for a <strong>ten (10) minute reservation window</strong> via our server-side seat hold registry.
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>During this hold period, the selected seats are locked and unavailable to other patrons.</li>
                <li>If the customer does not complete checkout within the designated hold countdown, the hold automatically expires and seats are released back to public availability.</li>
                <li>Holding seats does not constitute a confirmed contract of sale until payment is successfully authorized.</li>
              </ul>
            </section>

            {/* Section 5 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">5.</span>
                Payment Processing & Gateway Architecture
              </h2>
              <p>
                Online payment processing is integrated with <strong>Network International N-Genius</strong>, compliant with Central Bank of the UAE payment safety regulations and Level 1 PCI-DSS standards.
              </p>
              <p className="text-[11px] text-ticket-charcoal/70 bg-ticket-ivory p-3 rounded-xl border border-ticket-beige">
                <strong>Current Gateway Status Disclosure:</strong> Live merchant card capture is currently undergoing final staging. During this period, demo transactions confirm reservations without charging live consumer credit cards. Patrons are never billed for test transactions.
              </p>
            </section>

            {/* Section 6 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">6.</span>
                Booking Confirmation & Digital Ticket Validity
              </h2>
              <p>
                Upon order completion, a digital booking confirmation is generated containing unique booking references, seat allocation data, and high-resolution cryptographic QR code passes.
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Confirmation emails are dispatched to the customer's provided email address via our transactional email system (Resend).</li>
                <li>E-Tickets are permanently stored under the patron’s <em>"My Tickets"</em> dashboard for offline access and mobile wallet presentation.</li>
                <li>Each ticket pass is valid for one (1) single entry of one (1) patron unless designated as a group pass.</li>
              </ul>
            </section>

            {/* Section 7 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">7.</span>
                QR Code Security & Venue Gate Verification
              </h2>
              <p>
                Ticket Mahal utilizes dynamic single-scan verification tokens. At venue turnstiles or gate usher scanners:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>The QR code is scanned against our live check-in registry.</li>
                <li>Once a ticket has been scanned and marked as <em>"checked in"</em>, subsequent scans will trigger an invalid/duplicate entry warning.</li>
                <li>Duplicating, photocopying, or sharing screenshots of a ticket to gain unauthorized entry is strictly prohibited and constitutes fraud under UAE law.</li>
              </ul>
            </section>

            {/* Section 8 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">8.</span>
                Event Admission, Media Ratings & Emirates ID
              </h2>
              <p>
                Admission to events, shows, and movies is subject to the venue operator's policies and ratings mandated by the UAE National Media Council (NMC) and UAE Media Council:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Age classification (e.g. G, PG, 13+, 15+, 18+) must be strictly respected.</li>
                <li>Venue ushers and security staff reserve the right to inspect official government identification (original Emirates ID or valid passport).</li>
                <li>Patrons refused admission by venue staff for age restriction violations, inappropriate attire, intoxication, or disruptive conduct are not eligible for refunds.</li>
              </ul>
            </section>

            {/* Section 9 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">9.</span>
                Cancellations, Postponements & Refunds
              </h2>
              <p>
                All ticket cancellation, postponement, and refund inquiries are governed by our official <Link to="/refund-policy" className="text-ticket-burgundy underline font-medium">Refund & Cancellation Policy</Link>.
              </p>
              <p>
                If an event is cancelled by the promoter or organizer, a 100% refund of the face value is provided. For patron-requested cancellations, eligibility depends on the specific organizer terms and cut-off notice windows.
              </p>
            </section>

            {/* Section 10 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">10.</span>
                Prohibited Resale & Anti-Scalping Policies
              </h2>
              <p>
                Tickets purchased via Ticket Mahal are strictly for personal, non-commercial use. Commercial ticket reselling, unauthorized secondary brokers, and price markup scalping violate UAE Consumer Protection Law (Federal Law No. 15 of 2020).
              </p>
              <p>
                Any ticket identified as resold for commercial profit or advertised on unauthorized secondary ticket exchange sites is subject to immediate cancellation without compensation.
              </p>
            </section>

            {/* Section 11 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">11.</span>
                Intellectual Property
              </h2>
              <p>
                The Ticket Mahal trademark, visual design language, proprietary booking software, typography, logos, and UI elements are the intellectual property of Ticket Mahal. Event posters, performer imagery, and movie trailers remain the copyrighted property of their respective film studios, artists, and event promoters.
              </p>
            </section>

            {/* Section 12 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">12.</span>
                Governing Law & Jurisdiction
              </h2>
              <p>
                These Terms and Conditions shall be governed by, construed, and enforced in accordance with the <strong>Federal Laws of the United Arab Emirates</strong> and the local laws of the <strong>Emirate of Dubai</strong>.
              </p>
              <p>
                Any dispute, claim, or controversy arising out of or in connection with these terms shall be subject to the exclusive jurisdiction of the competent Courts of the Emirate of Dubai.
              </p>
            </section>

            {/* Section 13 */}
            <section className="space-y-3 pt-4 border-t border-ticket-beige/60">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Contact & Legal Inquiries
              </h2>
              <p>
                For official correspondence, legal notices, or queries regarding these Terms:
              </p>
              <div className="bg-ticket-ivory/60 p-5 rounded-2xl border border-ticket-beige space-y-1">
                <p className="font-semibold text-ticket-charcoal">Ticket Mahal Legal & Compliance Department</p>
                <p>Email: <a href="mailto:support@ticketmahal.com" className="text-ticket-burgundy underline">support@ticketmahal.com</a></p>
                <p>Primary Domain: <a href="https://ticketmahal.com" className="text-ticket-burgundy underline">https://ticketmahal.com</a></p>
                <p className="text-[11px] text-ticket-charcoal/50">Downtown Dubai, United Arab Emirates</p>
              </div>
            </section>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
