/**
 * Official Google Maps URL builders synchronized with verified venue metadata & Admin -> Venues (QA #27).
 * Supports verified coordinates, Google Maps Place IDs, and verified full street addresses.
 */

function parseCoordinate(value) {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
}

/**
 * Builds canonical Google Maps place search, directions, and embed URLs from verified venue fields.
 * Never fabricates coordinates or broken links when location data is missing.
 */
export function buildVenueMapLinks({ venueName, venueDetails, city } = {}) {
  const displayName = (venueDetails?.name || venueName || '').trim() || 'Venue To Be Confirmed';
  const displayAddress = (venueDetails?.address || '').trim();
  const displayCity = (venueDetails?.city || city || 'Dubai').trim();
  const placeId = (venueDetails?.place_id || '').trim();

  const lat = parseCoordinate(venueDetails?.latitude);
  const lng = parseCoordinate(venueDetails?.longitude);
  const hasCoordinates = lat !== null && lng !== null && (lat !== 0 || lng !== 0);
  const hasVerifiedAddress = displayAddress.length > 4;
  const hasPlaceId = placeId.length > 5;

  const customMapUrl = (venueDetails?.map_url || '').trim();
  const hasCustomGoogleMapUrl = /^https:\/\/(www\.)?(google\.com\/maps|maps\.google\.com|maps\.app\.goo\.gl)\//i.test(
    customMapUrl
  );

  const hasVerifiedLocation = hasCoordinates || hasVerifiedAddress || hasPlaceId || hasCustomGoogleMapUrl;

  if (!hasVerifiedLocation) {
    return {
      displayName,
      displayAddress: displayAddress || null,
      displayCity,
      hasVerifiedLocation: false,
      hasCoordinates: false,
      hasVerifiedAddress: false,
      hasPlaceId: false,
      latitude: null,
      longitude: null,
      searchUrl: null,
      directionsUrl: null,
      embedUrl: null,
      placeId: null,
      queryLabel: null,
    };
  }

  const cleanLabelName = displayName !== 'Venue To Be Confirmed' ? displayName : '';
  const locationParts = [cleanLabelName, displayAddress, displayCity, 'UAE'].filter(Boolean);
  const textLocation = locationParts.join(', ');
  const coordinatePair = hasCoordinates ? `${lat},${lng}` : null;

  const primaryQueryValue = coordinatePair || textLocation;
  const encodedQuery = encodeURIComponent(primaryQueryValue);
  const encodedPlaceId = hasPlaceId ? encodeURIComponent(placeId) : null;

  const searchUrl =
    !hasCoordinates && !hasVerifiedAddress && !hasPlaceId && hasCustomGoogleMapUrl
      ? customMapUrl
      : `https://www.google.com/maps/search/?api=1&query=${encodedQuery}${
          encodedPlaceId ? `&query_place_id=${encodedPlaceId}` : ''
        }`;

  const destinationValue = coordinatePair || textLocation;
  const encodedDestination = encodeURIComponent(destinationValue);
  const directionsUrl =
    !hasCoordinates && !hasVerifiedAddress && !hasPlaceId && hasCustomGoogleMapUrl
      ? customMapUrl
      : `https://www.google.com/maps/dir/?api=1&destination=${encodedDestination}${
          encodedPlaceId ? `&destination_place_id=${encodedPlaceId}` : ''
        }`;

  const embedQuery = hasCoordinates ? coordinatePair : encodeURIComponent(textLocation);
  const embedUrl =
    hasCoordinates || hasVerifiedAddress
      ? `https://maps.google.com/maps?q=${embedQuery}&hl=en&z=15&output=embed`
      : null;

  return {
    displayName,
    displayAddress: displayAddress || null,
    displayCity,
    hasVerifiedLocation: true,
    hasCoordinates,
    hasVerifiedAddress,
    hasPlaceId,
    latitude: hasCoordinates ? lat : null,
    longitude: hasCoordinates ? lng : null,
    searchUrl,
    directionsUrl,
    embedUrl,
    placeId: hasPlaceId ? placeId : null,
    queryLabel: textLocation,
  };
}
