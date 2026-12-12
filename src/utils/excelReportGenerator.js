import * as XLSX from 'xlsx';
import { formatGstDate, formatGstTime, formatGstDateTime } from './dateUtils.js';
import { normalizePhoneForDisplay } from './phoneUtils.js';
import { normalizeEmailAddress } from './emailUtils.js';

/**
 * Neutralizes spreadsheet/CSV formula injection (=, +, -, @, tab, CR) on customer-supplied text.
 */
export function sanitizeSpreadsheetText(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  // Preserve valid E.164 international phone numbers (+971501234567) while neutralizing formula prefixes
  if (/^\+[1-9]\d{6,14}$/.test(str)) {
    return str;
  }
  if (/^[=+\-@\t\r]/.test(str)) {
    return `'${str}`;
  }
  return str;
}

function sanitizeRowCells(row) {
  const clean = {};
  for (const [k, v] of Object.entries(row)) {
    clean[k] = typeof v === 'string' ? sanitizeSpreadsheetText(v) : v;
  }
  return clean;
}

function buildPolishedSheet(rows, emptyPlaceholder, numericHeaders = new Set()) {
  const safeRows = (rows.length > 0 ? rows : [emptyPlaceholder]).map(sanitizeRowCells);
  const ws = XLSX.utils.json_to_sheet(safeRows);

  const range = XLSX.utils.decode_range(ws['!ref'] || 'A1');
  const headers = Object.keys(safeRows[0] || {});

  // Auto column widths & 2-decimal number format for monetary columns
  ws['!cols'] = headers.map((h) => {
    let maxLen = h.length;
    for (const r of safeRows) {
      const len = String(r[h] ?? '').length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(44, Math.max(12, maxLen + 3)) };
  });

  // Frozen header row & AutoFilter
  ws['!views'] = [{ state: 'frozen', ySplit: 1 }];
  ws['!autofilter'] = { ref: ws['!ref'] || 'A1' };

  if (rows.length > 0) {
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const headerText = headers[C];
      if (!numericHeaders.has(headerText)) continue;
      for (let R = 1; R <= range.e.r; ++R) {
        const addr = XLSX.utils.encode_cell({ r: R, c: C });
        if (ws[addr] && typeof ws[addr].v === 'number') {
          ws[addr].t = 'n';
          ws[addr].z = '0.00';
        }
      }
    }
  }

  return ws;
}

const round2 = (val) => {
  if (val === undefined || val === null || Number.isNaN(Number(val))) return null;
  return Number(Number(val).toFixed(2));
};

function isDemoRecord(b) {
  return Boolean(b?.payment_status === 'demo_paid' || b?.payment_provider === 'demo' || b?.payment_mode === 'demo');
}

