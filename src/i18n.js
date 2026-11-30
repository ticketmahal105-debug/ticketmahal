import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import translationEN from './locales/en/translation.json';
import translationAR from './locales/ar/translation.json';

const resources = {
  en: {
    translation: translationEN,
  },
  ar: {
    translation: translationAR,
  },
};

const savedLanguage = typeof window !== 'undefined'
  ? localStorage.getItem('tm_language') || 'en'
  : 'en';

export const updateDocumentDirection = (lng) => {
  if (typeof document === 'undefined') return;
  const isArabic = lng === 'ar';
  document.documentElement.lang = isArabic ? 'ar' : 'en';
  document.documentElement.dir = isArabic ? 'rtl' : 'ltr';

  if (isArabic) {
    document.documentElement.classList.add('lang-ar');
    document.body.classList.add('font-arabic');
  } else {
    document.documentElement.classList.remove('lang-ar');
    document.body.classList.remove('font-arabic');
  }
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: savedLanguage,
    fallbackLng: 'en',
    supportedLngs: ['en', 'ar'],
    interpolation: {
      escapeValue: false, // React already escapes values
    },
    react: {
      useSuspense: false,
    },
  });

// Apply initial direction
updateDocumentDirection(savedLanguage);

// Synchronize direction and persist preference on change
i18n.on('languageChanged', (lng) => {
  if (typeof window !== 'undefined') {
    localStorage.setItem('tm_language', lng);
  }
  updateDocumentDirection(lng);
});

export default i18n;
