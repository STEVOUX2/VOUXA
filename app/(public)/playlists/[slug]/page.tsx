import { createClient } from '@/utils/supabase/server';
import { notFound } from 'next/navigation';
import PlaylistDetailClient from './PlaylistDetailClient';
import { getActiveViewerContext } from '@/lib/auth/session';
import { slugifyPlaylist } from '@/lib/playlist-themes';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function PlaylistDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const viewer = await getActiveViewerContext();
  const supabase = await createClient();

  let targetPlaylist: any = null;
  let authorProfile: any = null;

  if (UUID_REGEX.test(slug)) {
    const { data: pl } = await supabase
      .from('playlists')
      .select('*')
      .eq('id', slug)
      .maybeSingle();
    targetPlaylist = pl;
    if (pl) {
      const { data: prof } = await supabase
        .from('profiles')
        .select('id, username, display_name, avatar_url')
        .eq('id', pl.user_id)
        .maybeSingle();
      authorProfile = prof;
    }
  } else {
    const tokens = slug.split('-');
    if (tokens.length < 2) notFound();

    const authorUsername = tokens[tokens.length - 1];
    const playlistSlugTarget = tokens.slice(0, tokens.length - 1).join('-');

    const { data: prof } = await supabase
      .from('profiles')
      .select('id, username, display_name, avatar_url')
      .eq('username', authorUsername)
      .maybeSingle();

    if (!prof) notFound();
    authorProfile = prof;

    const { data: playlists } = await supabase
      .from('playlists')
      .select('*')
      .eq('user_id', prof.id);

    targetPlaylist = (playlists || []).find((p) => slugifyPlaylist(p.name) === playlistSlugTarget) || null;
  }

  if (!targetPlaylist) notFound();

  const isOwner = Boolean(
    viewer &&
      (targetPlaylist.user_id === viewer.ownerId ||
        (viewer.isPrimaryViewer && targetPlaylist.user_id === viewer.accountId))
  );

  if (!targetPlaylist.is_public && !isOwner) {
    notFound();
  }

  const { data: items } = await supabase
    .from('playlist_items')
    .select('*')
    .eq('playlist_id', targetPlaylist.id)
    .order('position', { ascending: true })
    .order('added_at', { ascending: true });

  const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  const enrichedItems = await Promise.all(
    (items || []).map(async (item) => {
      try {
        const tmdbType = item.media_type === 'movie' ? 'movie' : 'tv';
        const res = await fetch(
          `https://api.tmdb.org/3/${tmdbType}/${item.item_id}?api_key=${KEY}&language=en-US`
        );
        if (res.ok) {
          const detail = await res.json();
          return {
            ...item,
            tmdb_id: item.item_id,
            title: detail.title || detail.name || item.title,
            poster_path: detail.poster_path || item.poster_path,
            vote_average: detail.vote_average,
            release_date: detail.release_date || detail.first_air_date,
            runtime: detail.runtime || detail.episode_run_time?.[0] || 0,
          };
        }
      } catch (e) {
        console.error(e);
      }
      return {
        ...item,
        tmdb_id: item.item_id,
      };
    })
  );

  const displayName =
    isOwner && viewer && !viewer.isPrimaryViewer
      ? viewer.displayName
      : authorProfile?.display_name || authorProfile?.username || viewer?.displayName || 'Curator';

  const resolvedAuthor = authorProfile || {
    id: targetPlaylist.user_id,
    username: '',
    display_name: displayName,
    avatar_url: null,
  };

  return (
    <PlaylistDetailClient
      playlist={targetPlaylist}
      initialItems={enrichedItems}
      isOwner={isOwner}
      authorProfile={resolvedAuthor}
      authorDisplayName={displayName}
      useUsernameSlug={Boolean(resolvedAuthor.username && (viewer?.isPrimaryViewer ?? true))}
    />
  );
}
