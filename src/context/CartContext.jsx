import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useAuth } from '../hooks/useAuth';
import {
  fetchAndRestoreCart,
  upsertCartSelectionApi,
  removeSeatFromCartApi,
  updateGaQuantityApi,
  clearCartApi,
  applyCartPromoApi,
  updateCartCustomerApi,
  transferGuestCartToUserApi,
  clearStoredCartRef,
  readStoredCartRef,
  broadcastCartChange
} from '../services/cartService';

const CartContext = createContext({
  cart: null,
  remainingSeconds: 0,
  expiredNotice: null,
  cartConflict: null,
  cartError: null,
  loading: false,
  isMutating: false,
  isDrawerOpen: false,
  openDrawer: () => {},
  closeDrawer: () => {},
  clearExpiredNotice: () => {},
  clearError: () => {},
  refreshCart: async () => {},
  upsertSelection: async () => ({ success: false }),
  removeSeat: async () => ({ success: false }),
  updateGaQuantity: async () => ({ success: false }),
  clearCart: async () => ({ success: false }),
  applyPromo: async () => ({ success: false }),
  removePromo: async () => ({ success: false }),
  updateCustomerInfo: async () => ({ success: false }),
  resolveConflict: async () => ({ success: false }),
  markCheckoutComplete: () => {}
});