function mapBookingToRow(b) {
  const total = round2(b.total_amount ?? b.total_price ?? 0);
  const hasStoredSubtotal = b.subtotal !== undefined && b.subtotal !== null;
  const subtotal = hasStoredSubtotal ? round2(b.subtotal) : total;
  const discount = round2(b.discount_amount ?? 0);
  const serviceFee = round2(b.service_fee ?? 0);
  const hasStoredVat = b.vat !== undefined && b.vat !== null;
  const vat = hasStoredVat ? round2(b.vat) : 'Historical (Not Recorded)';
  const taxable =
    b.taxable_amount !== undefined && b.taxable_amount !== null
      ? round2(b.taxable_amount)
      : (hasStoredSubtotal ? round2(Math.max(0, subtotal - discount + serviceFee)) : subtotal);
  const vatRatePct = hasStoredVat ? `${Math.round(Number(b.vat_rate ?? 0.05) * 100)}%` : '—';
  const purchaseTimestamp = b.purchased_at || b.confirmed_at || b.created_at || Date.now();

  return {
    'Booking Reference': b.booking_number,
    'Customer Name': b.customer_name || `${b.profiles?.first_name || ''} ${b.profiles?.last_name || ''}`.trim() || 'Valued Guest',
    'Email': b.customer_email || b.profiles?.email || '—',
    'Mobile': normalizePhoneForDisplay(b.customer_phone || b.profiles?.phone),
    'Checkout Type': b.checkout_type === 'guest' || !b.user_id ? 'Guest Checkout' : 'Registered Account',
    'Auth Method': b.checkout_type === 'guest' || !b.user_id ? 'Guest' : (b.auth_provider || b.profiles?.app_metadata?.provider || 'Email'),
    'Event': b.events?.event_name || b.events?.title || b.event_name || 'Ticket Mahal Event',
    'Event Date': b.events?.event_date || '—',
    'Ticket Category': b.ticket_category || b.ticket_type || 'Standard',
    'Seats': Array.isArray(b.seats) ? b.seats.join(', ') : (b.seats || 'General Admission'),
    'Quantity': Number(b.quantity || b.ticket_quantity || 1),
    'Ticket Subtotal': subtotal,
    'Promo Code': b.promo_code || '—',
    'Discount Amount': discount,
    'Service Fee': serviceFee,
    'Taxable Amount': taxable,
    'VAT Rate': vatRatePct,
    'VAT Amount': vat,
    'Final Total': total,
    'Currency': b.currency || 'AED',
    'Payment Mode': isDemoRecord(b) ? 'demo' : (b.payment_mode || b.payment_provider || 'live'),
    'Payment Status': b.payment_status || 'demo_paid',
    'Booking Status': b.booking_status || 'confirmed',
    'Refund Status': b.refund_status || 'not_requested',
    'Terms Accepted': b.terms_accepted === true ? 'Yes' : 'Historical (Not Recorded)',
    'Terms Accepted At (GST)': b.terms_accepted_at ? formatGstDateTime(b.terms_accepted_at) : '—',
    'Terms Version': b.terms_version || '—',
    'Refund Policy Version': b.refund_policy_version || '—',
    'Confirmation Email Status': b.last_email_delivery_status || b.confirmation_email_status || b.last_email_status || 'pending',
    'Email Sent At (GST)': b.confirmation_email_sent_at ? formatGstDateTime(b.confirmation_email_sent_at) : (b.last_email_sent_at ? formatGstDateTime(b.last_email_sent_at) : '—'),
    'Email Delivered At (GST)': b.confirmation_email_delivered_at ? formatGstDateTime(b.confirmation_email_delivered_at) : '—',
    'Resend Count': Number(b.resend_count || 0),
    'Purchase Date': formatGstDate(purchaseTimestamp),
    'Purchase Time': `${formatGstTime(purchaseTimestamp)} GST`,
  };
}

/**
 * Generates and downloads the authoritative Ticket-Mahal-Full-Report.xlsx workbook.
 * Strictly excludes passwords, authentication tokens, OTPs, and private QR secrets.
 */
