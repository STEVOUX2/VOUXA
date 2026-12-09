import { createClient } from '@/lib/supabase/server';
import { getActiveViewerContext } from '@/lib/auth/session';
import { fetchTmdbJson } from '@/lib/tmdb/fetch';
import { isWatchPartyServer } from '@/lib/utils/cinesrc';
import { filterReleasedMedia } from '@/lib/utils/releaseFilter';
import {
  WatchPartyLobby,
  type ActiveHostedRoom,
  type SuggestedScreeningTitle,
  type LobbyServerRecord,
} from './WatchPartyLobby';

export const metadata = { title: 'Watch Parties' };
export const dynamic = 'force-dynamic';

type TmdbTrendingResult = {
  id: number;
  media_type?: string;
  title?: string;
  name?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string | null;
  first_air_date?: string | null;
  vote_average?: number | null;
};

export default async function WatchPartyPage() {
  const [viewer, supabase] = await Promise.all([getActiveViewerContext(), createClient()]);

  const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();

  const [roomsRes, serversRes, trendingRes] = await Promise.all([
    viewer
      ? supabase
          .from('watch_parties')
          .select('id, room_code, movie_title, movie_poster, media_type, created_at')
          .eq('host_id', viewer.accountId)
          .gte('created_at', twelveHoursAgo)
          .order('created_at', { ascending: false })
          .limit(3)
      : Promise.resolve({ data: [] as ActiveHostedRoom[] }),
    supabase
      .from('vouxa_servers')
      .select('name, url_template, embed_url, media_type')
      .eq('is_hidden', false)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true }),
    fetchTmdbJson<{ results?: TmdbTrendingResult[] }>(
      '/trending/all/day?language=en-US',
      { revalidate: 1800, timeoutMs: 2500 }
    ).catch(() => null),
  ]);

  let suggestedTitles: SuggestedScreeningTitle[] = filterReleasedMedia(trendingRes?.results || [])
    .filter((item) => (item.media_type === 'movie' || item.media_type === 'tv') && item.poster_path)
    .slice(0, 8)
    .map((item) => {
      const date = item.release_date || item.first_air_date || '';
      return {
        id: item.id,
        mediaType: item.media_type === 'tv' ? 'tv' : 'movie',
        title: (item.title || item.name || 'Untitled').trim(),
        posterPath: item.poster_path as string,
        backdropPath: item.backdrop_path || null,
        year: date ? date.slice(0, 4) : '',
        rating: item.vote_average ? item.vote_average.toFixed(1) : '',
      };
    });

  if (suggestedTitles.length === 0) {
    const { data: fallbackMovies } = await supabase
      .from('movies')
      .select('tmdb_id, title, poster_path, backdrop_path, release_date, vote_average')
      .not('poster_path', 'is', null)
      .order('created_at', { ascending: false })
      .limit(8);

    suggestedTitles = (fallbackMovies || [])
      .filter((m: any) => m?.tmdb_id && m?.poster_path)
      .map((m: any) => ({
        id: Number(m.tmdb_id),
        mediaType: 'movie' as const,
        title: String(m.title || 'Untitled'),
        posterPath: String(m.poster_path),
        backdropPath: m.backdrop_path ? String(m.backdrop_path) : null,
        year: m.release_date ? String(m.release_date).slice(0, 4) : '',
        rating: m.vote_average ? Number(m.vote_average).toFixed(1) : '',
      }));
  }

  const watchPartyServers: LobbyServerRecord[] = (serversRes.data || [])
    .filter(isWatchPartyServer)
    .map((srv: any) => ({
      name: srv.name ?? null,
      url_template: srv.url_template ?? null,
      embed_url: srv.embed_url ?? null,
      media_type: srv.media_type ?? null,
    }));

  return (
    <WatchPartyLobby
      isLoggedIn={!!viewer}
      viewerName={viewer?.displayName ?? null}
      viewerColor={viewer?.avatarColor ?? null}
      activeRooms={(roomsRes.data || []) as ActiveHostedRoom[]}
      suggestedTitles={suggestedTitles}
      servers={watchPartyServers}
    />
  );
}
