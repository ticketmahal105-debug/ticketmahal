import { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { useTranslation } from 'react-i18next';

export const SUPPORTED_CURRENCIES = [
  {
    code: 'AED',
    nameEn: 'UAE Dirham',
    nameAr: 'درهم إماراتي',
    symbol: 'AED',
    symbolAr: 'د.إ',
    isDefault: true,
  },
  {
    code: 'USD',
    nameEn: 'US Dollar',
    nameAr: 'دولار أمريكي',
    symbol: '$',
    symbolAr: '$',
    isDefault: false,
  },
  {
    code: 'EUR',
    nameEn: 'Euro',
    nameAr: 'يورو',
    symbol: '€',
    symbolAr: '€',
    isDefault: false,
  },
  {
    code: 'GBP',
    nameEn: 'British Pound',
    nameAr: 'جنيه إسترليني',
    symbol: '£',
    symbolAr: '£',
    isDefault: false,
  },
  {
    code: 'INR',
    nameEn: 'Indian Rupee',
    nameAr: 'روبية هندية',
    symbol: '₹',
    symbolAr: '₹',
    isDefault: false,
  },
];

// Verified benchmark baseline exchange rates relative to 1 AED (AED is pegged to USD at 3.6725)
const FALLBACK_RATES = {
  AED: 1.0,
  USD: 0.272294, // 1 / 3.6725
  EUR: 0.2584,
  GBP: 0.2152,
  INR: 23.25,
};

const CACHE_KEY = 'tm_currency_rates_cache';
const CACHE_DURATION_MS = 6 * 60 * 60 * 1000; // 6 hours

const CurrencyContext = createContext(null);

export function CurrencyProvider({ children }) {
  const { i18n } = useTranslation();
  const currentLang = i18n.language || 'en';
  const isArabic = currentLang.startsWith('ar');

  // Load saved currency preference from localStorage
  const [currency, setCurrencyState] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('tm_currency');
      if (saved && SUPPORTED_CURRENCIES.some((c) => c.code === saved)) {
        return saved;
      }
    }
    return 'AED'; // AED is authoritative default
  });

  const [rates, setRates] = useState(() => {
    if (typeof window !== 'undefined') {
      try {
        const cached = localStorage.getItem(CACHE_KEY);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (parsed?.rates && Date.now() - parsed.timestamp < CACHE_DURATION_MS) {
            return { ...FALLBACK_RATES, ...parsed.rates };
          }
        }
      } catch (_) {}
    }
    return FALLBACK_RATES;
  });

  const [lastUpdated, setLastUpdated] = useState(() => Date.now());

  // Fetch updated rates with graceful fallback
  useEffect(() => {
    let isMounted = true;

    async function fetchExchangeRates() {
      try {
        // Try to fetch current market rates based on AED
        const res = await fetch('https://open.er-api.com/v6/latest/AED');
        if (res.ok) {
          const data = await res.json();
          if (data && data.rates && isMounted) {
            const newRates = {
              AED: 1.0,
              USD: Number(data.rates.USD) || FALLBACK_RATES.USD,
              EUR: Number(data.rates.EUR) || FALLBACK_RATES.EUR,
              GBP: Number(data.rates.GBP) || FALLBACK_RATES.GBP,
              INR: Number(data.rates.INR) || FALLBACK_RATES.INR,
            };
            setRates(newRates);
            setLastUpdated(Date.now());
            try {
              localStorage.setItem(
                CACHE_KEY,
                JSON.stringify({ rates: newRates, timestamp: Date.now() })
              );
            } catch (_) {}
          }
        }
      } catch (err) {
        // Silently use cached or fallback baseline rates
        console.warn('[Currency Service] Network fetch notice; using cached benchmark rates.');
      }
    }

    fetchExchangeRates();

    return () => {
      isMounted = false;
    };
  }, []);

  const setCurrency = useCallback((newCode) => {
    if (!SUPPORTED_CURRENCIES.some((c) => c.code === newCode)) return;
    setCurrencyState(newCode);
    if (typeof window !== 'undefined') {
      localStorage.setItem('tm_currency', newCode);
    }
  }, []);

  /**
   * Converts an authoritative AED amount into the currently selected display currency.
   * @param {number} amountInAED Authoritative amount in AED
   * @returns {{ convertedAmount: number, currency: string, isConverted: boolean, rate: number }}
   */
  const convertFromAED = useCallback(
    (amountInAED) => {
      const num = Number(amountInAED) || 0;
      if (currency === 'AED') {
        return {
          convertedAmount: num,
          currency: 'AED',
          isConverted: false,
          rate: 1.0,
        };
      }
      const rate = rates[currency] || FALLBACK_RATES[currency] || 1.0;
      const converted = Math.round(num * rate * 100) / 100;
      return {
        convertedAmount: converted,
        currency,
        isConverted: true,
        rate,
      };
    },
    [currency, rates]
  );

  /**
   * Formats a given AED price into a localized, currency-formatted string.
   * @param {number} amountInAED The authoritative amount in AED
   * @param {object} options Optional formatting configurations
   */
  const formatPrice = useCallback(
    (amountInAED, options = {}) => {
      const num = Number(amountInAED) || 0;
      const { convertedAmount, isConverted } = convertFromAED(num);

      const targetCurrency = isConverted ? currency : 'AED';
      const currMeta = SUPPORTED_CURRENCIES.find((c) => c.code === targetCurrency) || SUPPORTED_CURRENCIES[0];

      // Format using Intl.NumberFormat for precision
      const formattedNumber = new Intl.NumberFormat(isArabic ? 'ar-AE' : 'en-US', {
        minimumFractionDigits: options.decimals !== undefined ? options.decimals : isConverted ? 2 : 0,
        maximumFractionDigits: 2,
      }).format(convertedAmount);

      const symbol = isArabic ? currMeta.symbolAr : currMeta.symbol;

      if (options.plain) {
        return `${symbol} ${formattedNumber}`;
      }

      if (isArabic) {
        return `${formattedNumber} ${symbol}`;
      }

      return `${currMeta.code} ${formattedNumber}`;
    },
    [convertFromAED, currency, isArabic]
  );

  /**
   * Returns complete pricing details including both indicative and authoritative AED values.
   */
  const getIndicativeDetails = useCallback(
    (amountInAED) => {
      const num = Number(amountInAED) || 0;
      const { convertedAmount, isConverted, rate } = convertFromAED(num);
      const formattedConverted = formatPrice(num);
      const formattedAED = isArabic ? `${num.toFixed(2)} د.إ` : `AED ${num.toFixed(2)}`;

      return {
        originalAED: num,
        convertedAmount,
        currency,
        isConverted,
        rate,
        formattedConverted,
        formattedAED,
        indicativeNotice: isArabic
          ? 'المبلغ تقديري بالعملة المختارة. يتم التحصيل الفعلي دائماً بالدرهم الإماراتي (AED).'
          : 'Estimated equivalent. The actual transaction is charged strictly in UAE Dirhams (AED).',
      };
    },
    [convertFromAED, formatPrice, currency, isArabic]
  );

  const value = useMemo(
    () => ({
      currency,
      setCurrency,
      supportedCurrencies: SUPPORTED_CURRENCIES,
      formatPrice,
      convertFromAED,
      getIndicativeDetails,
      rates,
      lastUpdated,
      isConverted: currency !== 'AED',
    }),
    [currency, setCurrency, formatPrice, convertFromAED, getIndicativeDetails, rates, lastUpdated]
  );

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error('useCurrency must be used within a CurrencyProvider');
  }
  return context;
}
