import { auth } from '@/auth';
import { getActiveViewerContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { WatchClient } from './WatchClient';
import { redirect } from 'next/navigation';
import { getSpecialTributeType, isReleaseDateInFuture } from '@/lib/utils/releaseFilter';
import { fetchTmdbJson } from '@/lib/tmdb/fetch';

export default async function WatchPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
  if (!isUuid) {
    const tmdbNum = parseInt(id, 10);
    if (getSpecialTributeType({ id: tmdbNum, tmdb_id: tmdbNum }) !== null) {
      const tmdb = Number.isInteger(tmdbNum)
        ? await fetchTmdbJson<any>(`/movie/${tmdbNum}?append_to_response=release_dates`, { revalidate: 300, timeoutMs: 3500 }).catch(() => null)
        : null;
      if (!tmdb?.release_date || isReleaseDateInFuture(tmdb.release_date)) {
        redirect(`/movie/${id}`);
      }
    }
  }

  const viewer = await getActiveViewerContext();
  if (!viewer) {
    redirect('/auth/signin');
  }

  const supabase = await createClient();

  let movie = null;
  let subtitles: any[] = [];

  if (isUuid) {
    const { data } = await supabase.from('movies').select('*').eq('id', id).maybeSingle();
    movie = data;
  } else {
    const { data } = await supabase.from('movies').select('*').eq('tmdb_id', parseInt(id)).maybeSingle();
    movie = data;
  }

  let initialRuntime = 0;

  if (movie) {
    const { data } = await supabase.from('subtitles').select('*').eq('movie_id', movie.id);
    subtitles = data || [];
  }

  const resolvedTmdbId = movie?.tmdb_id?.toString() || id;
  if (resolvedTmdbId) {
    const tmdbNum = parseInt(resolvedTmdbId, 10);
    if (getSpecialTributeType({ id: tmdbNum, tmdb_id: tmdbNum, title: movie?.title }) !== null) {
      let checkReleaseDate = movie?.release_date;
      if (!checkReleaseDate && Number.isInteger(tmdbNum)) {
        const tmdb = await fetchTmdbJson<any>(`/movie/${tmdbNum}`, { revalidate: 300, timeoutMs: 3500 }).catch(() => null);
        checkReleaseDate = tmdb?.release_date;
      }
      if (!checkReleaseDate || isReleaseDateInFuture(checkReleaseDate)) {
        redirect(`/movie/${id}`);
      }
    }
    const { data: history } = await supabase
      .from('user_history')
      .select('last_position, runtime')
      .eq('user_id', viewer.ownerId)
      .eq('tmdb_id', resolvedTmdbId)
      .eq('media_type', 'movie')
      .maybeSingle();

    if (history) {
      initialRuntime = history.last_position > 0 ? history.last_position : (history.runtime || 0) * 60;
    }
  }

  return <WatchClient initialMovie={movie} initialSubtitles={subtitles} idParam={id} initialRuntime={initialRuntime} />;
}
