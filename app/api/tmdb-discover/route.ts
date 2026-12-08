import { NextResponse } from 'next/server';
import { fetchTmdbJson } from '@/lib/tmdb/fetch';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const genre = searchParams.get('genre');
  const language = searchParams.get('language');
  const yearFrom = searchParams.get('yearFrom');
  const yearTo = searchParams.get('yearTo');
  const minRating = searchParams.get('minRating');

  let path = `/discover/movie?language=en-US&sort_by=popularity.desc&page=1`;
  if (genre) path += `&with_genres=${encodeURIComponent(genre)}`;
  if (language) path += `&with_original_language=${encodeURIComponent(language)}`;
  if (yearFrom) path += `&primary_release_date.gte=${encodeURIComponent(yearFrom)}-01-01`;
  if (yearTo) path += `&primary_release_date.lte=${encodeURIComponent(yearTo)}-12-31`;
  if (minRating) path += `&vote_average.gte=${encodeURIComponent(minRating)}`;

  try {
    const data = await fetchTmdbJson(path, { revalidate: 300, timeoutMs: 4500 });
    return NextResponse.json(data, {
      headers: {
        'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      },
    });
  } catch (error) {
    console.error('TMDB discover error:', error);
    return NextResponse.json({ error: 'Failed to fetch discover results', results: [] }, { status: 502 });
  }
}
