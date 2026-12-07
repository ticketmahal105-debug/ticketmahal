import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { MapPin, Users, Building2, CheckCircle2, ArrowRight, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { usePageSeo } from '../utils/seoUtils';

const VENUES = [
  {
    id: 'vox-moe',
    name: 'Vox Cinemas, Mall of the Emirates',
    type: 'Luxury Multiplex & IMAX',
    city: 'Dubai',
    area: 'Al Barsha 1, Sheikh Zayed Road',
    capacity: 1800,
    screens: 14,
    image: 'https://images.unsplash.com/photo-1489599849927-2ee91cede3ba?auto=format&fit=crop&q=80&w=1200',
    description: 'The flagship cinematic destination of the UAE, offering multi-sensory 4DX, sprawling IMAX with Laser, and opulent Theatre by Rhodes fine dining cinema auditoriums.',
    amenities: ['IMAX with Laser', 'Theatre by Rhodes Gourmet', 'Valet Parking', 'Dedicated VIP Lounge', 'Direct Metro Access (MOE Station)'],
    entryInstructions: 'Located on Level 2, Food Court entrance. Valet available at Main Entrance 1.',
    featuredEventSlug: 'spider-man-brand-new-day'
  },
  {
    id: 'roxy-city-walk',
    name: 'Roxy Cinemas, City Walk',
    type: 'Boutique Platinum Plus',
    city: 'Dubai',
    area: 'City Walk, Al Wasl',
    capacity: 1200,
    screens: 10,
    image: 'https://images.unsplash.com/photo-1517604931442-7e0c8ed2963c?auto=format&fit=crop&q=80&w=1200',
    description: 'A stylish boutique cinema experience featuring handcrafted Italian leather reclining armchairs, personalized butler call-service, and a curated gourmet food menu.',
    amenities: ['Platinum Plus Recliners', 'Butler Call Buttons', 'Curated Confectionery', 'Underground Validated Parking', 'Al Fresco Terrace'],
    entryInstructions: 'Located on Street 10, City Walk 2. Use Underground P2 parking for direct lift access.',
    featuredEventSlug: 'the-odyssey'
  },
  {
    id: 'reel-dubai-mall',
    name: 'Reel Cinemas, Dubai Mall',
    type: 'Megaplex & Dolby Cinema',
    city: 'Dubai',
    area: 'Downtown Dubai',
    capacity: 2800,
    screens: 26,
    image: 'https://images.unsplash.com/photo-1595769816263-9b910be24d5f?auto=format&fit=crop&q=80&w=1200',
    description: 'One of the world’s largest entertainment hubs with 26 screens, Dolby Cinema spatial audio, Dine-in Cinema suites, and direct views of the iconic Burj Khalifa.',
    amenities: ['Dolby Cinema Atmos', 'Dine-In Restaurant Suites', 'VIP Suites with Pillows & Blankets', 'Valet at Fashion Avenue', 'Burj Khalifa Promenades'],
    entryInstructions: 'Located on Level 2, Dubai Mall. Grand Parking or Fashion Parking provide the nearest access.',
    featuredEventSlug: 'toy-story-5'
  },
  {
    id: 'cinema-city-fountain-views',
    name: 'Cinema City, Fountain Views',
    type: 'Boutique VIP Cinema',
    city: 'Dubai',
    area: 'Downtown Dubai',
    capacity: 950,
    screens: 6,
    image: 'https://images.unsplash.com/photo-1478720568477-152d9b164e26?auto=format&fit=crop&q=80&w=1200',
    description: 'An exclusive cinematic lounge designed for discerning cinema enthusiasts, boasting private screening rooms, mixology bars, and breathtaking panoramas.',
    amenities: ['Private Screening Salons', 'Artisan Mocktail & Beverage Bar', 'VIP Concierge Check-in', 'Complimentary Valet', 'Skyline Terraces'],
    entryInstructions: 'Located inside Dubai Mall Fountain Views expansion, Level 3.',
    featuredEventSlug: 'practical-magic-2'
  },
  {
    id: 'novo-ibn-battuta',
    name: 'Novo Cinemas, Ibn Battuta',
    type: 'IMAX Megaplex',
    city: 'Dubai',
    area: 'Jebel Ali Village',
    capacity: 2100,
    screens: 21,
    image: 'https://images.unsplash.com/photo-1536440136628-849c177e76a1?auto=format&fit=crop&q=80&w=1200',
    description: 'Home to the Middle East’s historic giant-screen IMAX auditorium alongside 21 diverse halls themed around legendary world travels.',
    amenities: ['7-Story High IMAX Screen', 'Novo 7-Star VIP Seating', 'Kids Movie Suites', 'Massive Free Surface Parking', 'Metro Connected (Ibn Battuta)'],
    entryInstructions: 'Enter through the China Court or Persia Court entrances for fastest access.',
    featuredEventSlug: 'insidious-out-of-the-further'
  },
  {
    id: 'dubai-opera',
    name: 'Dubai Opera',
    type: 'Performing Arts Theatre',
    city: 'Dubai',
    area: 'Downtown Dubai, Opera District',
    capacity: 2000,
    screens: 1,
    image: 'https://images.unsplash.com/photo-1507676184212-d03ab07a01bf?auto=format&fit=crop&q=80&w=1200',
    description: 'A 2,000-seat multi-format performing arts theatre shaped like a traditional dhow, hosting opera, ballet, West End musicals, and classical concerts.',
    amenities: ['Multi-configuration Auditorium', 'Rooftop Fine Dining Restaurant', 'Dress Circle & Royal Boxes', 'Valet at Opera Plaza', 'Acoustic Sound Reflector'],
    entryInstructions: 'Sheikh Mohammed bin Rashid Blvd. Underground Opera parking with pedestrian tunnel.',
    featuredEventSlug: null
  },
  {
    id: 'coca-cola-arena',
    name: 'Coca-Cola Arena',
    type: 'Live Concert Arena',
    city: 'Dubai',
    area: 'City Walk, Al Safa',
    capacity: 17000,
    screens: 1,
    image: 'https://images.unsplash.com/photo-1540039155733-5bb30b53aa14?auto=format&fit=crop&q=80&w=1200',
    description: 'The Middle East’s premier, fully air-conditioned indoor arena hosting world-touring musicians, comedy superstars, and championship sporting spectacles year-round.',
    amenities: ['Climate-controlled 17,000 Capacity', '42 Luxury Hospitality Suites', 'Automated Bowl Drapery', 'Concession Food Courts', 'Al Safa Metro Proximity'],
    entryInstructions: 'Main gates open 90 minutes prior to showtimes. Please arrive early for security checks.',
    featuredEventSlug: null
  },
  {
    id: 'etihad-arena',
    name: 'Etihad Arena',
    type: 'Waterfront Mega-Arena',
    city: 'Abu Dhabi',
    area: 'Yas Bay Waterfront, Yas Island',
    capacity: 18000,
    screens: 1,
    image: 'https://images.unsplash.com/photo-1514525253161-7a46d19cd819?auto=format&fit=crop&q=80&w=1200',
    description: 'An architectural marvel nestled on Yas Bay, Etihad Arena represents the peak of modern entertainment hospitality in the UAE capital.',
    amenities: ['Customizable Dynamic Seating', 'Yas Bay Waterfront Boardwalk', 'Luxury VIP Club Lounge', 'Ample Multi-tier Parking', 'YAS Island Shuttle Connections'],
    entryInstructions: 'Yas Drive, Yas Bay Waterfront. Dedicated drop-off bays at Gate 1 and Gate 3.',
    featuredEventSlug: null
  }
];

export default function VenuesPage() {
  usePageSeo({
    title: 'Verified UAE Venues & Auditoriums | Ticket Mahal',
    description: 'Explore premier cinemas, arenas, concert halls, and cultural venues across Dubai and the UAE partnering with Ticket Mahal.',
    canonicalPath: '/venues',
  });
  const [selectedCity, setSelectedCity] = useState('All');
  const [selectedVenueModal, setSelectedVenueModal] = useState(null);

  const filteredVenues = VENUES.filter(v => {
    if (selectedCity === 'All') return true;
    return v.city.toLowerCase() === selectedCity.toLowerCase();
  });

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-32 pb-24">
        {/* Header Hero */}
        <div className="max-w-7xl mx-auto px-6 mb-12 text-left">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-8 border-b border-ticket-beige/60">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="w-2 h-2 rounded-full bg-ticket-burgundy" />
                <span className="text-xs uppercase tracking-[0.25em] font-semibold text-ticket-burgundy">
                  Venues & Palaces of Culture
                </span>
              </div>
              <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
                Our Partner Venues
              </h1>
              <p className="text-sm sm:text-base text-ticket-charcoal/60 mt-3 max-w-2xl font-light leading-relaxed">
                Step into the United Arab Emirates' most prestigious screening halls, concert amphitheatres, and royal opera houses.
              </p>
            </div>

            {/* City Filter Pills */}
            <div className="flex items-center gap-2">
              {['All', 'Dubai', 'Abu Dhabi'].map(city => (
                <button
                  key={city}
                  onClick={() => setSelectedCity(city)}
                  className={`px-5 py-2 rounded-full text-xs font-semibold transition-all duration-300 ${
                    selectedCity === city
                      ? 'bg-ticket-burgundy text-white shadow-sm'
                      : 'bg-ticket-white text-ticket-charcoal/70 border border-ticket-beige hover:border-ticket-burgundy/40 hover:text-ticket-charcoal'
                  }`}
                >
                  {city === 'All' ? 'All Emirates' : city}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Venues Grid */}
        <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8 text-left">
          {filteredVenues.map((venue, idx) => (
            <motion.div
              key={venue.id}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, delay: idx * 0.05 }}
              className="group bg-ticket-white rounded-3xl border border-ticket-beige/80 overflow-hidden shadow-sm hover:shadow-xl transition-all duration-300 flex flex-col justify-between"
            >
              <div>
                {/* Photo & Badge */}
                <div className="relative aspect-[16/10] overflow-hidden bg-ticket-charcoal/10">
                  <img
                    src={venue.image}
                    alt={venue.name}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                    loading="lazy"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />

                  <div className="absolute top-4 left-4 right-4 flex items-center justify-between">
                    <span className="px-3 py-1 bg-ticket-burgundy/90 backdrop-blur-md text-white text-[10px] font-bold tracking-widest uppercase rounded-full shadow-sm">
                      {venue.type}
                    </span>
                    <span className="px-3 py-1 bg-black/60 backdrop-blur-md text-white/90 text-[10px] font-semibold rounded-full flex items-center gap-1">
                      <MapPin size={10} className="text-ticket-gold" />
                      {venue.city}
                    </span>
                  </div>

                  <div className="absolute bottom-4 left-4 right-4 text-white">
                    <h3 className="font-playfair text-xl font-bold leading-tight drop-shadow-sm">
                      {venue.name}
                    </h3>
                    <p className="text-xs text-white/80 mt-1 line-clamp-1">
                      {venue.area}
                    </p>
                  </div>
                </div>

                {/* Content */}
                <div className="p-6 space-y-4">
                  <div className="grid grid-cols-2 gap-3 text-xs border-b border-ticket-beige/40 pb-4">
                    <div className="flex items-center gap-2 text-ticket-charcoal/70">
                      <Users size={15} className="text-ticket-burgundy" />
                      <span>{venue.capacity.toLocaleString()} Seats</span>
                    </div>
                    <div className="flex items-center gap-2 text-ticket-charcoal/70">
                      <Building2 size={15} className="text-ticket-gold" />
                      <span>{venue.screens} {venue.screens === 1 ? 'Hall / Arena' : 'Screens'}</span>
                    </div>
                  </div>

                  <p className="text-xs text-ticket-charcoal/70 line-clamp-2 leading-relaxed font-light">
                    {venue.description}
                  </p>

                  {/* Amenities Highlights */}
                  <div className="space-y-1.5 pt-1">
                    {venue.amenities.slice(0, 3).map((amenity, i) => (
                      <div key={i} className="flex items-center gap-2 text-[11px] text-ticket-charcoal/80">
                        <CheckCircle2 size={13} className="text-ticket-burgundy shrink-0" />
                        <span className="truncate">{amenity}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Bottom Actions */}
              <div className="p-6 pt-0 border-t border-ticket-beige/40 mt-4 flex items-center gap-3">
                <button
                  onClick={() => setSelectedVenueModal(venue)}
                  className="flex-1 py-2.5 px-3 rounded-xl border border-ticket-beige text-xs font-semibold text-ticket-charcoal hover:bg-ticket-ivory hover:border-ticket-burgundy/40 transition-colors text-center"
                >
                  Venue Details
                </button>
                <Link
                  to={`/events?venue=${encodeURIComponent(venue.name)}`}
                  className="flex-1 py-2.5 px-3 rounded-xl bg-ticket-burgundy text-white text-xs font-semibold hover:bg-ticket-burgundy/90 transition-all text-center flex items-center justify-center gap-1.5 shadow-sm"
                >
                  <span>View Events</span>
                  <ArrowRight size={13} />
                </Link>
              </div>
            </motion.div>
          ))}
        </div>
      </main>

      {/* Venue Detail Modal */}
      <AnimatePresence>
        {selectedVenueModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedVenueModal(null)}
              className="absolute inset-0 bg-ticket-charcoal/60 backdrop-blur-sm"
            />

            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-2xl bg-ticket-white rounded-3xl shadow-2xl border border-ticket-beige overflow-hidden z-10 max-h-[90vh] flex flex-col"
            >
              <div className="relative aspect-[16/9] w-full">
                <img
                  src={selectedVenueModal.image}
                  alt={selectedVenueModal.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
                <button
                  onClick={() => setSelectedVenueModal(null)}
                  className="absolute top-4 right-4 p-2 rounded-full bg-black/40 text-white hover:bg-black/70 transition-colors"
                >
                  <X size={18} />
                </button>
                <div className="absolute bottom-4 left-6 right-6 text-white text-left">
                  <span className="text-[10px] uppercase font-bold tracking-widest text-ticket-gold">
                    {selectedVenueModal.type} • {selectedVenueModal.city}
                  </span>
                  <h2 className="font-playfair text-2xl sm:text-3xl font-bold mt-1">
                    {selectedVenueModal.name}
                  </h2>
                </div>
              </div>

              <div className="p-6 sm:p-8 overflow-y-auto space-y-6 text-left">
                <div>
                  <h4 className="text-xs uppercase tracking-wider font-bold text-ticket-burgundy mb-2">
                    About the Venue
                  </h4>
                  <p className="text-sm text-ticket-charcoal/80 leading-relaxed font-light">
                    {selectedVenueModal.description}
                  </p>
                </div>

                <div className="grid grid-cols-2 gap-4 bg-ticket-ivory/60 p-4 rounded-2xl border border-ticket-beige/60">
                  <div>
                    <span className="text-[11px] text-ticket-charcoal/50 block">Capacity</span>
                    <span className="text-sm font-bold text-ticket-charcoal">{selectedVenueModal.capacity.toLocaleString()} Guests</span>
                  </div>
                  <div>
                    <span className="text-[11px] text-ticket-charcoal/50 block">Auditoriums</span>
                    <span className="text-sm font-bold text-ticket-charcoal">{selectedVenueModal.screens} Screens / Stages</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-[11px] text-ticket-charcoal/50 block">Location</span>
                    <span className="text-xs font-medium text-ticket-charcoal">{selectedVenueModal.area}, {selectedVenueModal.city}, UAE</span>
                  </div>
                </div>

                <div>
                  <h4 className="text-xs uppercase tracking-wider font-bold text-ticket-burgundy mb-3">
                    Premium Amenities & Facilities
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {selectedVenueModal.amenities.map((amenity, i) => (
                      <div key={i} className="flex items-center gap-2 text-xs text-ticket-charcoal/80">
                        <CheckCircle2 size={15} className="text-ticket-burgundy shrink-0" />
                        <span>{amenity}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h4 className="text-xs uppercase tracking-wider font-bold text-ticket-burgundy mb-2">
                    Guest Arrival & Admission
                  </h4>
                  <p className="text-xs text-ticket-charcoal/70 bg-ticket-ivory/40 p-3.5 rounded-xl border border-ticket-beige/40 leading-relaxed">
                    {selectedVenueModal.entryInstructions}
                  </p>
                </div>

                <div className="pt-4 flex gap-3">
                  <Link
                    to={`/events?venue=${encodeURIComponent(selectedVenueModal.name)}`}
                    onClick={() => setSelectedVenueModal(null)}
                    className="flex-1 py-3 px-6 bg-ticket-burgundy text-white rounded-xl text-xs font-semibold text-center hover:bg-ticket-burgundy/90 transition-all shadow-md flex items-center justify-center gap-2"
                  >
                    <span>View Scheduled Events at {selectedVenueModal.city}</span>
                    <ArrowRight size={14} />
                  </Link>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <Footer />
    </div>
  );
}
