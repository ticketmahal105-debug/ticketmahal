import { ArrowLeft } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';

export default function TermsPage() {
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
              Legal & Compliance
            </span>
            <h1 className="font-playfair text-3xl sm:text-5xl font-extrabold text-ticket-charcoal tracking-tight">
              Terms & Conditions
            </h1>
            <p className="text-xs sm:text-sm text-ticket-charcoal/60 mt-2 font-light">
              Effective Date: November 2026 &bull; Primary Domain: ticketmahal.com &bull; United Arab Emirates
            </p>
          </div>

          {/* Legal Content */}
          <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-8 sm:p-12 shadow-sm space-y-8 text-xs sm:text-sm text-ticket-charcoal/80 leading-relaxed font-light">
            
            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                1. General Provisions & Acceptance
              </h2>
              <p>
                Welcome to Ticket Mahal (operating via <strong>ticketmahal.com</strong>). By accessing our website, mobile interface, or purchasing admission tickets, you agree to comply with and be bound by these Terms and Conditions and all applicable UAE regulations governing e-commerce, consumer protection, and event ticketing.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                2. Ticket Purchase, Pricing & Payment
              </h2>
              <p>
                All ticket orders placed on Ticket Mahal are processed in United Arab Emirates Dirhams (AED). Transactions are secured by Network International / N-Genius merchant infrastructure compliant with Central Bank of the UAE payment safety standards. Prices displayed include mandatory UAE Value Added Tax (VAT) and standard venue processing charges.
              </p>
              <p>
                Once an order is confirmed, digital E-Tickets containing secure cryptographic QR codes are issued and stored under your account. Each ticket admits one person unless explicitly stated on group passes.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                3. Admission, Identification & Media Ratings
              </h2>
              <p>
                Ticket holders must comply with all venue rules and age restriction guidelines determined by the UAE National Media Council (NMC). Presentation of a valid Emirates ID or passport is required at the venue gate when age-restricted performances (e.g. 15+, 18+) are scheduled. Venues reserve the right to refuse entry without refund to patrons who cannot produce valid age verification or violate venue safety guidelines.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                4. Cancellations, Rescheduling & Refunds
              </h2>
              <p>
                Tickets are non-refundable and non-exchangeable except where an event is cancelled, postponed, or rescheduled by the organizer or venue management. In cases of official event postponement or cancellation, Ticket Mahal will facilitate a 100% refund of the face value to the original payment method.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                5. Prohibited Resale & Anti-Scalping
              </h2>
              <p>
                Tickets purchased on Ticket Mahal are for personal entertainment use only. Reselling tickets for commercial gain or secondary price inflation is strictly prohibited under UAE consumer regulations. Unauthorized resold tickets are subject to immediate gate invalidation.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="font-playfair text-xl font-bold text-ticket-charcoal">
                6. Contact & Concierge
              </h2>
              <p>
                For legal inquiries, dispute resolution, or booking assistance, please contact:
              </p>
              <div className="bg-ticket-ivory/60 p-4 rounded-xl border border-ticket-beige/60">
                <p className="font-semibold text-ticket-charcoal">Ticket Mahal Concierge Services</p>
                <p>Email: <a href="mailto:support@ticketmahal.com" className="text-ticket-burgundy underline">support@ticketmahal.com</a></p>
                <p>Website: <a href="https://ticketmahal.com" className="text-ticket-burgundy underline">https://ticketmahal.com</a></p>
                <p>Dubai, United Arab Emirates</p>
              </div>
            </section>

          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
