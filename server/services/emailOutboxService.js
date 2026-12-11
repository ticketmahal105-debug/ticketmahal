import {
  getAllEmailOutboxFromStore,
  getEmailOutboxByIdempotencyKey,
  upsertEmailOutboxItemToStore,
  recordEmailLogToStore,
  saveBookingToStore,
  getBookingFromStore,
  getAllTicketsFromStore,
  recordActivityToStore
} from './persistenceService.js';

const BACKOFF_SCHEDULE_MS = [30 * 1000, 2 * 60 * 1000, 10 * 60 * 1000, 30 * 60 * 1000];

/**
 * Classifies whether a Resend API/recipient error is permanent (no automatic retries) or transient (safe backoff retry).
 */
export function isPermanentEmailFailure({ httpStatus = null, errorMessage = '', reason = '' } = {}) {
  const combined = `${String(errorMessage || '')} ${String(reason || '')}`.toLowerCase();
  if (
    reason === 'INVALID_RECIPIENT' ||
    reason === 'RESEND_API_KEY_NOT_SET' ||
    combined.includes('invalid recipient') ||
    combined.includes('invalid email') ||
    combined.includes('validation_error') ||
    combined.includes('domain is not verified') ||
    combined.includes('only send testing emails') ||
    combined.includes('bounced') ||
    combined.includes('suppressed') ||
    combined.includes('mailbox unavailable')
  ) {
    return true;
  }
  if (httpStatus && httpStatus >= 400 && httpStatus < 500 && httpStatus !== 429 && httpStatus !== 408) {
    return true;
  }
  return false;
}

function getBackoffMs(attemptCount) {
  const idx = Math.max(0, Math.min(BACKOFF_SCHEDULE_MS.length - 1, Number(attemptCount || 1) - 1));
  return BACKOFF_SCHEDULE_MS[idx];
}

async function syncOutboxToSupabase(supabase, record) {
  if (!supabase || !record?.idempotency_key) return;
  try {
    await supabase.from('email_outbox').upsert([{
      idempotency_key: record.idempotency_key,
      booking_number: record.booking_number,
      notification_type: record.notification_type || 'booking_confirmation',
      recipient_email: record.recipient_email,
      sender_address: record.sender_address || null,
      subject: record.subject || null,
      status: record.status,
      attempt_count: record.attempt_count || 0,
      max_attempts: record.max_attempts || 4,
      next_retry_at: record.next_retry_at || null,
      provider_message_id: record.provider_message_id || null,
      last_error: record.last_error || null,
      permanent_failure: Boolean(record.permanent_failure),
      is_demo: Boolean(record.is_demo),
      queued_at: record.queued_at,
      sent_at: record.sent_at || null,
      accepted_at: record.accepted_at || null,
      delivered_at: record.delivered_at || null,
      bounced_at: record.bounced_at || null,
      updated_at: new Date().toISOString(),
    }], { onConflict: 'idempotency_key' });
  } catch (_) {}
}

/**
 * Persistently enqueues a confirmation email task and dispatches it synchronously within the server lifecycle
 * (never fire-and-forget), with controlled fast retry on transient blips and duplicate-idempotency protection.
 */
