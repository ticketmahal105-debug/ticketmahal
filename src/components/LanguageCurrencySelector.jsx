import { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Globe, ChevronDown, Check, Coins } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useCurrency, SUPPORTED_CURRENCIES } from '../context/CurrencyContext';

export default function LanguageCurrencySelector({ variant = 'desktop', onSelect }) {
  const { i18n } = useTranslation();
  const { currency, setCurrency } = useCurrency();

  const [langOpen, setLangOpen] = useState(false);
  const [currOpen, setCurrOpen] = useState(false);

  const langRef = useRef(null);
  const currRef = useRef(null);

  const currentLang = i18n.language?.startsWith('ar') ? 'ar' : 'en';

  const languages = [
    { code: 'en', label: 'English', short: 'EN', dir: 'ltr' },
    { code: 'ar', label: 'العربية', short: 'عربي', dir: 'rtl' },
  ];

  // Close dropdowns on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (langRef.current && !langRef.current.contains(event.target)) {
        setLangOpen(false);
      }
      if (currRef.current && !currRef.current.contains(event.target)) {
        setCurrOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLanguageChange = (code) => {
    i18n.changeLanguage(code);
    setLangOpen(false);
    if (onSelect) onSelect();
  };

  const handleCurrencyChange = (code) => {
    setCurrency(code);
    setCurrOpen(false);
    if (onSelect) onSelect();
  };

  // MOBILE / DRAWER VARIANT
  if (variant === 'mobile') {
    return (
      <div className="flex flex-col gap-4 p-4 bg-white/70 rounded-2xl border border-ticket-beige/80">
        {/* Language Row */}
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs font-semibold text-ticket-charcoal/60 uppercase tracking-wider">
            <Globe size={14} className="text-ticket-burgundy" />
            <span>Language / اللغة</span>
          </div>
          <div className="grid grid-cols-2 gap-2">
            {languages.map((lng) => {
              const active = currentLang === lng.code;
              return (
                <button
                  key={lng.code}
                  type="button"
                  onClick={() => handleLanguageChange(lng.code)}
                  className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-between border transition-all ${
                    active
                      ? 'bg-ticket-burgundy text-white border-ticket-burgundy shadow-sm'
                      : 'bg-ticket-ivory text-ticket-charcoal border-ticket-beige/80 hover:border-ticket-gold'
                  }`}
                >
                  <span>{lng.label}</span>
                  {active && <Check size={14} />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Currency Row */}
        <div className="space-y-1.5 pt-2 border-t border-ticket-beige/50">
          <div className="flex items-center gap-2 text-xs font-semibold text-ticket-charcoal/60 uppercase tracking-wider">
            <Coins size={14} className="text-ticket-gold" />
            <span>Display Currency / العملة</span>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {SUPPORTED_CURRENCIES.map((curr) => {
              const active = currency === curr.code;
              return (
                <button
                  key={curr.code}
                  type="button"
                  onClick={() => handleCurrencyChange(curr.code)}
                  className={`py-2 px-1 rounded-xl text-xs font-bold text-center border transition-all ${
                    active
                      ? 'bg-ticket-burgundy text-white border-ticket-burgundy shadow-sm'
                      : 'bg-ticket-ivory text-ticket-charcoal/80 border-ticket-beige/80 hover:border-ticket-gold'
                  }`}
                  title={currentLang === 'ar' ? curr.nameAr : curr.nameEn}
                >
                  {curr.code}
                </button>
              );
            })}
          </div>
          <p className="text-[10px] text-ticket-charcoal/50 leading-tight pt-1">
            {currentLang === 'ar'
              ? 'يتم الدفع والتحصيل دائماً بالدرهم الإماراتي (AED).'
              : 'Official transactions are processed in AED.'}
          </p>
        </div>
      </div>
    );
  }

  // DESKTOP NAVBAR COMPACT VARIANT
  return (
    <div className="flex items-center gap-2">
      {/* 1. LANGUAGE SELECTOR */}
      <div ref={langRef} className="relative">
        <button
          type="button"
          onClick={() => {
            setLangOpen(!langOpen);
            setCurrOpen(false);
          }}
          aria-expanded={langOpen}
          aria-label="Select Language"
          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full text-xs font-semibold text-ticket-charcoal/80 hover:text-ticket-burgundy hover:bg-ticket-charcoal/5 border border-ticket-charcoal/15 transition-all"
        >
          <Globe size={13} className="text-ticket-burgundy" />
          <span>{currentLang === 'ar' ? 'العربية' : 'EN'}</span>
          <ChevronDown
            size={11}
            className={`text-ticket-charcoal/50 transition-transform duration-200 ${
              langOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <AnimatePresence>
          {langOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 rtl:right-auto rtl:left-0 mt-2 w-36 bg-ticket-white rounded-2xl shadow-xl border border-ticket-beige/90 py-1.5 z-50 overflow-hidden"
            >
              {languages.map((lng) => {
                const active = currentLang === lng.code;
                return (
                  <button
                    key={lng.code}
                    type="button"
                    onClick={() => handleLanguageChange(lng.code)}
                    className={`w-full px-3.5 py-2 text-xs flex items-center justify-between text-left rtl:text-right transition-colors ${
                      active
                        ? 'bg-ticket-burgundy/10 text-ticket-burgundy font-bold'
                        : 'text-ticket-charcoal hover:bg-ticket-ivory'
                    }`}
                  >
                    <span>{lng.label}</span>
                    {active && <Check size={13} className="text-ticket-burgundy" />}
                  </button>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* 2. CURRENCY SELECTOR */}
      <div ref={currRef} className="relative">
        <button
          type="button"
          onClick={() => {
            setCurrOpen(!currOpen);
            setLangOpen(false);
          }}
          aria-expanded={currOpen}
          aria-label="Select Currency"
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-full text-xs font-bold text-ticket-charcoal/80 hover:text-ticket-burgundy hover:bg-ticket-charcoal/5 border border-ticket-charcoal/15 transition-all font-mono"
        >
          <span className="text-ticket-gold font-sans font-bold">¤</span>
          <span>{currency}</span>
          <ChevronDown
            size={11}
            className={`text-ticket-charcoal/50 transition-transform duration-200 ${
              currOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        <AnimatePresence>
          {currOpen && (
            <motion.div
              initial={{ opacity: 0, y: 6, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.15 }}
              className="absolute right-0 rtl:right-auto rtl:left-0 mt-2 w-44 bg-ticket-white rounded-2xl shadow-xl border border-ticket-beige/90 py-1.5 z-50 overflow-hidden"
            >
              <div className="px-3 py-1 border-b border-ticket-beige/40 text-[10px] text-ticket-charcoal/50 uppercase tracking-wider font-semibold">
                {currentLang === 'ar' ? 'اختر العملة' : 'Select Currency'}
              </div>
              {SUPPORTED_CURRENCIES.map((curr) => {
                const active = currency === curr.code;
                return (
                  <button
                    key={curr.code}
                    type="button"
                    onClick={() => handleCurrencyChange(curr.code)}
                    className={`w-full px-3.5 py-2 text-xs flex items-center justify-between text-left rtl:text-right transition-colors ${
                      active
                        ? 'bg-ticket-burgundy/10 text-ticket-burgundy font-bold'
                        : 'text-ticket-charcoal hover:bg-ticket-ivory'
                    }`}
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono font-bold">{curr.code}</span>
                      <span className="text-[11px] text-ticket-charcoal/60 truncate">
                        • {currentLang === 'ar' ? curr.nameAr : curr.nameEn}
                      </span>
                    </div>
                    {active && <Check size={13} className="text-ticket-burgundy shrink-0" />}
                  </button>
                );
              })}
              <div className="px-3 pt-1.5 pb-1 text-[9px] text-ticket-charcoal/50 border-t border-ticket-beige/40 italic leading-tight">
                {currentLang === 'ar'
                  ? 'يتم تحصيل الدفع بالدرهم الإماراتي'
                  : 'Authoritative charge in AED'}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}
