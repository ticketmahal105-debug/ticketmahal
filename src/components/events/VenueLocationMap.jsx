import { MapPin, Navigation, Clock, ShieldCheck, AlertCircle, ExternalLink } from 'lucide-react';
import { buildVenueMapLinks } from '../../utils/mapUtils';

/**
 * VenueLocationMap ("Getting There") component for EventDetailsPage (QA #20 & QA #27).
 * - Displays verified venue name (clickable to open Google Maps), full verified address, city, doors opening time, and entry instructions.
 * - Lazy-loads Google Maps embed via verified coordinates or verified address without exposing restricted API credentials.
 * - Strictly refuses to render fake/unrelated maps when verified address & coordinates are missing.
 */
export default function VenueLocationMap({
  venueName,
  venueDetails,
  city,
  doorsOpen,
  entryInstructions,
}) {
  const displayName = venueDetails?.name || venueName || 'Venue To Be Confirmed';
  const displayAddress = venueDetails?.address || null;
  const displayCity = venueDetails?.city || city || 'Dubai';
  const effectiveDoors = doorsOpen || venueDetails?.doors_open || null;
  const effectiveEntry = entryInstructions || venueDetails?.entry_instructions || null;

  const lat = Number(venueDetails?.latitude);
  const lng = Number(venueDetails?.longitude);
  const {
    hasCoordinates,
    hasVerifiedAddress,
    searchUrl,
    directionsUrl,
    embedUrl,
  } = buildVenueMapLinks({
    venueName: displayName,
    venueDetails,
    city: displayCity,
  });

  const canRenderMap = Boolean(embedUrl);

  return (
    <section
      aria-labelledby="getting-there-heading"
      className="bg-ticket-white border border-ticket-beige/80 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-ticket-beige/60 pb-4">
        <div>
          <span className="text-[10px] uppercase tracking-[0.2em] font-bold text-ticket-burgundy block mb-1">
            Venue & Navigation
          </span>
          <h3 id="getting-there-heading" className="font-playfair text-2xl font-bold text-ticket-charcoal flex items-center gap-2">
            <MapPin size={22} className="text-ticket-burgundy shrink-0" />
            Getting There
          </h3>
        </div>

        {directionsUrl && (
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Get Google Maps directions to ${displayName}`}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-ticket-burgundy text-white text-xs font-bold uppercase tracking-wider rounded-xl hover:bg-ticket-burgundy/90 transition-all shadow-sm shrink-0"
          >
            <Navigation size={14} />
            <span>Get Directions</span>
          </a>
        )}
      </div>

      {/* Verified Venue Metadata */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5 text-sm">
        <div className="bg-ticket-ivory/70 border border-ticket-beige/60 rounded-2xl p-4 space-y-1.5">
          <span className="text-[10px] uppercase tracking-wider font-bold text-ticket-charcoal/50 block">
            Venue Location
          </span>
          {searchUrl ? (
            <a
              href={searchUrl}
              target="_blank"
              rel="noopener noreferrer"
              title={`Open ${displayName} in Google Maps`}
              className="group font-playfair text-lg font-bold text-ticket-charcoal hover:text-ticket-burgundy inline-flex items-center gap-1.5 transition-colors"
            >
              <span className="group-hover:underline">{displayName}</span>
              <ExternalLink size={14} className="text-ticket-burgundy/75 group-hover:text-ticket-burgundy shrink-0" />
            </a>
          ) : (
            <p className="font-playfair text-lg font-bold text-ticket-charcoal">{displayName}</p>
          )}
          {hasVerifiedAddress ? (
            <p className="text-xs text-ticket-charcoal/70 leading-relaxed">
              {displayAddress}, {displayCity}, UAE
            </p>
          ) : (
            <p className="text-xs text-ticket-charcoal/60">{displayCity}, UAE</p>
          )}
          {hasCoordinates && (
            <p className="text-[11px] font-mono text-ticket-charcoal/45 pt-1">
              Coordinates: {lat.toFixed(4)}, {lng.toFixed(4)}
            </p>
          )}
        </div>

        <div className="bg-ticket-ivory/70 border border-ticket-beige/60 rounded-2xl p-4 space-y-2.5">
          {effectiveDoors && (
            <div className="flex items-start gap-2.5">
              <Clock size={15} className="text-ticket-burgundy shrink-0 mt-0.5" />
              <div>
                <span className="text-[10px] uppercase tracking-wider font-bold text-ticket-charcoal/50 block">
                  Doors Opening
                </span>
                <span className="text-xs font-semibold text-ticket-charcoal">{effectiveDoors}</span>
              </div>
            </div>
          )}

          {effectiveEntry && (
            <div className="flex items-start gap-2.5">
              <ShieldCheck size={15} className="text-ticket-burgundy shrink-0 mt-0.5" />
              <div>
                <span className="text-[10px] uppercase tracking-wider font-bold text-ticket-charcoal/50 block">
                  Entry Instructions
                </span>
                <span className="text-xs text-ticket-charcoal/80 leading-relaxed block">
                  {effectiveEntry}
                </span>
              </div>
            </div>
          )}

          {!effectiveDoors && !effectiveEntry && (
            <p className="text-xs text-ticket-charcoal/60">
              Please arrive early and present your official digital QR E-Ticket at the entrance.
            </p>
          )}
        </div>
      </div>

      {/* Embedded Map OR Honest Missing Location Notice (never renders a fake map) */}
      {canRenderMap ? (
        <div className="rounded-2xl overflow-hidden border border-ticket-beige bg-ticket-ivory relative h-72 sm:h-80 shadow-inner">
          <iframe
            src={embedUrl}
            title={`Location map for ${displayName}`}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            allowFullScreen
            className="w-full h-full border-0"
          />
        </div>
      ) : (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-6 flex items-start gap-3">
          <AlertCircle size={20} className="text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h4 className="text-xs font-bold uppercase tracking-wider text-amber-900">
              Map Coordinates Pending Verification
            </h4>
            <p className="text-xs text-amber-800/80 leading-relaxed">
              Verified street address and GPS map coordinates for <strong>{displayName}</strong> have not yet been supplied by the venue organizer.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
