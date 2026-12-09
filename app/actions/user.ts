'use server';

import { createClient } from '@/utils/supabase/server';
import { getCurrentUser, getActiveViewerContext } from '@/lib/auth/session';
import { ensureAuthUser } from '@/lib/supabase/ensure-auth-user';
import { parseWatchPartySyncState, type WatchPartySyncState } from '@/lib/watch-party';
import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { resolveWatchPartyUrl } from '@/lib/utils/cinesrc';
import {
  DEFAULT_USER_PREFERENCES,
  PREFS_COOKIE_NAME,
  normalizePreferences,
  parsePreferencesCookie,
} from '@/lib/preferences';

async function withUserFkRecovery<T extends { error: { code?: string; message?: string } | null }>(
  supabase: Awaited<ReturnType<typeof createClient>>,
  user: { id: string; email?: string | null; name?: string | null },
  run: () => PromiseLike<T>
): Promise<T> {
  const first = await run();
  if (first.error?.code === '23503') {
    const ok = await ensureAuthUser(supabase, user.id, user.email, user.name);
    if (ok) {
      return await run();
    }
  }
  return first;
}


export async function addToWatchlist(tmdbId: number | string, mediaType: 'movie' | 'tv' | 'anime') {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'You must be logged in to add to your watchlist.' };

  const normalizedId = String(tmdbId ?? '').trim();
  if (!normalizedId) return { error: 'Invalid media ID.' };

  const { error } = await withUserFkRecovery(
    supabase,
    { id: viewer.ownerId, email: viewer.ownerEmail, name: viewer.displayName },
    () =>
      supabase
        .from('user_watchlist')
        .insert({ user_id: viewer.ownerId, tmdb_id: normalizedId, media_type: mediaType })
        .select('id')
        .maybeSingle()
  );

  if (error) {
    if (error.code === '23505') {
      revalidatePath('/watchlist');
      return { success: true };
    }
    console.error("Watchlist insert error:", error);
    return { error: `Failed to add to watchlist: ${error.message}` };
  }

  revalidatePath('/watchlist');
  revalidatePath('/profile');
  return { success: true };
}

export async function removeFromWatchlist(tmdbId: number | string, mediaType: 'movie' | 'tv' | 'anime') {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'You must be logged in.' };

  const normalizedId = String(tmdbId ?? '').trim();
  if (!normalizedId) return { error: 'Invalid media ID.' };

  const { error } = await supabase
    .from('user_watchlist')
    .delete()
    .match({ user_id: viewer.ownerId, tmdb_id: normalizedId, media_type: mediaType });

  if (error) {
    console.error("Watchlist remove error:", error);
    return { error: `Failed to remove from watchlist: ${error.message}` };
  }

  revalidatePath('/watchlist');
  revalidatePath('/profile');
  return { success: true };
}

export async function checkWatchlist(tmdbId: number | string, mediaType: 'movie' | 'tv' | 'anime') {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { inWatchlist: false };

  const normalizedId = String(tmdbId ?? '').trim();
  if (!normalizedId) return { inWatchlist: false };

  const { data } = await supabase
    .from('user_watchlist')
    .select('id')
    .match({ user_id: viewer.ownerId, tmdb_id: normalizedId, media_type: mediaType })
    .maybeSingle();

  return { inWatchlist: !!data };
}

export async function logHistory(
  tmdbId: number | string,
  mediaType: 'movie' | 'tv' | 'anime',
  runtime: number = 0,
  _title?: string,
  _posterPath?: string,
  duration: number = 0
) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { success: false };

  const now = new Date().toISOString();
  const safeRuntimeMin = Math.max(0, Math.round(runtime || 0));
  const safeDurationMin = Math.max(0, Math.round(duration || 0));

  // Try to find existing row
  const { data: existing } = await supabase
    .from('user_history')
    .select('id, runtime, duration, last_position')
    .eq('user_id', viewer.ownerId)
    .eq('tmdb_id', tmdbId.toString())
    .eq('media_type', mediaType)
    .maybeSingle();

  if (existing) {
    const updateData: Record<string, any> = {
      last_watched_at: now,
    };
    if (safeRuntimeMin > 0) updateData.runtime = (existing.runtime || 0) + safeRuntimeMin;
    if (safeDurationMin > 0 && (!existing.duration || existing.duration === 0)) {
      updateData.duration = safeDurationMin;
    }

    await supabase
      .from('user_history')
      .update(updateData)
      .eq('id', existing.id);
  } else {
    const insertData = {
      user_id: viewer.ownerId,
      tmdb_id: tmdbId.toString(),
      media_type: mediaType,
      runtime: safeRuntimeMin,
      last_position: 0,
      duration: safeDurationMin,
      last_watched_at: now,
    };

    const { error } = await withUserFkRecovery(
      supabase,
      { id: viewer.ownerId, email: viewer.ownerEmail, name: viewer.displayName },
      () => supabase.from('user_history').insert(insertData)
    );

    if (error) {
      console.error('History insert error:', error);
    }
  }

  revalidatePath('/history');
  return { success: true };
}

