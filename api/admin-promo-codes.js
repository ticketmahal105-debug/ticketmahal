import { 
  getAllPromoCodesFromStore, 
  savePromoCodeToStore, 
  deletePromoCodeFromStore,
  getAllBookingsFromStore,
  getEventFromStore,
  recordActivityToStore 
} from '../server/services/persistenceService.js';
import { validatePromoCodeServer } from '../server/services/promoService.js';
import { requireStaffPermission } from '../server/services/adminAuthService.js';
import { toFils } from '../src/utils/pricingUtils.js';

export default async function handler(req, res) {
  res.setHeader('Content-Type', 'application/json');

  try {
    // GET: List all promo codes with real usage statistics (Staff only)
    if (req.method === 'GET') {
      const authCheck = await requireStaffPermission(req, res, ['manage_promos', 'view_financial_reports', 'view_bookings']);
      if (!authCheck.authorized) return;
      const promoCodes = getAllPromoCodesFromStore();
      const bookings = getAllBookingsFromStore();

      const enriched = promoCodes.map(promo => {
        const matchingBookings = bookings.filter(b =>
          b.booking_status !== 'cancelled' &&
          b.booking_status !== 'refunded' &&
          ((b.promo_code && b.promo_code.toUpperCase() === promo.code.toUpperCase()) ||
          (b.discount_code && b.discount_code.toUpperCase() === promo.code.toUpperCase()))
        );

        const liveBookings = matchingBookings.filter(b => b.payment_status !== 'demo_paid' && b.payment_provider !== 'demo' && b.payment_mode !== 'demo');
        const demoBookings = matchingBookings.filter(b => b.payment_status === 'demo_paid' || b.payment_provider === 'demo' || b.payment_mode === 'demo');

        const liveUses = Math.max(Number(promo.live_uses_count || 0), liveBookings.length);
        const demoUses = Math.max(Number(promo.demo_uses_count || 0), demoBookings.length);
        const totalDiscountsAed = matchingBookings.reduce((sum, b) => sum + Number(b.discount_amount || 0), 0);
        const revenueAffected = liveBookings.reduce((sum, b) => sum + Number(b.total_amount || 0), 0);
        const remainingUses = promo.usage_limit ? Math.max(0, promo.usage_limit - liveUses) : 'Unlimited';

        return {
          ...promo,
          uses_count: liveUses,
          live_uses_count: liveUses,
          demo_uses_count: demoUses,
          total_discount_aed: Math.round(Math.max(Number(promo.total_discount_aed || 0), totalDiscountsAed) * 100) / 100,
          revenue_affected: Math.round(revenueAffected * 100) / 100,
          remaining_uses: remainingUses
        };
      });

      return res.status(200).json({ success: true, promoCodes: enriched });
    }

    // POST: Create or Update Promo Code or Toggle Status
    if (req.method === 'POST') {
      const { action, id, status, promo } = req.body || {};

      if (action === 'validate') {
        const { code, orderAmount, eventId, customerEmail, isDemo = false } = req.body || {};
        const eventRecord = eventId ? getEventFromStore(eventId) : null;
        const validation = validatePromoCodeServer({
          code,
          subtotalFils: toFils(orderAmount),
          eventRecord,
          customerEmail,
          isDemo: Boolean(isDemo)
        });

        if (!validation.valid) {
          return res.status(200).json({
            success: false,
            valid: false,
            code: validation.code,
            error: validation.error
          });
        }

        return res.status(200).json({
          success: true,
          valid: true,
          code: validation.appliedCode,
          discount_amount: validation.discountAed,
          discount_fils: validation.discountFils,
          discount_type: validation.discountType,
          discount_value: validation.discountValue,
          message: validation.message
        });
      }

      if (action !== 'validate') {
        const authCheck = await requireStaffPermission(req, res, 'manage_promos');
        if (!authCheck.authorized) return;
      }

      if (action === 'toggle_status') {
        const promos = getAllPromoCodesFromStore();
        const existing = promos.find(p => p.id === id);
        if (!existing) {
          return res.status(404).json({ success: false, error: 'Promo code not found' });
        }
        const updated = savePromoCodeToStore({
          ...existing,
          status: status || (existing.status === 'active' ? 'inactive' : 'active')
        });

        recordActivityToStore({
          id: `act-pro-${Date.now()}`,
          timestamp: new Date().toISOString(),
          action: 'promo_updated',
          customer: 'Admin',
          status: 'success',
          details: `Promo code "${existing.code}" status changed to ${updated.status}`
        });

        return res.status(200).json({ success: true, promo: updated });
      }

      const promoData = promo || req.body;
      if (!promoData.code) {
        return res.status(400).json({ success: false, error: 'Promo code string is required' });
      }

      const cleanCode = promoData.code.trim().toUpperCase();
      const all = getAllPromoCodesFromStore();
      const duplicate = all.find(p => p.code === cleanCode && p.id !== promoData.id);
      if (duplicate) {
        return res.status(400).json({ success: false, error: `Promo code "${cleanCode}" already exists.` });
      }

      const saved = savePromoCodeToStore({
        ...promoData,
        code: cleanCode,
        discount_value: Number(promoData.discount_value) || 0,
        min_order_amount: Number(promoData.min_order_amount) || 0,
        max_discount: promoData.max_discount ? Number(promoData.max_discount) : null,
        usage_limit: promoData.usage_limit ? Number(promoData.usage_limit) : null,
        per_customer_limit: promoData.per_customer_limit ? Number(promoData.per_customer_limit) : 1,
        event_id: promoData.event_id || null,
        applicable_events: Array.isArray(promoData.applicable_events)
          ? promoData.applicable_events.filter(Boolean)
          : (promoData.event_id ? [promoData.event_id] : [])
      });

      recordActivityToStore({
        id: `act-pro-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: promoData.id ? 'promo_updated' : 'promo_created',
        customer: 'Admin',
        status: 'success',
        details: `Saved promo code "${saved.code}" (${saved.discount_type}: ${saved.discount_value})`
      });

      return res.status(200).json({ success: true, promo: saved });
    }

    // DELETE: Deactivate Promo Code
    if (req.method === 'DELETE') {
      const authCheck = await requireStaffPermission(req, res, 'manage_promos');
      if (!authCheck.authorized) return;
      const { id } = req.body || req.query || {};
      if (!id) {
        return res.status(400).json({ success: false, error: 'Promo Code ID is required' });
      }

      const deactivated = deletePromoCodeFromStore(id);
      return res.status(200).json({ success: true, promo: deactivated });
    }

    return res.status(405).json({ success: false, error: 'Method not allowed' });
  } catch (error) {
    console.error('[Admin Promo Codes API Error]:', error);
    return res.status(500).json({ success: false, error: error.message });
  }
}
