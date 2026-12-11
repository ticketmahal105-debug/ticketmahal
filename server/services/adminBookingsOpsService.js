import crypto from 'crypto';
import {
  getAllBookingsFromStore,
  getAllTicketsFromStore,
  saveBookingToStore,
  recordEmailLogToStore,
  updateEmailLogStatusInStore,
  updateEmailOutboxByProviderId,
  recordActivityToStore
} from './persistenceService.js';
import {
  getSupabaseAdmin,
  getAuthoritativeEventRecord,
  sendConfirmationEmail,
  serverBookingRegistry,
  serverBookingTicketsMap
} from './fulfillmentService.js';
import { releaseSeatsOnCancel } from '../../api/seat-hold.js';
import { formatGstDate, formatGstTime, formatGstDateTime } from '../../src/utils/dateUtils.js';
import { formatAed } from '../../src/utils/pricingUtils.js';
import { PRODUCTION_ORIGIN } from '../../src/utils/shareUtils.js';
import { isSuperAdminRole } from '../../src/utils/rbacUtils.js';
import {
  maskEmailAddress,
  evaluateCancellationEligibility,
  resolveProductionAssetUrl
} from '../../src/utils/cancellationUtils.js';
import { checkRateLimit, incrementRateLimit } from './adminAuthService.js';

function isBookingDemo(b) {
  return Boolean(
    b?.payment_status === 'demo_paid' ||
    b?.payment_provider === 'demo' ||
    b?.payment_mode === 'demo'
  );
}

function getResendFromAddress() {
  return process.env.RESEND_FROM_EMAIL || process.env.FROM_EMAIL || 'Ticket Mahal <tickets@ticketmahal.ae>';
}

function verifyBookingOwnership(booking, user) {
  if (!booking || !user) return false;
  if (booking.user_id && user.id && booking.user_id === user.id) return true;
  const bEmail = String(booking.customer_email || booking.profiles?.email || '').trim().toLowerCase();
  const uEmail = String(user.email || '').trim().toLowerCase();
  return Boolean(bEmail && uEmail && bEmail === uEmail);
}

async function sendResendEmail({ to, subject, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey || !to) {
    return { sent: false, status: 'failed', reason: !apiKey ? 'RESEND_API_KEY not configured' : 'Missing recipient email' };
  }
  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        from: getResendFromAddress(),
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { sent: false, status: 'failed', reason: data?.message || 'Resend API rejected request' };
    }
    return { sent: true, status: 'accepted', id: data.id };
  } catch (err) {
    return { sent: false, status: 'failed', reason: err.message };
  }
}

async function sendOwnerOperationalNotification({ subject, headline, booking, event, reason, isDemo }) {
  const ownerEmail = process.env.OWNER_NOTIFICATION_EMAIL;
  if (!ownerEmail || !process.env.RESEND_API_KEY) {
    return { sent: false, status: 'skipped', reason: 'OWNER_NOTIFICATION_EMAIL or RESEND_API_KEY not configured' };
  }
  const eventTitle = event?.event_name || booking?.events?.event_name || 'Ticket Mahal Event';
  const html = `
  <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#FAF6EE;padding:20px;color:#292725;">
    <div style="max-width:580px;margin:0 auto;background:#FFFFFF;border:1px solid #EDE3D5;border-radius:14px;padding:24px;">
      <h2 style="margin:0 0 8px;color:#7A1F2B;font-family:Georgia,serif;">${headline}</h2>
      <p style="font-size:13px;color:#52504E;margin:0 0 14px;">Booking #<strong>${booking.booking_number}</strong> &bull; ${isDemo ? 'DEMO BOOKING' : 'LIVE BOOKING'}</p>
      <div style="background:#FAF6EE;border:1px solid #EDE3D5;border-radius:10px;padding:14px;font-size:13px;line-height:1.7;">
        <div><strong>Event:</strong> ${eventTitle}</div>
        <div><strong>Customer:</strong> ${booking.customer_name || 'Guest'} (${booking.customer_email || '—'})</div>
        <div><strong>Amount:</strong> ${formatAed(booking.total_amount)}</div>
        <div><strong>Reason / Details:</strong> ${reason || '—'}</div>
        <div><strong>Timestamp (GST):</strong> ${formatGstDateTime(new Date().toISOString())}</div>
      </div>
      <p style="margin-top:16px;font-size:12px;"><a href="${PRODUCTION_ORIGIN}/admin/bookings/${encodeURIComponent(booking.booking_number)}" style="color:#7A1F2B;font-weight:bold;">Open Booking in Admin Workspace &rarr;</a></p>
    </div>
  </body></html>`;
  return await sendResendEmail({ to: ownerEmail, subject, html });
}

async function resolveTargetBookingAndTickets(bookingNumber, supabase) {
  let targetBooking = getAllBookingsFromStore().find(
    (b) =>
      (bookingNumber && b.booking_number === bookingNumber) ||
      (bookingNumber && b.id === bookingNumber)
  ) || serverBookingRegistry.get(bookingNumber);

  const resolvedNumber = targetBooking?.booking_number || bookingNumber;
  const resolvedBookingId = targetBooking?.id;
  let targetTickets = getAllTicketsFromStore().filter(
    (t) =>
      (resolvedNumber && t.booking_reference === resolvedNumber) ||
      (resolvedBookingId && t.booking_id && t.booking_id === resolvedBookingId)
  );
  if (targetTickets.length === 0 && serverBookingTicketsMap.has(targetBooking?.booking_number || bookingNumber)) {
    targetTickets = serverBookingTicketsMap.get(targetBooking?.booking_number || bookingNumber);
  }

  if (supabase) {
    try {
      if (!targetBooking) {
        const { data } = await supabase
          .from('bookings')
          .select('*')
          .or(`booking_number.eq.${bookingNumber},id.eq.${bookingNumber}`)
          .maybeSingle();
        if (data) targetBooking = data;
      }
      if (targetBooking && targetTickets.length === 0) {
        const { data: tList } = await supabase
          .from('tickets')
          .select('*')
          .eq('booking_reference', targetBooking.booking_number);
        if (Array.isArray(tList) && tList.length > 0) targetTickets = tList;
      }
    } catch (_) {}
  }

  return { booking: targetBooking, tickets: targetTickets };
}

