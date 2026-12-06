import { supabase } from '../lib/supabase';

const CART_STORAGE_KEY = 'tm_cart_ref';
const CART_SYNC_PING_KEY = 'tm_cart_sync_ping';
const AUTH_RETURN_KEY = 'tm_auth_return_path';

export function readStoredCartRef() {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      cartId: parsed.cartId || null,
      guestSessionToken: parsed.guestSessionToken || null
    };
  } catch (_) {
    return null;
  }
}

export function writeStoredCartRef({ cartId, guestSessionToken }) {
  if (typeof window === 'undefined') return;
  try {
    if (!cartId) {
      localStorage.removeItem(CART_STORAGE_KEY);
      return;
    }
    const existing = readStoredCartRef();
    localStorage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify({
        cartId,
        guestSessionToken: guestSessionToken || existing?.guestSessionToken || null
      })
    );
  } catch (_) {}
}

export function clearStoredCartRef() {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(CART_STORAGE_KEY);
  } catch (_) {}
}

export function saveAuthReturnPath(path) {
  if (typeof window === 'undefined' || !path) return;
  try {
    localStorage.setItem(AUTH_RETURN_KEY, path);
    sessionStorage.setItem(AUTH_RETURN_KEY, path);
  } catch (_) {}
}

export function consumeAuthReturnPath() {
  if (typeof window === 'undefined') return null;
  try {
    const path = localStorage.getItem(AUTH_RETURN_KEY) || sessionStorage.getItem(AUTH_RETURN_KEY);
    localStorage.removeItem(AUTH_RETURN_KEY);
    sessionStorage.removeItem(AUTH_RETURN_KEY);
    return path || null;
  } catch (_) {
    return null;
  }
}

export function broadcastCartChange(type = 'updated') {
  if (typeof window === 'undefined') return;
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      const ch = new BroadcastChannel('tm_cart_channel');
      ch.postMessage({ type, ts: Date.now() });
      ch.close();
    }
  } catch (_) {}
  try {
    localStorage.setItem(CART_SYNC_PING_KEY, `${type}:${Date.now()}`);
  } catch (_) {}
}

async function getAccessToken() {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || null;
  } catch (_) {
    return null;
  }
}

async function cartApiPost(payload) {
  const ref = readStoredCartRef();
  const token = await getAccessToken();
  const guestSessionToken = payload.guestSessionToken || ref?.guestSessionToken || null;

  const res = await fetch('/api/cart', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(guestSessionToken ? { 'X-Guest-Session-Token': guestSessionToken } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify({
      cartId: payload.cartId !== undefined ? payload.cartId : ref?.cartId || null,
      guestSessionToken,
      ...payload
    })
  });

  const data = await res.json();
  if (data.cart?.id) {
    writeStoredCartRef({
      cartId: data.cart.id,
      guestSessionToken: data.guestSessionToken || guestSessionToken
    });
  } else if (data.status === 'expired' || data.code === 'CART_EXPIRED') {
    clearStoredCartRef();
  }
  return data;
}

export async function fetchAndRestoreCart({ logRestore = false } = {}) {
  const ref = readStoredCartRef();
  const token = await getAccessToken();
  if (!ref?.cartId && !token) {
    return { success: true, cart: null };
  }
  return cartApiPost({
    action: 'get_cart',
    cartId: ref?.cartId || null,
    logRestore
  });
}

export async function upsertCartSelectionApi(params) {
  const data = await cartApiPost({ action: 'upsert_items', ...params });
  if (data.success) broadcastCartChange('updated');
  return data;
}

export async function removeSeatFromCartApi(seat) {
  const data = await cartApiPost({ action: 'remove_seat', seat });
  if (data.success && !data.cart) clearStoredCartRef();
  if (data.success) broadcastCartChange('updated');
  return data;
}

export async function updateGaQuantityApi({ ticketTypeId, delta, quantity }) {
  const data = await cartApiPost({
    action: 'update_ga_quantity',
    ticketTypeId,
    delta,
    quantity
  });
  if (data.success && !data.cart) clearStoredCartRef();
  if (data.success) broadcastCartChange('updated');
  return data;
}

export async function clearCartApi() {
  const data = await cartApiPost({ action: 'clear_cart' });
  clearStoredCartRef();
  broadcastCartChange('cleared');
  return data;
}

export async function applyCartPromoApi(promoCode, customerEmail = null) {
  const data = await cartApiPost({
    action: promoCode ? 'apply_promo' : 'remove_promo',
    promoCode,
    customerEmail
  });
  if (data.success) broadcastCartChange('updated');
  return data;
}

export async function updateCartCustomerApi(customerInfo) {
  const data = await cartApiPost({ action: 'update_customer', customerInfo });
  if (data.success) broadcastCartChange('updated');
  return data;
}

export async function transferGuestCartToUserApi(conflictResolution = null) {
  const ref = readStoredCartRef();
  if (!ref?.cartId || !ref?.guestSessionToken) {
    return fetchAndRestoreCart({ logRestore: false });
  }
  const data = await cartApiPost({
    action: 'transfer_to_user',
    cartId: ref.cartId,
    guestSessionToken: ref.guestSessionToken,
    conflictResolution
  });
  if (data.success && !data.conflict && data.cart) {
    broadcastCartChange('updated');
  }
  return data;
}

export async function notifyCheckoutStartedApi() {
  return cartApiPost({ action: 'checkout_started' });
}

export { getAccessToken };
