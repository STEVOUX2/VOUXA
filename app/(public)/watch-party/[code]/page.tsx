import { notFound, redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { WatchPartyRoom } from './WatchPartyRoom';
import { generateMetadata as getSeoMetadata } from '@/lib/utils/seo';
import { getActiveViewerContext } from '@/lib/auth/session';
import { isWatchPartyServer } from '@/lib/utils/cinesrc';
import { parseWatchPartySyncState } from '@/lib/watch-party';

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return getSeoMetadata({
    title: `Watch Party: ${code.toUpperCase()}`,
    description: `Join my watch party on VOUXA. Room Code: ${code.toUpperCase()}`,
    path: `/watch-party/${code}`,
  });
}

export default async function WatchPartyRoomPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const supabase = await createClient();

  const viewer = await getActiveViewerContext();
  if (!viewer) redirect('/auth/signin');

  const { data: party } = await supabase
    .from('watch_parties')
    .select('*')
    .eq('room_code', code.toUpperCase())
    .single();

  if (!party) notFound();

  const [{ data: messages }, { data: members }, { data: syncRow }, { data: serversData }] = await Promise.all([
    supabase
      .from('party_messages')
      .select('*')
      .eq('party_id', party.id)
      .neq('message_type', 'sync_state')
      .order('created_at', { ascending: true })
      .limit(100),
    supabase
      .from('party_members')
      .select('*')
      .eq('party_id', party.id)
      .eq('is_active', true),
    supabase
      .from('party_messages')
      .select('id, content')
      .eq('party_id', party.id)
      .eq('message_type', 'sync_state')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    supabase
      .from('vouxa_servers')
      .select('*')
      .or(`media_type.eq.${party.media_type},media_type.eq.general`)
      .eq('is_hidden', false)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true }),
  ]);

  const watchPartyServers = (serversData || []).filter(isWatchPartyServer);
  const initialSyncState = parseWatchPartySyncState(syncRow?.content);
  const isHost =
    party.host_id === viewer.accountId &&
    (!initialSyncState?.hostViewerId || initialSyncState.hostViewerId === viewer.viewerId);

  return (
    <WatchPartyRoom
      party={party}
      initialMessages={messages || []}
      initialMembers={members || []}
      initialServers={watchPartyServers}
      initialSyncState={initialSyncState}
      isHost={isHost}
      currentAccountId={viewer.accountId}
      currentUserId={viewer.viewerId}
      currentUserName={viewer.displayName}
      currentUserColor={viewer.avatarColor}
      currentUserAvatar={viewer.avatarUrl}
    />
  );
}
