import type { SupabaseClient } from '@supabase/supabase-js';

const globalForAuthSync = globalThis as unknown as {
  __vouxaEnsuredAuthUsers?: Set<string>;
  __vouxaEnsureInFlight?: Map<string, Promise<boolean>>;
};

const ensuredUsers =
  globalForAuthSync.__vouxaEnsuredAuthUsers ??
  (globalForAuthSync.__vouxaEnsuredAuthUsers = new Set<string>());

const inFlightMap =
  globalForAuthSync.__vouxaEnsureInFlight ??
  (globalForAuthSync.__vouxaEnsureInFlight = new Map<string, Promise<boolean>>());

const USER_TABLES_WITH_USER_ID = [
  'user_watchlist',
  'user_favorites',
  'user_history',
  'playlists',
  'reviews',
  'review_votes',
  'user_achievements',
  'user_points',
  'user_goals',
  'watch_party_members',
  'watch_party_messages',
] as const;

async function migrateLegacyUserRows(
  supabase: SupabaseClient,
  fromUserId: string,
  toUserId: string
): Promise<boolean> {
  if (!fromUserId || !toUserId || fromUserId === toUserId) return true;

  let allClean = true;

  for (const table of USER_TABLES_WITH_USER_ID) {
    try {
      const { data: rows, error: fetchErr } = await supabase
        .from(table)
        .select('id')
        .eq('user_id', fromUserId);

      if (fetchErr || !rows || rows.length === 0) continue;

      for (const row of rows) {
        if (!row?.id) continue;
        const { error: updateErr } = await supabase
          .from(table)
          .update({ user_id: toUserId })
          .eq('id', row.id);

        if (updateErr) {
          // Unique constraint (23505) means target user already has this record; remove duplicate
          if (updateErr.code === '23505') {
            await supabase.from(table).delete().eq('id', row.id);
          } else {
            allClean = false;
            console.error(`Failed migrating ${table} row ${row.id}:`, updateErr.message);
          }
        }
      }
    } catch {
      // Table might not exist in this project environment; ignore safely
    }
  }

  try {
    await supabase
      .from('watch_parties')
      .update({ host_id: toUserId })
      .eq('host_id', fromUserId);
  } catch {
    // Ignore if watch_parties isn't present or uses profiles FK already
  }

  return allClean;
}

async function findAuthUserByEmail(supabase: SupabaseClient, email: string) {
  const target = email.trim().toLowerCase();
  let page = 1;
  while (page <= 20) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 200 });
    if (error || !data?.users?.length) return null;
    const match = data.users.find((u) => (u.email || '').toLowerCase() === target);
    if (match) return match;
    if (data.users.length < 200) return null;
    page += 1;
  }
  return null;
}

async function ensureAuthUserImpl(
  supabase: SupabaseClient,
  userId: string,
  email?: string | null,
  fullName?: string | null
): Promise<boolean> {
  if (!userId) return false;
  if (ensuredUsers.has(userId)) return true;

  const { data: existingById } = await supabase.auth.admin.getUserById(userId);
  if (existingById?.user?.id === userId) {
    ensuredUsers.add(userId);
    return true;
  }

  let resolvedEmail = (email || '').trim().toLowerCase();
  let resolvedName = (fullName || '').trim();

  if (!resolvedEmail) {
    const { data: profile } = await supabase
      .from('profiles')
      .select('email, display_name, first_name, last_name')
      .eq('id', userId)
      .maybeSingle();

    resolvedEmail = (profile?.email || '').trim().toLowerCase();
    if (!resolvedName && profile) {
      resolvedName =
        profile.display_name ||
        `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim();
    }
  }

  const candidateEmail = resolvedEmail || `user-${userId}@vouxa.local`;
  const userMetadata = resolvedName ? { full_name: resolvedName } : undefined;

  const { error: createErr } = await supabase.auth.admin.createUser({
    id: userId,
    email: candidateEmail,
    email_confirm: true,
    user_metadata: userMetadata,
  });

  if (!createErr) {
    ensuredUsers.add(userId);
    return true;
  }

  // If an older Supabase Auth account already holds this email under a stale UUID,
  // free the email, create the matching auth.users row for `userId`, and migrate legacy rows.
  const msg = (createErr.message || '').toLowerCase();
  if (
    resolvedEmail &&
    (msg.includes('already') || msg.includes('exists') || msg.includes('registered') || msg.includes('duplicate'))
  ) {
    const oldUser = await findAuthUserByEmail(supabase, resolvedEmail);
    if (oldUser && oldUser.id !== userId) {
      const tempEmail = `migrated-${oldUser.id}@vouxa.local`;
      const { error: renameErr } = await supabase.auth.admin.updateUserById(oldUser.id, {
        email: tempEmail,
        email_confirm: true,
      });

      if (!renameErr) {
        const { error: retryCreateErr } = await supabase.auth.admin.createUser({
          id: userId,
          email: resolvedEmail,
          email_confirm: true,
          user_metadata: userMetadata,
        });

        if (!retryCreateErr) {
          const allMigrated = await migrateLegacyUserRows(supabase, oldUser.id, userId);
          if (allMigrated) {
            await supabase.auth.admin.deleteUser(oldUser.id);
          }
          ensuredUsers.add(userId);
          return true;
        }
      }
    }
  }

  console.error(`ensureAuthUser failed for ${userId}:`, createErr.message);
  return false;
}

/**
 * Ensures a companion `auth.users` row exists with the exact `profiles.id` UUID so
 * tables with legacy foreign keys to `auth.users(id)` never reject writes for Auth.js users.
 */
export async function ensureAuthUser(
  supabase: SupabaseClient,
  userId: string,
  email?: string | null,
  fullName?: string | null
): Promise<boolean> {
  if (!userId) return false;
  if (ensuredUsers.has(userId)) return true;

  const existingPromise = inFlightMap.get(userId);
  if (existingPromise) return existingPromise;

  const promise = ensureAuthUserImpl(supabase, userId, email, fullName).finally(() => {
    inFlightMap.delete(userId);
  });
  inFlightMap.set(userId, promise);
  return promise;
}
