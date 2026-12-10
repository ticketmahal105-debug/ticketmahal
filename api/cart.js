import {
  upsertCartSelection,
  getAndValidateCart,
  removeSeatFromCart,
  updateGaCategoryQuantity,
  clearCartSelection,
  updateCartPromoCode,
  updateCartCustomerInfo,
  transferGuestCartToUser,
  getAdminReservationsSnapshot
} from '../server/services/cartService.js';
import { getSupabaseClient } from '../server/services/fulfillmentService.js';
import { logActivity } from '../server/services/activityService.js';
import { requireStaffPermission } from '../server/services/adminAuthService.js';

/**
 * Extracts verified authenticated Supabase user from Bearer JWT header (never trusts raw unverified body userId).
 */
export async function resolveVerifiedUserFromReq(req) {
  const authHeader = req.headers?.authorization || req.headers?.Authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const jwt = authHeader.slice(7).trim();
  if (!jwt) return null;

  const supabase = getSupabaseClient();
  if (!supabase) return null;

  try {
    const { data, error } = await supabase.auth.getUser(jwt);
    if (!error && data?.user?.id) {
      return data.user;
    }
  } catch (_) {}
  return null;
}

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  try {
    const verifiedUser = await resolveVerifiedUserFromReq(req);
    const verifiedUserId = verifiedUser?.id || null;

    if (req.method === 'GET') {
      if (req.query?.admin === '1') {
        const authCheck = await requireStaffPermission(req, res, 'view_bookings');
        if (!authCheck.authorized) return;
        return res.status(200).json({
          success: true,
          ...getAdminReservationsSnapshot()
        });
      }

      const cartId = req.query?.cartId || null;
      const guestSessionToken = req.headers?.['x-guest-session-token'] || req.query?.guestSessionToken || null;
      const logRestore = req.query?.restore === '1';

      const result = await getAndValidateCart({
        cartId,
        guestSessionToken,
        verifiedUserId,
        logRestore
      });

      return res.status(result.statusCode || 200).json(result);
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ success: false, error: 'Method Not Allowed' });
    }

    const body = req.body || {};
    const action = body.action || 'get_cart';
    const guestSessionToken = req.headers?.['x-guest-session-token'] || body.guestSessionToken || null;

    if (action === 'get_cart') {
      const result = await getAndValidateCart({
        cartId: body.cartId || null,
        guestSessionToken,
        verifiedUserId,
        logRestore: Boolean(body.logRestore)
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'upsert_items') {
      const result = await upsertCartSelection({
        cartId: body.cartId || null,
        guestSessionToken,
        verifiedUserId,
        eventId: body.eventId,
        showtime: body.showtime,
        eventDate: body.eventDate,
        seatingMode: body.seatingMode,
        seats: body.seats,
        items: body.items,
        customerInfo: {
          name: body.customerInfo?.name || verifiedUser?.user_metadata?.first_name || '',
          email: body.customerInfo?.email || verifiedUser?.email || '',
          phone: body.customerInfo?.phone || verifiedUser?.user_metadata?.phone || ''
        }
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'remove_seat') {
      const result = await removeSeatFromCart({
        cartId: body.cartId,
        seat: body.seat,
        guestSessionToken,
        verifiedUserId
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'update_ga_quantity') {
      const result = await updateGaCategoryQuantity({
        cartId: body.cartId,
        ticketTypeId: body.ticketTypeId,
        delta: body.delta,
        quantity: body.quantity,
        guestSessionToken,
        verifiedUserId
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'clear_cart') {
      const result = await clearCartSelection({
        cartId: body.cartId,
        guestSessionToken,
        verifiedUserId
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'apply_promo' || action === 'remove_promo') {
      const result = await updateCartPromoCode({
        cartId: body.cartId,
        promoCode: action === 'remove_promo' ? null : body.promoCode,
        customerEmail: body.customerEmail || verifiedUser?.email || null,
        guestSessionToken,
        verifiedUserId
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'update_customer') {
      const result = await updateCartCustomerInfo({
        cartId: body.cartId,
        customerInfo: body.customerInfo || {},
        guestSessionToken,
        verifiedUserId
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'transfer_to_user') {
      const result = await transferGuestCartToUser({
        guestCartId: body.cartId,
        guestSessionToken,
        verifiedUserId,
        userEmail: verifiedUser?.email || '',
        userName: verifiedUser?.user_metadata?.full_name || verifiedUser?.user_metadata?.first_name || '',
        userPhone: verifiedUser?.user_metadata?.phone || '',
        conflictResolution: body.conflictResolution || null
      });
      return res.status(result.statusCode || 200).json(result);
    }

    if (action === 'checkout_started') {
      const check = await getAndValidateCart({
        cartId: body.cartId,
        guestSessionToken,
        verifiedUserId
      });
      if (check.cart) {
        await logActivity({
          action: 'checkout_started',
          customer: check.cart.customerInfo?.name || verifiedUser?.email || 'Guest User',
          email: check.cart.customerInfo?.email || verifiedUser?.email || 'anonymous',
          event: check.cart.event?.title || check.cart.event?.id,
          status: 'info',
          details: `Checkout started for cart ${check.cart.id} (${check.cart.totalQuantity} tickets, AED ${check.cart.pricing.totalAed}).`
        }).catch(() => {});
      }
      return res.status(check.statusCode || 200).json(check);
    }

    return res.status(400).json({ success: false, error: 'Unsupported cart action.' });
  } catch (err) {
    console.error('[Cart API Error]:', err);
    return res.status(err.statusCode || 500).json({
      success: false,
      code: err.code || 'CART_SERVER_ERROR',
      error: err.message || 'Failed to process cart request.'
    });
  }
}