export async function saveProgress(tmdbId: number | string, mediaType: 'movie' | 'tv' | 'anime', watchTimeMinutes: number) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { success: false };

  const now = new Date().toISOString();
  const addMins = Math.max(0, Math.round(watchTimeMinutes || 0));

  const { data: history } = await supabase
    .from('user_history')
    .select('id, runtime')
    .eq('user_id', viewer.ownerId)
    .eq('tmdb_id', tmdbId.toString())
    .eq('media_type', mediaType)
    .maybeSingle();

  if (history) {
    await supabase
      .from('user_history')
      .update({
        runtime: (history.runtime || 0) + addMins,
        last_watched_at: now,
      })
      .eq('id', history.id);
  } else {
    await withUserFkRecovery(
      supabase,
      { id: viewer.ownerId, email: viewer.ownerEmail, name: viewer.displayName },
      () =>
        supabase
          .from('user_history')
          .insert({
            user_id: viewer.ownerId,
            tmdb_id: tmdbId.toString(),
            media_type: mediaType,
            runtime: addMins,
            last_position: addMins * 60,
            last_watched_at: now,
          })
    );
  }

  revalidatePath('/history');
  revalidatePath('/profile');
  return { success: true };
}

export async function saveExactTime(tmdbId: number | string, mediaType: 'movie' | 'tv' | 'anime', exactTimeSeconds: number) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { success: false };

  const now = new Date().toISOString();
  const safeSeconds = Math.max(0, Math.floor(exactTimeSeconds || 0));
  const watchedMinutes = safeSeconds > 0 ? Math.max(1, Math.round(safeSeconds / 60)) : 0;

  const { data: history } = await supabase
    .from('user_history')
    .select('id, runtime')
    .eq('user_id', viewer.ownerId)
    .eq('tmdb_id', tmdbId.toString())
    .eq('media_type', mediaType)
    .maybeSingle();

  if (history) {
    await supabase
      .from('user_history')
      .update({
        last_position: safeSeconds,
        runtime: Math.max(history.runtime || 0, watchedMinutes),
        last_watched_at: now,
      })
      .eq('id', history.id);
  } else {
    await withUserFkRecovery(
      supabase,
      { id: viewer.ownerId, email: viewer.ownerEmail, name: viewer.displayName },
      () =>
        supabase
          .from('user_history')
          .insert({
            user_id: viewer.ownerId,
            tmdb_id: tmdbId.toString(),
            media_type: mediaType,
            last_position: safeSeconds,
            runtime: watchedMinutes,
            last_watched_at: now,
          })
    );
  }

  // We don't revalidate path here to prevent aggressive UI flashing on every 5s save
  return { success: true };
}

export async function getWatchlist() {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const { data, error } = await supabase
    .from('user_watchlist')
    .select('tmdb_id, media_type')
    .eq('user_id', viewer.ownerId)
    .order('added_at', { ascending: false });

  if (error) return { error: error.message };
  return { items: data };
}

export async function getHistory() {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const { data, error } = await supabase
    .from('user_history')
    .select('tmdb_id, media_type')
    .eq('user_id', viewer.ownerId)
    .order('last_watched_at', { ascending: false });

  if (error) return { error: error.message };
  return { items: data };
}

