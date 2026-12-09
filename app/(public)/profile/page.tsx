import { redirect } from 'next/navigation';
import { auth } from '@/auth';
import { getActiveViewerContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { getPreferences, getUserAchievements, getMyReviews } from '@/app/actions/user';
import { ProfileClient } from './ProfileClient';

export const metadata = {
  title: 'My Profile',
};

export default async function ProfilePage({ searchParams }: { searchParams: Promise<{ tab?: string }> }) {
  const rawTab = (await searchParams).tab;
  const initialTab: 'overview' | 'goals' | 'reviews' | 'settings' | 'preferences' =
    rawTab === 'settings' || rawTab === 'goals' || rawTab === 'reviews' || rawTab === 'preferences'
      ? rawTab
      : 'overview';
  const [session, viewer] = await Promise.all([auth(), getActiveViewerContext()]);
  if (!session?.user || !viewer) redirect('/auth/signin');

  const user = session.user;
  const supabase = await createClient();

  const { data: profile } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', user.id)
    .maybeSingle();

  const { data: historyItems } = await supabase
    .from('user_history')
    .select('runtime, last_position, duration, media_type, last_watched_at')
    .eq('user_id', viewer.ownerId);

  let totalWatchMinutes = 0;
  let totalWatchedCount = 0;
  let movieCount = 0;
  let tvCount = 0;

  if (historyItems) {
    const getMinutesWatched = (item: any) => {
      const runtimeMins = Number(item.runtime || 0);
      const posMins = item.last_position ? Math.max(1, Math.round(item.last_position / 60)) : 0;
      return Math.max(runtimeMins, posMins);
    };

    totalWatchMinutes = historyItems.reduce((sum, item) => sum + getMinutesWatched(item), 0);

    // Filter completed items where watched runtime is at least 90% of total duration
    const completedItems = historyItems.filter((item) => {
      const dur = item.duration || 0;
      const watchedMins = getMinutesWatched(item);
      if (item.media_type === 'movie') {
        const threshold = dur > 0 ? 0.9 * dur : 90;
        return watchedMins >= threshold;
      } else {
        const threshold = dur > 0 ? 0.9 * dur : 20;
        return watchedMins >= threshold;
      }
    });

    totalWatchedCount = completedItems.length;
    movieCount = completedItems.filter((i) => i.media_type === 'movie').length;
    tvCount = completedItems.filter((i) => i.media_type === 'tv' || i.media_type === 'anime').length;
  }

  const { preferences } = await getPreferences();
  const achievements = await getUserAchievements();
  const { reviews } = await getMyReviews();

  return (
    <div style={{ background: '#080808', minHeight: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <ProfileClient
        key={initialTab}
        initialTab={initialTab}
        user={user}
        profile={profile}
        preferences={preferences}
        totalWatchedCount={totalWatchedCount}
        totalWatchMinutes={totalWatchMinutes}
        movieCount={movieCount}
        tvCount={tvCount}
        achievementsData={achievements as any}
        initialReviews={reviews}
      />
    </div>
  );
}
