import { filterReleasedMedia, getLocalTodayIso, isItemReleasedOrSpecial } from '@/lib/utils/releaseFilter';

const CACHE_KEYS = [
  'vouxa_home_cache_v3',
  'vouxa_home_cache_v2',
  'vouxa_movies_cache_v3',
  'vouxa_movies_cache_v2',
  'vouxa_tv_cache_v3',
  'vouxa_anime_cache_v2',
];

export function getCachedTrendingCatalog(limit: number = 12): any[] {
  if (typeof window === 'undefined') return [];
  const today = getLocalTodayIso();
  const seen = new Set<string>();
  const items: any[] = [];

  for (const key of CACHE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const data = parsed?.data || parsed?.payload;
      const list = Array.isArray(data?.trending) ? data.trending : Array.isArray(data?.hero) ? data.hero : [];
      for (const item of list) {
        if (!item?.id || !item?.poster_path) continue;
        if (!isItemReleasedOrSpecial(item, today)) continue;
        const mediaType = item.media_type === 'tv' ? 'tv' : 'movie';
        const uid = `${mediaType}-${item.id}`;
        if (seen.has(uid)) continue;
        seen.add(uid);
        items.push({ ...item, media_type: mediaType });
        if (items.length >= limit) return items;
      }
    } catch {
      // Ignore malformed cache
    }
  }
  return items;
}

const memorySearchCache = new Map<string, any[]>();

export function searchCachedCatalog(query: string): any[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2 || typeof window === 'undefined') return [];

  const tokens = q.split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const matches: any[] = [];

  for (const key of CACHE_KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      const data = parsed?.data || parsed?.payload;
      if (!data || typeof data !== 'object') continue;

      for (const bucket of Object.values(data)) {
        if (!Array.isArray(bucket)) continue;
        for (const item of bucket) {
          if (!item?.id) continue;
          const mediaType = item.media_type === 'tv' ? 'tv' : 'movie';
          if (!isItemReleasedOrSpecial({ ...item, media_type: mediaType })) continue;
          const title = String(item.title || item.name || '').toLowerCase();
          if (!title) continue;
          if (!tokens.every((t) => title.includes(t))) continue;
          const uid = `${mediaType}-${item.id}`;
          if (seen.has(uid)) continue;
          seen.add(uid);
          matches.push({ ...item, media_type: mediaType });
        }
      }
    } catch {
      // Ignore malformed local cache entries
    }
  }

  return matches.sort((a, b) => (b.popularity || 0) - (a.popularity || 0));
}

function mergeAndRankMedia(lists: any[][], localMatches: any[] = []): any[] {
  const seen = new Set<string>();
  const merged: any[] = [];
  const today = getLocalTodayIso();

  for (const list of [...lists, localMatches]) {
    for (const item of list) {
      if (!item?.id) continue;
      const mediaType = item.media_type === 'tv' ? 'tv' : item.media_type === 'movie' ? 'movie' : null;
      if (!mediaType) continue;
      if (!isItemReleasedOrSpecial({ ...item, media_type: mediaType }, today)) continue;
      const uid = `${mediaType}-${item.id}`;
      if (seen.has(uid)) continue;
      seen.add(uid);
      merged.push(item);
    }
  }

  return merged.sort((a, b) => {
    const aPoster = a.poster_path ? 0 : 1;
    const bPoster = b.poster_path ? 0 : 1;
    if (aPoster !== bPoster) return aPoster - bPoster;
    return (b.popularity || 0) - (a.popularity || 0);
  });
}

/**
 * Searches TMDB directly from browser (api.tmdb.org) and server API (/api/tmdb-search)
 * in parallel so search matches homepage speed and reliability, enriched with local catalog matches.
 */