export function CartProvider({ children }) {
  const { user, loading: authLoading } = useAuth();
  const [cart, setCart] = useState(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [expiredNotice, setExpiredNotice] = useState(null);
  const [cartConflict, setCartConflict] = useState(null);
  const [cartError, setCartError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [isMutating, setIsMutating] = useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  const serverClockOffsetRef = useRef(0);
  const prevUserIdRef = useRef(null);
  const expiryRevalidatingRef = useRef(false);

  const applyServerResponse = useCallback((res) => {
    if (!res) return;
    if (res.serverTime) {
      serverClockOffsetRef.current = res.serverTime - Date.now();
    }

    if (res.conflict) {
      setCartConflict({ guestCart: res.guestCart, accountCart: res.accountCart });
      return;
    }

    if (res.status === 'expired' || res.code === 'CART_EXPIRED') {
      setCart(null);
      setRemainingSeconds(0);
      setExpiredNotice(
        res.expiredEvent
          ? {
              ...res.expiredEvent,
              message: res.message || 'Your selected seats have been released. Please select your tickets again to continue.'
            }
          : {
              title: 'Your Seat Reservation Has Expired',
              message: res.message || 'Your selected seats have been released. Please select your tickets again to continue.'
            }
      );
      return;
    }

    if (res.cart) {
      setCart(res.cart);
      setExpiredNotice(null);
      setCartConflict(null);
      setRemainingSeconds(res.cart.remainingSeconds ?? 0);
    } else if (res.success) {
      setCart(null);
      setRemainingSeconds(0);
    }
  }, []);

  const refreshCart = useCallback(async ({ logRestore = false } = {}) => {
    try {
      const res = await fetchAndRestoreCart({ logRestore });
      applyServerResponse(res);
      return res;
    } catch (_) {
      return { success: false };
    } finally {
      setLoading(false);
    }
  }, [applyServerResponse]);

  // Initial cart restoration on mount/page refresh
  useEffect(() => {
    if (authLoading) return;
    refreshCart({ logRestore: true });
  }, [authLoading, refreshCart]);

  // Secure Guest-to-Account Cart Transfer on Login / Signup / Google Redirect
  useEffect(() => {
    if (authLoading) return;
    const currentUserId = user?.id || null;
    if (currentUserId && prevUserIdRef.current !== currentUserId) {
      prevUserIdRef.current = currentUserId;
      const ref = readStoredCartRef();
      if (ref?.cartId && ref?.guestSessionToken) {
        transferGuestCartToUserApi().then(applyServerResponse).catch(() => {});
      } else {
        refreshCart({ logRestore: false });
      }
    } else if (!currentUserId) {
      prevUserIdRef.current = null;
    }
  }, [user?.id, authLoading, applyServerResponse, refreshCart]);

  // Live 1-second countdown synced strictly to server expiresAt (never resets on reload)
  useEffect(() => {
    if (!cart?.expiresAt || cart.status !== 'active') {
      setRemainingSeconds(0);
      return undefined;
    }

    expiryRevalidatingRef.current = false;
    const expiresMs = new Date(cart.expiresAt).getTime();

    const tick = () => {
      const authoritativeNow = Date.now() + serverClockOffsetRef.current;
      const secs = Math.max(0, Math.floor((expiresMs - authoritativeNow) / 1000));
      setRemainingSeconds(secs);

      if (secs <= 0 && !expiryRevalidatingRef.current) {
        expiryRevalidatingRef.current = true;
        refreshCart({ logRestore: false });
      }
    };

    tick();
    const timer = setInterval(tick, 1000);
    return () => clearInterval(timer);
  }, [cart?.id, cart?.expiresAt, cart?.status, refreshCart]);

  // Multi-tab real-time synchronization (BroadcastChannel + storage + visibilitychange/focus)
  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    let channel = null;
    if (typeof BroadcastChannel !== 'undefined') {
      channel = new BroadcastChannel('tm_cart_channel');
      channel.onmessage = () => {
        refreshCart({ logRestore: false });
      };
    }

    const onStorage = (e) => {
      if (e.key === 'tm_cart_sync_ping' || e.key === 'tm_cart_ref') {
        refreshCart({ logRestore: false });
      }
    };

    const onFocusOrVisible = () => {
      if (document.visibilityState === 'visible') {
        refreshCart({ logRestore: false });
      }
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('focus', onFocusOrVisible);
    document.addEventListener('visibilitychange', onFocusOrVisible);

    return () => {
      if (channel) channel.close();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('focus', onFocusOrVisible);
      document.removeEventListener('visibilitychange', onFocusOrVisible);
    };
  }, [refreshCart]);

  const upsertSelection = useCallback(async (params) => {
    setIsMutating(true);
    setCartError(null);
    try {
      const res = await upsertCartSelectionApi(params);
      applyServerResponse(res);
      if (!res.success && res.error) {
        setCartError(res.error);
      }
      return res;
    } finally {
      setIsMutating(false);
    }
  }, [applyServerResponse]);

  const removeSeat = useCallback(async (seat) => {
    setIsMutating(true);
    setCartError(null);
    try {
      const res = await removeSeatFromCartApi(seat);
      applyServerResponse(res);
      if (!res.success && res.error) setCartError(res.error);
      return res;
    } finally {
      setIsMutating(false);
    }
  }, [applyServerResponse]);

  const updateGaQuantity = useCallback(async ({ ticketTypeId, delta, quantity }) => {
    setIsMutating(true);
    setCartError(null);
    try {
      const res = await updateGaQuantityApi({ ticketTypeId, delta, quantity });
      applyServerResponse(res);
      if (!res.success && res.error) setCartError(res.error);
      return res;
    } finally {
      setIsMutating(false);
    }
  }, [applyServerResponse]);

  const clearCart = useCallback(async () => {
    setIsMutating(true);
    setCartError(null);
    try {
      const res = await clearCartApi();
      setCart(null);
      setRemainingSeconds(0);
      setCartConflict(null);
      return res;
    } finally {
      setIsMutating(false);
    }
  }, []);

  const applyPromo = useCallback(async (code, customerEmail = null) => {
    setIsMutating(true);
    setCartError(null);
    try {
      const res = await applyCartPromoApi(code, customerEmail);
      if (res.success && res.cart) {
        applyServerResponse(res);
      }
      return res;
    } finally {
      setIsMutating(false);
    }
  }, [applyServerResponse]);

  const removePromo = useCallback(async () => {
    setIsMutating(true);
    try {
      const res = await applyCartPromoApi(null);
      if (res.success && res.cart) applyServerResponse(res);
      return res;
    } finally {
      setIsMutating(false);
    }
  }, [applyServerResponse]);

  const updateCustomerInfo = useCallback(async (customerInfo) => {
    const res = await updateCartCustomerApi(customerInfo);
    if (res.success && res.cart) applyServerResponse(res);
    return res;
  }, [applyServerResponse]);

  const resolveConflict = useCallback(async (choice) => {
    setIsMutating(true);
    try {
      const res = await transferGuestCartToUserApi(choice);
      setCartConflict(null);
      applyServerResponse(res);
      return res;
    } finally {
      setIsMutating(false);
    }
  }, [applyServerResponse]);

  const markCheckoutComplete = useCallback(() => {
    clearStoredCartRef();
    setCart(null);
    setRemainingSeconds(0);
    setExpiredNotice(null);
    setCartConflict(null);
    broadcastCartChange('completed');
  }, []);

  return (
    <CartContext.Provider
      value={{
        cart,
        remainingSeconds,
        expiredNotice,
        cartConflict,
        cartError,
        loading,
        isMutating,
        isDrawerOpen,
        openDrawer: () => setIsDrawerOpen(true),
        closeDrawer: () => setIsDrawerOpen(false),
        clearExpiredNotice: () => setExpiredNotice(null),
        clearError: () => setCartError(null),
        refreshCart,
        upsertSelection,
        removeSeat,
        updateGaQuantity,
        clearCart,
        applyPromo,
        removePromo,
        updateCustomerInfo,
        resolveConflict,
        markCheckoutComplete
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export const useCart = () => useContext(CartContext);