async function sendCancellationNotificationEmail({ booking, event, tickets = [], reason, isDemo, simulatedRefunded }) {
  const toEmail = booking?.customer_email || booking?.profiles?.email;
  if (!toEmail) {
    return { sent: false, status: 'failed', reason: 'Missing recipient email' };
  }

  const eventTitle = event?.event_name || booking?.events?.event_name || 'Ticket Mahal Event';
  const eventDate = event?.event_date || booking?.events?.event_date;
  const ticketsSummary = (tickets || []).length > 0
    ? tickets.map((t) => `${t.ticket_number}${t.seat ? ` (Seat ${t.seat})` : ''}`).join(', ')
    : (booking.seats ? `Seats: ${booking.seats}` : `${booking.quantity || 1} ticket(s)`);

  const refundHeadline = isDemo ? 'Demo Booking Cancellation' : 'Refund & Settlement Status';
  const refundNote = isDemo
    ? (simulatedRefunded
        ? 'Your demonstration booking has been cancelled and marked as a simulated demo refund. No actual payment was collected, and no money has been transferred.'
        : 'Your demonstration booking has been cancelled. No actual payment was collected, and no money has been transferred.')
    : `Refund Status: ${(booking.refund_status || 'not_requested').replace(/_/g, ' ').toUpperCase()}. Live payment gateway refunds (N-Genius) are processed separately according to the event Refund Policy after settlement verification.`;

  const html = `
  <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#FAF6EE;padding:24px;color:#292725;">
    <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #EDE3D5;border-radius:16px;overflow:hidden;">
      <div style="background:#7A1F2B;padding:22px 28px;color:#FFFFFF;">
        <div style="font-family:Georgia,serif;font-size:20px;font-weight:bold;color:#F5A300;letter-spacing:1px;">TICKET MAHAL</div>
        <h2 style="margin:6px 0 0;font-family:Georgia,serif;font-size:22px;">Booking Cancellation Confirmation</h2>
      </div>
      <div style="padding:26px 28px;">
        <p style="margin:0 0 12px;font-size:13px;color:#52504E;">Booking Reference: <strong>${booking.booking_number}</strong>${isDemo ? ' &bull; <strong>DEMO RESERVATION</strong>' : ''}</p>
        <p style="font-size:14px;line-height:1.6;">Dear ${booking.customer_name || 'Valued Guest'},</p>
        <p style="font-size:14px;line-height:1.6;">Your booking for <strong>${eventTitle}</strong> has been officially <strong>cancelled</strong>. All associated E-Tickets and QR passes listed below are permanently invalidated and are no longer valid for admission.</p>
        <div style="background:#FAF6EE;border:1px solid #EDE3D5;border-radius:12px;padding:16px;margin:16px 0;font-size:13px;line-height:1.7;">
          <div><strong>Event:</strong> ${eventTitle}</div>
          <div><strong>Event Date:</strong> ${eventDate ? formatGstDate(eventDate) : '—'}</div>
          <div><strong>Cancelled Tickets:</strong> ${ticketsSummary}</div>
          <div><strong>Cancellation Status:</strong> Cancelled (Admission Invalid)</div>
          <div><strong>Reason:</strong> ${reason || 'Cancelled by Administrator'}</div>
          <div><strong>Original Booking Total:</strong> ${formatAed(booking.total_amount)}</div>
          <div><strong>Cancelled At (GST):</strong> ${formatGstDateTime(booking.cancelled_at || new Date().toISOString())}</div>
        </div>
        <div style="font-size:12px;color:#7A1F2B;background:#FFFDF8;border:1px solid #F5A300;border-radius:10px;padding:12px;line-height:1.6;">
          <strong>${refundHeadline}:</strong> ${refundNote}
        </div>
        <p style="font-size:12px;color:#787572;margin-top:20px;">Need assistance? Contact <a href="mailto:support@ticketmahal.com" style="color:#7A1F2B;">support@ticketmahal.com</a> or visit <a href="${PRODUCTION_ORIGIN}/contact" style="color:#7A1F2B;">ticketmahal.com/contact</a>.</p>
      </div>
    </div>
  </body></html>`;

  return await sendResendEmail({
    to: toEmail,
    subject: 'Booking Cancellation Confirmation | Ticket Mahal',
    html,
  });
}

async function sendCancellationRequestReceivedEmail({ booking, event, tickets = [], reason, isDemo }) {
  const toEmail = booking?.customer_email || booking?.profiles?.email;
  if (!toEmail) return { sent: false, status: 'failed', reason: 'Missing recipient email' };
  const eventTitle = event?.event_name || booking?.events?.event_name || 'Ticket Mahal Event';
  const ticketsSummary = (tickets || []).length > 0
    ? tickets.map((t) => `${t.ticket_number}${t.seat ? ` (Seat ${t.seat})` : ''}`).join(', ')
    : `${booking.quantity || 1} ticket(s)`;

  const html = `
  <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#FAF6EE;padding:24px;color:#292725;">
    <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #EDE3D5;border-radius:16px;overflow:hidden;">
      <div style="background:#2D181E;padding:22px 28px;color:#FFFFFF;">
        <div style="font-family:Georgia,serif;font-size:20px;font-weight:bold;color:#F5A300;">TICKET MAHAL</div>
        <h2 style="margin:6px 0 0;font-family:Georgia,serif;font-size:21px;">Cancellation Request Received</h2>
      </div>
      <div style="padding:26px 28px;">
        <p style="font-size:14px;line-height:1.6;">Dear ${booking.customer_name || 'Valued Guest'},</p>
        <p style="font-size:14px;line-height:1.6;">We have received your cancellation request for booking <strong>#${booking.booking_number}</strong> (${eventTitle})${isDemo ? ' [DEMO]' : ''}.</p>
        <p style="font-size:13px;background:#FFFDF8;border:1px solid #F5A300;border-radius:10px;padding:12px;color:#7A1F2B;">
          <strong>Pending Review:</strong> Your booking has <strong>not</strong> been cancelled yet. Our support team will review eligibility against the event's cancellation policy and notify you once approved or declined.
        </p>
        <div style="background:#FAF6EE;border:1px solid #EDE3D5;border-radius:12px;padding:16px;margin:16px 0;font-size:13px;line-height:1.7;">
          <div><strong>Tickets Included:</strong> ${ticketsSummary}</div>
          <div><strong>Booking Total:</strong> ${formatAed(booking.total_amount)}</div>
          <div><strong>Submitted Reason:</strong> ${reason || 'Customer request'}</div>
          <div><strong>Requested At (GST):</strong> ${formatGstDateTime(new Date().toISOString())}</div>
        </div>
        <p style="font-size:12px;color:#787572;">Questions? Reply or contact <a href="mailto:support@ticketmahal.com" style="color:#7A1F2B;">support@ticketmahal.com</a>.</p>
      </div>
    </div>
  </body></html>`;

  return await sendResendEmail({
    to: toEmail,
    subject: 'Cancellation Request Received | Ticket Mahal',
    html,
  });
}

