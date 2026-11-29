/**
 * Centralized Business Contact Configuration for Ticket Mahal
 * Primary Production Domain: https://ticketmahal.com
 * Location: Dubai, United Arab Emirates
 */

export const CONTACT_CONFIG = {
  // Brand & Support
  brandName: 'Ticket Mahal',
  domain: 'https://ticketmahal.com',
  productionDomain: 'ticketmahal.com',

  // Customer Support Email
  supportEmail: 'support@ticketmahal.com',
  supportEmailMailto: 'mailto:support@ticketmahal.com',

  // Specialized Department Emails
  careersEmail: 'careers@ticketmahal.com',
  pressEmail: 'press@ticketmahal.com',
  privacyEmail: 'privacy@ticketmahal.com',

  // Business Phone (Toll-Free / VIP Concierge)
  phoneDisplay: '+971 4 800 MAHAL (62425)',
  phoneCleanDisplay: '+971 4 800 62425',
  phoneTel: 'tel:+971480062425',
  rawPhoneNumber: '+971480062425',

  // Official WhatsApp Business Contact
  // Format for wa.me must be pure international digits without '+', spaces, or hyphens: 971480062425
  whatsAppDigits: '971480062425',
  whatsAppDisplay: '+971 4 800 62425',
  whatsAppPrefill: 'Hi Ticket Mahal, I would like some assistance.',
  whatsAppUrl: 'https://wa.me/971480062425?text=Hi%20Ticket%20Mahal%2C%20I%20would%20like%20some%20assistance.',

  // Physical Headquarters & Concierge
  office: {
    name: 'Ticket Mahal Executive Offices',
    building: 'Boulevard Plaza, Tower 1, Level 14',
    district: 'Downtown Dubai',
    city: 'Dubai',
    country: 'United Arab Emirates',
    fullAddress: 'Boulevard Plaza, Tower 1, Level 14, Downtown Dubai, United Arab Emirates',
    googleMapsUrl: 'https://maps.google.com/?q=Boulevard+Plaza+Tower+1+Downtown+Dubai'
  },

  // Operating Hours
  operatingHours: {
    days: 'Monday to Sunday',
    time: '9:00 AM – 11:00 PM GST',
    full: 'Monday to Sunday: 9:00 AM – 11:00 PM GST',
    responseTarget: 'Within 2 hours during active concierge periods'
  },

  // Verified Official Social Media Handles
  socialMedia: {
    instagram: {
      name: 'Instagram',
      handle: '@ticketmahal',
      url: 'https://instagram.com/ticketmahal'
    },
    facebook: {
      name: 'Facebook',
      handle: 'ticketmahal',
      url: 'https://facebook.com/ticketmahal'
    },
    twitter: {
      name: 'X (Twitter)',
      handle: '@ticketmahal',
      url: 'https://x.com/ticketmahal'
    }
  }
};

export default CONTACT_CONFIG;
