import type { SupabaseClient } from '@supabase/supabase-js';

export async function fetchItemReviews(
  supabase: SupabaseClient,
  itemId: number,
  mediaType: 'movie' | 'tv' | 'anime'
) {
  const { data: rows, error } = await supabase
    .from('reviews')
    .select('*, review_votes(vote, user_id)')
    .eq('item_id', itemId)
    .eq('media_type', mediaType)
    .order('created_at', { ascending: false });

  if (error) {
    return { reviews: [] as any[], error };
  }

  const list = rows || [];
  if (list.length === 0) {
    return { reviews: list, error: null };
  }

  const userIds = Array.from(
    new Set(list.map((r: any) => r.user_id).filter((id: unknown): id is string => typeof id === 'string' && id.length > 0))
  );

  if (userIds.length === 0) {
    return { reviews: list, error: null };
  }

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, display_name, avatar_url, username')
    .in('id', userIds);

  const profileMap = new Map((profiles || []).map((p: any) => [p.id, p]));
  const enriched = list.map((review: any) => ({
    ...review,
    profiles: profileMap.get(review.user_id) || null,
  }));

  return { reviews: enriched, error: null };
}
