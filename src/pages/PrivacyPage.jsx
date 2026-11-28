import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function PrivacyPage() {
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
            <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy block mb-1">
              Privacy & Data Protection
            </span>
            <h1 className="font-playfair text-3xl sm:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
              Privacy Policy
            </h1>
            <p className="text-xs sm:text-sm text-ticket-charcoal/60 mt-2 font-light">
              Last Updated: November 2026 &bull; Primary Domain: ticketmahal.com &bull; UAE Federal Decree-Law No. 45/2021
            </p>
          </div>

          {/* Privacy Content */}
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-8 sm:p-12 shadow-sm space-y-8 text-xs sm:text-sm text-ticket-charcoal/80 leading-relaxed font-light">
            
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                1. Commitment to Privacy
              </h2>
              <p>
                Ticket Mahal (<strong>ticketmahal.com</strong>) respects your fundamental privacy rights. This Privacy Policy details how we collect, store, safeguard, and process personal data in accordance with the United Arab Emirates Data Protection Law (Federal Decree-Law No. 45 of 2021).
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                2. Data We Collect
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong>Identity Information:</strong> Name, email address, phone number provided during account registration and ticket checkout.</li>
                <li><strong>Transaction Records:</strong> Booking references, purchased ticket categories, seating assignments, and timestamp records.</li>
                <li><strong>Technical Identifiers:</strong> IP address, device type, browser characteristics, and anonymous session telemetry.</li>
              </ul>
              <p className="text-[11px] text-ticket-charcoal/60 italic">
                Note: Ticket Mahal does not store full credit card numbers or CVV codes on our servers. All sensitive financial tokens are processed directly by Network International / N-Genius under Level 1 PCI-DSS compliance.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                3. Purpose of Processing
              </h2>
              <p>
                We process your personal information exclusively to:
              </p>
              <ul className="list-disc pl-5 space-y-1">
                <li>Fulfill your digital ticket bookings and dispatch E-Ticket confirmations.</li>
                <li>Provide cryptographic verification tokens at venue turnstiles and entrance gates.</li>
                <li>Send important showtime updates, rescheduling notifications, and venue access instructions.</li>
                <li>Prevent fraudulent transactions and unauthorized ticket scalping.</li>
              </ul>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                4. Data Sharing & Venue Security
              </h2>
              <p>
                To permit gate entry, minimal attendee verification details (such as ticket holder name and ticket token) are shared strictly with authorized venue operators (e.g., Vox Cinemas, Roxy Cinemas, Dubai Opera). We never sell or license your personal information to third-party marketing companies.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                5. Data Retention & Patron Rights
              </h2>
              <p>
                You possess the right under UAE law to request access to, correction of, or deletion of your personal account records. To exercise these rights, please contact our Data Protection Officer at <a href="mailto:privacy@ticketmahal.com" className="text-ticket-burgundy underline">privacy@ticketmahal.com</a> or <a href="mailto:support@ticketmahal.com" className="text-ticket-burgundy underline">support@ticketmahal.com</a>.
              </p>
            </section>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
