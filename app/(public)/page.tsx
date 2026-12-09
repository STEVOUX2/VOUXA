import { Suspense } from 'react';
import { getActiveViewerContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { generateMetadata as getSeoMetadata } from '@/lib/utils/seo';
import { HomePageClient } from './HomePageClient';

export const metadata = getSeoMetadata({
  title: 'Home',
  description: 'Stream premium cinematic movies on VOUXA.',
});

export default async function HomePage() {
  const viewer = await getActiveViewerContext();
  
  let continueWatching: any[] = [];
  
  if (viewer) {
    const supabase = await createClient();
    // Use last_watched_at - select exact schema columns
    const { data: history, error } = await supabase
      .from('user_history')
      .select('id, tmdb_id, media_type, runtime, last_position, duration, last_watched_at')
      .eq('user_id', viewer.ownerId)
      .order('last_watched_at', { ascending: false })
      .limit(10);
      
    if (history && !error) {
      continueWatching = history.filter(h => h.tmdb_id); // only valid entries
    }
  }

  return <HomePageClient continueWatching={continueWatching} />;
}
