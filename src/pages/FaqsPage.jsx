import { useState, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ChevronDown, Search, HelpCircle, MessageSquare, ArrowRight, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { usePageSeo } from '../utils/seoUtils';

const FAQ_ITEMS = [
  {
    id: 1,
    category: 'Bookings & Payments',
    question: 'How do I reserve seats and purchase tickets on Ticket Mahal?',
    answer: 'Select your desired event or premiere from the catalog, choose your showtime and preferred seating tier (Standard, Premium, or VIP Royal Box), and proceed to our secure checkout. You will enter your contact details and complete payment seamlessly via our UAE Central Bank-approved N-Genius gateway.'
  },
  {
    id: 2,
    category: 'Bookings & Payments',
    question: 'What payment methods and currencies are accepted?',
    answer: 'Ticket Mahal processes transactions in United Arab Emirates Dirhams (AED). We accept all major credit and debit cards (Visa, MasterCard, American Express) as well as Apple Pay for instant one-touch checkout with zero foreign exchange surcharges.'
  },
  {
    id: 3,
    category: 'Bookings & Payments',
    question: 'Are there any hidden fees or unexpected booking surcharges?',
    answer: 'No. Ticket Mahal adheres to full transparency. All ticket prices clearly state standard UAE VAT and mandatory venue service charges upfront before you confirm payment.'
  },
  {
    id: 4,
    category: 'Digital Tickets & QR',
    question: 'How and when do I receive my digital E-Tickets?',
    answer: 'Immediately upon successful payment, your digital ticket is generated on-screen with its unique cryptographic QR code. A copy is instantly dispatched to your email address, and your passes are permanently saved under your "My Tickets" account dashboard.'
  },
  {
    id: 5,
    category: 'Digital Tickets & QR',
    question: 'Do I need to print my ticket or can I present my mobile phone at the gate?',
    answer: 'No printing is necessary. Ticket Mahal is 100% digital and eco-conscious. Simply present the QR code directly on your mobile screen at the venue turnstiles or gate usher scanners for rapid verification.'
  },
  {
    id: 6,
    category: 'Digital Tickets & QR',
    question: 'Can I transfer or share a ticket with friends or colleagues?',
    answer: 'Yes. Each ticket has a secure web access link and an official downloadable PDF pass that you can share with your guests. Once scanned and verified at the venue gate, the token is redeemed.'
  },
  {
    id: 7,
    category: 'Cancellations & Refunds',
    question: 'What is the refund and cancellation policy?',
    answer: 'Refund policies depend on the event promoter and venue terms. For standard cinematic releases and recurring shows, cancellations requested at least 24 hours prior to showtime are eligible for full or partial credit. If an event is postponed or cancelled by the organizer, patrons receive a full 100% automatic refund.'
  },
  {
    id: 8,
    category: 'Cancellations & Refunds',
    question: 'How long does a refund take to reflect in my bank account?',
    answer: 'Approved refunds are credited directly back to the original card used during checkout via Network International / N-Genius rails. This typically takes 3 to 7 business days depending on your issuing bank.'
  },
  {
    id: 9,
    category: 'Accounts & Security',
    question: 'Do I need an account to purchase tickets on Ticket Mahal?',
    answer: 'You can browse and initiate bookings as a guest; however, creating a free Ticket Mahal account allows you to securely track bookings, store favorites in your Wishlist, download PDF invoices, and re-access tickets at any time.'
  },
  {
    id: 10,
    category: 'Accounts & Security',
    question: 'How do I reset my account password?',
    answer: 'Click "Login" in the navigation bar, select "Forgot Password?", and enter your registered email address. You will receive an encrypted reset link via email that directs you to our secure password reset portal.'
  },
  {
    id: 11,
    category: 'Venues & Admission',
    question: 'What are the venue age restrictions and media ratings?',
    answer: 'All screenings and performances strictly follow United Arab Emirates National Media Council ratings (e.g., G, PG, PG-13, 15+, 18+). Please verify the rating on the event page before booking, as venue ushers are legally required to verify age identification at the gate.'
  },
  {
    id: 12,
    category: 'Venues & Admission',
    question: 'Where can I find venue parking and arrival instructions?',
    answer: 'Visit our dedicated "Venues" page for comprehensive directions, parking guidance, valet locations, and metro access advice for all partner venues including Vox Cinemas MOE, Roxy City Walk, Reel Dubai Mall, Dubai Opera, Coca-Cola Arena, and Etihad Arena.'
  }
];

const CATEGORIES = [
  'All',
  'Bookings & Payments',
  'Digital Tickets & QR',
  'Cancellations & Refunds',
  'Accounts & Security',
  'Venues & Admission'
];

export default function FaqsPage() {
  usePageSeo({
    title: 'Frequently Asked Questions | Ticket Mahal',
    description: 'Answers about booking tickets, digital E-Tickets, QR entry, VAT receipts, and refunds on Ticket Mahal.',
    canonicalPath: '/faqs',
  });
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedId, setExpandedId] = useState(1); // default open first item

  const filteredFaqs = useMemo(() => {
    return FAQ_ITEMS.filter(item => {
      if (selectedCategory !== 'All' && item.category !== selectedCategory) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchQ = item.question.toLowerCase().includes(q);
        const matchA = item.answer.toLowerCase().includes(q);
        if (!matchQ && !matchA) return false;
      }
      return true;
    });
  }, [selectedCategory, searchQuery]);

  const toggleAccordion = (id) => {
    setExpandedId(expandedId === id ? null : id);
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
                Knowledge & Help Centre
              </span>
            </div>
            <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
              Frequently Asked Questions
            </h1>
            <p className="text-sm sm:text-base text-ticket-charcoal/60 mt-3 max-w-3xl font-light leading-relaxed">
              Find instant, clear answers to common inquiries regarding ticket purchases, digital QR admissions, refund guidelines, and venue policies.
            </p>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="max-w-4xl mx-auto px-6 mb-12 text-left">
          <div className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-4 sm:p-6 shadow-sm space-y-4">
            {/* Search Input */}
            <div className="relative">
              <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-ticket-charcoal/40" size={18} />
              <input
                type="text"
                placeholder="Search questions (e.g., refund, apple pay, QR code, age restriction)..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-11 pr-10 py-3 bg-ticket-ivory/50 border border-ticket-beige rounded-xl text-sm font-medium text-ticket-charcoal placeholder-ticket-charcoal/40 outline-none focus:border-ticket-gold transition-colors"
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-ticket-charcoal/40 hover:text-ticket-charcoal"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Category Pills */}
            <div className="flex items-center gap-2 overflow-x-auto scrollbar-hide pt-2">
              {CATEGORIES.map(cat => (
                <button
                  key={cat}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition-all duration-300 ${
                    selectedCategory === cat
                      ? 'bg-ticket-burgundy text-white shadow-sm'
                      : 'bg-ticket-ivory text-ticket-charcoal/70 border border-ticket-beige hover:border-ticket-burgundy/40 hover:text-ticket-charcoal'
                  }`}
                >
                  {cat}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* FAQ Accordion List */}
        <div className="max-w-4xl mx-auto px-6 space-y-4 text-left">
          {filteredFaqs.length === 0 ? (
            <div className="bg-ticket-white border border-ticket-beige rounded-3xl p-12 text-center">
              <HelpCircle className="mx-auto text-ticket-charcoal/30 mb-3" size={32} />
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal mb-2">
                No Matching Questions
              </h3>
              <p className="text-xs text-ticket-charcoal/60 mb-4">
                We couldn't find any FAQs matching "{searchQuery}". Try different search terms or contact our concierge directly.
              </p>
              <button
                onClick={() => { setSearchQuery(''); setSelectedCategory('All'); }}
                className="px-5 py-2 bg-ticket-burgundy text-white text-xs font-semibold rounded-full hover:bg-ticket-burgundy/90 transition-colors"
              >
                Clear Search
              </button>
            </div>
          ) : (
            filteredFaqs.map((faq) => {
              const isOpen = expandedId === faq.id;
              return (
                <motion.div
                  key={faq.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="bg-ticket-white rounded-2xl border border-ticket-beige/80 overflow-hidden shadow-sm transition-all"
                >
                  <button
                    onClick={() => toggleAccordion(faq.id)}
                    className="w-full p-5 sm:p-6 text-left flex items-center justify-between gap-4 hover:bg-ticket-ivory/30 transition-colors"
                  >
                    <div className="space-y-1">
                      <span className="text-[10px] uppercase font-bold tracking-wider text-ticket-burgundy block">
                        {faq.category}
                      </span>
                      <h3 className="font-playfair text-base sm:text-lg font-bold text-ticket-charcoal">
                        {faq.question}
                      </h3>
                    </div>
                    <div className={`p-2 rounded-full border border-ticket-beige/60 text-ticket-charcoal/50 shrink-0 transition-transform duration-300 ${isOpen ? 'rotate-180 bg-ticket-burgundy text-white border-ticket-burgundy' : ''}`}>
                      <ChevronDown size={16} />
                    </div>
                  </button>

                  <AnimatePresence>
                    {isOpen && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.25 }}
                        className="overflow-hidden"
                      >
                        <div className="px-5 sm:px-6 pb-6 pt-1 text-xs sm:text-sm text-ticket-charcoal/70 leading-relaxed font-light border-t border-ticket-beige/40">
                          {faq.answer}
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              );
            })
          )}
        </div>

        {/* Still Have Questions Banner */}
        <div className="max-w-4xl mx-auto px-6 mt-16 text-left">
          <div className="bg-ticket-cream border border-ticket-beige/80 rounded-3xl p-8 sm:p-10 flex flex-col sm:flex-row items-center justify-between gap-6 shadow-sm">
            <div className="space-y-2 text-center sm:text-left">
              <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                Still have an unanswered question?
              </h3>
              <p className="text-xs text-ticket-charcoal/60 leading-relaxed max-w-md font-light">
                Our hospitality concierge is standing by to resolve any bespoke ticket, seating, or payment inquiries.
              </p>
            </div>
            <Link
              to="/contact"
              className="px-6 py-3 bg-ticket-burgundy text-white rounded-xl text-xs font-semibold hover:bg-ticket-burgundy/90 transition-all shrink-0 flex items-center gap-2 shadow-sm"
            >
              <span>Contact Concierge</span>
              <ArrowRight size={14} />
            </Link>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