export async function fastClientSearch(
  query: string,
  page: number = 1,
  signal?: AbortSignal
): Promise<any[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const cacheKey = `${page}:${trimmed.toLowerCase()}`;
  const cached = memorySearchCache.get(cacheKey);
  if (cached) return cached;

  const localMatches = searchCachedCatalog(trimmed);
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  const encoded = encodeURIComponent(trimmed);

  const serverPromise = fetch(`/api/tmdb-search?query=${encoded}&page=${page}`, { signal })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((d) => (Array.isArray(d?.results) ? d.results : []));

  const browserMultiPromise = key
    ? fetch(
        `https://api.tmdb.org/3/search/multi?api_key=${key}&language=en-US&query=${encoded}&page=${page}&include_adult=false`,
        { signal }
      )
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((d) =>
          (Array.isArray(d?.results) ? d.results : []).filter(
            (i: any) => i.media_type === 'movie' || i.media_type === 'tv'
          )
        )
    : Promise.reject(new Error('No client key'));

  const browserMoviePromise =
    key && page === 1
      ? fetch(
          `https://api.tmdb.org/3/search/movie?api_key=${key}&language=en-US&query=${encoded}&page=1&include_adult=false`,
          { signal }
        )
          .then((r) => (r.ok ? r.json() : { results: [] }))
          .then((d) => (Array.isArray(d?.results) ? d.results : []).map((m: any) => ({ ...m, media_type: 'movie' })))
          .catch(() => [])
      : Promise.resolve([]);

  let primaryResults: any[] = [];
  try {
    primaryResults = await Promise.any([browserMultiPromise, serverPromise]);
  } catch (err: any) {
    if (err?.name === 'AbortError' || signal?.aborted) throw err;
    if (localMatches.length > 0) return localMatches;
    throw new Error('Search unavailable');
  }

  const movieResults = await browserMoviePromise;
  const combined = mergeAndRankMedia([primaryResults, movieResults], localMatches);

  if (combined.length > 0) {
    memorySearchCache.set(cacheKey, combined);
    if (memorySearchCache.size > 80) {
      const oldest = memorySearchCache.keys().next().value;
      if (oldest) memorySearchCache.delete(oldest);
    }
  }
  return combined;
}

/**
 * Discovers movies using browser direct api.tmdb.org + /api/tmdb-discover in parallel.
 */
export async function fastClientDiscover(
  filters: {
    genre?: number | null;
    language?: string;
    yearFrom?: string;
    yearTo?: string;
    minRating?: string;
  },
  signal?: AbortSignal
): Promise<any[]> {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  const params = new URLSearchParams();
  if (filters.genre) params.set('genre', String(filters.genre));
  if (filters.language) params.set('language', filters.language);
  if (filters.yearFrom) params.set('yearFrom', filters.yearFrom);
  if (filters.yearTo) params.set('yearTo', filters.yearTo);
  if (filters.minRating) params.set('minRating', filters.minRating);

  const serverPromise = fetch(`/api/tmdb-discover?${params.toString()}`, { signal })
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
    .then((d) => (Array.isArray(d?.results) ? d.results : []));

  const today = getLocalTodayIso();
  let directUrl = `https://api.tmdb.org/3/discover/movie?api_key=${key}&language=en-US&sort_by=popularity.desc&page=1`;
  if (filters.genre) directUrl += `&with_genres=${encodeURIComponent(String(filters.genre))}`;
  if (filters.language) directUrl += `&with_original_language=${encodeURIComponent(filters.language)}`;
  if (filters.yearFrom) directUrl += `&primary_release_date.gte=${encodeURIComponent(filters.yearFrom)}-01-01`;
  const maxDate = filters.yearTo ? `${encodeURIComponent(filters.yearTo)}-12-31` : today;
  directUrl += `&primary_release_date.lte=${maxDate < today ? maxDate : today}`;
  if (filters.minRating) directUrl += `&vote_average.gte=${encodeURIComponent(filters.minRating)}`;

  const browserPromise = key
    ? fetch(directUrl, { signal })
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
        .then((d) => (Array.isArray(d?.results) ? d.results : []))
    : Promise.reject(new Error('No key'));

  const results = await Promise.any([browserPromise, serverPromise]);
  return filterReleasedMedia(results.map((m: any) => ({ ...m, media_type: 'movie' })), today);
}