async function sendCancellationRejectedEmail({ booking, event, reason }) {
  const toEmail = booking?.customer_email || booking?.profiles?.email;
  if (!toEmail) return { sent: false, status: 'failed', reason: 'Missing recipient email' };
  const eventTitle = event?.event_name || booking?.events?.event_name || 'Ticket Mahal Event';

  const html = `
  <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#FAF6EE;padding:24px;color:#292725;">
    <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #EDE3D5;border-radius:16px;overflow:hidden;">
      <div style="background:#7A1F2B;padding:22px 28px;color:#FFFFFF;">
        <div style="font-family:Georgia,serif;font-size:20px;font-weight:bold;color:#F5A300;">TICKET MAHAL</div>
        <h2 style="margin:6px 0 0;font-family:Georgia,serif;font-size:21px;">Cancellation Request Update</h2>
      </div>
      <div style="padding:26px 28px;">
        <p style="font-size:14px;line-height:1.6;">Dear ${booking.customer_name || 'Valued Guest'},</p>
        <p style="font-size:14px;line-height:1.6;">Your cancellation request for booking <strong>#${booking.booking_number}</strong> (${eventTitle}) could not be approved under the event's cancellation policy.</p>
        <div style="background:#FAF6EE;border:1px solid #EDE3D5;border-radius:12px;padding:16px;margin:16px 0;font-size:13px;line-height:1.7;">
          <div><strong>Request Status:</strong> Declined</div>
          <div><strong>Booking Status:</strong> Confirmed — Your original E-Tickets remain active for admission</div>
          <div><strong>Review Reason:</strong> ${reason}</div>
        </div>
        <p style="font-size:12px;color:#787572;">Contact <a href="mailto:support@ticketmahal.com" style="color:#7A1F2B;">support@ticketmahal.com</a> for further assistance.</p>
      </div>
    </div>
  </body></html>`;

  return await sendResendEmail({
    to: toEmail,
    subject: 'Cancellation Request Update | Ticket Mahal',
    html,
  });
}

async function sendRefundConfirmationEmail({ booking, event, isDemo, refundAmount, refundStatus }) {
  const toEmail = booking?.customer_email || booking?.profiles?.email;
  if (!toEmail) return { sent: false, status: 'failed', reason: 'Missing recipient email' };
  if (!isDemo && refundStatus !== 'refunded') {
    return { sent: false, status: 'skipped', reason: 'Refund confirmation email only dispatches for verified or simulated demo refunds.' };
  }
  const eventTitle = event?.event_name || booking?.events?.event_name || 'Ticket Mahal Event';

  const html = `
  <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;background:#FAF6EE;padding:24px;color:#292725;">
    <div style="max-width:600px;margin:0 auto;background:#FFFFFF;border:1px solid #EDE3D5;border-radius:16px;overflow:hidden;">
      <div style="background:#7A1F2B;padding:22px 28px;color:#FFFFFF;">
        <div style="font-family:Georgia,serif;font-size:20px;font-weight:bold;color:#F5A300;">TICKET MAHAL</div>
        <h2 style="margin:6px 0 0;font-family:Georgia,serif;font-size:21px;">${isDemo ? 'Demo Refund Notification' : 'Refund Confirmation'}</h2>
      </div>
      <div style="padding:26px 28px;">
        <p style="font-size:14px;line-height:1.6;">Dear ${booking.customer_name || 'Valued Guest'},</p>
        ${isDemo
          ? `<p style="font-size:13px;background:#FFFDF8;border:1px solid #F5A300;border-radius:10px;padding:12px;color:#7A1F2B;"><strong>Demo Booking Cancellation:</strong> Your demonstration booking has been cancelled and a simulated demo refund status was recorded. No actual payment was collected, and no money has been transferred.</p>`
          : `<p style="font-size:14px;line-height:1.6;">A verified refund has been processed for your Ticket Mahal booking <strong>#${booking.booking_number}</strong> (${eventTitle}).</p>`}
        <div style="background:#FAF6EE;border:1px solid #EDE3D5;border-radius:12px;padding:16px;margin:16px 0;font-size:13px;line-height:1.7;">
          <div><strong>Booking Reference:</strong> ${booking.booking_number}</div>
          <div><strong>Original Total Paid:</strong> ${formatAed(booking.total_amount)}</div>
          <div><strong>${isDemo ? 'Simulated Refund Value' : 'Verified Refund Amount'}:</strong> ${formatAed(refundAmount)}</div>
          <div><strong>Refund Reference:</strong> ${booking.payment_reference || `REF-${booking.booking_number}`}</div>
          <div><strong>Refund Status:</strong> ${isDemo ? 'Demo Refund Simulated' : 'Refunded'}</div>
          <div><strong>Payment Method:</strong> ${isDemo ? 'Demo Checkout (No Charge)' : (booking.payment_provider || 'N-Genius Online Payment')}</div>
          <div><strong>Updated At (GST):</strong> ${formatGstDateTime(new Date().toISOString())}</div>
        </div>
        <p style="font-size:12px;color:#787572;">Questions? Contact <a href="mailto:support@ticketmahal.com" style="color:#7A1F2B;">support@ticketmahal.com</a>.</p>
      </div>
    </div>
  </body></html>`;

  return await sendResendEmail({
    to: toEmail,
    subject: isDemo ? 'Demo Refund Notification | Ticket Mahal' : 'Refund Confirmation | Ticket Mahal',
    html,
  });
}

/**
 * QA #91: Authoritative booking cancellation (with checked-in guard, QR invalidation, inventory release, & audit trail).
 */
export async function executeAdminCancelBooking({
  bookingNumber,
  reason = 'Cancelled by administrator',
  releaseInventory = true,
  simulateDemoRefund = false,
  notifyCustomer = true,
  overrideCheckedIn = false,
  staff,
  supabase = null,
}) {
  if (!bookingNumber) return { statusCode: 400, success: false, error: 'Booking number is required.' };
  const db = supabase || getSupabaseAdmin();
  const { booking, tickets } = await resolveTargetBookingAndTickets(bookingNumber, db);

  if (!booking) return { statusCode: 404, success: false, error: 'Booking not found.' };
  if (booking.booking_status === 'cancelled' || booking.booking_status === 'refunded') {
    return { statusCode: 409, success: false, error: 'This booking has already been cancelled.' };
  }

  // Prevent ordinary cancellation of checked-in tickets unless super_admin explicitly overrides with reason
  const hasCheckedIn = (tickets || []).some(
    (t) => t.status === 'used' || t.status === 'checked_in' || Boolean(t.checked_in_at || t.used_at)
  );
  if (hasCheckedIn && (!overrideCheckedIn || !isSuperAdminRole(staff?.role))) {
    return {
      statusCode: 409,
      success: false,
      code: 'CHECKED_IN_TICKETS_EXIST',
      error: 'One or more tickets in this booking have already been checked in. Super Admin override is required to cancel.',
    };
  }

  const nowIso = new Date().toISOString();
  const demo = isBookingDemo(booking);
  const nextRefundStatus = demo
    ? (simulateDemoRefund ? 'demo_refunded' : 'not_requested')
    : (booking.refund_status || 'not_requested');

  const updatedBooking = {
    ...booking,
    booking_status: 'cancelled',
    cancellation_status: 'approved',
    cancellation_reviewed_at: nowIso,
    cancellation_reviewed_by: staff?.email || staff?.name || 'Admin',
    cancelled_at: nowIso,
    cancelled_by: staff?.email || staff?.name || 'Admin',
    cancellation_reason: reason,
    inventory_released: Boolean(releaseInventory),
    refund_status: nextRefundStatus,
    ...(demo && simulateDemoRefund ? { refund_amount: Number(booking.total_amount || 0), simulated_refund: true } : {}),
  };

  const updatedTickets = (tickets || []).map((t) => ({
    ...t,
    status: 'cancelled',
    cancelled_at: nowIso,
    invalidated_by: staff?.email || 'Admin',
  }));

  saveBookingToStore(updatedBooking, updatedTickets);
  if (updatedBooking.booking_number) {
    serverBookingRegistry.set(updatedBooking.booking_number, updatedBooking);
    serverBookingTicketsMap.set(updatedBooking.booking_number, updatedTickets);
  }

  // Release eligible seats/holds
  if (releaseInventory) {
    const seatsArr = typeof booking.seats === 'string'
      ? booking.seats.split(',').map((s) => s.trim().toUpperCase()).filter(Boolean)
      : (Array.isArray(booking.seats) ? booking.seats : []);
    if (seatsArr.length > 0 && booking.event_id) {
      releaseSeatsOnCancel({
        eventId: booking.event_id,
        showtime: booking.showtime,
        date: booking.events?.event_date,
        seats: seatsArr,
      });
    }
  }

  // Sync to Supabase
  if (db) {
    try {
      await db
        .from('bookings')
        .update({
          booking_status: 'cancelled',
          cancelled_at: nowIso,
          cancelled_by: updatedBooking.cancelled_by,
          cancellation_reason: reason,
          refund_status: nextRefundStatus,
        })
        .eq('booking_number', booking.booking_number);
    } catch (_) {
      try {
        await db.from('bookings').update({ booking_status: 'cancelled' }).eq('booking_number', booking.booking_number);
      } catch (_) {}
    }
    try {
      await db.from('tickets').update({ status: 'cancelled' }).eq('booking_reference', booking.booking_number);
    } catch (_) {}
  }

  const eventRecord = booking.event_id ? await getAuthoritativeEventRecord(booking.event_id, db) : null;

  let emailResult = { sent: false, status: 'skipped' };
  if (notifyCustomer) {
    emailResult = await sendCancellationNotificationEmail({
      booking: updatedBooking,
      event: eventRecord,
      tickets: updatedTickets,
      reason,
      isDemo: demo,
      simulatedRefunded: Boolean(demo && simulateDemoRefund),
    });
    recordEmailLogToStore({
      type: 'booking_cancelled',
      booking_reference: booking.booking_number,
      recipient: booking.customer_email || booking.profiles?.email || '—',
      requested_by: staff?.email || 'Admin',
      provider: 'resend',
      resend_message_id: emailResult.id || null,
      status: emailResult.status,
      failure_reason: emailResult.reason || null,
    });

    if (demo && simulateDemoRefund) {
      const refEmail = await sendRefundConfirmationEmail({
        booking: updatedBooking,
        event: eventRecord,
        isDemo: true,
        refundAmount: updatedBooking.refund_amount ?? updatedBooking.total_amount ?? 0,
        refundStatus: 'demo_refunded',
      });
      recordEmailLogToStore({
        type: 'demo_refund_notice',
        booking_reference: booking.booking_number,
        recipient: booking.customer_email || booking.profiles?.email || '—',
        requested_by: staff?.email || 'Admin',
        provider: 'resend',
        resend_message_id: refEmail.id || null,
        status: refEmail.status,
        failure_reason: refEmail.reason || null,
      });
    }
  }

  await sendOwnerOperationalNotification({
    subject: `[Owner Alert] Booking Cancelled #${booking.booking_number}${demo ? ' [DEMO]' : ''}`,
    headline: 'Booking Cancelled by Administrator',
    booking: updatedBooking,
    event: eventRecord,
    reason,
    isDemo: demo,
  });

  recordActivityToStore({
    id: `act-cancel-${Date.now()}`,
    timestamp: nowIso,
    action: 'booking_cancelled',
    customer: booking.customer_name || 'Guest',
    email: booking.customer_email || '',
    event: eventRecord?.event_name || booking.events?.event_name || 'Event',
    bookingReference: booking.booking_number,
    status: 'success',
    details: `Cancelled by ${staff?.email || 'Admin'} (${reason}). Inventory released: ${releaseInventory ? 'Yes' : 'No'}. Refund status: ${nextRefundStatus}.`,
  });

  return {
    statusCode: 200,
    success: true,
    booking: updatedBooking,
    tickets: updatedTickets,
    emailResult,
  };
}

