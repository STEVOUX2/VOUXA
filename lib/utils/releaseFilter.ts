/**
 * Dynamic release visibility & tribute gating helpers.
 * Automatically reveals unreleased titles as soon as `today >= release_date`,
 * while keeping Avengers: Doomsday (1003596) and Dune: Part Three (1170608)
 * discoverable so visitors can open their pre-release tribute experiences.
 */

export const AVENGERS_DOOMSDAY_TMDB_ID = 1003596;
export const DUNE_PART_THREE_TMDB_ID = 1170608;

export const SPECIAL_TRIBUTE_TMDB_IDS = new Set<number>([
  AVENGERS_DOOMSDAY_TMDB_ID,
  DUNE_PART_THREE_TMDB_ID,
]);

export type SpecialTributeType = 'doomsday' | 'dune3' | null;

/** Local calendar date (`YYYY-MM-DD`) used for release date comparisons. */
export function getLocalTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getSpecialTributeType(item: any): SpecialTributeType {
  if (!item) return null;
  const rawIds = [Number(item.tmdb_id), Number(item.id)].filter((n) => Number.isInteger(n) && n > 0);
  if (rawIds.includes(AVENGERS_DOOMSDAY_TMDB_ID)) return 'doomsday';
  if (rawIds.includes(DUNE_PART_THREE_TMDB_ID)) return 'dune3';

  const mediaType = item.media_type;
  if (mediaType === 'tv') return null;

  const title = String(item.title || item.name || '')
    .toLowerCase()
    .replace(/[:\-–—]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (title === 'avengers doomsday') return 'doomsday';
  if (title === 'dune part three' || title === 'dune 3' || title === 'dune messiah') return 'dune3';
  return null;
}

/**
 * Returns true if the movie/show has already released (`date <= today`),
 * OR if it is one of the special featured tributes (Avengers: Doomsday / Dune: Part Three).
 */
export function isItemReleasedOrSpecial(item: any, todayIso: string = getLocalTodayIso()): boolean {
  if (!item) return false;
  if (getSpecialTributeType(item) !== null) return true;

  const isTv = item.media_type === 'tv' || (!item.release_date && !item.title && Boolean(item.first_air_date || item.name));
  if (isTv) {
    const airDate = String(item.first_air_date || '').slice(0, 10);
    if (!airDate) return true;
    return airDate <= todayIso;
  }

  const releaseDate = String(item.release_date || '').slice(0, 10);
  if (!releaseDate || !/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) {
    return false;
  }
  return releaseDate <= todayIso;
}

/**
 * Returns true if the item is an unreleased special tribute (Avengers: Doomsday / Dune: Part Three).
 */
export function isPreReleaseSpecial(item: any, now: Date = new Date()): boolean {
  if (!item || getSpecialTributeType(item) === null) return false;
  const rawDate = String(item.release_date || '').slice(0, 10);
  if (!rawDate || !/^\d{4}-\d{2}-\d{2}$/.test(rawDate)) return true;
  return rawDate > getLocalTodayIso(now);
}

export function filterReleasedMedia<T>(items: T[], todayIso: string = getLocalTodayIso()): T[] {
  if (!Array.isArray(items)) return [];
  return items
    .filter((item) => isItemReleasedOrSpecial(item, todayIso))
    .map((item: any) => {
      if (getSpecialTributeType(item) !== null) {
        const rawDate = String(item.release_date || '').slice(0, 10);
        if (!rawDate || rawDate > todayIso) {
          return { ...item, vote_average: 0 };
        }
      }
      return item;
    });
}

/**
 * Checks whether a movie is strictly unreleased against an optional resolved
 * regional release date (`YYYY-MM-DD`) and current wall-clock time.
 */
export function isReleaseDateInFuture(releaseDateIso?: string | null, now: Date = new Date()): boolean {
  if (!releaseDateIso) return false;
  const trimmed = String(releaseDateIso).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return false;
  const todayIso = getLocalTodayIso(now);
  return trimmed > todayIso;
}
