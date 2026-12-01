import { createContext, useContext, useState } from 'react';

const LocationContext = createContext(null);

export const UAE_LOCATIONS = [
  'All UAE Locations',
  'Dubai',
  'Abu Dhabi',
  'Sharjah',
  'Ras Al Khaimah',
  'Ajman',
  'Al Ain',
];

export function LocationProvider({ children }) {
  const [selectedLocation, setSelectedLocationState] = useState(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('tm_selected_location');
      if (saved && UAE_LOCATIONS.includes(saved)) return saved;
    }
    return 'Dubai';
  });

  const [hasExplicitSelection, setHasExplicitSelection] = useState(false);

  const setSelectedLocation = (loc, isExplicit = true) => {
    setSelectedLocationState(loc);
    if (isExplicit) setHasExplicitSelection(true);
    if (typeof window !== 'undefined') {
      localStorage.setItem('tm_selected_location', loc);
    }
  };

  return (
    <LocationContext.Provider
      value={{
        selectedLocation,
        setSelectedLocation,
        hasExplicitSelection,
        locations: UAE_LOCATIONS,
      }}
    >
      {children}
    </LocationContext.Provider>
  );
}

export function useLocationContext() {
  const ctx = useContext(LocationContext);
  if (!ctx) {
    return {
      selectedLocation: 'Dubai',
      setSelectedLocation: () => {},
      hasExplicitSelection: false,
      locations: UAE_LOCATIONS,
    };
  }
  return ctx;
}