/**
 * QA #91: Controlled refund status workflow preserving N-Genius ON HOLD protection.
 */
export async function executeAdminRefundUpdate({
  bookingNumber,
  nextStatus,
  refundAmount = null,
  notes = '',
  staff,
  supabase = null,
}) {
  if (!bookingNumber) return { statusCode: 400, success: false, error: 'Booking number is required.' };
  const db = supabase || getSupabaseAdmin();
  const { booking } = await resolveTargetBookingAndTickets(bookingNumber, db);
  if (!booking) return { statusCode: 404, success: false, error: 'Booking not found.' };

  const demo = isBookingDemo(booking);
  const allowedLive = new Set(['not_requested', 'requested', 'pending', 'failed']);
  if (!demo && nextStatus === 'refunded') {
    return {
      statusCode: 403,
      success: false,
      code: 'NGENIUS_ON_HOLD',
      error: 'Live N-Genius payment gateway refunds are ON HOLD. Live bookings cannot be marked as refunded without verified gateway settlement confirmation.',
    };
  }
  if (!demo && !allowedLive.has(nextStatus)) {
    return { statusCode: 400, success: false, error: `Invalid live refund state "${nextStatus}".` };
  }

  const finalStatus = demo ? (nextStatus === 'refunded' || nextStatus === 'demo_refunded' ? 'demo_refunded' : nextStatus) : nextStatus;
  const maxTotal = Number(booking.total_amount || 0);
  const numericAmount = refundAmount !== null && refundAmount !== undefined
    ? Math.max(0, Math.min(maxTotal, Number(refundAmount) || 0))
    : maxTotal;

  const updatedBooking = {
    ...booking,
    refund_status: finalStatus,
    refund_amount: numericAmount,
    refund_notes: notes || booking.refund_notes || '',
    refund_updated_at: new Date().toISOString(),
    refund_updated_by: staff?.email || 'Admin',
    ...(demo && finalStatus === 'demo_refunded' ? { simulated_refund: true } : {}),
  };

  saveBookingToStore(updatedBooking);
  serverBookingRegistry.set(updatedBooking.booking_number, updatedBooking);

  if (db) {
    try {
      await db.from('bookings').update({
        refund_status: finalStatus,
        refund_amount: numericAmount,
      }).eq('booking_number', booking.booking_number);
    } catch (_) {}
  }

  recordActivityToStore({
    id: `act-ref-${Date.now()}`,
    timestamp: new Date().toISOString(),
    action: demo && finalStatus === 'demo_refunded' ? 'demo_refund_recorded' : 'refund_status_updated',
    customer: booking.customer_name || 'Guest',
    email: booking.customer_email || '',
    event: booking.events?.event_name || 'Event',
    bookingReference: booking.booking_number,
    status: 'success',
    details: `${demo ? 'DEMO' : 'LIVE'} refund status updated to "${finalStatus}" (${formatAed(numericAmount)}) by ${staff?.email || 'Admin'}. ${notes}`,
  });

  if (demo && finalStatus === 'demo_refunded') {
    const eventRecord = booking.event_id ? await getAuthoritativeEventRecord(booking.event_id, db) : null;
    const refEmail = await sendRefundConfirmationEmail({
      booking: updatedBooking,
      event: eventRecord,
      isDemo: true,
      refundAmount: numericAmount,
      refundStatus: 'demo_refunded',
    });
    recordEmailLogToStore({
      type: 'demo_refund_notice',
      booking_reference: booking.booking_number,
      recipient: booking.customer_email || booking.profiles?.email || '—',
      requested_by: staff?.email || 'Admin',
      provider: 'resend',
      resend_message_id: refEmail.id || null,
      status: refEmail.status,
      failure_reason: refEmail.reason || null,
    });
  }

  return { statusCode: 200, success: true, booking: updatedBooking };
}

