import { formatAed } from '../../utils/pricingUtils';

const PriceBreakdown = ({ booking }) => {
  const currency = booking.currency || 'AED';

  const fmt = (val) => {
    if (val == null || Number.isNaN(Number(val))) return null;
    const formatted = Number(val).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `${currency} ${formatted}`;
  };

  const hasStoredVat = booking.vat !== undefined && booking.vat !== null
    ? true
    : booking.tax_amount !== undefined && booking.tax_amount !== null;
  const vatValue = booking.vat ?? booking.tax_amount;
  const vatPct = Math.round(Number(booking.vat_rate ?? 0.05) * 100);
  const vatLabel = booking.vat_inclusive
    ? `VAT (${vatPct}% Included in total)`
    : `VAT (${vatPct}%)`;

  const subtotalText = booking.subtotal !== undefined && booking.subtotal !== null
    ? fmt(booking.subtotal)
    : fmt(booking.total_amount);

  return (
    <div className="bg-ticket-white border border-ticket-beige rounded-2xl p-5 shadow-sm">
      <h4 className="font-playfair text-lg text-ticket-charcoal font-semibold mb-4">Payment & Tax Summary</h4>
      <div className="flex flex-col gap-2.5 text-sm">
        <div className="flex justify-between">
          <span className="text-ticket-charcoal/60">Ticket Subtotal</span>
          <span className="text-ticket-charcoal font-mono font-medium">{subtotalText || formatAed(0)}</span>
        </div>

        <div className="flex justify-between">
          <span className="text-ticket-charcoal/60">
            Discount{booking.promo_code ? ` (${booking.promo_code})` : ''}
          </span>
          <span className={`font-mono font-medium ${Number(booking.discount_amount) > 0 ? 'text-emerald-700' : 'text-ticket-charcoal'}`}>
            {Number(booking.discount_amount) > 0 ? `-${fmt(booking.discount_amount)}` : `${currency} 0.00`}
          </span>
        </div>

        <div className="flex justify-between">
          <span className="text-ticket-charcoal/60">Service Fee</span>
          <span className="text-ticket-charcoal font-mono font-medium">{fmt(booking.service_fee ?? 0)}</span>
        </div>

        {booking.taxable_amount !== undefined && booking.taxable_amount !== null && (
          <div className="flex justify-between">
            <span className="text-ticket-charcoal/60">Taxable Amount</span>
            <span className="text-ticket-charcoal font-mono font-medium">{fmt(booking.taxable_amount)}</span>
          </div>
        )}

        <div className="flex justify-between">
          <span className="text-ticket-charcoal/60">{vatLabel}</span>
          <span className="text-ticket-charcoal font-mono font-medium">
            {hasStoredVat ? fmt(vatValue) : 'Not recorded (Historical)'}
          </span>
        </div>

        <div className="border-t border-ticket-beige/60 my-1" />

        <div className="flex justify-between items-baseline">
          <span className="font-semibold text-ticket-charcoal">Total ({currency})</span>
          <span className="font-playfair text-lg font-bold text-ticket-burgundy font-mono">
            {fmt(booking.total_amount) || '—'}
          </span>
        </div>

        {!hasStoredVat && (
          <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-xl p-2.5 mt-1 leading-relaxed">
            Historical record created prior to itemized tax logging. Original confirmed transaction amount preserved.
          </p>
        )}
      </div>
    </div>
  );
};

export default PriceBreakdown;
