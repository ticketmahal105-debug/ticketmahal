import { createClient } from '@supabase/supabase-js';
import {
  getAuthoritativeEventRecord,
  computeAuthoritativePricing
} from '../server/services/fulfillmentService.js';
import { evaluateEventAvailability } from '../src/utils/availabilityUtils.js';
import {
  getAllBookingsFromStore,
  getAllTicketsFromStore
} from '../server/services/persistenceService.js';
import { resolveVerifiedUserFromReq } from './cart.js';
import { validateAndNormalizeMobileNumber } from '../src/utils/phoneUtils.js';
import { normalizeEmailAddress, isValidEmailAddress } from '../src/utils/emailUtils.js';
import { TERMS_VERSION, TERMS_REQUIRED_ERROR, buildEventPolicySummary } from '../src/utils/policyConfig.js';

// Helper to initialize Supabase client safely server-side
function getSupabaseClient() {
  const url = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.VITE_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key);
  } catch (e) {
    console.warn('Supabase init warning in create-ngenius-order:', e.message);
    return null;
  }
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ success: false, message: 'Method Not Allowed' });
  }

  try {
    const verifiedUser = await resolveVerifiedUserFromReq(req);
    const {
      eventId,
      showtime,
      ticketQuantity = 1,
      ticketType,
      ticketTier,
      seats = [],
      promoCode,
      holdReference,
      cartId = null,
      guestSessionToken: bodyGuestToken = null,
      idempotencyKey: bodyIdemKey = null,
      customerInfo = {},
      redirectUrl,
      userId,
      termsAccepted = false,
      termsVersion = null,
      refundPolicyVersion = null,
      checkoutType = null
    } = req.body || {};

    const guestSessionToken = req.headers?.['x-guest-session-token'] || bodyGuestToken || null;
    const idempotencyKey = req.headers?.['x-idempotency-key'] || bodyIdemKey || null;
    const resolvedAuthProvider = verifiedUser
      ? (verifiedUser.app_metadata?.provider || verifiedUser.identities?.[0]?.provider || 'email')
      : 'guest';

    const isDemo = req.query?.action === 'demo' || req.body?.action === 'demo' || req.body?.paymentMode === 'demo';
    if (isDemo) {
      const { fulfillConfirmedOrder } = await import('../server/services/fulfillmentService.js');
      try {
        const result = await fulfillConfirmedOrder({
          eventId,
          showtime,
          ticketQuantity: seats.length > 0 ? seats.length : ticketQuantity,
          ticketType: ticketTier || ticketType || 'Standard Admission',
          ticketTier: ticketTier || ticketType || 'Standard Admission',
          seats,
          customerInfo,
          userId: verifiedUser?.id || (checkoutType === 'guest' ? null : (userId || null)),
          verifiedUserId: verifiedUser?.id || null,
          verifiedEmail: verifiedUser?.email || null,
          verifiedAuthProvider: resolvedAuthProvider,
          cartId,
          guestSessionToken,
          idempotencyKey,
          paymentProvider: 'demo',
          paymentMode: 'demo',
          paymentStatus: 'demo_paid',
          paymentRef: null,
          promoCode,
          holdReference,
          termsAccepted: termsAccepted === true,
          termsVersion,
          refundPolicyVersion,
          checkoutType: checkoutType || (verifiedUser ? 'registered' : 'guest')
        });
        return res.status(200).json({
          success: true,
          idempotentReplay: Boolean(result.idempotentReplay),
          booking: result.booking,
          tickets: result.tickets,
          event: result.event,
          guestAccessToken: result.guestAccessToken,
          ticketAccessUrl: result.ticketAccessUrl,
          paymentMode: 'demo',
          emailSent: result.emailResult?.sent ?? false,
          emailStatus: result.emailResult?.status || (result.emailResult?.sent ? 'accepted' : 'failed'),
          emailQueuedForRetry: Boolean(result.emailResult?.queuedForRetry),
          emailError: result.emailResult?.error || null,
          emailResult: result.emailResult,
          ownerEmailResult: result.ownerEmailResult
        });
      } catch (bookingErr) {
        const statusCode = bookingErr.statusCode || 400;
        return res.status(statusCode).json({
          success: false,
          code: bookingErr.code || 'BOOKING_REJECTED',
          error: bookingErr.message || 'Booking request rejected.'
        });
      }
    }

    // Enforce Terms Acceptance, Valid Email & Normalized UAE/International Mobile on Live N-Genius Path (QA #40, #41, #42)
    if (termsAccepted !== true) {
      return res.status(400).json({
        success: false,
        code: 'TERMS_NOT_ACCEPTED',
        error: TERMS_REQUIRED_ERROR
      });
    }
    const cleanCustomerEmail = normalizeEmailAddress(customerInfo?.email || verifiedUser?.email || '');
    if (!isValidEmailAddress(cleanCustomerEmail)) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_EMAIL',
        error: 'Please enter a valid email address.'
      });
    }
    const phoneValidation = validateAndNormalizeMobileNumber(customerInfo?.phone || '', { required: true });
    if (!phoneValidation.valid || !phoneValidation.e164) {
      return res.status(400).json({
        success: false,
        code: 'INVALID_MOBILE_NUMBER',
        error: phoneValidation.error || 'Please enter a valid mobile number.'
      });
    }

    const apiKey = process.env.NGENIUS_API_KEY || process.env.VITE_NGENIUS_API_KEY;
    const outletId = process.env.NGENIUS_OUTLET_ID || process.env.VITE_NGENIUS_OUTLET_ID || '77df254a-a9c0-4b1c-88d5-6b3f2c8e35ac';
    const ngeniusEnv = (process.env.NGENIUS_ENV || process.env.VITE_NGENIUS_ENV || 'live').toLowerCase();

    if (!apiKey || !outletId) {
      return res.status(500).json({
        success: false,
        error: 'N-Genius credentials not configured. Please set NGENIUS_API_KEY and NGENIUS_OUTLET_ID in server environment.'
      });
    }

    const supabase = getSupabaseClient();
    const eventRecord = await getAuthoritativeEventRecord(eventId, supabase);
    if (!eventRecord) {
      return res.status(404).json({ success: false, code: 'EVENT_NOT_FOUND', error: 'Event not found.' });
    }

    // Authoritative availability & expiry enforcement on live checkout too
    const availability = evaluateEventAvailability(eventRecord, {
      bookings: getAllBookingsFromStore(),
      tickets: getAllTicketsFromStore(),
      showtime
    });

    if (availability.isPastOrEnded || availability.isSalesClosed || availability.isSalesNotStarted || availability.isCancelled || availability.isDraft) {
      return res.status(403).json({
        success: false,
        code: availability.reasonCode,
        error: availability.message || 'This event is closed for booking.'
      });
    }

    if (availability.isSoldOut) {
      return res.status(409).json({
        success: false,
        code: 'SOLD_OUT',
        error: 'This event is officially sold out.'
      });
    }

    const qty = seats.length > 0 ? seats.length : Math.max(1, parseInt(ticketQuantity, 10) || 1);
    if (qty > availability.maxTicketsPerBooking) {
      return res.status(400).json({
        success: false,
        code: 'MAX_LIMIT_EXCEEDED',
        error: `Maximum ${availability.maxTicketsPerBooking} tickets allowed per booking for this event.`
      });
    }

    const pricing = await computeAuthoritativePricing({
      eventRecord,
      seats,
      ticketQuantity: qty,
      ticketType: ticketTier || ticketType || 'Standard Admission',
      ticketTier: ticketTier || ticketType || 'Standard Admission',
      promoCode,
      customerEmail: customerInfo?.email || null,
      isDemo: false,
      strictPromoCheck: Boolean(promoCode)
    });

    const totalAmount = pricing.totalAed;
    const amountInFils = pricing.totalFils;
    const currency = 'AED';

    // Generate unique booking number and merchant order reference
    const bookingNumber = 'TM-' + Math.floor(100000 + Math.random() * 900000);
    const orderRef = `TM-ORD-${bookingNumber}`;
    const policySummary = buildEventPolicySummary(eventRecord);
    const nowIso = new Date().toISOString();

    // 1. Create a PENDING booking record in Supabase
    const bookingPayload = {
      booking_number: bookingNumber,
      user_id: verifiedUser?.id || null,
      checkout_type: verifiedUser ? 'registered' : 'guest',
      auth_provider: resolvedAuthProvider,
      event_id: eventId || null,
      showtime: showtime || 'Standard Entry',
      quantity: qty,
      total_price: totalAmount,
      total_amount: totalAmount,
      currency: currency,
      booking_status: 'pending',
      payment_status: 'pending',
      payment_method: 'N-Genius Payment Gateway (Network International)',
      payment_ref: orderRef,
      customer_email: cleanCustomerEmail,
      customer_phone: phoneValidation.e164,
      customer_name: customerInfo.name || null,
      terms_accepted: true,
      terms_accepted_at: nowIso,
      terms_version: termsVersion || policySummary.termsVersion || TERMS_VERSION,
      refund_policy_version: refundPolicyVersion || policySummary.refundPolicyVersion,
      created_at: nowIso
    };

    if (supabase) {
      try {
        await supabase.from('bookings').insert([bookingPayload]);
      } catch (dbErr) {
        console.warn('Could not insert pending booking in DB:', dbErr.message);
      }
    }

    // 2. Request Access Token from N-Genius Identity API
    const apiBaseUrl = ngeniusEnv === 'sandbox'
      ? 'https://api-gateway.sandbox.ngenius-payments.com'
      : 'https://api-gateway.ngenius-payments.com';

    const tokenRes = await fetch(`${apiBaseUrl}/identity/auth/access-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/vnd.ni-identity.v1+json',
        'Accept': 'application/vnd.ni-identity.v1+json',
        'Authorization': 'Basic ' + apiKey
      }
    });

    if (!tokenRes.ok) {
      const errText = await tokenRes.text();
      // Update pending booking to failed
      if (supabase) {
        try {
          await supabase.from('bookings')
            .update({ booking_status: 'cancelled', payment_status: 'payment_failed' })
            .eq('booking_number', bookingNumber);
        } catch (_) {}
      }
      return res.status(502).json({ 
        success: false, 
        error: 'N-Genius Identity Auth Error: ' + errText 
      });
    }

    const { access_token } = await tokenRes.json();

    // 3. Build Redirect & Cancel Callbacks
    // Network International strictly rejects http://, localhost, or 127.0.0.1
    let returnUrl = process.env.NGENIUS_REDIRECT_URL || 'https://ticketmahal.com/payment/callback';
    if (redirectUrl && redirectUrl.startsWith('https://') && !redirectUrl.includes('localhost') && !redirectUrl.includes('127.0.0.1')) {
      returnUrl = redirectUrl;
    }
    const separator = returnUrl.includes('?') ? '&' : '?';
    const callbackWithParams = `${returnUrl}${separator}booking=${bookingNumber}&ref=${orderRef}`;
    const cancelWithParams = `${returnUrl}${separator}booking=${bookingNumber}&cancelled=true`;

    // 4. Create Order on N-Genius Transactions API
    const firstName = customerInfo.name?.split(' ')[0] || 'Customer';
    const lastName = customerInfo.name?.split(' ').slice(1).join(' ') || 'Guest';

    const orderPayload = {
      action: 'PURCHASE',
      amount: {
        currencyCode: currency,
        value: amountInFils
      },
      language: 'en',
      merchantOrderReference: orderRef,
      emailAddress: cleanCustomerEmail,
      billingAddress: {
        firstName,
        lastName,
        address1: 'Dubai',
        city: 'Dubai',
        countryCode: 'AE'
      },
      merchantAttributes: {
        redirectUrl: callbackWithParams,
        cancelUrl: cancelWithParams
      }
    };

    // Safe server-side request diagnostic logging (no secrets or sensitive data)
    console.log('[N-Genius Diagnostic - Request]', {
      environment: ngeniusEnv,
      apiBaseUrl,
      outletId,
      currency: orderPayload.amount.currencyCode,
      amountInMinorUnits: orderPayload.amount.value,
      action: orderPayload.action,
      merchantOrderReference: orderPayload.merchantOrderReference,
      redirectUrl: orderPayload.merchantAttributes?.redirectUrl
    });

    const orderRes = await fetch(`${apiBaseUrl}/transactions/outlets/${outletId}/orders`, {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + access_token,
        'Content-Type': 'application/vnd.ni-payment.v2+json',
        'Accept': 'application/vnd.ni-payment.v2+json'
      },
      body: JSON.stringify(orderPayload)
    });

    const orderData = await orderRes.json();

    // Safe server-side response diagnostic logging
    console.log('[N-Genius Diagnostic - Response]', {
      httpStatus: orderRes.status,
      ok: orderRes.ok,
      errorCode: orderData.errors?.[0]?.errorCode || orderData.code,
      errorMessage: orderData.errors?.[0]?.message || orderData.message,
      errorDomain: orderData.errors?.[0]?.domain,
      reference: orderData.reference || null,
      hasPaymentUrl: Boolean(orderData._links?.payment?.href)
    });

    if (!orderRes.ok) {
      const errorMsg = orderData.errors?.[0]?.message || orderData.message || 'N-Genius order creation rejected';
      if (supabase) {
        try {
          await supabase.from('bookings')
            .update({ booking_status: 'cancelled', payment_status: 'payment_failed' })
            .eq('booking_number', bookingNumber);
        } catch (_) {}
      }
      return res.status(orderRes.status).json({ 
        success: false, 
        error: errorMsg, 
        raw: orderData,
        bookingNumber 
      });
    }

    const paymentUrl = orderData._links?.payment?.href || orderData._links?.['tenant-brand-payment-url']?.href;
    const gatewayOrderRef = orderData.reference || orderRef;

    if (!paymentUrl) {
      return res.status(502).json({
        success: false,
        error: 'N-Genius did not return a valid hosted payment URL.'
      });
    }

    // Save gateway reference on pending booking
    if (supabase) {
      try {
        await supabase.from('bookings')
          .update({ payment_ref: gatewayOrderRef })
          .eq('booking_number', bookingNumber);
      } catch (_) {}
    }

    return res.status(200).json({
      success: true,
      paymentUrl,
      orderRef: gatewayOrderRef,
      bookingNumber,
      totalAmount,
      currency
    });

  } catch (e) {
    console.error('N-Genius Order API Server Exception:', e);
    return res.status(500).json({ success: false, error: e.message });
  }
}