export async function updateProfile(formData: FormData) {
  const supabase = await createClient();
  const user = await getCurrentUser();

  if (!user) return { error: 'Not logged in' };

  const displayName = (formData.get('displayName') as string | null)?.trim() ?? '';
  const usernameInput = (formData.get('username') as string | null)?.trim() ?? '';
  const hasBio = formData.has('bio');
  const bioInput = hasBio ? ((formData.get('bio') as string | null)?.trim() ?? '').slice(0, 300) : undefined;
  const avatarFile = formData.get('avatar') as File | null;

  let avatarUrl: string | undefined;

  if (avatarFile && avatarFile.size > 0) {
    if (avatarFile.size > 5 * 1024 * 1024) {
      return { error: 'Avatar image must be under 5MB.' };
    }
    const fileExt = (avatarFile.name.split('.').pop() || 'png').replace(/[^a-zA-Z0-9]/g, '') || 'png';
    const fileName = `${user.id}-${Date.now()}.${fileExt}`;

    const { error: uploadError } = await supabase
      .storage
      .from('avatars')
      .upload(fileName, avatarFile, {
        upsert: true,
        contentType: avatarFile.type || 'image/png',
      });

    if (uploadError) {
      console.error('Avatar upload error:', uploadError);
      return { error: `Failed to upload avatar: ${uploadError.message}` };
    }

    const { data: { publicUrl } } = supabase
      .storage
      .from('avatars')
      .getPublicUrl(fileName);

    avatarUrl = publicUrl;
  }

  const updateData: Record<string, any> = {
    updated_at: new Date().toISOString(),
  };
  if (formData.has('displayName')) updateData.display_name = displayName || null;
  if (avatarUrl) updateData.avatar_url = avatarUrl;
  if (hasBio) updateData.bio = bioInput || null;

  let finalUsername: string | null = null;

  if (usernameInput) {
    const cleanUsername = usernameInput.toLowerCase().replace(/[^a-z0-9_]/g, '');
    if (cleanUsername.length < 3) {
      return { error: 'Username must be at least 3 characters (letters, numbers, underscores).' };
    }
    const { data: existing } = await supabase
      .from('profiles')
      .select('id')
      .eq('username', cleanUsername)
      .neq('id', user.id)
      .maybeSingle();

    if (existing) {
      return { error: 'Username is already taken by another user.' };
    }
    updateData.username = cleanUsername;
    finalUsername = cleanUsername;
  } else if (displayName) {
    const { data: currentProfile } = await supabase
      .from('profiles')
      .select('username')
      .eq('id', user.id)
      .maybeSingle();

    if (currentProfile && !currentProfile.username) {
      const cleanUsername = displayName.toLowerCase().replace(/[^a-z0-9_]/g, '');
      if (cleanUsername.length >= 3) {
        const { data: taken } = await supabase
          .from('profiles')
          .select('id')
          .eq('username', cleanUsername)
          .neq('id', user.id)
          .maybeSingle();
        if (!taken) {
          updateData.username = cleanUsername;
          finalUsername = cleanUsername;
        }
      }
    } else if (currentProfile?.username) {
      finalUsername = currentProfile.username;
    }
  }

  const { data: updatedProfile, error: profileError } = await supabase
    .from('profiles')
    .update(updateData)
    .eq('id', user.id)
    .select('display_name, username, avatar_url, bio')
    .maybeSingle();

  if (profileError) {
    console.error('Profile update error:', profileError);
    return { error: `Failed to update profile: ${profileError.message}` };
  }

  revalidatePath('/profile');
  revalidatePath('/', 'layout');
  if (finalUsername || updatedProfile?.username) {
    revalidatePath(`/u/${finalUsername || updatedProfile?.username}`);
  }
  return { success: true, profile: updatedProfile };
}

export async function getPreferences() {
  try {
    const cookieStore = await cookies();
    const raw = cookieStore.get(PREFS_COOKIE_NAME)?.value;
    return { preferences: parsePreferencesCookie(raw) };
  } catch {
    return { preferences: { ...DEFAULT_USER_PREFERENCES } };
  }
}

export async function updatePreferences(formData: FormData) {
  const user = await getCurrentUser();
  if (!user) return { error: 'Not logged in' };

  const nextPrefs = normalizePreferences({
    language: formData.get('language'),
    default_quality: formData.get('defaultQuality'),
    autoplay_next: formData.get('autoplayNext') === 'true',
    email_notifications: formData.get('emailNotifications') === 'true',
  });

  try {
    const cookieStore = await cookies();
    cookieStore.set(PREFS_COOKIE_NAME, JSON.stringify(nextPrefs), {
      path: '/',
      maxAge: 60 * 60 * 24 * 365,
      sameSite: 'lax',
      httpOnly: false,
    });
  } catch (err: any) {
    console.error('Preferences save error:', err);
    return { error: 'Failed to save preferences.' };
  }

  revalidatePath('/profile');
  revalidatePath('/', 'layout');
  return { success: true, preferences: nextPrefs };
}

export async function toggleFavorite(itemId: number, mediaType: string, title: string, posterPath: string) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'You must be logged in.' };

  const numericId = Number(itemId);
  if (!Number.isInteger(numericId) || numericId <= 0) {
    return { error: 'Invalid media ID for favorites.' };
  }

  const { data: existing, error: fetchError } = await supabase
    .from('user_favorites')
    .select('id')
    .eq('user_id', viewer.ownerId)
    .eq('item_id', numericId)
    .eq('media_type', mediaType)
    .maybeSingle();

  if (fetchError) {
    console.error('Favorite lookup error:', fetchError);
    return { error: `Failed to check favorites: ${fetchError.message}` };
  }

  if (existing) {
    const { error: deleteError } = await supabase.from('user_favorites').delete().eq('id', existing.id);
    if (deleteError) {
      console.error('Favorite delete error:', deleteError);
      return { error: `Failed to remove favorite: ${deleteError.message}` };
    }
    revalidatePath('/favorites');
    revalidatePath('/profile');
    return { action: 'removed' as const };
  } else {
    const { error: insertError } = await withUserFkRecovery(
      supabase,
      { id: viewer.ownerId, email: viewer.ownerEmail, name: viewer.displayName },
      () =>
        supabase
          .from('user_favorites')
          .insert({ user_id: viewer.ownerId, item_id: numericId, media_type: mediaType, title, poster_path: posterPath })
    );
    if (insertError) {
      if (insertError.code === '23505') {
        revalidatePath('/favorites');
        return { action: 'added' as const };
      }
      console.error('Favorite insert error:', insertError);
      return { error: `Failed to add favorite: ${insertError.message}` };
    }
    revalidatePath('/favorites');
    revalidatePath('/profile');
    return { action: 'added' as const };
  }
}

