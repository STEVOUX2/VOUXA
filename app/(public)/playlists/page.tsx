import { createClient } from '@/utils/supabase/server';
import { redirect } from 'next/navigation';
import PlaylistsClient from './PlaylistsClient';
import { getActiveViewerContext } from '@/lib/auth/session';

export const metadata = { title: 'My Playlists | VOUXA' };

export default async function PlaylistsPage() {
  const viewer = await getActiveViewerContext();
  if (!viewer) redirect('/auth/signin');
  const supabase = await createClient();

  const [{ data: playlists }, { data: profile }] = await Promise.all([
    supabase
      .from('playlists')
      .select('*, playlist_items(id, item_id, media_type, title, poster_path, position, added_at)')
      .eq('user_id', viewer.ownerId)
      .order('created_at', { ascending: false }),
    supabase
      .from('profiles')
      .select('username')
      .eq('id', viewer.accountId)
      .maybeSingle(),
  ]);

  const normalizedPlaylists = (playlists || []).map((pl: any) => ({
    ...pl,
    playlist_items: Array.isArray(pl.playlist_items)
      ? [...pl.playlist_items].sort((a: any, b: any) => (a.position ?? 0) - (b.position ?? 0))
      : [],
  }));

  return (
    <PlaylistsClient
      initialPlaylists={normalizedPlaylists}
      username={profile?.username || ''}
      isPrimaryViewer={viewer.isPrimaryViewer}
      viewerName={viewer.displayName}
    />
  );
}
