import { useEffect } from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function PrivacyPage() {
  useEffect(() => {
    document.title = 'Privacy Policy | Ticket Mahal UAE';
    window.scrollTo(0, 0);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://ticketmahal.com/privacy');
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
                Data Protection & Privacy
              </span>
            </div>
            <h1 className="font-playfair text-3xl sm:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
              Privacy Policy
            </h1>
            <p className="text-xs sm:text-sm text-ticket-charcoal/60 mt-2 font-light">
              Effective Date: November 2026 &bull; Primary Domain: ticketmahal.com &bull; UAE Federal Decree-Law No. 45/2021
            </p>
          </div>

          {/* Regulatory Scope Notice */}
          <div className="bg-[#FAF6EE] border border-ticket-gold/30 rounded-2xl p-6 mb-10 space-y-2">
            <div className="flex items-center gap-2 text-ticket-burgundy font-semibold text-sm">
              <Shield size={18} className="text-ticket-gold shrink-0" />
              <span>UAE Personal Data Protection Framework</span>
            </div>
            <p className="text-xs text-ticket-charcoal/80 leading-relaxed font-light">
              Ticket Mahal processes personal data in accordance with the <strong>United Arab Emirates Personal Data Protection Law (Federal Decree-Law No. 45 of 2021)</strong>. We respect your confidentiality and ensure that personal information collected during ticketing is handled responsibly, securely, and transparently.
            </p>
            <p className="text-[11px] text-ticket-charcoal/60 italic">
              [Operational Notice: These privacy practices reflect our current technology stack. Formal verification by a certified Data Protection Officer remains subject to final review prior to international commercial expansion.]
            </p>
          </div>

          {/* Privacy Content Body */}
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-8 sm:p-12 shadow-sm space-y-10 text-xs sm:text-sm text-ticket-charcoal/80 leading-relaxed font-light">

            {/* Section 1 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">1.</span>
                Introduction & Scope
              </h2>
              <p>
                This Privacy Policy explains how Ticket Mahal (<strong>ticketmahal.com</strong>) collects, processes, stores, and safeguards personal data when you use our website, mobile interfaces, and digital ticketing services across the UAE.
              </p>
              <p>
                By interacting with our platform, creating an account, or purchasing event tickets, you acknowledge the collection and use of information in accordance with this policy.
              </p>
            </section>

            {/* Section 2 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">2.</span>
                Information We Collect
              </h2>
              <p>
                We collect personal information necessary to deliver and confirm your event tickets:
              </p>
              <div className="space-y-3 pl-2">
                <div className="p-4 bg-ticket-ivory/50 rounded-2xl border border-ticket-beige/70 space-y-1">
                  <h4 className="font-semibold text-ticket-charcoal text-xs uppercase tracking-wider">A. Identity & Contact Information</h4>
                  <p>Full legal name, email address, mobile phone number, and account username provided during registration or checkout.</p>
                </div>
                <div className="p-4 bg-ticket-ivory/50 rounded-2xl border border-ticket-beige/70 space-y-1">
                  <h4 className="font-semibold text-ticket-charcoal text-xs uppercase tracking-wider">B. Booking & Ticketing Records</h4>
                  <p>Order references, purchased events, showtimes, seating coordinates (Standard, Premium, VIP), ticket token identifiers, and check-in statuses.</p>
                </div>
                <div className="p-4 bg-ticket-ivory/50 rounded-2xl border border-ticket-beige/70 space-y-1">
                  <h4 className="font-semibold text-ticket-charcoal text-xs uppercase tracking-wider">C. Technical & Session Data</h4>
                  <p>Internet Protocol (IP) address, browser type and version, device hardware profile, operating system, and anonymized interaction metrics.</p>
                </div>
              </div>
            </section>

            {/* Section 3 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">3.</span>
                Account Registration & Authentication Integrations
              </h2>
              <p>
                Ticket Mahal utilizes secure authentication providers:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>Supabase Authentication:</strong> Handles encrypted credential storage, session token hashing, and password recovery workflows.</li>
                <li><strong>Google Single Sign-On (OAuth):</strong> When logging in via Google, we receive your verified email address, full name, and avatar URL as authorized in your Google account consent screen. We do not receive access to your private Google account credentials or contacts.</li>
              </ul>
            </section>

            {/* Section 4 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">4.</span>
                Payment Processing & Cardholder Confidentiality
              </h2>
              <p>
                Ticket Mahal strictly protects payment security:
              </p>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>We do <strong>not</strong> store full credit or debit card numbers, expiration dates, or CVV security codes on Ticket Mahal servers.</li>
                <li>All electronic card transactions are engineered to route through <strong>Network International N-Genius</strong>, a Central Bank of the UAE-compliant payment platform adhering to Level 1 PCI-DSS standards.</li>
                <li><em>Gateway Status Note:</em> The live N-Genius payment rails are currently in integration onboarding. In the current test configuration, no live card numbers are charged, ensuring complete financial safety for test users.</li>
              </ul>
            </section>

            {/* Section 5 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">5.</span>
                Third-Party Service Providers
              </h2>
              <p>
                To provide dependable digital ticketing across the UAE, we partner with specialized cloud infrastructure providers:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                <div className="p-4 bg-ticket-ivory/50 rounded-xl border border-ticket-beige/70">
                  <span className="font-bold text-ticket-burgundy block text-xs">Supabase Inc.</span>
                  <p className="text-[11px] text-ticket-charcoal/70 mt-1">Cloud database, automated backup storage, and customer identity infrastructure.</p>
                </div>
                <div className="p-4 bg-ticket-ivory/50 rounded-xl border border-ticket-beige/70">
                  <span className="font-bold text-ticket-burgundy block text-xs">Resend Technologies</span>
                  <p className="text-[11px] text-ticket-charcoal/70 mt-1">Transactional email delivery for booking confirmations, E-Tickets, and password resets.</p>
                </div>
                <div className="p-4 bg-ticket-ivory/50 rounded-xl border border-ticket-beige/70">
                  <span className="font-bold text-ticket-burgundy block text-xs">Vercel Inc.</span>
                  <p className="text-[11px] text-ticket-charcoal/70 mt-1">Global edge hosting network, TLS encryption, and serverless compute infrastructure.</p>
                </div>
                <div className="p-4 bg-ticket-ivory/50 rounded-xl border border-ticket-beige/70">
                  <span className="font-bold text-ticket-burgundy block text-xs">Authorized Venue Turnstiles</span>
                  <p className="text-[11px] text-ticket-charcoal/70 mt-1">Minimal attendee verification tokens shared strictly with partner venues for gate check-in.</p>
                </div>
              </div>
              <p className="text-[11px] text-ticket-charcoal/60 italic pt-1">
                Ticket Mahal never sells, rents, or licenses your personal data to third-party advertising or telemarketing firms.
              </p>
            </section>

            {/* Section 6 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">6.</span>
                Cookies & Session Management
              </h2>
              <p>
                We use strictly necessary cookies and local storage tokens to:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Maintain your authenticated session across browser reloads.</li>
                <li>Store active seat reservation hold timers during checkout.</li>
                <li>Remember user display preferences and wishlist bookmarks.</li>
              </ul>
              <p>
                You may disable non-essential cookies via your browser settings, though certain ticketing functions (such as maintaining seat holds) require session tokens to function.
              </p>
            </section>

            {/* Section 7 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">7.</span>
                Data Retention & Security Architecture
              </h2>
              <p>
                We employ industry-standard administrative, physical, and technical controls to protect your personal information:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>All data in transit is encrypted using Transport Layer Security (TLS 1.3 / HTTPS).</li>
                <li>Database tables enforce Row Level Security (RLS) policies, ensuring users only access their own bookings and tickets.</li>
                <li>Transaction records are retained in compliance with UAE accounting and tax regulations (typically five (5) years following the transaction date).</li>
              </ul>
            </section>

            {/* Section 8 */}
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal flex items-center gap-2">
                <span className="text-ticket-burgundy font-mono text-base font-bold">8.</span>
                Your Rights Under UAE Data Protection Law
              </h2>
              <p>
                Under UAE Federal Decree-Law No. 45/2021, patrons maintain fundamental data rights:
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div className="p-3 bg-ticket-ivory/40 rounded-xl border border-ticket-beige/60">
                  <span className="font-semibold text-xs text-ticket-burgundy">Right of Access</span>
                  <p className="text-[11px] text-ticket-charcoal/70">Request a copy of the personal data we hold about you.</p>
                </div>
                <div className="p-3 bg-ticket-ivory/40 rounded-xl border border-ticket-beige/60">
                  <span className="font-semibold text-xs text-ticket-burgundy">Right to Rectification</span>
                  <p className="text-[11px] text-ticket-charcoal/70">Request correction of inaccurate or incomplete personal records.</p>
                </div>
                <div className="p-3 bg-ticket-ivory/40 rounded-xl border border-ticket-beige/60">
                  <span className="font-semibold text-xs text-ticket-burgundy">Right to Erasure</span>
                  <p className="text-[11px] text-ticket-charcoal/70">Request deletion of your account, subject to statutory tax retention duties.</p>
                </div>
                <div className="p-3 bg-ticket-ivory/40 rounded-xl border border-ticket-beige/60">
                  <span className="font-semibold text-xs text-ticket-burgundy">Right to Restriction</span>
                  <p className="text-[11px] text-ticket-charcoal/70">Request restriction of data processing under contested circumstances.</p>
                </div>
              </div>
            </section>

            {/* Section 9 */}
            <section className="space-y-3 pt-4 border-t border-ticket-beige/60">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Data Protection Officer & Privacy Inquiries
              </h2>
              <p>
                To exercise any of your data protection rights or submit an inquiry regarding our privacy practices:
              </p>
              <div className="bg-ticket-ivory/60 p-5 rounded-2xl border border-ticket-beige space-y-1">
                <p className="font-semibold text-ticket-charcoal">Ticket Mahal Data Protection Officer</p>
                <p>Email: <a href="mailto:privacy@ticketmahal.com" className="text-ticket-burgundy underline">privacy@ticketmahal.com</a> or <a href="mailto:support@ticketmahal.com" className="text-ticket-burgundy underline">support@ticketmahal.com</a></p>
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
