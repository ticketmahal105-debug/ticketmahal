import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  SlidersHorizontal, Calendar, MapPin, Tag, ArrowUpDown, X, Check, ChevronDown, Coins
} from 'lucide-react';
import { DATE_PRESETS, SORT_OPTIONS } from '../../utils/eventFilterSort';
import { useCurrency } from '../../context/CurrencyContext';

/**
 * Reusable, Ticket Mahal-styled Advanced Filter & Sort Toolbar (QA #18 & #19).
 * - Desktop: Compact, refined horizontal toolbar + expandable multi-category & custom date/price panel
 * - Mobile: Sleek trigger button opening a full bottom-sheet filter drawer
 * - Active Filters: Removable chips + "Clear All Filters" button (preserves search query)
 */
export default function EventFilterBar({
  filters,
  onFilterChange,
  onClearAllFilters,
  availableCategories = [],
  availableCities = [],
  priceBounds = { min: 0, max: 500 },
  showRelevanceSort = false,
  hideCategoryFilter = false,
  totalResultsCount = 0,
}) {
  const { currency, rates, formatPrice, isConverted } = useCurrency();
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [categoryMenuOpen, setCategoryMenuOpen] = useState(false);
  const [pricePopoverOpen, setPricePopoverOpen] = useState(false);

  // Convert displayed currency input back into authoritative AED for filtering
  const rateFromAed = rates?.[currency] || 1;
  const toAed = (displayVal) => {
    if (displayVal === '' || displayVal === null || displayVal === undefined) return '';
    const num = Number(displayVal);
    if (!Number.isFinite(num) || num < 0) return '';
    if (!isConverted || !rateFromAed) return String(Math.round(num));
    return String(Math.round(num / rateFromAed));
  };

  const fromAedToDisplay = (aedVal) => {
    if (aedVal === '' || aedVal === null || aedVal === undefined) return '';
    const num = Number(aedVal);
    if (!Number.isFinite(num)) return '';
    if (!isConverted || !rateFromAed) return String(num);
    return String(Math.round(num * rateFromAed));
  };

  const [draftMinDisplay, setDraftMinDisplay] = useState(() => fromAedToDisplay(filters.minPriceAed));
  const [draftMaxDisplay, setDraftMaxDisplay] = useState(() => fromAedToDisplay(filters.maxPriceAed));

  const visibleSortOptions = showRelevanceSort
    ? SORT_OPTIONS
    : SORT_OPTIONS.filter((o) => o.value !== 'relevance');

  const toggleCategory = (cat) => {
    const current = Array.isArray(filters.categories) ? filters.categories : [];
    const exists = current.some((c) => c.toLowerCase() === cat.toLowerCase());
    const next = exists
      ? current.filter((c) => c.toLowerCase() !== cat.toLowerCase())
      : [...current, cat];
    onFilterChange({ categories: next });
  };

  const applyPriceRange = (minDisp, maxDisp) => {
    const minAed = toAed(minDisp);
    const maxAed = toAed(maxDisp);
    onFilterChange({ minPriceAed: minAed, maxPriceAed: maxAed });
    setPricePopoverOpen(false);
  };

  const activeChips = [];
  if (!hideCategoryFilter && Array.isArray(filters.categories)) {
    filters.categories.forEach((c) => {
      activeChips.push({
        key: `cat-${c}`,
        label: `Category: ${c}`,
        onRemove: () => toggleCategory(c),
      });
    });
  }
  if (filters.city && filters.city !== 'All Cities' && filters.city !== 'All UAE Locations') {
    activeChips.push({
      key: 'city',
      label: `City: ${filters.city}`,
      onRemove: () => onFilterChange({ city: 'All Cities' }),
    });
  }
  if (filters.venue) {
    activeChips.push({
      key: 'venue',
      label: `Venue: ${filters.venue}`,
      onRemove: () => onFilterChange({ venue: '' }),
    });
  }
  if (filters.datePreset && filters.datePreset !== 'all') {
    const presetLabel = DATE_PRESETS.find((p) => p.value === filters.datePreset)?.label || filters.datePreset;
    const customDetail =
      filters.datePreset === 'custom' && (filters.dateFrom || filters.dateTo)
        ? ` (${filters.dateFrom || '...'} → ${filters.dateTo || '...'})`
        : '';
    activeChips.push({
      key: 'date',
      label: `Date: ${presetLabel}${customDetail}`,
      onRemove: () => onFilterChange({ datePreset: 'all', dateFrom: '', dateTo: '' }),
    });
  }
  if (filters.minPriceAed !== '' || filters.maxPriceAed !== '') {
    const minText = filters.minPriceAed !== '' ? formatPrice(Number(filters.minPriceAed)) : formatPrice(0);
    const maxText = filters.maxPriceAed !== '' ? formatPrice(Number(filters.maxPriceAed)) : 'Any';
    activeChips.push({
      key: 'price',
      label: `Price: ${minText} – ${maxText}`,
      onRemove: () => {
        setDraftMinDisplay('');
        setDraftMaxDisplay('');
        onFilterChange({ minPriceAed: '', maxPriceAed: '' });
      },
    });
  }

  return (
    <div className="space-y-3">
      {/* Desktop Horizontal Filter & Sort Toolbar */}
      <div className="hidden lg:flex items-center justify-between gap-3 bg-ticket-white border border-ticket-beige/80 rounded-2xl p-3 shadow-[0_4px_20px_rgba(0,0,0,0.03)]">
        <div className="flex flex-wrap items-center gap-2.5">
          {/* 1. Multi-Category Dropdown */}
          {!hideCategoryFilter && (
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setCategoryMenuOpen(!categoryMenuOpen);
                  setPricePopoverOpen(false);
                }}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                  filters.categories?.length > 0
                    ? 'bg-ticket-burgundy text-white border-ticket-burgundy shadow-xs'
                    : 'bg-ticket-ivory/70 text-ticket-charcoal border-ticket-beige hover:border-ticket-gold/60'
                }`}
              >
                <Tag size={14} />
                <span>
                  {filters.categories?.length > 0
                    ? `Categories (${filters.categories.length})`
                    : 'All Categories'}
                </span>
                <ChevronDown size={13} className={`transition-transform ${categoryMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              <AnimatePresence>
                {categoryMenuOpen && (
                  <motion.div
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 6 }}
                    className="absolute left-0 top-[calc(100%+6px)] w-60 bg-ticket-white border border-ticket-beige rounded-2xl shadow-xl p-2 z-40"
                  >
                    <div className="text-[10px] uppercase tracking-wider font-bold text-ticket-charcoal/40 px-2.5 py-1.5">
                      Select Categories
                    </div>
                    {availableCategories.length === 0 ? (
                      <div className="text-xs text-ticket-charcoal/50 px-2.5 py-2">No categories available</div>
                    ) : (
                      availableCategories.map((cat) => {
                        const checked = filters.categories?.some((c) => c.toLowerCase() === cat.toLowerCase());
                        return (
                          <button
                            key={cat}
                            type="button"
                            onClick={() => toggleCategory(cat)}
                            className="w-full flex items-center justify-between px-2.5 py-2 rounded-xl text-xs font-medium text-ticket-charcoal hover:bg-ticket-ivory transition-colors"
                          >
                            <span>{cat}</span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center border ${
                                checked
                                  ? 'bg-ticket-burgundy border-ticket-burgundy text-white'
                                  : 'border-ticket-beige bg-white'
                              }`}
                            >
                              {checked && <Check size={11} />}
                            </span>
                          </button>
                        );
                      })
                    )}
                    {filters.categories?.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          onFilterChange({ categories: [] });
                          setCategoryMenuOpen(false);
                        }}
                        className="w-full mt-1 pt-1.5 border-t border-ticket-beige/50 text-[11px] font-semibold text-ticket-burgundy hover:underline text-center py-1"
                      >
                        Reset Categories
                      </button>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* 2. Date Filter (UAE Timezone) */}
          <div className="relative flex items-center">
            <Calendar size={14} className="absolute left-3 text-ticket-burgundy pointer-events-none" />
            <select
              value={filters.datePreset || 'all'}
              onChange={(e) => {
                const val = e.target.value;
                onFilterChange({
                  datePreset: val,
                  ...(val !== 'custom' ? { dateFrom: '', dateTo: '' } : {}),
                });
              }}
              aria-label="Filter by event date (UAE GST)"
              className={`pl-8 pr-7 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer appearance-none transition-all ${
                filters.datePreset && filters.datePreset !== 'all'
                  ? 'bg-ticket-burgundy/10 text-ticket-burgundy border-ticket-burgundy/40'
                  : 'bg-ticket-ivory/70 text-ticket-charcoal border-ticket-beige hover:border-ticket-gold/60'
              }`}
            >
              {DATE_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="absolute right-2.5 text-ticket-charcoal/40 pointer-events-none" />
          </div>

          {/* Custom Date Range Inline Pickers */}
          {filters.datePreset === 'custom' && (
            <div className="flex items-center gap-1.5 bg-ticket-ivory/60 px-2.5 py-1.5 rounded-xl border border-ticket-beige">
              <input
                type="date"
                value={filters.dateFrom || ''}
                onChange={(e) => onFilterChange({ dateFrom: e.target.value })}
                aria-label="Start date"
                className="text-xs bg-white border border-ticket-beige rounded-lg px-2 py-1 outline-none focus:border-ticket-gold"
              />
              <span className="text-[11px] text-ticket-charcoal/40">to</span>
              <input
                type="date"
                value={filters.dateTo || ''}
                onChange={(e) => onFilterChange({ dateTo: e.target.value })}
                aria-label="End date"
                className="text-xs bg-white border border-ticket-beige rounded-lg px-2 py-1 outline-none focus:border-ticket-gold"
              />
            </div>
          )}

          {/* 3. City Filter (Dynamic from Existing Events) */}
          <div className="relative flex items-center">
            <MapPin size={14} className="absolute left-3 text-ticket-burgundy pointer-events-none" />
            <select
              value={filters.city || 'All Cities'}
              onChange={(e) => onFilterChange({ city: e.target.value })}
              aria-label="Filter by UAE city"
              className={`pl-8 pr-7 py-2 rounded-xl border text-xs font-semibold outline-none cursor-pointer appearance-none transition-all ${
                filters.city && filters.city !== 'All Cities' && filters.city !== 'All UAE Locations'
                  ? 'bg-ticket-burgundy/10 text-ticket-burgundy border-ticket-burgundy/40'
                  : 'bg-ticket-ivory/70 text-ticket-charcoal border-ticket-beige hover:border-ticket-gold/60'
              }`}
            >
              <option value="All Cities">All UAE Cities</option>
              {availableCities.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="absolute right-2.5 text-ticket-charcoal/40 pointer-events-none" />
          </div>

          {/* 4. Price Min/Max Filter (AED Authoritative) */}
          <div className="relative">
            <button
              type="button"
              onClick={() => {
                setDraftMinDisplay(fromAedToDisplay(filters.minPriceAed));
                setDraftMaxDisplay(fromAedToDisplay(filters.maxPriceAed));
                setPricePopoverOpen(!pricePopoverOpen);
                setCategoryMenuOpen(false);
              }}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold transition-all ${
                filters.minPriceAed !== '' || filters.maxPriceAed !== ''
                  ? 'bg-ticket-burgundy text-white border-ticket-burgundy shadow-xs'
                  : 'bg-ticket-ivory/70 text-ticket-charcoal border-ticket-beige hover:border-ticket-gold/60'
              }`}
            >
              <Coins size={14} />
              <span>
                {filters.minPriceAed !== '' || filters.maxPriceAed !== ''
                  ? `${filters.minPriceAed !== '' ? formatPrice(Number(filters.minPriceAed)) : formatPrice(0)} – ${filters.maxPriceAed !== '' ? formatPrice(Number(filters.maxPriceAed)) : 'Any'}`
                  : 'Price Range'}
              </span>
              <ChevronDown size={13} className={`transition-transform ${pricePopoverOpen ? 'rotate-180' : ''}`} />
            </button>

            <AnimatePresence>
              {pricePopoverOpen && (
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 6 }}
                  className="absolute left-0 top-[calc(100%+6px)] w-72 bg-ticket-white border border-ticket-beige rounded-2xl shadow-xl p-4 z-40 space-y-3"
                >
                  <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-ticket-charcoal/50">
                    <span>Price Range ({currency})</span>
                    <span className="text-[10px] font-normal normal-case">
                      Range: {formatPrice(priceBounds.min)}–{formatPrice(priceBounds.max)}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div>
                      <label className="text-[10px] text-ticket-charcoal/50 block mb-1">Min ({currency})</label>
                      <input
                        type="number"
                        min={0}
                        placeholder="0"
                        value={draftMinDisplay}
                        onChange={(e) => setDraftMinDisplay(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-ticket-ivory border border-ticket-beige rounded-xl outline-none focus:border-ticket-gold"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] text-ticket-charcoal/50 block mb-1">Max ({currency})</label>
                      <input
                        type="number"
                        min={0}
                        placeholder={fromAedToDisplay(priceBounds.max)}
                        value={draftMaxDisplay}
                        onChange={(e) => setDraftMaxDisplay(e.target.value)}
                        className="w-full px-3 py-1.5 text-xs bg-ticket-ivory border border-ticket-beige rounded-xl outline-none focus:border-ticket-gold"
                      />
                    </div>
                  </div>

                  {isConverted && (
                    <p className="text-[10px] text-ticket-charcoal/50">
                      Authoritative filtering converts values cleanly to AED.
                    </p>
                  )}

                  <div className="flex items-center justify-between pt-2 border-t border-ticket-beige/50 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setDraftMinDisplay('');
                        setDraftMaxDisplay('');
                        applyPriceRange('', '');
                      }}
                      className="text-xs font-semibold text-ticket-charcoal/60 hover:text-ticket-burgundy px-2 py-1.5"
                    >
                      Clear
                    </button>
                    <button
                      type="button"
                      onClick={() => applyPriceRange(draftMinDisplay, draftMaxDisplay)}
                      className="px-4 py-1.5 bg-ticket-burgundy text-white rounded-xl text-xs font-semibold hover:bg-ticket-burgundy/90 transition-colors"
                    >
                      Apply Price
                    </button>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* 5. Sort By Dropdown */}
        <div className="flex items-center gap-3 shrink-0">
          <div className="relative flex items-center">
            <ArrowUpDown size={14} className="absolute left-3 text-ticket-charcoal/50 pointer-events-none" />
            <select
              value={filters.sort || (showRelevanceSort ? 'relevance' : 'date-asc')}
              onChange={(e) => onFilterChange({ sort: e.target.value })}
              aria-label="Sort events"
              className="pl-8 pr-8 py-2 bg-ticket-ivory/70 border border-ticket-beige rounded-xl text-xs font-semibold text-ticket-charcoal outline-none focus:border-ticket-gold cursor-pointer appearance-none"
            >
              {visibleSortOptions.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  Sort: {opt.label}
                </option>
              ))}
            </select>
            <ChevronDown size={12} className="absolute right-2.5 text-ticket-charcoal/40 pointer-events-none" />
          </div>
        </div>
      </div>

      {/* Mobile & Tablet Compact Trigger Bar */}
      <div className="flex lg:hidden items-center justify-between gap-2.5 bg-ticket-white border border-ticket-beige/80 rounded-2xl p-2.5 shadow-xs">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          className="flex items-center gap-2 px-3.5 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold text-ticket-charcoal"
        >
          <SlidersHorizontal size={14} className="text-ticket-burgundy" />
          <span>Filters</span>
          {activeChips.length > 0 && (
            <span className="px-1.5 py-0.5 bg-ticket-burgundy text-white text-[10px] rounded-full">
              {activeChips.length}
            </span>
          )}
        </button>

        <div className="relative flex items-center flex-1 max-w-[210px]">
          <ArrowUpDown size={13} className="absolute left-3 text-ticket-charcoal/50 pointer-events-none" />
          <select
            value={filters.sort || (showRelevanceSort ? 'relevance' : 'date-asc')}
            onChange={(e) => onFilterChange({ sort: e.target.value })}
            aria-label="Sort events mobile"
            className="w-full pl-8 pr-7 py-2 bg-ticket-ivory border border-ticket-beige rounded-xl text-xs font-semibold text-ticket-charcoal outline-none appearance-none"
          >
            {visibleSortOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <ChevronDown size={12} className="absolute right-2.5 text-ticket-charcoal/40 pointer-events-none" />
        </div>
      </div>

      {/* Active Removable Filter Chips & Clear All Filters */}
      {activeChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-[11px] uppercase tracking-wider font-semibold text-ticket-charcoal/40 mr-1">
            Active Filters:
          </span>
          {activeChips.map((chip) => (
            <span
              key={chip.key}
              className="inline-flex items-center gap-1.5 px-3 py-1 bg-ticket-burgundy/10 border border-ticket-burgundy/25 text-ticket-burgundy text-xs font-semibold rounded-full"
            >
              <span>{chip.label}</span>
              <button
                type="button"
                onClick={chip.onRemove}
                aria-label={`Remove ${chip.label}`}
                className="hover:bg-ticket-burgundy/20 rounded-full p-0.5 transition-colors"
              >
                <X size={12} />
              </button>
            </span>
          ))}
          <button
            type="button"
            onClick={() => {
              setDraftMinDisplay('');
              setDraftMaxDisplay('');
              onClearAllFilters();
            }}
            className="text-xs font-semibold text-ticket-burgundy hover:underline ml-2 px-2 py-1"
          >
            Clear All Filters
          </button>
        </div>
      )}

      {/* Mobile Bottom-Sheet Filter Drawer */}
      <AnimatePresence>
        {mobileDrawerOpen && (
          <div className="fixed inset-0 z-50 lg:hidden flex flex-col justify-end">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setMobileDrawerOpen(false)}
              className="absolute inset-0 bg-black/50 backdrop-blur-xs"
            />
            <motion.div
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 28, stiffness: 300 }}
              className="relative bg-ticket-ivory rounded-t-3xl border-t border-ticket-beige max-h-[85vh] overflow-y-auto p-6 space-y-6 shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-ticket-beige/60 pb-3">
                <h3 className="font-playfair text-xl font-bold text-ticket-charcoal">
                  Filter Events
                </h3>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  className="p-2 rounded-full bg-white border border-ticket-beige text-ticket-charcoal/60"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Categories */}
              {!hideCategoryFilter && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal/60 block mb-2.5">
                    Categories
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {availableCategories.map((cat) => {
                      const active = filters.categories?.some((c) => c.toLowerCase() === cat.toLowerCase());
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => toggleCategory(cat)}
                          className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                            active
                              ? 'bg-ticket-burgundy text-white border-ticket-burgundy'
                              : 'bg-white text-ticket-charcoal border-ticket-beige'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Date Preset */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal/60 block mb-2">
                  Date (UAE Time)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {DATE_PRESETS.map((p) => (
                    <button
                      key={p.value}
                      type="button"
                      onClick={() =>
                        onFilterChange({
                          datePreset: p.value,
                          ...(p.value !== 'custom' ? { dateFrom: '', dateTo: '' } : {}),
                        })
                      }
                      className={`px-3 py-2 rounded-xl text-xs font-semibold border text-left ${
                        (filters.datePreset || 'all') === p.value
                          ? 'bg-ticket-burgundy text-white border-ticket-burgundy'
                          : 'bg-white text-ticket-charcoal border-ticket-beige'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
                {filters.datePreset === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 mt-2">
                    <input
                      type="date"
                      value={filters.dateFrom || ''}
                      onChange={(e) => onFilterChange({ dateFrom: e.target.value })}
                      className="px-3 py-2 bg-white border border-ticket-beige rounded-xl text-xs"
                    />
                    <input
                      type="date"
                      value={filters.dateTo || ''}
                      onChange={(e) => onFilterChange({ dateTo: e.target.value })}
                      className="px-3 py-2 bg-white border border-ticket-beige rounded-xl text-xs"
                    />
                  </div>
                )}
              </div>

              {/* City */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal/60 block mb-2">
                  City
                </label>
                <select
                  value={filters.city || 'All Cities'}
                  onChange={(e) => onFilterChange({ city: e.target.value })}
                  className="w-full px-3.5 py-2.5 bg-white border border-ticket-beige rounded-xl text-xs font-semibold"
                >
                  <option value="All Cities">All UAE Cities</option>
                  {availableCities.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {/* Price Range */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-ticket-charcoal/60 block mb-2">
                  Price Range ({currency})
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <input
                    type="number"
                    min={0}
                    placeholder={`Min (${currency})`}
                    value={draftMinDisplay}
                    onChange={(e) => setDraftMinDisplay(e.target.value)}
                    className="px-3 py-2 bg-white border border-ticket-beige rounded-xl text-xs"
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder={`Max (${currency})`}
                    value={draftMaxDisplay}
                    onChange={(e) => setDraftMaxDisplay(e.target.value)}
                    className="px-3 py-2 bg-white border border-ticket-beige rounded-xl text-xs"
                  />
                </div>
              </div>

              <div className="flex items-center gap-3 pt-4 border-t border-ticket-beige">
                <button
                  type="button"
                  onClick={() => {
                    setDraftMinDisplay('');
                    setDraftMaxDisplay('');
                    onClearAllFilters();
                    setMobileDrawerOpen(false);
                  }}
                  className="px-4 py-3 bg-white border border-ticket-beige rounded-2xl text-xs font-semibold text-ticket-charcoal"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (draftMinDisplay !== '' || draftMaxDisplay !== '') {
                      applyPriceRange(draftMinDisplay, draftMaxDisplay);
                    }
                    setMobileDrawerOpen(false);
                  }}
                  className="flex-1 py-3 bg-ticket-burgundy text-white rounded-2xl text-xs font-bold uppercase tracking-wider"
                >
                  Show {totalResultsCount} Results
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