export async function enqueueAndDispatchConfirmationEmail({
  booking,
  tickets = [],
  event,
  customerEmail,
  customerName,
  showtime,
  paymentMode = 'demo',
  guestAccessToken,
  sendFn,
  supabase = null,
}) {
  if (!booking?.booking_number || typeof sendFn !== 'function') {
    return { sent: false, status: 'failed', reason: 'MISSING_BOOKING_OR_SENDER' };
  }

  const idemKey = `confirm:${booking.booking_number}`;
  const existing = getEmailOutboxByIdempotencyKey(idemKey);
  if (existing && (existing.status === 'accepted' || existing.status === 'delivered')) {
    return {
      sent: true,
      skippedDuplicate: true,
      status: existing.status,
      id: existing.provider_message_id,
      messageId: existing.provider_message_id,
      queuedAt: existing.queued_at,
      sentAt: existing.sent_at,
      acceptedAt: existing.accepted_at,
    };
  }

  const nowIso = new Date().toISOString();
  const isDemo = paymentMode === 'demo';
  const subject = isDemo
    ? 'Demo Booking Confirmed — Your E-Tickets Are Ready | Ticket Mahal'
    : 'Booking Confirmed — Your E-Tickets Are Ready | Ticket Mahal';

  let outboxRecord = upsertEmailOutboxItemToStore({
    idempotency_key: idemKey,
    booking_number: booking.booking_number,
    notification_type: 'booking_confirmation',
    recipient_email: customerEmail || '',
    subject,
    status: 'processing',
    is_demo: isDemo,
    queued_at: existing?.queued_at || nowIso,
    attempt_count: existing?.attempt_count || 0,
    max_attempts: 4,
    payload_snapshot: {
      customerName,
      showtime,
      paymentMode,
      guestAccessToken,
      eventId: event?.id || booking.event_id,
    },
  });
  await syncOutboxToSupabase(supabase, outboxRecord);

  // Attempt dispatch with 1 immediate fast transient retry (400ms) inside server execution window
  let finalResult = { sent: false, reason: 'UNKNOWN' };
  const maxInlineTries = 2;

  for (let tryNum = 1; tryNum <= maxInlineTries; tryNum++) {
    const attemptCount = (outboxRecord.attempt_count || 0) + 1;
    const attemptSentIso = new Date().toISOString();

    finalResult = await sendFn({
      customerEmail,
      customerName,
      event,
      showtime,
      booking,
      tickets,
      paymentMode,
      guestAccessToken,
    });

    if (finalResult?.sent) {
      const acceptedIso = new Date().toISOString();
      const msgId = finalResult.id || finalResult.messageId || null;
      outboxRecord = upsertEmailOutboxItemToStore({
        ...outboxRecord,
        status: 'accepted',
        attempt_count: attemptCount,
        provider_message_id: msgId,
        sent_at: attemptSentIso,
        accepted_at: acceptedIso,
        next_retry_at: null,
        last_error: null,
        permanent_failure: false,
      });
      await syncOutboxToSupabase(supabase, outboxRecord);

      recordEmailLogToStore({
        type: isDemo ? 'demo_booking_confirmation' : 'booking_confirmation',
        booking_reference: booking.booking_number,
        recipient: customerEmail,
        requested_by: 'System Checkout',
        provider: 'resend',
        resend_message_id: msgId,
        status: 'accepted',
        ticket_count: tickets.length,
        sent_at: attemptSentIso,
        accepted_at: acceptedIso,
      });

      return {
        ...finalResult,
        sent: true,
        status: 'accepted',
        id: msgId,
        messageId: msgId,
        queuedAt: outboxRecord.queued_at,
        sentAt: attemptSentIso,
        acceptedAt: acceptedIso,
        attemptCount,
      };
    }

    const permanent = isPermanentEmailFailure({
      httpStatus: finalResult?.httpStatus || null,
      errorMessage: finalResult?.error || '',
      reason: finalResult?.reason || '',
    });

    if (permanent || tryNum === maxInlineTries) {
      const errMsg = finalResult?.error || finalResult?.reason || 'Email provider delivery attempt failed.';
      const canRetryLater = !permanent && attemptCount < (outboxRecord.max_attempts || 4);
      const nextRetryIso = canRetryLater
        ? new Date(Date.now() + getBackoffMs(attemptCount)).toISOString()
        : null;

      outboxRecord = upsertEmailOutboxItemToStore({
        ...outboxRecord,
        status: canRetryLater ? 'delayed' : 'failed',
        attempt_count: attemptCount,
        sent_at: attemptSentIso,
        last_error: String(errMsg).slice(0, 400),
        permanent_failure: Boolean(permanent),
        next_retry_at: nextRetryIso,
      });
      await syncOutboxToSupabase(supabase, outboxRecord);

      recordEmailLogToStore({
        type: isDemo ? 'demo_booking_confirmation' : 'booking_confirmation',
        booking_reference: booking.booking_number,
        recipient: customerEmail || 'MISSING',
        requested_by: 'System Checkout',
        provider: 'resend',
        resend_message_id: null,
        status: outboxRecord.status,
        failure_reason: outboxRecord.last_error,
        ticket_count: tickets.length,
      });

      recordActivityToStore({
        id: `act-mailfail-${Date.now()}`,
        timestamp: new Date().toISOString(),
        action: canRetryLater ? 'email_delayed_retry_queued' : 'email_delivery_failed',
        customer: customerName || 'Guest',
        email: customerEmail || '—',
        event: event?.title || event?.event_name || 'Ticket Mahal Event',
        bookingReference: booking.booking_number,
        status: 'failed',
        details: `Confirmation email ${outboxRecord.status} (attempt ${attemptCount}): ${outboxRecord.last_error}`,
      });

      return {
        sent: false,
        status: outboxRecord.status,
        queuedForRetry: canRetryLater,
        permanentFailure: Boolean(permanent),
        nextRetryAt: nextRetryIso,
        attemptCount,
        queuedAt: outboxRecord.queued_at,
        sentAt: attemptSentIso,
        error: outboxRecord.last_error,
      };
    }

    // Brief 400ms backoff before fast inline retry on transient failure
    outboxRecord = upsertEmailOutboxItemToStore({ ...outboxRecord, attempt_count: attemptCount });
    await new Promise((r) => setTimeout(r, 400));
  }

  return finalResult;
}