export async function checkFavorite(itemId: number, mediaType: string) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { isFavorite: false };

  const numericId = Number(itemId);
  if (!Number.isInteger(numericId) || numericId <= 0) return { isFavorite: false };

  const { data } = await supabase
    .from('user_favorites')
    .select('id')
    .eq('user_id', viewer.ownerId)
    .eq('item_id', numericId)
    .eq('media_type', mediaType)
    .maybeSingle();

  return { isFavorite: !!data };
}

export async function getFavorites() {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in', items: [] };

  const { data, error } = await supabase
    .from('user_favorites')
    .select('*')
    .eq('user_id', viewer.ownerId)
    .order('created_at', { ascending: false });

  if (error) return { error: error.message, items: [] };
  return { items: data || [] };
}

export async function addReview(itemId: number, mediaType: string, rating: number, reviewText: string, hasSpoiler: boolean) {
  const supabase = await createClient();
  const user = await getCurrentUser();

  if (!user) return { error: 'You must be logged in.' };

  const { error } = await withUserFkRecovery(supabase, user, () =>
    supabase
      .from('reviews')
      .upsert({ user_id: user.id, item_id: itemId, media_type: mediaType, rating, review_text: reviewText, has_spoiler: hasSpoiler, updated_at: new Date().toISOString() }, { onConflict: 'user_id,item_id,media_type' })
  );

  if (error) return { error: error.message };
  revalidatePath(`/${mediaType}/${itemId}`);
  return { success: true };
}

export async function getReviews(itemId: number, mediaType: string) {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from('reviews')
    .select('*, profiles(display_name, avatar_url, username), review_votes(vote, user_id)')
    .eq('item_id', itemId)
    .eq('media_type', mediaType)
    .order('created_at', { ascending: false });
  if (error) return { error: error.message };
  return { reviews: data || [] };
}

export async function getMyReviews() {
  const supabase = await createClient();
  const user = await getCurrentUser();
  if (!user) return { error: 'Not logged in', reviews: [] };

  const { data, error } = await supabase
    .from('reviews')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: false });

  if (error) return { error: error.message, reviews: [] };
  return { reviews: data || [] };
}

export async function deleteReview(reviewId: string) {
  const supabase = await createClient();
  const user = await getCurrentUser();
  if (!user) return { error: 'Not logged in' };

  const { error } = await supabase
    .from('reviews')
    .delete()
    .eq('id', reviewId)
    .eq('user_id', user.id);

  if (error) return { error: error.message };
  return { success: true };
}

export async function voteReview(reviewId: string, vote: 'agree' | 'disagree') {
  const supabase = await createClient();
  const user = await getCurrentUser();

  if (!user) return { error: 'You must be logged in.' };

  // Check existing vote
  const { data: existing } = await supabase
    .from('review_votes')
    .select('id, vote')
    .eq('review_id', reviewId)
    .eq('user_id', user.id)
    .maybeSingle();

  if (existing) {
    if (existing.vote === vote) {
      // Toggle off
      await supabase.from('review_votes').delete().eq('id', existing.id);
    } else {
      await supabase.from('review_votes').update({ vote }).eq('id', existing.id);
    }
  } else {
    await withUserFkRecovery(supabase, user, () =>
      supabase.from('review_votes').insert({ review_id: reviewId, user_id: user.id, vote })
    );
  }
  return { success: true };
}

// ─── PLAYLIST ACTIONS ───────────────────────────────────────
export async function createPlaylist(
  name: string,
  description: string,
  isPublic: boolean,
  coverStyle: string = 'auto'
) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const cleanName = name.trim().slice(0, 80);
  if (!cleanName) return { error: 'Playlist name is required.' };

  const { data, error } = await withUserFkRecovery(
    supabase,
    { id: viewer.ownerId, email: viewer.ownerEmail, name: viewer.displayName },
    () =>
      supabase
        .from('playlists')
        .insert({
          user_id: viewer.ownerId,
          name: cleanName,
          description: description.trim().slice(0, 400),
          is_public: isPublic,
          cover_style: coverStyle || 'auto',
        })
        .select()
        .single()
  );

  if (error) return { error: error.message };
  revalidatePath('/playlists');
  return { playlist: data };
}