export function exportTicketMahalFullReport({
  bookings = [],
  tickets = [],
  customers = [],
  events = [],
  activities = [],
  promoCodes = [],
  checkIns = [],
  wishlistAnalytics = [],
  filename = 'Ticket-Mahal-Full-Report.xlsx',
}) {
  const wb = XLSX.utils.book_new();
  const monetaryCols = new Set([
    'Ticket Subtotal', 'Discount Amount', 'Service Fee', 'Taxable Amount',
    'VAT Amount', 'Final Total', 'Total Paid (AED)', 'Refund Amount (AED)',
    'Verified Amount (AED)', 'Discounts (AED)', 'Service Fees (AED)', 'VAT (AED)',
  ]);

  // Deduplicate bookings & tickets cleanly by ID/number
  const uniqueBookingsMap = new Map();
  (bookings || []).forEach((b) => {
    const k = b?.booking_number || b?.id;
    if (k) uniqueBookingsMap.set(k, b);
  });
  const dedupBookings = Array.from(uniqueBookingsMap.values());

  const uniqueTicketsMap = new Map();
  (tickets || []).forEach((t) => {
    const k = t?.ticket_number || t?.id;
    if (k) uniqueTicketsMap.set(k, t);
  });
  const dedupTickets = Array.from(uniqueTicketsMap.values());

  // 1. BOOKINGS WORKSHEET
  const bookingsData = dedupBookings.map(mapBookingToRow);
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(bookingsData, { 'Booking Reference': 'No bookings found' }, monetaryCols),
    'Bookings'
  );

  // 2. TICKETS WORKSHEET (Never exports qr_token or qr_token_hash)
  const ticketsData = dedupTickets.map((t) => ({
    'Ticket ID': t.ticket_number || t.id,
    'Booking Reference': t.booking_reference || t.booking_id,
    'Customer': t.customer_name || t.bookings?.customer_name || `${t.profiles?.first_name || ''} ${t.profiles?.last_name || ''}`.trim() || 'Valued Guest',
    'Event': t.events?.event_name || t.events?.title || 'Ticket Mahal Event',
    'Category': t.ticket_type || 'Standard',
    'Section': t.section || 'Main Auditorium',
    'Row': t.row || (t.seat ? String(t.seat).charAt(0) : '—'),
    'Seat': t.seat || 'General Admission',
    'Status': t.status || 'valid',
    'Issued At': formatGstDateTime(t.created_at || Date.now()),
    'Purchased At': formatGstDateTime(t.purchased_at || t.bookings?.purchased_at || t.bookings?.confirmed_at || t.bookings?.created_at || t.created_at),
    'Checked In At': (t.checked_in_at || t.used_at) ? formatGstDateTime(t.checked_in_at || t.used_at) : 'Not Checked In',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(ticketsData, { 'Ticket ID': 'No tickets found' }, monetaryCols),
    'Tickets'
  );

  // 3. CUSTOMERS WORKSHEET (Strictly separates registered accounts vs guest contacts & never exposes passwords)
  const customerList = customers && customers.length > 0
    ? customers
    : Array.from(
        dedupBookings.reduce((acc, b) => {
          const email = normalizeEmailAddress(b.customer_email || b.profiles?.email || '');
          if (!email) return acc;
          const isRegistered = Boolean(b.user_id && b.checkout_type !== 'guest');
          const key = isRegistered ? `uid:${b.user_id}` : `guest:${email}`;
          const prev = acc.get(key) || {
            id: isRegistered ? b.user_id : `guest-${email}`,
            name: b.customer_name || `${b.profiles?.first_name || ''} ${b.profiles?.last_name || ''}`.trim() || 'Guest',
            email,
            phone: normalizePhoneForDisplay(b.customer_phone || b.profiles?.phone),
            signup_method: isRegistered ? (b.auth_provider || 'Email/Password') : 'Guest Checkout',
            account_type: isRegistered ? 'Registered' : 'Quick Order / Guest',
            account_status: isRegistered ? 'Active' : 'Guest Contact',
            email_verified: isRegistered ? 'Verified / Auth' : 'Not Registered',
            created_at: b.created_at,
            bookings_count: 0,
            tickets_count: 0,
            total_paid: 0,
          };
          prev.bookings_count += 1;
          prev.tickets_count += Number(b.quantity || b.ticket_quantity || 1);
          if (b.booking_status !== 'cancelled') prev.total_paid += Number(b.total_amount || 0);
          acc.set(key, prev);
          return acc;
        }, new Map()).values()
      );
  const customersData = customerList.map((c, idx) => ({
    'Customer ID': c.id || `CUST-${idx + 1}`,
    'Name': c.name || `${c.first_name || ''} ${c.last_name || ''}`.trim() || 'Valued Guest',
    'Email': normalizeEmailAddress(c.email || '') || '—',
    'Mobile': normalizePhoneForDisplay(c.phone),
    'Account Type': c.account_type || (c.user_id ? 'Registered' : 'Quick Order / Guest'),
    'Registration / Auth Method': c.signup_method || c.auth_providers || 'Guest Checkout',
    'Account Status': c.account_status || (c.user_id ? 'Active' : 'Guest Contact'),
    'Email Verification': typeof c.email_verified === 'boolean' ? (c.email_verified ? 'Verified' : 'Pending Verification') : (c.email_verified || '—'),
    'Registered Date & Time (GST)': c.created_at || c.joined_date ? formatGstDateTime(c.created_at || c.joined_date) : '—',
    'Bookings Count': c.bookings_count ?? 1,
    'Tickets Count': c.tickets_count ?? 1,
    'Total Paid (AED)': round2(c.total_paid ?? c.total_spend ?? 0),
  }));
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(customersData, { 'Customer ID': 'No customer records' }, monetaryCols),
    'Customers'
  );

  // 4. EVENTS WORKSHEET
  const eventsData = (events || []).map((e) => {
    const inv = e.inventory_summary || {};
    const totalCapacity = inv.totalCapacity ?? (e.ticket_types?.reduce((acc, t) => acc + (Number(t.capacity) || 0), 0) || 0);
    const totalSold = inv.totalConfirmedSold ?? (e.ticket_types?.reduce((acc, t) => acc + (Number(t.sold_quantity) || 0), 0) || 0);
    const remaining = inv.totalRemaining ?? Math.max(0, totalCapacity - totalSold);
    return {
      'Event': e.event_name || e.title,
      'Category': e.category || 'Events',
      'Venue': e.venue_name || e.venue || '—',
      'City': e.city || 'Dubai',
      'Event Date': formatGstDate(e.event_date || e.releaseDate),
      'Showtime': `${formatGstTime(e.start_time || '07:30 PM')} GST`,
      'Total Capacity': totalCapacity,
      'Confirmed Live': inv.totalConfirmedLive ?? 0,
      'Confirmed Demo': inv.totalConfirmedDemo ?? 0,
      'Admin Blocked': inv.totalAdminBlocked ?? 0,
      'Active Holds': inv.totalActiveHeld ?? 0,
      'Remaining Available': remaining,
      'Checked-In': inv.totalCheckedIn ?? 0,
      'Status': e.computed_status || e.status || 'published',
    };
  });
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(eventsData, { 'Event': 'No events configured' }, monetaryCols),
    'Events'
  );

  // 5. REVENUE WORKSHEET (Strict separation of Verified Live Collections vs Demo Volume + VAT Liability)
  const liveBookings = dedupBookings.filter((b) => !isDemoRecord(b) && b.booking_status !== 'cancelled');
  const demoBookings = dedupBookings.filter((b) => isDemoRecord(b));
  const sumStats = (list) => list.reduce(
    (acc, b) => {
      const sub = Number(b.subtotal ?? b.total_amount ?? 0);
      const disc = Number(b.discount_amount ?? 0);
      const fee = Number(b.service_fee ?? 0);
      const vat = b.vat !== undefined && b.vat !== null ? Number(b.vat) : 0;
      const tot = Number(b.total_amount ?? 0);
      const ref = b.refund_status === 'refunded' ? Number(b.refund_amount ?? tot) : 0;
      acc.subtotal += sub;
      acc.discount += disc;
      acc.fee += fee;
      acc.vat += vat;
      acc.total += tot;
      acc.refund += ref;
      return acc;
    },
    { subtotal: 0, discount: 0, fee: 0, vat: 0, total: 0, refund: 0 }
  );
  const liveSum = sumStats(liveBookings);
  const demoSum = sumStats(demoBookings);
  const revenueData = [
    {
      'Ledger Type': 'VERIFIED LIVE COLLECTIONS (N-Genius)',
      'Order Count': liveBookings.length,
      'Ticket Subtotal': round2(liveSum.subtotal),
      'Discounts (AED)': round2(liveSum.discount),
      'Service Fees (AED)': round2(liveSum.fee),
      'VAT (AED)': round2(liveSum.vat),
      'Verified Amount (AED)': round2(liveSum.total),
      'Refund Amount (AED)': round2(liveSum.refund),
      'Final Total': round2(Math.max(0, liveSum.total - liveSum.refund)),
      'Notes': liveBookings.length === 0 ? 'N-Genius gateway is ON HOLD; zero live collections' : 'Verified live payments',
    },
    {
      'Ledger Type': 'DEMO CHECKOUT VOLUME (Non-Financial)',
      'Order Count': demoBookings.length,
      'Ticket Subtotal': round2(demoSum.subtotal),
      'Discounts (AED)': round2(demoSum.discount),
      'Service Fees (AED)': round2(demoSum.fee),
      'VAT (AED)': round2(demoSum.vat),
      'Verified Amount (AED)': round2(demoSum.total),
      'Refund Amount (AED)': round2(demoBookings.filter((b) => b.refund_status === 'demo_refunded').reduce((s, b) => s + Number(b.refund_amount ?? b.total_amount ?? 0), 0)),
      'Final Total': round2(demoSum.total),
      'Notes': 'Excluded from verified bank collections & accounting revenue',
    },
  ];
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(revenueData, { 'Ledger Type': 'No transactions' }, monetaryCols),
    'Revenue'
  );

  // 6. DEMO TRANSACTIONS WORKSHEET
  const demoData = demoBookings.map(mapBookingToRow);
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(demoData, { 'Booking Reference': 'No demo transactions found' }, monetaryCols),
    'Demo Transactions'
  );

  // 7. CHECK-INS WORKSHEET
  const checkinsSource = checkIns && checkIns.length > 0
    ? checkIns.map((c) => ({
        'Ticket ID': c.ticket_number,
        'Booking Reference': c.booking_reference || '—',
        'Event': c.event_name || c.event_id || 'Ticket Mahal Event',
        'Session': c.session_id || '—',
        'Category': c.category || 'Standard',
        'Seat': c.seat || 'General Admission',
        'Mode': String(c.mode || 'live').toUpperCase(),
        'Gate / Scanner': c.gate || 'Main Entrance',
        'Staff': c.staff_email || 'Staff',
        'Check-In Result': c.result || 'APPROVED',
        'Timestamp': formatGstDateTime(c.checked_in_at || Date.now()),
      }))
    : dedupTickets.map((t) => ({
        'Ticket ID': t.ticket_number || t.id,
        'Booking Reference': t.booking_reference || t.booking_id,
        'Customer': t.customer_name || t.bookings?.customer_name || 'Valued Guest',
        'Event': t.events?.event_name || 'Ticket Mahal Event',
        'Seat': t.seat || 'General Admission',
        'Check-In Status': (t.status === 'checked_in' || t.status === 'used') ? 'CHECKED IN' : 'VALID / PENDING',
        'Check-In Time': (t.checked_in_at || t.used_at) ? formatGstDateTime(t.checked_in_at || t.used_at) : '—',
      }));
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(checkinsSource, { 'Ticket ID': 'No check-in records' }, monetaryCols),
    'Check-ins'
  );

  // 8. CANCELLATIONS & REFUNDS WORKSHEET
  const cancelledOrRefunded = dedupBookings
    .filter((b) => b.booking_status === 'cancelled' || b.booking_status === 'refunded' || (b.refund_status && b.refund_status !== 'not_requested'))
    .map((b) => ({
      'Booking Reference': b.booking_number,
      'Customer': b.customer_name || b.profiles?.email || 'Guest',
      'Event': b.events?.event_name || 'Ticket Mahal Event',
      'Payment Mode': isDemoRecord(b) ? 'DEMO' : 'LIVE',
      'Final Total': round2(b.total_amount ?? 0),
      'Booking Status': b.booking_status,
      'Refund Status': b.refund_status || 'not_requested',
      'Refund Amount (AED)': round2(b.refund_amount ?? 0),
      'Inventory Released': b.inventory_released === false ? 'No' : 'Yes',
      'Cancelled By': b.cancelled_by || '—',
      'Cancelled At': b.cancelled_at ? formatGstDateTime(b.cancelled_at) : '—',
      'Reason': b.cancellation_reason || b.refund_notes || '—',
    }));
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(cancelledOrRefunded, { 'Booking Reference': 'No cancellations or refunds recorded' }, monetaryCols),
    'Cancellations & Refunds'
  );

  // 9. ACTIVITY LOGS WORKSHEET
  const activityData = (activities || []).map((a) => ({
    'Timestamp': formatGstDateTime(a.timestamp || a.created_at || Date.now()),
    'Actor / Customer': a.customer || a.customer_name || 'System',
    'Email': a.email || '—',
    'Action': a.action,
    'Event': a.event || a.event_name || '—',
    'Booking Reference': a.bookingReference || a.booking_reference || '—',
    'Status': a.status || 'success',
    'Details': a.details || '—',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(activityData, { 'Timestamp': 'No activity logged yet' }, monetaryCols),
    'Activity Logs'
  );

  // 10. PROMO CODES WORKSHEET
  const promoData = (promoCodes || []).map((p) => ({
    'Code': p.code,
    'Discount Type': p.discount_type === 'percentage' ? 'Percentage (%)' : 'Fixed (AED)',
    'Value': Number(p.discount_value || 0).toFixed(2),
    'Valid From': p.valid_from || 'Always',
    'Valid Until': p.valid_until || 'No Expiry',
    'Usage Limit': p.usage_limit || 'Unlimited',
    'Live Uses': p.live_uses_count ?? p.uses_count ?? 0,
    'Demo Uses': p.demo_uses_count ?? 0,
    'Total Discount Applied (AED)': Number(p.total_discount_aed || 0).toFixed(2),
    'Status': p.status || 'active',
  }));
  XLSX.utils.book_append_sheet(
    wb,
    buildPolishedSheet(promoData, { 'Code': 'No promo codes configured' }, monetaryCols),
    'Promo Codes'
  );

  // 11. WISHLIST ANALYTICS WORKSHEET
  if (wishlistAnalytics && wishlistAnalytics.length > 0) {
    const wishlistData = wishlistAnalytics.map((w, idx) => ({
      'Popularity Rank': idx + 1,
      'Event ID': w.eventId,
      'Event Name': w.eventName,
      'Category': w.category,
      'Total Wishlist Saves': w.totalSaves,
    }));
    XLSX.utils.book_append_sheet(
      wb,
      buildPolishedSheet(wishlistData, { 'Popularity Rank': 'None' }, monetaryCols),
      'Wishlist Analytics'
    );
  }

  XLSX.writeFile(wb, filename);
}

/**
 * Exports filtered bookings cleanly to a formula-injection-safe, UTF-8 BOM CSV file.
 */
export function buildBookingsCsvString(bookings = []) {
  const rows = (bookings || []).map(mapBookingToRow);
  const headers = rows.length > 0
    ? Object.keys(rows[0])
    : ['Booking Reference', 'Customer Name', 'Email', 'Event', 'Final Total', 'Booking Status'];

  const escapeCsvCell = (val) => {
    const safe = typeof val === 'string' ? sanitizeSpreadsheetText(val) : (val ?? '');
    const str = String(safe);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCsvCell).join(','),
    ...rows.map((r) => headers.map((h) => escapeCsvCell(typeof r[h] === 'number' ? r[h].toFixed(2) : r[h])).join(',')),
  ];
  return `\uFEFF${lines.join('\r\n')}`;
}

export function exportBookingsToCsv(bookings = [], filename = 'Ticket-Mahal-Bookings.csv') {
  if (typeof window === 'undefined') return;
  const csv = buildBookingsCsvString(bookings);
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