/**
 * QA #92 & QA #71: Preserves original ticket IDs & QR credentials while securely resending original E-Tickets via Resend.
 */
export async function executeAdminResendTickets({ bookingNumber, staff, requestedBy = null, supabase = null }) {
  if (!bookingNumber) return { statusCode: 400, success: false, error: 'Booking number is required.' };
  const db = supabase || getSupabaseAdmin();
  const { booking, tickets } = await resolveTargetBookingAndTickets(bookingNumber, db);

  if (!booking) return { statusCode: 404, success: false, error: 'Booking not found.' };
  if (booking.booking_status === 'cancelled' || booking.booking_status === 'refunded') {
    return {
      statusCode: 409,
      success: false,
      code: 'BOOKING_CANCELLED',
      error: 'Cancelled or refunded bookings cannot be resent as valid admission passes.',
    };
  }

  const rateKey = `resend:${booking.booking_number}`;
  const rateCheck = checkRateLimit(rateKey, 3, 5 * 60 * 1000);
  if (!rateCheck.allowed) {
    return {
      statusCode: 429,
      success: false,
      error: `Too many resend requests for booking ${booking.booking_number}. Please wait ${rateCheck.retryAfterSeconds}s before resending again.`,
    };
  }
  incrementRateLimit(rateKey, 5 * 60 * 1000);

  const eventRecord = booking.event_id ? await getAuthoritativeEventRecord(booking.event_id, db) : null;
  const recipient = booking.customer_email || booking.profiles?.email;
  if (!recipient) {
    return { statusCode: 400, success: false, error: 'Customer email address is missing on this booking.' };
  }

  // Renew expired booking access link ONLY if missing/expired, never touching ticket numbers or QR credentials
  let guestAccessToken = booking.access_token;
  const isExpiredToken = booking.access_token_expires_at && new Date(booking.access_token_expires_at).getTime() < Date.now();
  if (!guestAccessToken || isExpiredToken) {
    guestAccessToken = crypto.randomBytes(24).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(guestAccessToken).digest('hex');
    booking.access_token = guestAccessToken;
    booking.access_token_hash = tokenHash;
    booking.access_token_expires_at = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    saveBookingToStore(booking);
    if (db) {
      try {
        await db.from('bookings').update({
          access_token: guestAccessToken,
          access_token_hash: tokenHash,
          access_token_expires_at: booking.access_token_expires_at,
        }).eq('booking_number', booking.booking_number);
      } catch (_) {}
    }
  }

  const emailRes = await sendConfirmationEmail({
    customerEmail: recipient,
    customerName: booking.customer_name || `${booking.profiles?.first_name || ''} ${booking.profiles?.last_name || ''}`.trim() || 'Valued Guest',
    event: {
      id: eventRecord?.id || booking.event_id,
      title: eventRecord?.event_name || booking.events?.event_name || 'Ticket Mahal Event',
      venue: eventRecord?.venue_name || booking.events?.venue_name || 'UAE Venue',
      city: eventRecord?.city || booking.events?.city || 'Dubai',
      date: eventRecord?.event_date || booking.events?.event_date || 'Upcoming',
      image: resolveProductionAssetUrl(eventRecord?.event_image || booking.events?.event_image),
      vat_inclusive: booking.vat_inclusive,
    },
    showtime: booking.showtime || '07:30 PM',
    booking,
    tickets,
    paymentMode: isBookingDemo(booking) ? 'demo' : 'paid',
    guestAccessToken,
  });

  const actorLabel = requestedBy || staff?.email || 'Admin';
  const resendMsgId = emailRes.id || emailRes.messageId || null;
  const providerStatus = emailRes.sent ? 'accepted' : 'failed';
  const nowIso = new Date().toISOString();
  const logEntry = recordEmailLogToStore({
    type: 'ticket_resent',
    booking_reference: booking.booking_number,
    recipient,
    requested_by: actorLabel,
    provider: 'resend',
    resend_message_id: resendMsgId,
    status: providerStatus,
    failure_reason: emailRes.error || emailRes.reason || null,
    ticket_count: tickets.length,
    access_url: `${PRODUCTION_ORIGIN}/tickets/access/${guestAccessToken}`,
  });

  booking.resend_count = Number(booking.resend_count || 0) + 1;
  booking.last_email_sent_at = nowIso;
  booking.last_email_status = providerStatus;
  booking.last_resend_id = resendMsgId;
  saveBookingToStore(booking);

  if (db) {
    try {
      await db.from('email_logs').insert([{
        booking_number: booking.booking_number,
        recipient_email: recipient,
        email_type: 'ticket_resent',
        provider: 'resend',
        provider_message_id: resendMsgId,
        status: providerStatus,
        error_message: emailRes.error || emailRes.reason || null,
        triggered_by: actorLabel,
        is_demo: isBookingDemo(booking),
      }]);
    } catch (_) {}
  }

  recordActivityToStore({
    id: `act-resend-${Date.now()}`,
    timestamp: nowIso,
    action: 'ticket_resent',
    customer: booking.customer_name || 'Guest',
    email: recipient,
    event: eventRecord?.event_name || booking.events?.event_name || 'Event',
    bookingReference: booking.booking_number,
    status: emailRes.sent ? 'success' : 'failed',
    details: emailRes.sent
      ? `Resent ${tickets.length} original E-Ticket(s) to ${recipient} (Resend ID: ${resendMsgId}) requested by ${actorLabel}`
      : `Resend failed for ${recipient}: ${emailRes.error || emailRes.reason}`,
  });

  return {
    statusCode: emailRes.sent ? 200 : 502,
    success: Boolean(emailRes.sent),
    emailStatus: providerStatus,
    maskedRecipient: maskEmailAddress(recipient),
    resendMessageId: resendMsgId,
    sentAt: nowIso,
    emailLog: logEntry,
    error: emailRes.sent ? null : (emailRes.error || emailRes.reason || 'Failed to dispatch email via Resend.'),
  };
}