export async function getMyPlaylists() {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { playlists: [] };

  const { data } = await supabase
    .from('playlists')
    .select('*, playlist_items(id, item_id, media_type, title, poster_path, position)')
    .eq('user_id', viewer.ownerId)
    .order('created_at', { ascending: false });

  return { playlists: data || [] };
}

export async function addToPlaylist(playlistId: string, itemId: number, mediaType: string, title: string, posterPath: string) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const numericId = Number(itemId);
  if (!Number.isInteger(numericId) || numericId <= 0) return { error: 'Invalid media ID.' };

  // Verify ownership and compute next sequential position
  const { data: playlist } = await supabase
    .from('playlists')
    .select('id, user_id')
    .eq('id', playlistId)
    .maybeSingle();

  if (!playlist || playlist.user_id !== viewer.ownerId) {
    return { error: 'Playlist not found or permission denied.' };
  }

  const [{ data: existingItem }, { data: lastPosRow }] = await Promise.all([
    supabase
      .from('playlist_items')
      .select('id')
      .eq('playlist_id', playlistId)
      .eq('item_id', numericId)
      .eq('media_type', mediaType)
      .maybeSingle(),
    supabase
      .from('playlist_items')
      .select('position')
      .eq('playlist_id', playlistId)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (existingItem) return { error: 'Already in playlist' };

  const nextPosition = (lastPosRow?.position ?? -1) + 1;

  const { data: inserted, error } = await supabase
    .from('playlist_items')
    .insert({
      playlist_id: playlistId,
      item_id: numericId,
      media_type: mediaType,
      title,
      poster_path: posterPath || null,
      position: nextPosition,
    })
    .select()
    .single();

  if (error && error.code === '23505') return { error: 'Already in playlist' };
  if (error) return { error: error.message };
  revalidatePath('/playlists');
  return { success: true, item: inserted };
}

export async function reorderPlaylistItems(
  playlistId: string,
  orderedItems: Array<{ item_id: number; media_type: string }>
) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const { data: playlist } = await supabase
    .from('playlists')
    .select('id, user_id')
    .eq('id', playlistId)
    .maybeSingle();

  if (!playlist || playlist.user_id !== viewer.ownerId) {
    return { error: 'Permission denied.' };
  }

  await Promise.all(
    orderedItems.map((entry, idx) =>
      supabase
        .from('playlist_items')
        .update({ position: idx })
        .eq('playlist_id', playlistId)
        .eq('item_id', Number(entry.item_id))
        .eq('media_type', entry.media_type)
    )
  );

  revalidatePath('/playlists');
  return { success: true };
}

export async function getPlaylist(playlistId: string) {
  const supabase = await createClient();
  const { data: playlist } = await supabase.from('playlists').select('*, profiles(display_name, username, avatar_url)').eq('id', playlistId).maybeSingle();
  const { data: items } = await supabase.from('playlist_items').select('*').eq('playlist_id', playlistId).order('position');
  return { playlist, items: items || [] };
}

export async function getPublicProfile(username: string) {
  const supabase = await createClient();
  const { data: profile } = await supabase.from('profiles').select('*').eq('username', username).maybeSingle();
  if (!profile) return { error: 'User not found' };

  const [{ data: reviews }, { data: favorites }, { data: playlists }, { data: pointsRow }] = await Promise.all([
    supabase.from('reviews').select('*, profiles(display_name, avatar_url)').eq('user_id', profile.id).order('created_at', { ascending: false }).limit(6),
    supabase.from('user_favorites').select('*').eq('user_id', profile.id).limit(12),
    supabase.from('playlists').select('*, playlist_items(count)').eq('user_id', profile.id).eq('is_public', true),
    supabase.from('user_points').select('total_points').eq('user_id', profile.id).maybeSingle()
  ]);

  return {
    profile,
    reviews: reviews || [],
    favorites: favorites || [],
    playlists: playlists || [],
    totalPoints: pointsRow?.total_points || 0
  };
}

