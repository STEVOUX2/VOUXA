import { NextResponse } from 'next/server';
import { fetchTmdbJson } from '@/lib/tmdb/fetch';
import { filterReleasedMedia } from '@/lib/utils/releaseFilter';

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get('query') || '').trim();
  const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);

  if (!query) {
    return NextResponse.json({ results: [], total_results: 0 });
  }

  try {
    const encoded = encodeURIComponent(query);
    // Run multi search plus movie search in parallel when on page 1 so actors never crowd out movie matches.
    const [multiData, movieData] = await Promise.all([
      fetchTmdbJson<any>(
        `/search/multi?language=en-US&query=${encoded}&page=${page}&include_adult=false`,
        { revalidate: 300, timeoutMs: 4500 }
      ),
      page === 1
        ? fetchTmdbJson<any>(
            `/search/movie?language=en-US&query=${encoded}&page=1&include_adult=false`,
            { revalidate: 300, timeoutMs: 4500 }
          ).catch(() => ({ results: [] }))
        : Promise.resolve({ results: [] }),
    ]);

    const seen = new Set<string>();
    const combined: any[] = [];

    for (const item of Array.isArray(multiData?.results) ? multiData.results : []) {
      if (item?.media_type !== 'movie' && item?.media_type !== 'tv') continue;
      const key = `${item.media_type}-${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(item);
    }

    for (const item of Array.isArray(movieData?.results) ? movieData.results : []) {
      if (!item?.id) continue;
      const key = `movie-${item.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push({ ...item, media_type: 'movie' });
    }

    // Filter out unreleased movies (except Avengers: Doomsday & Dune: Part Three) and rank cleanly.
    const releasedOnly = filterReleasedMedia(combined);
    const sorted = releasedOnly.sort((a, b) => {
      const aHasPoster = a.poster_path ? 0 : 1;
      const bHasPoster = b.poster_path ? 0 : 1;
      if (aHasPoster !== bHasPoster) return aHasPoster - bHasPoster;
      return (b.popularity || 0) - (a.popularity || 0);
    });

    return NextResponse.json(
      {
        page,
        results: sorted,
        total_results: multiData?.total_results ?? sorted.length,
        total_pages: multiData?.total_pages ?? 1,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
        },
      }
    );
  } catch (error) {
    console.error('TMDB search error:', error);
    return NextResponse.json({ error: 'Search temporarily unavailable', results: [] }, { status: 502 });
  }
}
