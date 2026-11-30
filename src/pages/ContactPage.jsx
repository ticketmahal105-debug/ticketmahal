import { useEffect } from 'react';
import { motion } from 'framer-motion';
import { Phone, Mail, MessageCircle, MapPin, Clock, ArrowRight, ShieldCheck, HelpCircle, ExternalLink } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { CONTACT_CONFIG } from '../config/contactConfig';

export default function ContactPage() {
  const { t, i18n } = useTranslation();
  const isRtl = i18n.language?.startsWith('ar');
  useEffect(() => {
    document.title = 'Contact Us — Customer Concierge & Support | Ticket Mahal';
    window.scrollTo(0, 0);

    let canonical = document.querySelector('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.setAttribute('rel', 'canonical');
      document.head.appendChild(canonical);
    }
    canonical.setAttribute('href', 'https://ticketmahal.com/contact');
  }, []);

  return (
    <div className="bg-ticket-ivory min-h-screen text-ticket-charcoal flex flex-col justify-between selection:bg-ticket-burgundy/20 selection:text-ticket-burgundy">
      <Navbar />

      <main className="flex-1 pt-28 md:pt-36 pb-24">
        {/* HERO INTRO SECTION */}
        <div className="max-w-7xl mx-auto px-6 mb-16 text-center">
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="max-w-3xl mx-auto space-y-4"
          >
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-ticket-burgundy/10 border border-ticket-burgundy/20 text-ticket-burgundy text-xs font-semibold tracking-wider uppercase">
              <span className="w-1.5 h-1.5 rounded-full bg-ticket-burgundy animate-pulse" />
              {t('contact.badge')}
            </div>

            <h1 className="font-playfair text-4xl sm:text-5xl md:text-6xl font-extrabold text-ticket-charcoal tracking-tight">
              {t('contact.title')}
            </h1>

            <p className="text-base sm:text-lg text-ticket-charcoal/70 font-light leading-relaxed max-w-2xl mx-auto">
              {t('contact.subtitle')}
            </p>
          </motion.div>
        </div>

        {/* THREE PRIMARY CONTACT CHANNELS (Call Us, Email Us, WhatsApp Us) */}
        <div className="max-w-7xl mx-auto px-6 mb-16">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">

            {/* OPTION 1: CALL US */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.1 }}
              className="bg-ticket-white rounded-3xl p-8 sm:p-10 border border-ticket-beige/90 shadow-sm hover:shadow-xl hover:border-ticket-gold/40 transition-all duration-300 flex flex-col justify-between group"
            >
              <div className="space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-ticket-burgundy/10 text-ticket-burgundy flex items-center justify-center group-hover:scale-105 group-hover:bg-ticket-burgundy group-hover:text-white transition-all duration-300">
                  <Phone size={26} />
                </div>

                <div className="space-y-2">
                  <h2 className="font-playfair text-2xl font-bold text-ticket-charcoal">
                    {t('contact.callUs')}
                  </h2>
                  <p className="text-sm text-ticket-charcoal/70 font-light leading-relaxed">
                    {t('contact.callUsDesc')}
                  </p>
                </div>

                <div className="pt-2">
                  <span className="text-xs uppercase font-semibold tracking-wider text-ticket-charcoal/50 block mb-1">
                    {isRtl ? 'رقم الهاتف المباشر' : 'Direct Phone Line'}
                  </span>
                  <p className="font-mono text-base sm:text-lg font-bold text-ticket-burgundy ltr-lock" dir="ltr">
                    {CONTACT_CONFIG.phoneDisplay}
                  </p>
                  <p className="text-[11px] text-ticket-charcoal/50 mt-1">
                    {isRtl ? 'ساعات العمل: ' : 'Operating: '}{CONTACT_CONFIG.operatingHours.time}
                  </p>
                </div>
              </div>

              <div className="pt-8">
                <a
                  href={CONTACT_CONFIG.phoneTel}
                  className="w-full py-3.5 px-6 bg-ticket-burgundy text-white text-xs sm:text-sm font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-all duration-200 shadow-md flex items-center justify-center gap-2 group-hover:shadow-lg"
                >
                  <Phone size={16} />
                  <span>{t('contact.callUsAction')}</span>
                </a>
              </div>
            </motion.div>

            {/* OPTION 2: EMAIL US */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.2 }}
              className="bg-ticket-white rounded-3xl p-8 sm:p-10 border border-ticket-beige/90 shadow-sm hover:shadow-xl hover:border-ticket-gold/40 transition-all duration-300 flex flex-col justify-between group"
            >
              <div className="space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-ticket-gold/15 text-ticket-gold flex items-center justify-center group-hover:scale-105 group-hover:bg-ticket-gold group-hover:text-ticket-charcoal transition-all duration-300">
                  <Mail size={26} />
                </div>

                <div className="space-y-2">
                  <h2 className="font-playfair text-2xl font-bold text-ticket-charcoal">
                    {t('contact.emailUs')}
                  </h2>
                  <p className="text-sm text-ticket-charcoal/70 font-light leading-relaxed">
                    {t('contact.emailUsDesc')}
                  </p>
                </div>

                <div className="pt-2">
                  <span className="text-xs uppercase font-semibold tracking-wider text-ticket-charcoal/50 block mb-1">
                    {isRtl ? 'البريد الإلكتروني المعتمد' : 'Verified Support Email'}
                  </span>
                  <p className="font-mono text-sm sm:text-base font-bold text-ticket-charcoal truncate ltr-lock" dir="ltr">
                    {CONTACT_CONFIG.supportEmail}
                  </p>
                  <p className="text-[11px] text-ticket-charcoal/50 mt-1">
                    {t('contact.responseTarget')}
                  </p>
                </div>
              </div>

              <div className="pt-8">
                <a
                  href={CONTACT_CONFIG.supportEmailMailto}
                  className="w-full py-3.5 px-6 bg-ticket-charcoal text-white text-xs sm:text-sm font-semibold rounded-xl hover:bg-ticket-burgundy transition-all duration-200 shadow-md flex items-center justify-center gap-2 group-hover:shadow-lg"
                >
                  <Mail size={16} />
                  <span>{t('contact.emailUsAction')}</span>
                </a>
              </div>
            </motion.div>

            {/* OPTION 3: WHATSAPP US */}
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, delay: 0.3 }}
              className="bg-ticket-white rounded-3xl p-8 sm:p-10 border border-ticket-beige/90 shadow-sm hover:shadow-xl hover:border-emerald-300 transition-all duration-300 flex flex-col justify-between group"
            >
              <div className="space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center group-hover:scale-105 group-hover:bg-emerald-600 group-hover:text-white transition-all duration-300">
                  <MessageCircle size={26} />
                </div>

                <div className="space-y-2">
                  <h2 className="font-playfair text-2xl font-bold text-ticket-charcoal">
                    {t('contact.whatsAppUs')}
                  </h2>
                  <p className="text-sm text-ticket-charcoal/70 font-light leading-relaxed">
                    {t('contact.whatsAppUsDesc')}
                  </p>
                </div>

                <div className="pt-2">
                  <span className="text-xs uppercase font-semibold tracking-wider text-ticket-charcoal/50 block mb-1">
                    {isRtl ? 'واتساب الرسمي' : 'Official WhatsApp'}
                  </span>
                  <p className="font-mono text-base sm:text-lg font-bold text-emerald-700 ltr-lock" dir="ltr">
                    {CONTACT_CONFIG.whatsAppDisplay}
                  </p>
                  <p className="text-[11px] text-ticket-charcoal/50 mt-1">
                    {isRtl ? 'دعم فوري متاح 7 أيام في الأسبوع' : 'Prefilled support chat available 7 days a week'}
                  </p>
                </div>
              </div>

              <div className="pt-8">
                <a
                  href={CONTACT_CONFIG.whatsAppUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full py-3.5 px-6 bg-emerald-700 text-white text-xs sm:text-sm font-semibold rounded-xl hover:bg-emerald-800 transition-all duration-200 shadow-md flex items-center justify-center gap-2 group-hover:shadow-lg"
                >
                  <MessageCircle size={16} />
                  <span>{t('contact.whatsAppUsAction')}</span>
                </a>
              </div>
            </motion.div>

          </div>
        </div>

        {/* OFFICE ADDRESS & OPERATING HOURS */}
        <div className="max-w-7xl mx-auto px-6 mb-16">
          <div className="bg-ticket-white rounded-3xl border border-ticket-beige/80 p-8 sm:p-12 shadow-sm grid grid-cols-1 lg:grid-cols-2 gap-8 items-center text-left">
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-ticket-burgundy">
                <MapPin size={22} />
                <span className="text-xs uppercase font-bold tracking-widest">
                  Executive Headquarters
                </span>
              </div>
              <h3 className="font-playfair text-2xl sm:text-3xl font-bold text-ticket-charcoal">
                Ticket Mahal Downtown Dubai
              </h3>
              <p className="text-sm text-ticket-charcoal/75 font-light leading-relaxed">
                {CONTACT_CONFIG.office.fullAddress}
              </p>
              <div className="pt-2 flex items-center gap-2 text-xs font-semibold text-ticket-burgundy">
                <ShieldCheck size={16} />
                <span>Licensed Online Ticketing & Entertainment Platform in the UAE</span>
              </div>
            </div>

            <div className="border-t lg:border-t-0 lg:border-l border-ticket-beige/80 pt-6 lg:pt-0 lg:pl-10 space-y-4">
              <div className="flex items-center gap-2 text-ticket-gold">
                <Clock size={22} />
                <span className="text-xs uppercase font-bold tracking-widest text-ticket-charcoal">
                  Concierge Operating Hours
                </span>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between items-center text-sm border-b border-ticket-beige/40 pb-2">
                  <span className="text-ticket-charcoal/70">Monday – Sunday:</span>
                  <span className="font-semibold text-ticket-charcoal">{CONTACT_CONFIG.operatingHours.time}</span>
                </div>
                <div className="flex justify-between items-center text-sm border-b border-ticket-beige/40 pb-2">
                  <span className="text-ticket-charcoal/70">Digital Ticket Access:</span>
                  <span className="font-semibold text-emerald-700">24 / 7 Automated Delivery</span>
                </div>
                <div className="flex justify-between items-center text-sm pt-1">
                  <span className="text-ticket-charcoal/70">Average Response Time:</span>
                  <span className="font-medium text-ticket-charcoal/80">Under 2 Hours</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* FREQUENTLY ASKED QUESTIONS QUICK NAVIGATION */}
        <div className="max-w-7xl mx-auto px-6">
          <div className="bg-[#FAF6EE] rounded-3xl border border-ticket-gold/30 p-8 sm:p-10 flex flex-col md:flex-row items-center justify-between gap-6 text-left">
            <div className="space-y-2 max-w-xl">
              <div className="flex items-center gap-2 text-ticket-burgundy">
                <HelpCircle size={20} />
                <span className="text-xs uppercase font-bold tracking-wider">Common Questions</span>
              </div>
              <h3 className="font-playfair text-xl sm:text-2xl font-bold text-ticket-charcoal">
                Looking for Quick Answers?
              </h3>
              <p className="text-xs sm:text-sm text-ticket-charcoal/70 font-light leading-relaxed">
                Check our Knowledge Base for immediate answers regarding digital QR code access, seat reservation hold times, age ratings, and refund policies.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <Link
                to="/faqs"
                className="px-6 py-3 bg-ticket-burgundy text-white text-xs font-semibold rounded-xl hover:bg-ticket-burgundy/90 transition-all flex items-center gap-2 shadow-sm"
              >
                <span>Browse FAQs</span>
                <ArrowRight size={14} />
              </Link>
              <Link
                to="/refund-policy"
                className="px-6 py-3 bg-ticket-white text-ticket-charcoal border border-ticket-beige text-xs font-semibold rounded-xl hover:border-ticket-gold transition-all flex items-center gap-2 shadow-sm"
              >
                <span>Refund Policy</span>
              </Link>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </div>
  );
}
