import { auth } from '@/auth';
import { createClient } from '@/lib/supabase/server';
import { getPreferences } from '@/app/actions/user';
import { getTmdbLanguage } from '@/lib/preferences';
import { fetchTmdbJson } from '@/lib/tmdb/fetch';
import { generateMetadata as getSeoMetadata, generateMovieJsonLd } from '@/lib/utils/seo';
import { MovieDetailClient } from './MovieDetailClient';

export const dynamic = 'force-dynamic';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function fetchTmdbMovie(tmdbId: number, language: string = 'en-US') {
  if (!Number.isInteger(tmdbId) || tmdbId <= 0) return null;
  try {
    const data = await fetchTmdbJson<any>(
      `/movie/${tmdbId}?append_to_response=credits,videos,similar,recommendations&language=${encodeURIComponent(language)}`,
      { revalidate: 300, timeoutMs: 4500 }
    );
    return data?.id ? data : null;
  } catch {
    return null;
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isUuid = UUID_REGEX.test(id);
  let movie: any = null;

  if (isUuid) {
    const supabase = await createClient();
    const { data } = await supabase.from('movies').select('*').eq('id', id).maybeSingle();
    movie = data;
  } else {
    movie = await fetchTmdbMovie(parseInt(id, 10));
    if (!movie) {
      const supabase = await createClient();
      const { data } = await supabase.from('movies').select('*').eq('tmdb_id', parseInt(id, 10)).maybeSingle();
      movie = data;
    }
  }

  if (!movie) return getSeoMetadata({ title: 'Movie Not Found', description: 'This movie could not be found.', path: `/movie/${id}` });

  const image = movie.backdrop_path
    ? `https://image.tmdb.org/t/p/w1280${movie.backdrop_path}`
    : movie.poster_path
      ? `https://image.tmdb.org/t/p/w1280${movie.poster_path}`
      : undefined;

  return getSeoMetadata({
    title: movie.title,
    description: movie.overview,
    image,
    path: `/movie/${id}`,
  });
}

export default async function MovieDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isUuid = UUID_REGEX.test(id);
  const parsedTmdbId = isUuid ? NaN : parseInt(id, 10);
  const supabase = await createClient();

  const movieQuery = isUuid
    ? supabase.from('movies').select('*').eq('id', id).maybeSingle()
    : supabase.from('movies').select('*').eq('tmdb_id', parsedTmdbId).maybeSingle();

  const [{ preferences }, session] = await Promise.all([getPreferences(), auth()]);
  const tmdbLang = getTmdbLanguage(preferences?.language);

  const [
    movieRes,
    serversRes,
    settingsRes,
    initialTmdbFromParam,
    reviewsFromParam,
  ] = await Promise.all([
    movieQuery,
    supabase
      .from('vouxa_servers')
      .select('*')
      .or('media_type.eq.movie,media_type.eq.general')
      .eq('is_hidden', false)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('vouxa_settings')
      .select('homepage_config')
      .eq('id', 1)
      .maybeSingle(),
    !isUuid && Number.isInteger(parsedTmdbId) ? fetchTmdbMovie(parsedTmdbId, tmdbLang) : Promise.resolve(null),
    !isUuid && Number.isInteger(parsedTmdbId)
      ? supabase
          .from('reviews')
          .select('*, profiles(display_name, avatar_url, username), review_votes(vote, user_id)')
          .eq('item_id', parsedTmdbId)
          .eq('media_type', 'movie')
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as any[] }),
  ]);

  const movie = movieRes.data;
  const resolvedTmdbId = movie?.tmdb_id ? Number(movie.tmdb_id) : parsedTmdbId;
  const user = session?.user ?? null;

  // Only run secondary lookups when URL used a DB UUID (where TMDB ID wasn't known upfront) or movie has DB subtitles.
  const [subtitlesRes, tmdbForUuid, reviewsForUuid, historyRes] = await Promise.all([
    movie ? supabase.from('subtitles').select('*').eq('movie_id', movie.id) : Promise.resolve({ data: [] }),
    isUuid && Number.isInteger(resolvedTmdbId) ? fetchTmdbMovie(resolvedTmdbId, tmdbLang) : Promise.resolve(null),
    isUuid && Number.isInteger(resolvedTmdbId)
      ? supabase
          .from('reviews')
          .select('*, profiles(display_name, avatar_url, username), review_votes(vote, user_id)')
          .eq('item_id', resolvedTmdbId)
          .eq('media_type', 'movie')
          .order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as any[] }),
    user && Number.isInteger(resolvedTmdbId)
      ? supabase
          .from('user_history')
          .select('last_position, runtime')
          .eq('user_id', user.id)
          .eq('tmdb_id', String(resolvedTmdbId))
          .eq('media_type', 'movie')
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const tmdbDetail = initialTmdbFromParam || tmdbForUuid;
  const reviews = (isUuid ? reviewsForUuid.data : reviewsFromParam.data) || [];
  const servers = serversRes.data || [];
  const homepageCfg = (settingsRes.data?.homepage_config as any) || {};
  const warningText =
    homepageCfg?.server_warning_text ||
    "If video isn't playing or buffering, try switching to another server.";
  const initialStartSeconds =
    (historyRes?.data?.last_position ?? 0) > 0
      ? Math.floor(historyRes!.data!.last_position)
      : (historyRes?.data?.runtime || 0) * 60;

  return (
    <>
      {(movie || tmdbDetail) && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(generateMovieJsonLd(movie || tmdbDetail)) }}
        />
      )}
      <MovieDetailClient
        initialMovie={movie}
        initialTmdbDetail={tmdbDetail}
        initialSubtitles={subtitlesRes.data || []}
        initialServers={servers}
        warningText={warningText}
        idParam={id}
        initialReviews={reviews}
        currentUserId={user?.id}
        preferences={preferences}
        initialStartSeconds={initialStartSeconds}
      />
    </>
  );
}
