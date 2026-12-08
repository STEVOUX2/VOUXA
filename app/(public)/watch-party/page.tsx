import { auth } from '@/auth';
import { WatchPartyLobby } from './WatchPartyLobby';

export const metadata = { title: 'Watch Parties | VOUXA' };
export const dynamic = 'force-dynamic';

export default async function WatchPartyPage() {
  const session = await auth();

  return <WatchPartyLobby isLoggedIn={!!session?.user} />;
}
