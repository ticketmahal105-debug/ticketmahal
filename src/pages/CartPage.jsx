import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ShoppingBag } from 'lucide-react';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import CartContent from '../components/cart/CartContent';
import { usePageSeo } from '../utils/seoUtils';

export default function CartPage() {
  usePageSeo({ title: 'Your Ticket Cart | Ticket Mahal', noindex: true });
  useEffect(() => {
    window.scrollTo(0, 0);
  }, []);

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20">
      <Navbar />

      <main className="flex-1 pt-36 sm:pt-40 lg:pt-36 pb-20 px-4 sm:px-6">
        <div className="max-w-6xl mx-auto space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <Link
                to="/events"
                className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ticket-burgundy hover:underline mb-1"
              >
                <ChevronLeft size={14} /> Continue Exploring Events
              </Link>
              <h1 className="font-playfair text-3xl sm:text-4xl font-extrabold text-ticket-charcoal flex items-center gap-3">
                <ShoppingBag className="text-ticket-burgundy" size={28} />
                <span>Your Ticket Cart</span>
              </h1>
            </div>
          </div>

          <CartContent />
        </div>
      </main>

      <Footer />
    </div>
  );
}