// ─── GAMIFICATION ACTIONS ───────────────────────────────────
export async function awardPoints(userId: string, points: number, reason: string) {
  const supabase = await createClient();
  // Upsert points total
  const { data: existing } = await supabase.from('user_points').select('total_points').eq('user_id', userId).maybeSingle();
  const newTotal = (existing?.total_points || 0) + points;
  await supabase.from('user_points').upsert({ user_id: userId, total_points: newTotal, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  // Log the event
  await supabase.from('points_log').insert({ user_id: userId, points, reason });
  return { total: newTotal };
}

export async function getUserPoints() {
  const supabase = await createClient();
  const user = await getCurrentUser();

  if (!user) return { total: 0 };
  const { data } = await supabase.from('user_points').select('total_points').eq('user_id', user.id).maybeSingle();
  return { total: data?.total_points || 0 };
}

export async function getUserAchievements() {
  const supabase = await createClient();
  const user = await getCurrentUser();

  if (!user) return { achievements: [], all: [] };
  
  const [{ data: all }, { data: earned }] = await Promise.all([
    supabase.from('achievements').select('*'),
    supabase.from('user_achievements').select('achievement_id, unlocked_at').eq('user_id', user.id)
  ]);
  
  const allAchievements = all || [];
  const earnedSet = new Set((earned || []).map(e => e.achievement_id));

  // Fetch activity stats for validation
  const [{ data: historyItems }, { count: reviewsCount }, { count: watchlistCount }, { count: playlistsCount }] = await Promise.all([
    supabase.from('user_history').select('runtime, duration, media_type').eq('user_id', user.id),
    supabase.from('reviews').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
    supabase.from('user_watchlist').select('*', { count: 'exact', head: true }).eq('user_id', user.id),
    supabase.from('playlists').select('*', { count: 'exact', head: true }).eq('user_id', user.id)
  ]);

  const completedMoviesCount = (historyItems || []).filter(item => {
    if (item.media_type !== 'movie') return false;
    const dur = item.duration || 0;
    const threshold = dur > 0 ? 0.9 * dur : 90;
    return item.runtime >= threshold;
  }).length;

  const currentStats = {
    movies_watched: completedMoviesCount,
    reviews_written: reviewsCount || 0,
    watchlist_added: watchlistCount || 0,
    playlists_created: playlistsCount || 0
  };

  const newEarned = [...(earned || [])];
  for (const ach of allAchievements) {
    if (!earnedSet.has(ach.id) && ach.requirement) {
      try {
        const req = typeof ach.requirement === 'string' ? JSON.parse(ach.requirement) : ach.requirement;
        const type = req.type;
        const targetVal = req.value;
        const currentVal = (currentStats as any)[type];
        
        if (currentVal !== undefined && currentVal >= targetVal) {
          const { error: unlockErr } = await supabase
            .from('user_achievements')
            .insert({ user_id: user.id, achievement_id: ach.id });
            
          if (!unlockErr) {
            const points = ach.points || ach.points_reward || 0;
            if (points > 0) {
              await awardPoints(user.id, points, `Achievement: ${ach.name}`);
            }
            newEarned.push({ achievement_id: ach.id, unlocked_at: new Date().toISOString() });
            earnedSet.add(ach.id);
          }
        }
      } catch (err) {
        console.error("Error parsing requirement for achievement", ach.id, err);
      }
    }
  }
  
  return { all: allAchievements, earned: newEarned };
}

export async function unlockAchievement(achievementId: string) {
  const supabase = await createClient();
  const user = await getCurrentUser();

  if (!user) return { error: 'Not logged in' };
  
  // Check not already earned
  const { data: existing } = await supabase.from('user_achievements').select('id').eq('user_id', user.id).eq('achievement_id', achievementId).maybeSingle();
  if (existing) return { alreadyEarned: true };
  
  // Get achievement details for points
  const { data: achievement } = await supabase.from('achievements').select('*').eq('id', achievementId).maybeSingle();
  if (!achievement) return { error: 'Achievement not found' };
  
  await withUserFkRecovery(supabase, user, () =>
    supabase.from('user_achievements').insert({ user_id: user.id, achievement_id: achievementId })
  );
  const unlockPts = achievement.points || achievement.points_reward || 0;
  if (unlockPts > 0) {
    await awardPoints(user.id, unlockPts, `Achievement: ${achievement.name}`);
  }
  
  return { success: true, achievement };
}

export async function getChallenges() {
  const supabase = await createClient();
  const user = await getCurrentUser();

  const { data: challenges } = await supabase.from('challenges').select('*').eq('active', true);
  
  if (!user) return { challenges: challenges || [], progress: [] };
  
  const { data: progress } = await supabase
    .from('user_challenge_progress')
    .select('*')
    .eq('user_id', user.id);
  
  return { challenges: challenges || [], progress: progress || [] };
}

// ─── WATCH PARTY ACTIONS ───────────────────────────────────────────────────

function generateRoomCode(): string {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

export async function createWatchParty(
  movieId: number, mediaType: string, movieTitle: string, moviePoster: string, serverUrl: string
) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'You must be logged in.' };

  // Run garbage collection on abandoned rooms (older than 12 hours) to free resources
  const twelveHoursAgo = new Date(Date.now() - 12 * 60 * 60 * 1000).toISOString();
  supabase.from('watch_parties').delete().lt('created_at', twelveHoursAgo).then(() => {});

  const displayName = viewer.displayName;

  let roomCode = generateRoomCode();
  // Ensure unique
  let attempts = 0;
  while (attempts < 5) {
    const { data: existing } = await supabase.from('watch_parties').select('id').eq('room_code', roomCode).maybeSingle();
    if (!existing) break;
    roomCode = generateRoomCode();
    attempts++;
  }

  const enforcedServerUrl = resolveWatchPartyUrl(mediaType, movieId, [], serverUrl);

  const { data: party, error } = await supabase
    .from('watch_parties')
    .insert({
      host_id: viewer.accountId,
      room_code: roomCode,
      movie_id: movieId,
      media_type: mediaType,
      movie_title: movieTitle,
      movie_poster: moviePoster,
      server_url: enforcedServerUrl,
    })
    .select()
    .single();

  if (error) return { error: error.message };

  await supabase.from('party_members').upsert(
    {
      party_id: party.id,
      user_id: viewer.accountId,
      display_name: displayName,
      avatar_url: viewer.avatarUrl,
      is_active: true,
    },
    { onConflict: 'party_id,user_id' }
  );

  const initialSyncState: WatchPartySyncState = {
    hostViewerId: viewer.viewerId,
    hostName: displayName,
    hostColor: viewer.avatarColor,
    status: 'waiting',
    isPlaying: false,
    currentTime: 0,
    playbackRate: 1,
    serverUrl: enforcedServerUrl,
    updatedAtMs: Date.now(),
  };

  await supabase.from('party_messages').insert([
    {
      party_id: party.id,
      user_id: viewer.accountId,
      display_name: 'System',
      content: `${displayName} created the room`,
      message_type: 'system',
    },
    {
      party_id: party.id,
      user_id: viewer.accountId,
      display_name: 'SyncState',
      content: JSON.stringify(initialSyncState),
      message_type: 'sync_state',
    },
  ]);

  return { party, roomCode };
}

export async function joinWatchParty(roomCode: string) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'You must be logged in.' };

  const { data: party } = await supabase.from('watch_parties').select('*').eq('room_code', roomCode.toUpperCase()).maybeSingle();
  if (!party) return { error: 'Room not found.' };

  const displayName = viewer.displayName;

  await supabase.from('party_members').upsert(
    {
      party_id: party.id,
      user_id: viewer.accountId,
      display_name: displayName,
      avatar_url: viewer.avatarUrl,
      is_active: true,
    },
    { onConflict: 'party_id,user_id' }
  );

  await supabase.from('party_messages').insert({
    party_id: party.id,
    user_id: viewer.accountId,
    display_name: 'System',
    content: `${displayName} joined the screening`,
    message_type: 'system',
  });

  return { party };
}

