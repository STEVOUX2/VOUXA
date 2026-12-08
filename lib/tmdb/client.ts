import { cache } from 'react';
import { TMDBMovie, TMDBSearchResult } from './types';
import { fetchTmdbJson } from './fetch';

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

export const getMovieDetails = cache(async (tmdbId: number): Promise<TMDBMovie> => {
  return fetchTmdbJson<TMDBMovie>(
    `/movie/${tmdbId}?append_to_response=credits&language=en-US`,
    { revalidate: 3600, timeoutMs: 5000 }
  );
});

export const searchMovies = cache(async (query: string, page = 1): Promise<TMDBSearchResult> => {
  return fetchTmdbJson<TMDBSearchResult>(
    `/search/movie?query=${encodeURIComponent(query)}&page=${page}&language=en-US`,
    { revalidate: 300, timeoutMs: 4500 }
  );
});

export function getImageUrl(path: string | null, size: string = 'w500'): string {
  if (!path) return '/placeholder-poster.svg';
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getBackdropUrl(path: string | null, size: string = 'w1280'): string {
  if (!path) return '';
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}

export function getProfileUrl(path: string | null, size: string = 'w185'): string {
  if (!path) return '/placeholder-avatar.svg';
  return `${TMDB_IMAGE_BASE}/${size}${path}`;
}
