/**
 * Verified UAE Venues metadata registry synchronized with Admin -> Venues (persistenceService.js).
 * Used as baseline lookup when resolving venue addresses, entry instructions, and coordinates.
 */
export const VERIFIED_UAE_VENUES = [
  {
    id: 'venue-vox-moe',
    name: 'Vox Cinemas, Mall of the Emirates',
    address: 'Level 2, Mall of the Emirates, Sheikh Zayed Rd, Al Barsha 1',
    area: 'Al Barsha',
    city: 'Dubai',
    emirate: 'Dubai',
    country: 'United Arab Emirates',
    latitude: 25.1181,
    longitude: 55.2006,
    description: 'Premier cinema destination featuring IMAX laser and luxury dining lounges.',
    entry_instructions: 'Level 2, near food court. Present digital QR ticket at usher stand.',
    doors_open: '30 mins before showtime',
    map_url: 'https://www.google.com/maps/search/?api=1&query=25.1181,55.2006',
    capacity: 450,
    status: 'active',
  },
  {
    id: 'venue-roxy-citywalk',
    name: 'Roxy Cinemas, City Walk',
    address: 'Street 10, City Walk, Al Wasl',
    area: 'City Walk',
    city: 'Dubai',
    emirate: 'Dubai',
    country: 'United Arab Emirates',
    latitude: 25.2067,
    longitude: 55.2633,
    description: 'Boutique cinematic luxury with plush reclining diamond armchairs.',
    entry_instructions: 'Main concourse City Walk. Underground P2 parking provides direct lift access.',
    doors_open: '30 mins before showtime',
    map_url: 'https://www.google.com/maps/search/?api=1&query=25.2067,55.2633',
    capacity: 350,
    status: 'active',
  },
  {
    id: 'venue-reel-dubaimall',
    name: 'Reel Cinemas, Dubai Mall',
    address: 'Level 2, The Dubai Mall, Downtown Dubai',
    area: 'Downtown Dubai',
    city: 'Dubai',
    emirate: 'Dubai',
    country: 'United Arab Emirates',
    latitude: 25.1972,
    longitude: 55.2796,
    description: 'One of the world’s largest megaplexes overlooking the Dubai Fountain.',
    entry_instructions: 'Level 2, Cinema Parking P7. Present digital QR pass for fast-track entry.',
    doors_open: '30 mins before showtime',
    map_url: 'https://www.google.com/maps/search/?api=1&query=25.1972,55.2796',
    capacity: 500,
    status: 'active',
  },
  {
    id: 'venue-cinema-city',
    name: 'Cinema City, Fountain Views',
    address: 'Level 3, Dubai Mall Fountain Views, Sheikh Mohammed bin Rashid Blvd, Downtown Dubai',
    area: 'Downtown Dubai',
    city: 'Dubai',
    emirate: 'Dubai',
    country: 'United Arab Emirates',
    latitude: 25.1950,
    longitude: 55.2818,
    description: 'Sophisticated entertainment lounge with licensed cinema auditoriums.',
    entry_instructions: 'Fountain Views Mall concourse level. Concierge check-in at main foyer.',
    doors_open: '30 mins before showtime',
    map_url: 'https://www.google.com/maps/search/?api=1&query=25.1950,55.2818',
    capacity: 280,
    status: 'active',
  },
  {
    id: 'venue-novo-ibn',
    name: 'Novo Cinemas, Ibn Battuta',
    address: 'China Court, Ibn Battuta Mall, Jebel Ali Village',
    area: 'Jebel Ali',
    city: 'Dubai',
    emirate: 'Dubai',
    country: 'United Arab Emirates',
    latitude: 25.0442,
    longitude: 55.1173,
    description: 'Iconic entertainment destination with immersive audio-visual tech.',
    entry_instructions: 'Enter through China Court or Persia Court entrances for fastest hall access.',
    doors_open: '30 mins before showtime',
    map_url: 'https://www.google.com/maps/search/?api=1&query=25.0442,55.1173',
    capacity: 320,
    status: 'active',
  },
  {
    id: 'venue-dubai-opera',
    name: 'Dubai Opera',
    address: 'Sheikh Mohammed bin Rashid Blvd, Downtown Dubai',
    area: 'Downtown Dubai',
    city: 'Dubai',
    emirate: 'Dubai',
    country: 'United Arab Emirates',
    latitude: 25.1945,
    longitude: 55.2721,
    description: 'The definitive performing arts centre of the UAE, hosting operas, ballets, and concerts.',
    entry_instructions: 'Smart elegant dress code. Doors close promptly at performance start time.',
    doors_open: '60 mins before curtain call',
    map_url: 'https://www.google.com/maps/search/?api=1&query=25.1945,55.2721',
    capacity: 2000,
    status: 'active',
  },
  {
    id: 'venue-cocacola-arena',
    name: 'Coca-Cola Arena',
    address: 'City Walk, Al Wasl',
    area: 'City Walk',
    city: 'Dubai',
    emirate: 'Dubai',
    country: 'United Arab Emirates',
    latitude: 25.2041,
    longitude: 55.2643,
    description: 'The Middle East’s biggest multipurpose indoor entertainment venue.',
    entry_instructions: 'Gates open 90 mins prior. Security screening and bag policy enforced.',
    doors_open: '90 mins before event',
    map_url: 'https://www.google.com/maps/search/?api=1&query=25.2041,55.2643',
    capacity: 17000,
    status: 'active',
  },
  {
    id: 'venue-etihad-arena',
    name: 'Etihad Arena',
    address: 'Yas Bay Waterfront, Yas Island',
    area: 'Yas Island',
    city: 'Abu Dhabi',
    emirate: 'Abu Dhabi',
    country: 'United Arab Emirates',
    latitude: 24.4628,
    longitude: 54.6033,
    description: 'Award-winning entertainment arena located on the vibrant Yas Bay Waterfront.',
    entry_instructions: 'Grand concourse entry via Waterfront promenade.',
    doors_open: '90 mins before event',
    map_url: 'https://www.google.com/maps/search/?api=1&query=24.4628,54.6033',
    capacity: 18000,
    status: 'active',
  },
];

/**
 * Matches a venue by ID or name (case-insensitive) against a venue list (live admin venues + verified fallback).
 */
export function resolveVenueDetails(eventOrVenueName, liveVenues = []) {
  const venueName =
    typeof eventOrVenueName === 'string'
      ? eventOrVenueName
      : eventOrVenueName?.venue_name || eventOrVenueName?.venue || '';
  const venueId = typeof eventOrVenueName === 'object' ? eventOrVenueName?.venue_id : null;

  const combined = [...(Array.isArray(liveVenues) ? liveVenues : []), ...VERIFIED_UAE_VENUES];

  if (venueId) {
    const byId = combined.find((v) => v.id === venueId);
    if (byId) return byId;
  }

  if (!venueName) return null;
  const target = venueName.trim().toLowerCase();

  return (
    combined.find((v) => v.name?.trim().toLowerCase() === target) ||
    combined.find((v) => target.includes(v.name?.trim().toLowerCase()) || v.name?.trim().toLowerCase().includes(target)) ||
    null
  );
}
