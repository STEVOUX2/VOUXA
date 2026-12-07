'use server';

import { auth } from '@/auth';
import { createClient } from '@/lib/supabase/server';
import { validViewers } from '@/lib/viewers';

export async function loadViewers() {
  const session = await auth();
  if (!session?.user?.id) return { error: 'Sign in to use profiles.' };
  const db = await createClient();
  // Ignore duplicates so concurrent first visits cannot overwrite an account.
  const { error: insertError } = await db.from('account_viewers').upsert({
    account_id: session.user.id,
    viewers: [{ id: crypto.randomUUID(), name: (session.user.name?.trim() || 'You').slice(0, 24), color: 0 }],
  }, { onConflict: 'account_id', ignoreDuplicates: true });
  if (insertError) return { error: 'Could not load your profiles. Please try again.' };
  const { data, error } = await db.from('account_viewers').select('viewers, revision').eq('account_id', session.user.id).single();
  if (error || !validViewers(data?.viewers)) return { error: 'Could not load your profiles. Please try again.' };
  return { profiles: data.viewers, revision: data.revision as number };
}

export async function saveViewers(input: unknown, revision: number) {
  const session = await auth();
  if (!session?.user?.id) return { error: 'Sign in to save profiles.' };
  if (!validViewers(input) || !Number.isSafeInteger(revision) || revision < 0) {
    return { error: 'Use one to five profiles with names up to 24 characters.' };
  }
  const profiles = input.map(({ id, name, color }) => ({ id, name: name.trim(), color }));
  const db = await createClient();
  const { data, error } = await db.from('account_viewers')
    .update({ viewers: profiles, revision: revision + 1 })
    .eq('account_id', session.user.id).eq('revision', revision)
    .select('revision').maybeSingle();
  if (error) return { error: 'Could not save your profiles. Please try again.' };
  if (!data) return { error: 'Profiles changed in another window. Reload before saving again.' };
  return { profiles, revision: data.revision as number };
}