/**
 * QA #87: Dispatches schedule/venue change updates to confirmed ticket holders for an event.
 */
export async function executeScheduleChangeNotification({ eventRecord, summaryMessage = '', staff }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!eventRecord?.id) return { statusCode: 400, success: false, error: 'Missing event.' };

  const bookings = getAllBookingsFromStore().filter(
    (b) =>
      (b.event_id === eventRecord.id || b.event_id === eventRecord.slug) &&
      b.booking_status !== 'cancelled' &&
      b.booking_status !== 'refunded' &&
      (b.customer_email || b.profiles?.email)
  );

  let sentCount = 0;
  let failedCount = 0;
  const fromEmail = getResendFromAddress();

  for (const b of bookings) {
    const to = b.customer_email || b.profiles?.email;
    if (!apiKey) {
      failedCount += 1;
      continue;
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          from: fromEmail,
          to: [to],
          subject: `Important Schedule Update — ${eventRecord.event_name} (#${b.booking_number})`,
          html: `<div style="font-family:Arial,sans-serif;padding:24px;color:#292725;">
            <h2 style="color:#7A1F2B;">Event Schedule / Venue Update</h2>
            <p>Dear ${b.customer_name || 'Valued Guest'},</p>
            <p>Please note an important schedule or venue update for your booking <strong>#${b.booking_number}</strong> for <strong>${eventRecord.event_name}</strong>:</p>
            <ul>
              <li><strong>Updated Date:</strong> ${formatGstDate(eventRecord.event_date)}</li>
              <li><strong>Updated Showtime:</strong> ${formatGstTime(eventRecord.start_time)} GST</li>
              <li><strong>Venue:</strong> ${eventRecord.venue_name}, ${eventRecord.city}</li>
            </ul>
            ${summaryMessage ? `<p>${summaryMessage}</p>` : ''}
            <p>Your existing E-Tickets and QR passes remain valid. Contact <a href="mailto:support@ticketmahal.com">support@ticketmahal.com</a> with any questions.</p>
          </div>`,
        }),
      });
      if (res.ok) sentCount += 1;
      else failedCount += 1;
    } catch (_) {
      failedCount += 1;
    }
  }

  recordActivityToStore({
    id: `act-sched-${Date.now()}`,
    timestamp: new Date().toISOString(),
    action: 'schedule_change_notified',
    customer: staff?.email || 'Admin',
    event: eventRecord.event_name,
    status: 'success',
    details: `Dispatched schedule update notices to ${sentCount}/${bookings.length} active booking(s).`,
  });

  return { statusCode: 200, success: true, totalAffected: bookings.length, sentCount, failedCount };
}

/**
 * QA #71: Verified customer self-service E-Ticket resend (ownership verified, original tickets/QR untouched).
 */
export async function executeCustomerResendTickets({ bookingNumber, user, supabase = null }) {
  if (!user) return { statusCode: 401, success: false, error: 'Authentication required to resend tickets.' };
  if (!bookingNumber) return { statusCode: 400, success: false, error: 'Booking number is required.' };
  const db = supabase || getSupabaseAdmin();
  const { booking } = await resolveTargetBookingAndTickets(bookingNumber, db);

  if (!booking) return { statusCode: 404, success: false, error: 'Booking not found.' };
  if (!verifyBookingOwnership(booking, user)) {
    return {
      statusCode: 403,
      success: false,
      code: 'FORBIDDEN_BOOKING_OWNER',
      error: 'You are not authorized to resend tickets for another customer\'s booking.',
    };
  }

  // Enforce stricter per-customer 60s single-click cooldown in addition to per-booking 3/5m limiter
  const custKey = `cust_resend:${user.id}:${booking.booking_number}`;
  const cdCheck = checkRateLimit(custKey, 1, 60 * 1000);
  if (!cdCheck.allowed) {
    return {
      statusCode: 429,
      success: false,
      error: `Please wait ${cdCheck.retryAfterSeconds}s before requesting another resend email.`,
    };
  }

  const result = await executeAdminResendTickets({
    bookingNumber: booking.booking_number,
    staff: { email: user.email },
    requestedBy: `customer:${user.email}`,
    supabase: db,
  });

  if (result.success) {
    incrementRateLimit(custKey, 60 * 1000);
  }
  return result;
}

/**
 * QA #72: Customer submits a cancellation request (pending admin review; does NOT auto-cancel until approved).
 */
export async function executeCustomerCancellationRequest({
  bookingNumber,
  reason = 'Customer requested cancellation',
  user,
  supabase = null,
}) {
  if (!user) return { statusCode: 401, success: false, error: 'Authentication required.' };
  if (!bookingNumber) return { statusCode: 400, success: false, error: 'Booking number is required.' };
  const cleanReason = String(reason || '').trim().slice(0, 500);
  if (!cleanReason) {
    return { statusCode: 400, success: false, error: 'Please provide a brief reason for your cancellation request.' };
  }

  const db = supabase || getSupabaseAdmin();
  const { booking, tickets } = await resolveTargetBookingAndTickets(bookingNumber, db);
  if (!booking) return { statusCode: 404, success: false, error: 'Booking not found.' };
  if (!verifyBookingOwnership(booking, user)) {
    return {
      statusCode: 403,
      success: false,
      code: 'FORBIDDEN_BOOKING_OWNER',
      error: 'You are not authorized to request cancellation for another customer\'s booking.',
    };
  }

  const eventRecord = booking.event_id ? await getAuthoritativeEventRecord(booking.event_id, db) : null;
  const eligibility = evaluateCancellationEligibility(booking, tickets, eventRecord);
  if (!eligibility.eligible) {
    return {
      statusCode: 409,
      success: false,
      code: eligibility.reasonCode,
      error: eligibility.reason,
    };
  }

  const nowIso = new Date().toISOString();
  const demo = isBookingDemo(booking);
  const updatedBooking = {
    ...booking,
    cancellation_status: 'requested',
    cancellation_requested_at: nowIso,
    cancellation_reason: cleanReason,
    refund_status: booking.refund_status && booking.refund_status !== 'not_requested'
      ? booking.refund_status
      : 'requested',
  };

  saveBookingToStore(updatedBooking);
  serverBookingRegistry.set(updatedBooking.booking_number, updatedBooking);

  if (db) {
    try {
      await db
        .from('bookings')
        .update({
          cancellation_status: 'requested',
          cancellation_requested_at: nowIso,
          cancellation_reason: cleanReason,
          refund_status: updatedBooking.refund_status,
        })
        .eq('booking_number', booking.booking_number);
    } catch (_) {}
  }

  const custEmailRes = await sendCancellationRequestReceivedEmail({
    booking: updatedBooking,
    event: eventRecord,
    tickets,
    reason: cleanReason,
    isDemo: demo,
  });

  recordEmailLogToStore({
    type: 'cancellation_requested',
    booking_reference: booking.booking_number,
    recipient: updatedBooking.customer_email || user.email,
    requested_by: `customer:${user.email}`,
    provider: 'resend',
    resend_message_id: custEmailRes.id || null,
    status: custEmailRes.status,
    failure_reason: custEmailRes.reason || null,
  });

  await sendOwnerOperationalNotification({
    subject: `[Owner Action Required] Cancellation Request #${booking.booking_number}${demo ? ' [DEMO]' : ''}`,
    headline: 'Customer Cancellation Request Submitted',
    booking: updatedBooking,
    event: eventRecord,
    reason: cleanReason,
    isDemo: demo,
  });

  recordActivityToStore({
    id: `act-creq-${Date.now()}`,
    timestamp: nowIso,
    action: 'cancellation_requested',
    customer: updatedBooking.customer_name || user.email,
    email: updatedBooking.customer_email || user.email,
    event: eventRecord?.event_name || booking.events?.event_name || 'Event',
    bookingReference: booking.booking_number,
    status: 'pending',
    details: `Customer requested cancellation: "${cleanReason}". Pending administrator review.`,
  });

  return {
    statusCode: 200,
    success: true,
    booking: updatedBooking,
    emailStatus: custEmailRes.status,
  };
}

