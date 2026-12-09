'use client';

import { useEffect, useState } from 'react';
import { isItemReleasedOrSpecial } from './releaseFilter';

/**
 * Returns an integer hour index (`Math.floor(Date.now() / 3_600_000)`) that updates
 * automatically once per hour while the page stays open.
 */
export function useHourlySlot(): number {
  const [hourSlot, setHourSlot] = useState(0);

  useEffect(() => {
    const sync = () => setHourSlot(Math.floor(Date.now() / 3_600_000));
    sync();
    const timer = setInterval(sync, 30_000);
    return () => clearInterval(timer);
  }, []);

  return hourSlot;
}

/**
 * Selects a well-reviewed, backdrop-ready featured title from candidates and rotates
 * cleanly across up to 10 verified picks every 1 hour.
 */
export function pickAcclaimedSpotlight(
  candidates: any[],
  excludeId?: string | number | null,
  hourSlot: number = 0,
  minVotes: number = 1200,
  minRating: number = 7.4
): any | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;

  const unique = Array.from(
    new Map(
      candidates
        .filter((item) => item && item.id && !item.adult && item.backdrop_path && item.overview?.trim() && isItemReleasedOrSpecial(item))
        .map((item) => [String(item.id), item])
    ).values()
  );

  const notHero = unique.filter((item) => String(item.id) !== String(excludeId));
  const base = notHero.length > 0 ? notHero : unique;

  const strict = base.filter(
    (item) => (Number(item.vote_count) || 0) >= minVotes && (Number(item.vote_average) || 0) >= minRating
  );

  const fallback =
    strict.length > 0
      ? strict
      : base.filter((item) => (Number(item.vote_count) || 0) >= 350 && (Number(item.vote_average) || 0) >= 7.1);

  const pool = (fallback.length > 0 ? fallback : base).slice(0, 10);
  if (pool.length === 0) return null;

  return pool[hourSlot % pool.length] || pool[0];
}
