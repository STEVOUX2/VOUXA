import { readClientViewerCookie } from '@/lib/viewers';

export const CONTINUE_WATCHING_STORAGE_KEY = 'vouxa_continue_watching';

export function getContinueWatchingStorageKey(): string {
  const active = readClientViewerCookie();
  if (active && !active.isPrimary && active.id) {
    return `${CONTINUE_WATCHING_STORAGE_KEY}_${active.id}`;
  }
  return CONTINUE_WATCHING_STORAGE_KEY;
}

export function readLocalContinueWatching(): any[] {
  try {
    const raw = localStorage.getItem(getContinueWatchingStorageKey());
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function upsertLocalContinueWatching(entry: {
  tmdbId: number;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath: string | null;
  runtime: number;
  duration: number;
  season?: number;
  episode?: number;
  watchedAt?: number;
  incrementRuntime?: boolean;
}): number {
  try {
    const key = getContinueWatchingStorageKey();
    const raw = localStorage.getItem(key);
    const list = Array.isArray(raw ? JSON.parse(raw) : null) ? JSON.parse(raw!) : [];
    const prev = list.find((i: any) => i.tmdbId === entry.tmdbId && i.mediaType === entry.mediaType);
    const nextRuntime = entry.incrementRuntime
      ? (prev?.runtime || 0) + entry.runtime
      : entry.runtime;

    const filtered = list.filter(
      (i: any) => !(i.tmdbId === entry.tmdbId && i.mediaType === entry.mediaType)
    );
    filtered.push({
      tmdbId: entry.tmdbId,
      mediaType: entry.mediaType,
      title: entry.title,
      posterPath: entry.posterPath,
      runtime: nextRuntime,
      duration: entry.duration,
      ...(entry.season ? { season: entry.season } : {}),
      ...(entry.episode ? { episode: entry.episode } : {}),
      watchedAt: entry.watchedAt ?? Date.now(),
    });
    localStorage.setItem(key, JSON.stringify(filtered));
    return nextRuntime;
  } catch {
    return entry.runtime;
  }
}

export function removeLocalContinueWatching(tmdbId: string | number, mediaType: string): void {
  try {
    const key = getContinueWatchingStorageKey();
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const list = JSON.parse(raw);
    if (!Array.isArray(list)) return;
    const targetId = String(tmdbId);
    const filtered = list.filter(
      (item: any) => !(String(item?.tmdbId) === targetId && item?.mediaType === mediaType)
    );
    localStorage.setItem(key, JSON.stringify(filtered));
  } catch (err) {
    console.error('Failed updating Continue Watching local cache:', err);
  }
}

export function clearLocalContinueWatching(): void {
  try {
    localStorage.removeItem(getContinueWatchingStorageKey());
  } catch (err) {
    console.error('Failed clearing Continue Watching local cache:', err);
  }
}