/**
 * QA #72: Admin rejects a pending cancellation request, keeping booking & E-Tickets active.
 */
export async function executeAdminRejectCancellationRequest({
  bookingNumber,
  reason = 'Not eligible under the event cancellation policy',
  staff,
  supabase = null,
}) {
  if (!bookingNumber) return { statusCode: 400, success: false, error: 'Booking number is required.' };
  const cleanReason = String(reason || '').trim().slice(0, 500);
  if (!cleanReason) {
    return { statusCode: 400, success: false, error: 'A rejection reason is required.' };
  }

  const db = supabase || getSupabaseAdmin();
  const { booking } = await resolveTargetBookingAndTickets(bookingNumber, db);
  if (!booking) return { statusCode: 404, success: false, error: 'Booking not found.' };
  if (booking.booking_status === 'cancelled' || booking.booking_status === 'refunded') {
    return { statusCode: 409, success: false, error: 'This booking is already cancelled.' };
  }

  const nowIso = new Date().toISOString();
  const updatedBooking = {
    ...booking,
    cancellation_status: 'rejected',
    cancellation_reviewed_at: nowIso,
    cancellation_reviewed_by: staff?.email || 'Admin',
    cancellation_rejection_reason: cleanReason,
    refund_status: 'not_requested',
  };

  saveBookingToStore(updatedBooking);
  serverBookingRegistry.set(updatedBooking.booking_number, updatedBooking);

  if (db) {
    try {
      await db
        .from('bookings')
        .update({
          cancellation_status: 'rejected',
          cancellation_reviewed_at: nowIso,
          cancellation_reviewed_by: updatedBooking.cancellation_reviewed_by,
          cancellation_rejection_reason: cleanReason,
          refund_status: 'not_requested',
        })
        .eq('booking_number', booking.booking_number);
    } catch (_) {}
  }

  const eventRecord = booking.event_id ? await getAuthoritativeEventRecord(booking.event_id, db) : null;
  const emailRes = await sendCancellationRejectedEmail({
    booking: updatedBooking,
    event: eventRecord,
    reason: cleanReason,
  });

  recordEmailLogToStore({
    type: 'cancellation_rejected',
    booking_reference: booking.booking_number,
    recipient: updatedBooking.customer_email || '—',
    requested_by: staff?.email || 'Admin',
    provider: 'resend',
    resend_message_id: emailRes.id || null,
    status: emailRes.status,
    failure_reason: emailRes.reason || null,
  });

  recordActivityToStore({
    id: `act-crej-${Date.now()}`,
    timestamp: nowIso,
    action: 'cancellation_rejected',
    customer: updatedBooking.customer_name || 'Guest',
    email: updatedBooking.customer_email || '',
    event: eventRecord?.event_name || booking.events?.event_name || 'Event',
    bookingReference: booking.booking_number,
    status: 'success',
    details: `Cancellation request declined by ${staff?.email || 'Admin'}: "${cleanReason}". Tickets remain active.`,
  });

  return {
    statusCode: 200,
    success: true,
    booking: updatedBooking,
    emailStatus: emailRes.status,
  };
}

/**
 * QA #74: Non-enumerating guest link renewal. Rotates ONLY booking access_token, preserving original ticket IDs & QR passes.
 */
export async function executeRenewExpiredAccessLink({
  email,
  bookingNumber = '',
  token = '',
  supabase = null,
}) {
  const normalizedEmail = String(email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    return { statusCode: 400, success: false, error: 'Please enter a valid email address.' };
  }

  const rlKey = `renew_link:${normalizedEmail}`;
  const rl = checkRateLimit(rlKey, 3, 10 * 60 * 1000);
  if (!rl.allowed) {
    return {
      statusCode: 429,
      success: false,
      error: `Too many recovery requests. Please wait ${rl.retryAfterSeconds} seconds before trying again.`,
    };
  }
  incrementRateLimit(rlKey, 10 * 60 * 1000);

  const genericMessage = 'If a matching booking exists for this email address, a new secure ticket access link has been sent.';
  const db = supabase || getSupabaseAdmin();
  const cleanRef = String(bookingNumber || '').trim();
  const cleanTok = String(token || '').trim();
  const tokHash = cleanTok ? crypto.createHash('sha256').update(cleanTok).digest('hex') : null;

  let target = getAllBookingsFromStore().find((b) => {
    const bEmail = String(b.customer_email || b.profiles?.email || '').trim().toLowerCase();
    if (bEmail !== normalizedEmail) return false;
    if (cleanRef && b.booking_number !== cleanRef) return false;
    if (cleanTok && b.access_token !== cleanTok && b.access_token_hash !== tokHash && b.booking_number !== cleanTok) return false;
    return true;
  }) || null;

  if (!target && db) {
    try {
      let query = db.from('bookings').select('*').ilike('customer_email', normalizedEmail);
      if (cleanRef && /^[a-zA-Z0-9_-]+$/.test(cleanRef)) {
        query = query.eq('booking_number', cleanRef);
      }
      const { data } = await query.order('created_at', { ascending: false }).limit(5);
      if (Array.isArray(data) && data.length > 0) {
        target = cleanTok
          ? data.find((b) => b.access_token === cleanTok || b.access_token_hash === tokHash || b.booking_number === cleanTok) || data[0]
          : data[0];
      }
    } catch (_) {}
  }

  if (!target || target.booking_status === 'cancelled' || target.booking_status === 'refunded') {
    return { statusCode: 200, success: true, message: genericMessage };
  }

  // Force clean rotation of ONLY the guest access link (QR credentials and ticket IDs stay untouched)
  const freshToken = crypto.randomBytes(24).toString('hex');
  const freshHash = crypto.createHash('sha256').update(freshToken).digest('hex');
  const freshExpires = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
  target.access_token = freshToken;
  target.access_token_hash = freshHash;
  target.access_token_expires_at = freshExpires;
  saveBookingToStore(target);

  if (db) {
    try {
      await db.from('bookings').update({
        access_token: freshToken,
        access_token_hash: freshHash,
        access_token_expires_at: freshExpires,
      }).eq('booking_number', target.booking_number);
    } catch (_) {}
  }

  await executeAdminResendTickets({
    bookingNumber: target.booking_number,
    staff: { email: 'Link Renewal' },
    requestedBy: `self_renewal:${normalizedEmail}`,
    supabase: db,
  });

  return { statusCode: 200, success: true, message: genericMessage };
}