export async function getWatchParty(roomCode: string) {
  const supabase = await createClient();
  const { data: party } = await supabase.from('watch_parties').select('*').eq('room_code', roomCode.toUpperCase()).maybeSingle();
  if (!party) return { error: 'Room not found' };

  const [{ data: messages }, { data: members }, { data: syncRow }, viewer] = await Promise.all([
    supabase
      .from('party_messages')
      .select('*')
      .eq('party_id', party.id)
      .neq('message_type', 'sync_state')
      .order('created_at', { ascending: true })
      .limit(100),
    supabase.from('party_members').select('*').eq('party_id', party.id).eq('is_active', true),
    supabase
      .from('party_messages')
      .select('id, content')
      .eq('party_id', party.id)
      .eq('message_type', 'sync_state')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    getActiveViewerContext(),
  ]);

  return {
    party,
    messages: messages || [],
    members: members || [],
    syncState: parseWatchPartySyncState(syncRow?.content),
    currentUserId: viewer?.viewerId || viewer?.accountId,
  };
}

export async function sendPartyMessage(partyId: string, content: string, messageType: string = 'text') {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const { error } = await supabase.from('party_messages').insert({
    party_id: partyId,
    user_id: viewer.accountId,
    display_name: messageType === 'system' ? 'System' : viewer.displayName,
    content,
    message_type: messageType,
  });
  if (error) return { error: error.message };
  return { success: true };
}

