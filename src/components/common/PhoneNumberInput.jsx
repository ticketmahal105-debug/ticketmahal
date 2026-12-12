import { useState, useEffect, useMemo, useRef } from 'react';
import { ChevronDown, Search, Phone, CheckCircle2, AlertCircle } from 'lucide-react';
import {
  DEFAULT_PHONE_COUNTRY,
  getPhoneCountryOptions,
  validateAndNormalizeMobileNumber,
} from '../../utils/phoneUtils';

export default function PhoneNumberInput({
  label = 'Mobile Number',
  value = '',
  onChange,
  onBlur,
  required = true,
  disabled = false,
  readOnly = false,
  error: externalError = '',
  placeholder = '50 123 4567',
  id = 'tm-phone-input',
  name = 'phone',
  compact = false,
  autoComplete = 'tel',
}) {
  const countries = useMemo(() => getPhoneCountryOptions(), []);
  const [selectedCountry, setSelectedCountry] = useState(DEFAULT_PHONE_COUNTRY);
  const [rawText, setRawText] = useState('');
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [touched, setTouched] = useState(false);

  const containerRef = useRef(null);
  const searchInputRef = useRef(null);

  // Sync external initial/programmatic value (e.g. from loaded profile or cart)
  useEffect(() => {
    const incoming = String(value ?? '').trim();
    if (!incoming || incoming === '+971500000000') {
      if (!rawText) setRawText('');
      return;
    }

    const parsed = validateAndNormalizeMobileNumber(incoming, {
      defaultCountry: selectedCountry,
      required: false,
    });

    if (parsed.valid && parsed.e164) {
      if (parsed.country && parsed.country !== selectedCountry) {
        setSelectedCountry(parsed.country);
      }
      // Show local/national part inside text field when it matches the selected country calling code
      const currentCheck = validateAndNormalizeMobileNumber(rawText, {
        defaultCountry: parsed.country || selectedCountry,
        required: false,
      });
      if (!rawText || currentCheck.e164 !== parsed.e164) {
        setRawText(parsed.formattedNational || parsed.nationalNumber || incoming);
      }
    } else if (incoming !== rawText) {
      setRawText(incoming);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  useEffect(() => {
    if (!dropdownOpen) return undefined;
    const handleOutside = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setDropdownOpen(false);
        setSearchQuery('');
      }
    };
    const handleEscape = (e) => {
      if (e.key === 'Escape') {
        setDropdownOpen(false);
        setSearchQuery('');
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    setTimeout(() => searchInputRef.current?.focus(), 20);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [dropdownOpen]);

  const activeCountryObj = useMemo(
    () => countries.find((c) => c.iso === selectedCountry) || countries.find((c) => c.iso === 'AE') || countries[0],
    [countries, selectedCountry]
  );

  const filteredCountries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return countries;
    return countries.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.iso.toLowerCase().includes(q) ||
        c.callingCode.includes(q) ||
        c.dialDigits.includes(q)
    );
  }, [countries, searchQuery]);

  const validation = useMemo(
    () =>
      validateAndNormalizeMobileNumber(rawText, {
        defaultCountry: selectedCountry,
        required,
      }),
    [rawText, selectedCountry, required]
  );

  const emitChange = (nextRaw, nextCountry) => {
    const nextRes = validateAndNormalizeMobileNumber(nextRaw, {
      defaultCountry: nextCountry,
      required,
    });
    if (nextRes.valid && nextRes.e164) {
      if (nextRes.country && nextRes.country !== nextCountry) {
        setSelectedCountry(nextRes.country);
      }
      onChange?.(nextRes.e164, nextRes);
    } else {
      onChange?.(nextRaw, nextRes);
    }
  };

  const handleInputChange = (e) => {
    const nextVal = e.target.value;
    setRawText(nextVal);
    emitChange(nextVal, selectedCountry);
  };

  const handleCountrySelect = (country) => {
    setSelectedCountry(country.iso);
    setDropdownOpen(false);
    setSearchQuery('');
    emitChange(rawText, country.iso);
  };

  const handleInputBlur = () => {
    setTouched(true);
    if (validation.valid && validation.e164) {
      setRawText(validation.formattedNational || validation.nationalNumber || rawText);
      onChange?.(validation.e164, validation);
    }
    onBlur?.();
  };

  const displayError = externalError || (touched && !validation.valid ? validation.error : '');

  if (readOnly) {
    return (
      <div>
        {label && (
          <label className="block text-xs uppercase tracking-wider text-ticket-charcoal/40 font-semibold mb-1">
            {label}
          </label>
        )}
        <p className="text-sm font-medium text-ticket-charcoal font-mono" dir="ltr">
          {validation.valid && validation.e164 ? validation.e164 : (rawText || '—')}
        </p>
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative text-left">
      {label && (
        <label
          htmlFor={id}
          className={
            compact
              ? 'text-xs font-bold text-neutral-700 block mb-1'
              : 'block text-xs uppercase tracking-wider font-semibold text-ticket-charcoal/50 mb-1.5'
          }
        >
          {label} {required ? '*' : ''}
        </label>
      )}

      <div
        className={`flex items-stretch rounded-xl border bg-ticket-white transition-colors ${
          displayError
            ? 'border-red-400 focus-within:border-red-500'
            : 'border-ticket-beige focus-within:border-ticket-gold'
        } ${disabled ? 'opacity-60 cursor-not-allowed bg-neutral-50' : ''}`}
        dir="ltr"
      >
        <button
          type="button"
          disabled={disabled}
          onClick={() => setDropdownOpen((o) => !o)}
          aria-label={`Select country calling code (${activeCountryObj?.name} ${activeCountryObj?.callingCode})`}
          aria-expanded={dropdownOpen}
          className="flex items-center gap-1.5 px-3 py-2.5 bg-ticket-ivory/80 hover:bg-ticket-ivory border-r border-ticket-beige rounded-l-xl text-xs font-semibold text-ticket-charcoal shrink-0 cursor-pointer transition-colors"
        >
          <span className="text-base leading-none" aria-hidden="true">
            {activeCountryObj?.flag}
          </span>
          <span className="font-mono text-xs text-ticket-charcoal">{activeCountryObj?.callingCode}</span>
          <ChevronDown size={13} className={`text-ticket-charcoal/50 transition-transform ${dropdownOpen ? 'rotate-180' : ''}`} />
        </button>

        <div className="relative flex-1 flex items-center min-w-0">
          <input
            id={id}
            name={name}
            type="tel"
            inputMode="tel"
            autoComplete={autoComplete}
            disabled={disabled}
            required={required}
            value={rawText}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            placeholder={placeholder}
            aria-invalid={Boolean(displayError)}
            aria-describedby={displayError ? `${id}-error` : undefined}
            className="w-full px-3 py-2.5 pr-9 bg-transparent text-sm font-mono text-ticket-charcoal outline-none rounded-r-xl placeholder:text-ticket-charcoal/35"
          />
          <span className="absolute right-3 pointer-events-none">
            {validation.valid && rawText ? (
              <CheckCircle2 size={15} className="text-emerald-600" aria-hidden="true" />
            ) : displayError ? (
              <AlertCircle size={15} className="text-red-500" aria-hidden="true" />
            ) : (
              <Phone size={14} className="text-ticket-charcoal/35" aria-hidden="true" />
            )}
          </span>
        </div>
      </div>

      {/* Country Search Dropdown */}
      {dropdownOpen && (
        <div
          className="absolute left-0 right-0 mt-1.5 bg-white border border-ticket-beige rounded-2xl shadow-xl z-50 overflow-hidden"
          dir="ltr"
        >
          <div className="p-2 border-b border-ticket-beige/60 bg-ticket-ivory/60 flex items-center gap-2">
            <Search size={14} className="text-ticket-charcoal/45 shrink-0 ml-1" />
            <input
              ref={searchInputRef}
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search country or +code (e.g. UAE, +971, UK)"
              className="w-full bg-transparent text-xs text-ticket-charcoal outline-none py-1 placeholder:text-ticket-charcoal/40"
            />
          </div>
          <ul className="max-h-56 overflow-y-auto divide-y divide-ticket-beige/30" role="listbox">
            {filteredCountries.length === 0 ? (
              <li className="px-3.5 py-3 text-xs text-ticket-charcoal/50 text-center">
                No matching country found.
              </li>
            ) : (
              filteredCountries.map((country) => (
                <li key={country.iso}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={country.iso === selectedCountry}
                    onClick={() => handleCountrySelect(country)}
                    className={`w-full px-3.5 py-2 text-left text-xs flex items-center justify-between hover:bg-ticket-ivory transition-colors cursor-pointer ${
                      country.iso === selectedCountry ? 'bg-[#FBF3F4] font-bold text-ticket-burgundy' : 'text-ticket-charcoal'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="text-base leading-none shrink-0" aria-hidden="true">
                        {country.flag}
                      </span>
                      <span className="truncate">{country.name}</span>
                      <span className="text-[10px] text-ticket-charcoal/40 font-mono">{country.iso}</span>
                    </span>
                    <span className="font-mono font-semibold text-ticket-charcoal/70 ml-2 shrink-0">
                      {country.callingCode}
                    </span>
                  </button>
                </li>
              ))
            )}
          </ul>
        </div>
      )}

      {displayError ? (
        <p id={`${id}-error`} className="text-red-600 text-xs mt-1 font-medium">
          {displayError}
        </p>
      ) : validation.valid && validation.e164 ? (
        <p className="text-[11px] text-emerald-700 mt-1 font-mono" dir="ltr">
          Normalized: {validation.e164}
        </p>
      ) : (
        <p className="text-[11px] text-ticket-charcoal/45 mt-1">
          UAE (+971) or international mobile numbers accepted (e.g. 050 123 4567).
        </p>
      )}
    </div>
  );
}
