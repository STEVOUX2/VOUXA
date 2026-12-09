import { auth } from '@/auth';
import { cookies } from 'next/headers';
import { createClient } from '@/utils/supabase/server';
import { parseViewerCookie, validViewers, VIEWER_COOKIE_NAME } from '@/lib/viewers';

export interface CurrentUser {
  id: string;
  email: string;
  name?: string | null;
  image?: string | null;
  username?: string | null;
  isAdmin: boolean;
}

export interface ActiveViewerContext {
  accountId: string;
  email: string;
  isAdmin: boolean;
  viewerId: string;
  isPrimaryViewer: boolean;
  /** Isolated user_id for lists/history/favorites/playlists (primary -> accountId, secondary -> viewerId) */
  ownerId: string;
  ownerEmail: string;
  displayName: string;
  avatarColor: number;
  avatarUrl: string | null;
}

/**
 * Server-side helper to get the current authenticated user from Auth.js JWT session.
 * Drop-in replacement for `supabase.auth.getUser()`.
 *
 * Returns null if the user is not logged in.
 */
export async function getCurrentUser(): Promise<CurrentUser | null> {
  const session = await auth();
  if (!session?.user?.id) return null;

  return {
    id: session.user.id,
    email: session.user.email!,
    name: session.user.name ?? null,
    image: session.user.image ?? null,
    username: (session.user as any).username ?? null,
    isAdmin: (session.user as any).isAdmin ?? false,
  };
}

/**
 * Resolves the active sub-profile (`account_viewers`) from the signed-in account + `vouxa_active_viewer` cookie.
 * Primary profile (`viewers[0]`) preserves existing account data on `accountId`; secondary profiles
 * get isolated `ownerId = viewer.id`, `displayName = viewer.name`, and their own monogram color.
 */
export async function getActiveViewerContext(): Promise<ActiveViewerContext | null> {
  const user = await getCurrentUser();
  if (!user) return null;

  const supabase = await createClient();
  const [{ data: profile }, { data: viewersRow }, cookieStore] = await Promise.all([
    supabase
      .from('profiles')
      .select('display_name, username, avatar_url')
      .eq('id', user.id)
      .maybeSingle(),
    supabase
      .from('account_viewers')
      .select('viewers')
      .eq('account_id', user.id)
      .maybeSingle(),
    cookies(),
  ]);

  const rawCookie = cookieStore.get(VIEWER_COOKIE_NAME)?.value;
  const parsedCookie = parseViewerCookie(rawCookie);

  const viewersList = validViewers(viewersRow?.viewers) ? viewersRow.viewers : null;
  const fallbackName =
    profile?.display_name ||
    profile?.username ||
    user.name ||
    user.email.split('@')[0] ||
    'Viewer';

  if (viewersList && viewersList.length > 0) {
    const matchedIdx = parsedCookie
      ? viewersList.findIndex((v) => v.id === parsedCookie.id)
      : -1;
    const activeIdx = matchedIdx >= 0 ? matchedIdx : 0;
    const active = viewersList[activeIdx];
    const isPrimaryViewer = activeIdx === 0;

    return {
      accountId: user.id,
      email: user.email,
      isAdmin: user.isAdmin,
      viewerId: active.id,
      isPrimaryViewer,
      ownerId: isPrimaryViewer ? user.id : active.id,
      ownerEmail: isPrimaryViewer ? user.email : `viewer-${active.id}@viewer.vouxa.local`,
      displayName: active.name || fallbackName,
      avatarColor: active.color ?? 0,
      avatarUrl: isPrimaryViewer ? (profile?.avatar_url ?? user.image ?? null) : null,
    };
  }

  return {
    accountId: user.id,
    email: user.email,
    isAdmin: user.isAdmin,
    viewerId: user.id,
    isPrimaryViewer: true,
    ownerId: user.id,
    ownerEmail: user.email,
    displayName: fallbackName,
    avatarColor: 0,
    avatarUrl: profile?.avatar_url ?? user.image ?? null,
  };
}
