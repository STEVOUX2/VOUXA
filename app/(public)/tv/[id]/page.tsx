import { generateMetadata as getSeoMetadata, generateTvSeriesJsonLd } from '@/lib/utils/seo';
import { resolveAnimeMalMapping } from '@/lib/utils/animeMal';
import { getPreferences } from '@/app/actions/user';
import { getTmdbLanguage } from '@/lib/preferences';
import { fetchTmdbJson } from '@/lib/tmdb/fetch';
import { TvDetailClient } from './TvDetailClient';
import { auth } from '@/auth';
import { getActiveViewerContext } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { fetchItemReviews } from '@/lib/supabase/reviews';

export const dynamic = 'force-dynamic';

async function fetchTmdbTv(id: string, language: string = 'en-US') {
  try {
    const data = await fetchTmdbJson<any>(
      `/tv/${id}?append_to_response=credits,images,videos,similar&language=${encodeURIComponent(language)}`,
      { revalidate: 300, timeoutMs: 4500 }
    );
    return data?.success === false ? null : data;
  } catch {
    return null;
  }
}

async function fetchTmdbSeason(id: string, seasonNumber: number, language: string = 'en-US') {
  try {
    const data = await fetchTmdbJson<any>(
      `/tv/${id}/season/${seasonNumber}?language=${encodeURIComponent(language)}`,
      { revalidate: 300, timeoutMs: 4500 }
    );
    return data?.episodes || [];
  } catch {
    return [];
  }
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tv = await fetchTmdbTv(id);
  if (!tv || !tv.name) {
    return getSeoMetadata({ title: 'TV Series Not Found', description: 'This TV series could not be found.', path: `/tv/${id}` });
  }

  const image = tv.backdrop_path
    ? `https://image.tmdb.org/t/p/w1280${tv.backdrop_path}`
    : tv.poster_path
      ? `https://image.tmdb.org/t/p/w1280${tv.poster_path}`
      : undefined;

  return getSeoMetadata({
    title: tv.name,
    description: tv.overview,
    image,
    path: `/tv/${id}`,
  });
}

export default async function TvDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();

  const { preferences } = await getPreferences();
  const tmdbLang = getTmdbLanguage(preferences?.language);

  const [tv, season1Episodes, session, serversRes, settingsRes] = await Promise.all([
    fetchTmdbTv(id, tmdbLang),
    fetchTmdbSeason(id, 1, tmdbLang),
    auth(),
    supabase
      .from('vouxa_servers')
      .select('*')
      .in('media_type', ['tv', 'anime', 'general'])
      .eq('is_hidden', false)
      .order('position', { ascending: true })
      .order('created_at', { ascending: true }),
    supabase
      .from('vouxa_settings')
      .select('homepage_config')
      .eq('id', 1)
      .maybeSingle(),
  ]);

  const isAnimation = tv?.genres?.some((g: any) => g.id === 16);
  const isJapanese = tv?.origin_country?.includes('JP') || tv?.original_language === 'ja';
  const targetCategory = isAnimation && isJapanese ? 'anime' : 'tv';

  const servers = (serversRes.data || []).filter(
    (s: any) => s.media_type === targetCategory || s.media_type === 'general'
  );

  const animeMapping =
    targetCategory === 'anime' && tv?.id ? await resolveAnimeMalMapping(tv.id, tv.seasons) : null;

  const homepageCfg = (settingsRes.data?.homepage_config as any) || {};
  const warningText =
    homepageCfg?.server_warning_text ||
    "If video isn't playing or buffering, try switching to another server. Try waiting on a server if it's loading, some take a bit of time. Some servers may contain a few ads.";

  const user = session?.user ?? null;
  const viewer = await getActiveViewerContext();
  const historyOwnerId = viewer?.ownerId || user?.id || null;

  const [{ data: historyRow }, reviewsRes] = await Promise.all([
    historyOwnerId && tv?.id
      ? supabase
          .from('user_history')
          .select('last_position, runtime')
          .eq('user_id', historyOwnerId)
          .eq('tmdb_id', String(tv.id))
          .eq('media_type', 'tv')
          .maybeSingle()
      : Promise.resolve({ data: null }),
    tv?.id ? fetchItemReviews(supabase, Number(tv.id), 'tv') : Promise.resolve({ reviews: [] as any[], error: null }),
  ]);

  const initialStartSeconds =
    (historyRow?.last_position ?? 0) > 0
      ? Math.floor(historyRow!.last_position)
      : (historyRow?.runtime || 0) * 60;

  return (
    <>
      {tv && tv.name && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(generateTvSeriesJsonLd(tv)) }}
        />
      )}
      <TvDetailClient
        idParam={id}
        initialTv={tv}
        initialEpisodes={season1Episodes}
        initialServers={servers}
        animeMapping={animeMapping}
        warningText={warningText}
        currentUserId={user?.id}
        viewerId={viewer?.viewerId}
        initialReviews={reviewsRes.reviews || []}
        preferences={preferences}
        initialStartSeconds={initialStartSeconds}
      />
    </>
  );
}