/**
 * QA #71: Verifies Svix HMAC-SHA256 webhook signature sent by Resend webhooks.
 */
export function verifyResendSvixSignature({ payloadStr, headers = {}, secret }) {
  if (!secret || !payloadStr) return false;
  const svixId = headers['svix-id'] || headers['Svix-Id'];
  const svixTimestamp = headers['svix-timestamp'] || headers['Svix-Timestamp'];
  const svixSignature = headers['svix-signature'] || headers['Svix-Signature'];
  if (!svixId || !svixTimestamp || !svixSignature) return false;

  // Guard against replay attacks (>5 minute timestamp skew)
  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const secretBase64 = secret.startsWith('whsec_') ? secret.slice(6) : secret;
  const keyBytes = Buffer.from(secretBase64, 'base64');
  const signedContent = `${svixId}.${svixTimestamp}.${payloadStr}`;
  const expectedSig = crypto.createHmac('sha256', keyBytes).update(signedContent).digest('base64');

  const candidates = String(svixSignature)
    .split(' ')
    .map((part) => (part.includes(',') ? part.split(',')[1] : part))
    .filter(Boolean);

  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  return candidates.some((cand) => {
    const candBuf = Buffer.from(cand, 'utf8');
    return candBuf.length === expectedBuf.length && crypto.timingSafeEqual(candBuf, expectedBuf);
  });
}

/**
 * QA #71: Authenticated Resend webhook handler distinguishing queued/accepted/delivered/bounced/failed.
 */
export async function handleResendWebhookEvent({ payload, rawBody = null, headers = {}, supabase = null }) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    return { statusCode: 503, success: false, error: 'RESEND_WEBHOOK_SECRET is not configured on the server.' };
  }
  const payloadStr = rawBody !== null ? String(rawBody) : JSON.stringify(payload || {});
  if (!verifyResendSvixSignature({ payloadStr, headers, secret })) {
    return { statusCode: 401, success: false, error: 'Invalid Resend webhook signature.' };
  }

  const evt = payload && typeof payload === 'object' ? payload : {};
  const eventType = String(evt.type || '').toLowerCase();
  const emailId = evt.data?.email_id || evt.data?.id || null;
  if (!eventType || !emailId) {
    return { statusCode: 400, success: false, error: 'Malformed Resend webhook payload.' };
  }

  let nextStatus = null;
  if (eventType === 'email.sent') nextStatus = 'accepted';
  else if (eventType === 'email.delivered') nextStatus = 'delivered';
  else if (eventType === 'email.bounced') nextStatus = 'bounced';
  else if (eventType === 'email.delivery_delayed') nextStatus = 'queued';
  else if (eventType === 'email.failed' || eventType === 'email.complained') nextStatus = 'failed';

  if (!nextStatus) {
    return { statusCode: 200, success: true, ignored: true, eventType };
  }

  const failureReason = evt.data?.bounce?.message || evt.data?.reason || null;
  const eventNowIso = new Date().toISOString();
  const updatedLog = updateEmailLogStatusInStore(emailId, nextStatus, {
    failureReason,
    eventType,
  });

  const updatedOutbox = updateEmailOutboxByProviderId(emailId, {
    status: nextStatus,
    last_error: failureReason,
    ...(nextStatus === 'delivered' ? { delivered_at: eventNowIso, next_retry_at: null } : {}),
    ...(nextStatus === 'bounced' || nextStatus === 'failed' ? { bounced_at: eventNowIso, permanent_failure: true, next_retry_at: null } : {}),
  });

  // Propagate status cleanly to matching booking (confirmation + resend tracking)
  const matchedBooking = getAllBookingsFromStore().find(
    (b) => b.last_resend_id === emailId || (updatedOutbox?.booking_number && b.booking_number === updatedOutbox.booking_number)
  );
  if (matchedBooking) {
    matchedBooking.last_email_delivery_status = nextStatus;
    matchedBooking.last_email_status = nextStatus;
    if (updatedOutbox || !matchedBooking.confirmation_email_status || matchedBooking.confirmation_email_status === 'accepted' || matchedBooking.confirmation_email_status === 'pending') {
      matchedBooking.confirmation_email_status = nextStatus;
      if (nextStatus === 'delivered') matchedBooking.confirmation_email_delivered_at = eventNowIso;
      if (failureReason) matchedBooking.confirmation_email_error = failureReason;
    }
    saveBookingToStore(matchedBooking);
  }

  const db = supabase || getSupabaseAdmin();
  if (db) {
    try {
      await db.from('email_logs').update({
        status: nextStatus,
        error_message: failureReason,
        updated_at: eventNowIso,
        ...(nextStatus === 'delivered' ? { delivered_at: eventNowIso } : {}),
        ...(nextStatus === 'bounced' || nextStatus === 'failed' ? { bounced_at: eventNowIso } : {}),
      }).eq('provider_message_id', emailId);

      await db.from('email_outbox').update({
        status: nextStatus,
        last_error: failureReason,
        updated_at: eventNowIso,
        ...(nextStatus === 'delivered' ? { delivered_at: eventNowIso, next_retry_at: null } : {}),
        ...(nextStatus === 'bounced' || nextStatus === 'failed' ? { bounced_at: eventNowIso, permanent_failure: true, next_retry_at: null } : {}),
      }).eq('provider_message_id', emailId);

      await db.from('bookings').update({
        last_email_delivery_status: nextStatus,
        last_email_status: nextStatus,
        confirmation_email_status: nextStatus,
        ...(nextStatus === 'delivered' ? { confirmation_email_delivered_at: eventNowIso } : {}),
        ...(failureReason ? { confirmation_email_error: failureReason } : {}),
      }).eq('last_resend_id', emailId);
    } catch (_) {}
  }

  return {
    statusCode: 200,
    success: true,
    emailId,
    status: nextStatus,
    updatedLogId: updatedLog?.id || null,
    updatedOutboxId: updatedOutbox?.id || null,
  };
}