export async function syncPartyState(
  partyId: string,
  next: Partial<Pick<WatchPartySyncState, 'status' | 'isPlaying' | 'currentTime' | 'playbackRate' | 'serverUrl'>>
) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const [{ data: party }, { data: syncRow }] = await Promise.all([
    supabase
      .from('watch_parties')
      .select('id, host_id, media_type, movie_id, status, server_url, started_at')
      .eq('id', partyId)
      .maybeSingle(),
    supabase
      .from('party_messages')
      .select('id, content')
      .eq('party_id', partyId)
      .eq('message_type', 'sync_state')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);

  if (!party) return { error: 'Room not found' };
  const existing = parseWatchPartySyncState(syncRow?.content);

  if (party.host_id !== viewer.accountId) {
    return { error: 'Only the host can control this screening.' };
  }
  if (existing?.hostViewerId && existing.hostViewerId !== viewer.viewerId) {
    return { error: 'Only the host profile can control playback.' };
  }

  const resolvedServer = next.serverUrl
    ? resolveWatchPartyUrl(party.media_type, party.movie_id, [], next.serverUrl)
    : existing?.serverUrl || party.server_url;

  const mergedState: WatchPartySyncState = {
    hostViewerId: existing?.hostViewerId || viewer.viewerId,
    hostName: existing?.hostName || viewer.displayName,
    hostColor: existing?.hostColor ?? viewer.avatarColor,
    status: next.status ?? existing?.status ?? (party.status === 'playing' ? 'playing' : 'waiting'),
    isPlaying: next.isPlaying ?? existing?.isPlaying ?? false,
    currentTime:
      next.currentTime !== undefined && Number.isFinite(next.currentTime)
        ? Math.max(0, next.currentTime)
        : existing?.currentTime ?? 0,
    playbackRate:
      next.playbackRate !== undefined && next.playbackRate > 0
        ? next.playbackRate
        : existing?.playbackRate ?? 1,
    serverUrl: resolvedServer,
    updatedAtMs: Date.now(),
  };

  const partyUpdates: Record<string, any> = {
    status: mergedState.status,
    server_url: mergedState.serverUrl,
  };
  if (mergedState.status === 'playing' && !party.started_at) {
    partyUpdates.started_at = new Date().toISOString();
  }

  const { error: partyErr } = await supabase
    .from('watch_parties')
    .update(partyUpdates)
    .eq('id', partyId)
    .eq('host_id', viewer.accountId);

  if (partyErr) return { error: partyErr.message };

  if (syncRow?.id) {
    const { error: syncErr } = await supabase
      .from('party_messages')
      .update({ content: JSON.stringify(mergedState) })
      .eq('id', syncRow.id);
    if (syncErr) return { error: syncErr.message };
  } else {
    const { error: syncErr } = await supabase.from('party_messages').insert({
      party_id: partyId,
      user_id: viewer.accountId,
      display_name: 'SyncState',
      content: JSON.stringify(mergedState),
      message_type: 'sync_state',
    });
    if (syncErr) return { error: syncErr.message };
  }

  return { success: true, state: mergedState };
}

export async function updatePartyStatus(partyId: string, status: string) {
  const isPlaying = status === 'playing';
  return syncPartyState(partyId, {
    status: isPlaying ? 'playing' : 'waiting',
    isPlaying,
  });
}

export async function updatePlaylist(playlistId: string, name: string, description: string, isPublic: boolean, coverStyle?: string) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const { data, error } = await supabase
    .from('playlists')
    .update({ name, description, is_public: isPublic, cover_style: coverStyle, updated_at: new Date().toISOString() })
    .eq('id', playlistId)
    .eq('user_id', viewer.ownerId)
    .select().single();

  if (error) return { error: error.message };
  revalidatePath('/playlists');
  return { success: true, playlist: data };
}

export async function removeFromPlaylist(playlistId: string, itemId: number, mediaType: string) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const { data: playlist } = await supabase
    .from('playlists')
    .select('id, user_id')
    .eq('id', playlistId)
    .maybeSingle();

  if (!playlist || playlist.user_id !== viewer.ownerId) {
    return { error: 'Permission denied.' };
  }

  const { error } = await supabase
    .from('playlist_items')
    .delete()
    .eq('playlist_id', playlistId)
    .eq('item_id', Number(itemId))
    .eq('media_type', mediaType);

  if (error) return { error: error.message };
  revalidatePath('/playlists');
  return { success: true };
}

export async function deletePlaylist(playlistId: string) {
  const supabase = await createClient();
  const viewer = await getActiveViewerContext();

  if (!viewer) return { error: 'Not logged in' };

  const { error } = await supabase
    .from('playlists')
    .delete()
    .eq('id', playlistId)
    .eq('user_id', viewer.ownerId);

  if (error) return { error: error.message };
  revalidatePath('/playlists');
  return { success: true };
}

export async function searchMedia(query: string) {
  const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY || '52194d6e9a65d064cfb3cc6c57f92026';
  try {
    const res = await fetch(`https://api.tmdb.org/3/search/multi?api_key=${KEY}&query=${encodeURIComponent(query)}&language=en-US`, { signal: AbortSignal.timeout(4500) });
    if (res.ok) {
      const data = await res.json();
      return { results: data.results || [] };
    }
  } catch (e: any) {
    return { error: e.message };
  }
  return { results: [] };
}


