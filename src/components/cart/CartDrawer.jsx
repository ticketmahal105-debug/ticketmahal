import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { X, ShoppingBag } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useCart } from '../../context/CartContext';
import CartContent from './CartContent';

export default function CartDrawer() {
  const { isDrawerOpen, closeDrawer, cart } = useCart();

  useEffect(() => {
    if (!isDrawerOpen) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') closeDrawer();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isDrawerOpen, closeDrawer]);

  const drawerUi = (
    <AnimatePresence>
      {isDrawerOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={closeDrawer}
          className="fixed inset-0 z-[95] bg-black/55 backdrop-blur-[2px] flex justify-end"
        >
          <motion.aside
            role="dialog"
            aria-modal="true"
            aria-label="Your Ticket Cart"
            initial={{ x: '100%' }}
            animate={{ x: 0 }}
            exit={{ x: '100%' }}
            transition={{ type: 'spring', damping: 28, stiffness: 280 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-[#FFFDF8] h-full shadow-2xl border-l border-ticket-beige flex flex-col"
          >
            <div className="px-6 py-4 bg-white border-b border-ticket-beige flex items-center justify-between gap-3 shrink-0">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-full bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center">
                  <ShoppingBag size={18} />
                </span>
                <div>
                  <h2 className="font-playfair text-lg font-bold text-ticket-charcoal">
                    Your Ticket Cart
                  </h2>
                  <p className="text-[11px] text-ticket-charcoal/55">
                    {cart?.totalQuantity ? `${cart.totalQuantity} ticket(s) reserved` : 'No active reservations'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <Link
                  to="/cart"
                  onClick={closeDrawer}
                  className="text-xs font-bold text-ticket-burgundy hover:underline px-2 py-1"
                >
                  Full Cart View
                </Link>
                <button
                  type="button"
                  onClick={closeDrawer}
                  aria-label="Close cart drawer"
                  className="p-2 rounded-full hover:bg-ticket-ivory text-ticket-charcoal/60 hover:text-ticket-charcoal transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6">
              <CartContent compact onCloseDrawer={closeDrawer} />
            </div>
          </motion.aside>
        </motion.div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(drawerUi, document.body);
  }
  return drawerUi;
}
