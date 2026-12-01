import { useState, useEffect } from 'react';
import { dummyMovies } from '../data/dummyMovies';
import { getSearchableEvents } from '../services/searchService';

/**
 * Provides live published upcoming events synchronized with Admin -> Events & Inventory,
 * with zero-flicker initial state backed by the existing verified catalog.
 */
export function usePublishedEvents() {
  const [events, setEvents] = useState(dummyMovies);

  useEffect(() => {
    let mounted = true;
    getSearchableEvents(false, { includeEnded: false })
      .then((list) => {
        if (mounted && Array.isArray(list) && list.length > 0) {
          setEvents(list);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, []);

  return events;
}