/**
 * Drains due delayed/pending outbox items safely (never creates duplicate bookings or tickets).
 */
export async function processDueEmailOutbox({ sendFn, getEventFn, supabase = null, nowMs = Date.now() }) {
  if (typeof sendFn !== 'function') return { processed: 0, succeeded: 0, failed: 0 };
  const all = getAllEmailOutboxFromStore();
  const due = all.filter((item) => {
    if (!item || item.permanent_failure) return false;
    if (item.status !== 'pending' && item.status !== 'delayed') return false;
    if ((item.attempt_count || 0) >= (item.max_attempts || 4)) return false;
    if (item.next_retry_at && Date.parse(item.next_retry_at) > nowMs) return false;
    return true;
  });

  let succeeded = 0;
  let failed = 0;
  for (const item of due.slice(0, 10)) {
    const booking = getBookingFromStore(item.booking_number);
    if (!booking || booking.booking_status === 'cancelled') {
      upsertEmailOutboxItemToStore({ ...item, status: 'failed', permanent_failure: true, last_error: 'Booking cancelled or missing.' });
      failed += 1;
      continue;
    }
    const tickets = getAllTicketsFromStore().filter((t) => t.booking_reference === booking.booking_number);
    const snap = item.payload_snapshot || {};
    const event = getEventFn ? await getEventFn(booking.event_id, supabase) : (booking.events || {});

    const attemptCount = (item.attempt_count || 0) + 1;
    const sentIso = new Date().toISOString();
    const res = await sendFn({
      customerEmail: item.recipient_email || booking.customer_email,
      customerName: snap.customerName || booking.customer_name,
      event: event || booking.events || { title: 'Ticket Mahal Event' },
      showtime: snap.showtime || booking.showtime || '07:30 PM',
      booking,
      tickets,
      paymentMode: snap.paymentMode || booking.payment_mode || 'demo',
      guestAccessToken: snap.guestAccessToken || booking.access_token,
    });

    if (res?.sent) {
      const msgId = res.id || res.messageId || null;
      const acceptedIso = new Date().toISOString();
      const updated = upsertEmailOutboxItemToStore({
        ...item,
        status: 'accepted',
        attempt_count: attemptCount,
        provider_message_id: msgId,
        sent_at: sentIso,
        accepted_at: acceptedIso,
        next_retry_at: null,
        last_error: null,
      });
      await syncOutboxToSupabase(supabase, updated);
      booking.confirmation_email_status = 'accepted';
      booking.confirmation_email_sent_at = booking.confirmation_email_sent_at || sentIso;
      booking.confirmation_email_accepted_at = acceptedIso;
      booking.confirmation_email_attempts = attemptCount;
      booking.confirmation_email_error = null;
      booking.last_resend_id = msgId;
      saveBookingToStore(booking);
      succeeded += 1;
    } else {
      const permanent = isPermanentEmailFailure({ httpStatus: res?.httpStatus, errorMessage: res?.error, reason: res?.reason });
      const exhausted = permanent || attemptCount >= (item.max_attempts || 4);
      const nextRetryIso = exhausted ? null : new Date(nowMs + getBackoffMs(attemptCount)).toISOString();
      const updated = upsertEmailOutboxItemToStore({
        ...item,
        status: exhausted ? 'failed' : 'delayed',
        attempt_count: attemptCount,
        sent_at: sentIso,
        permanent_failure: Boolean(permanent),
        next_retry_at: nextRetryIso,
        last_error: res?.error || res?.reason || 'Retry attempt failed',
      });
      await syncOutboxToSupabase(supabase, updated);
      booking.confirmation_email_status = updated.status;
      booking.confirmation_email_attempts = attemptCount;
      booking.confirmation_email_error = updated.last_error;
      saveBookingToStore(booking);
      failed += 1;
    }
  }

  return { processed: due.slice(0, 10).length, succeeded, failed };
}
