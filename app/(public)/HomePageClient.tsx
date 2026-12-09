'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { MobileHomeHeader } from '@/components/ui/MobileHomeHeader';
import homeStyles from '@/components/ui/MobileHome.module.css';
import { CategoryNavigation } from '@/components/ui/CategoryNavigation';
import { HeroSection } from '@/components/ui/HeroSection';
import { CategoryRow } from '@/components/ui/CategoryRow';
import { MovieCard } from '@/components/ui/MovieCard';
import { EditorialSpotlight } from '@/components/ui/EditorialSpotlight';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { removeHistoryItem } from '@/app/actions/history';
import { readLocalContinueWatching, removeLocalContinueWatching } from '@/lib/utils/continue-watching';
import { pickAcclaimedSpotlight, useHourlySlot } from '@/lib/utils/spotlight';
import { filterReleasedMedia, getLocalTodayIso } from '@/lib/utils/releaseFilter';
import { X } from 'lucide-react';

interface MovieData {
  hero: any[];
  top10: any[];
  trending: any[];
  topRated: any[];
  spotlightPool?: any[];
  newReleases: any[];
  comedy: any[];
  popularGrid: any[];
}

const CACHE_KEY = 'vouxa_home_cache_v3';
const CACHE_TTL = 5 * 60 * 1000;
export const CW_KEY = 'vouxa_continue_watching';

function readCache(): MovieData | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL) return null;
    return data;
  } catch { return null; }
}

function writeCache(data: MovieData) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ts: Date.now(), data }));
  } catch {}
}

function readLocalCW(): any[] {
  return readLocalContinueWatching()
    .sort((a: any, b: any) => (b.watchedAt || 0) - (a.watchedAt || 0))
    .slice(0, 10);
}

export function HomePageClient({ continueWatching = [] }: { continueWatching?: any[] }) {
  const [heroMovies, setHeroMovies] = useState<any[]>([]);
  const [trendingRow, setTrendingRow] = useState<any[]>([]);
  const [top10Row, setTop10Row] = useState<any[]>([]);
  const [continueWatchingItems, setContinueWatchingItems] = useState<any[]>([]);
  const [personalRecs, setPersonalRecs] = useState<any[]>([]);
  const [personalRecsLabel, setPersonalRecsLabel] = useState('');
  const [phase1Done, setPhase1Done] = useState(false);
  const [topRated, setTopRated] = useState<any[]>([]);
  const [spotlightPool, setSpotlightPool] = useState<any[]>([]);
  const [comedy, setComedy] = useState<any[]>([]);
  const [popularGrid, setPopularGrid] = useState<any[]>([]);
  const [phase2Done, setPhase2Done] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [confirmRemoveCW, setConfirmRemoveCW] = useState<{ tmdbId: number | string; mediaType: string; title: string } | null>(null);
  const [removingCW, setRemovingCW] = useState(false);
  const spotlightOffset = useHourlySlot();
  const removedCWKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
    if (!KEY) { setFatalError('Missing TMDB API key'); return; }

    const get = (endpoint: string) =>
      fetch(`https://api.tmdb.org/3/${endpoint}${endpoint.includes('?') ? '&' : '?'}api_key=${KEY}&language=en-US`, {
        signal: AbortSignal.timeout(5000),
      })
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => j.results || j)
        .catch(() => []);

    const cached = readCache();
    if (cached && cached.spotlightPool?.length) {
      setHeroMovies(filterReleasedMedia(cached.hero));
      setTop10Row(filterReleasedMedia(cached.top10));
      setTrendingRow(filterReleasedMedia(cached.trending));
      setTopRated(filterReleasedMedia(cached.topRated));
      setSpotlightPool(filterReleasedMedia(cached.spotlightPool));
      setComedy(filterReleasedMedia(cached.comedy));
      setPopularGrid(filterReleasedMedia(cached.popularGrid));
      setPhase1Done(true);
      setPhase2Done(true);
    } else {
      const today = getLocalTodayIso();
      const trendingPromise = get('trending/all/day');
      const phase2Promise = Promise.all([
        get(`discover/movie?sort_by=vote_average.desc&vote_count.gte=4000&without_genres=99,10770&primary_release_date.lte=${today}`),
        get(`discover/movie?with_genres=35&vote_count.gte=500&primary_release_date.lte=${today}`),
        Promise.all([
          fetch(`https://api.tmdb.org/3/discover/movie?api_key=${KEY}&language=en-US&sort_by=popularity.desc&primary_release_date.lte=${today}&page=1`).then(r => r.json()),
          fetch(`https://api.tmdb.org/3/discover/movie?api_key=${KEY}&language=en-US&sort_by=popularity.desc&primary_release_date.lte=${today}&page=2`).then(r => r.json()),
        ]).then(pages => Array.from(new Map(pages.flatMap((p: any) => p.results || []).map((m: any) => [m.id, m])).values())),
      ]);

      trendingPromise.then(trending => {
        if (!trending.length) { setFatalError('No content'); return; }
        const mapped = filterReleasedMedia(trending.map((m: any) => ({ ...m, media_type: m.media_type || 'movie' })), today);
        setHeroMovies(mapped.slice(0, 20));
        setTop10Row(mapped.slice(0, 10));
        setTrendingRow(mapped.slice(1, 21));
        setPhase1Done(true);

        phase2Promise.then(([tr, com, pop]) => {
          const topRatedData = filterReleasedMedia((tr as any[]).map((m: any) => ({ ...m, media_type: 'movie' })), today).slice(0, 20);
          const comedyData   = filterReleasedMedia((com as any[]).map((m: any) => ({ ...m, media_type: 'movie' })), today).slice(0, 20);
          const popularData  = filterReleasedMedia((pop as any[]).map((m: any) => ({ ...m, media_type: m.media_type || 'movie' })), today);
          const latestHits = [...mapped, ...popularData].filter((m: any) => (Number(m.vote_count) || 0) >= 600 && (Number(m.vote_average) || 0) >= 7.4);
          const acclaimedPool = Array.from(new Map([...latestHits, ...topRatedData].map((m: any) => [String(m.id), m])).values());
          setTopRated(topRatedData);
          setSpotlightPool(acclaimedPool);
          setComedy(comedyData);
          setPopularGrid(popularData);
          setPhase2Done(true);
          writeCache({ hero: mapped.slice(0, 20), top10: mapped.slice(0, 10), trending: mapped.slice(1, 21), topRated: topRatedData, spotlightPool: acclaimedPool, newReleases: [], comedy: comedyData, popularGrid: popularData });
        });
      }).catch(() => setFatalError('Failed to load content'));
    }

    // ── Continue Watching: merge localStorage + Supabase ────────────────
    const localItems = readLocalCW();

    const supabaseItems = continueWatching.map(item => ({
      tmdbId: parseInt(item.tmdb_id),
      mediaType: item.media_type,
      title: item.title || null,
      posterPath: item.poster_path || null,
      runtime: item.last_position > 0 ? item.last_position : (item.runtime || 0) * 60,
      duration: item.duration || 0,
      watchedAt: item.last_watched_at ? new Date(item.last_watched_at).getTime() : Date.now(),
    }));

    const localIds = new Set(localItems.map((i: any) => `${i.tmdbId}-${i.mediaType}`));
    const merged = [
      ...localItems.map((l: any) => {
        const matchingSupa = supabaseItems.find((s: any) => s.tmdbId === l.tmdbId && s.mediaType === l.mediaType);
        return {
          ...l,
          runtime: Math.max(l.runtime || 0, matchingSupa?.runtime || 0),
          duration: l.duration || matchingSupa?.duration || 0
        };
      }),
      ...supabaseItems.filter(s => !localIds.has(`${s.tmdbId}-${s.mediaType}`)),
    ]
      .filter(item => !removedCWKeysRef.current.has(`${item.tmdbId}-${item.mediaType}`))
      .sort((a, b) => b.watchedAt - a.watchedAt)
      .slice(0, 10);

    if (merged.length > 0) {
      const needsDetails = merged.filter((item: any) => !item.posterPath || !item.title || !item.duration);

      const enrich = (items: any[], detailMap: Record<string, any>) =>
        items.map((item: any) => {
          const detail = detailMap[`${item.tmdbId}-${item.mediaType}`];
          return {
            ...item,
            title: item.title || detail?.title || detail?.name || 'Unknown',
            posterPath: item.posterPath || detail?.poster_path || null,
            totalDuration: item.duration || detail?.runtime || (item.mediaType === 'tv' ? 45 : 100)
          };
        });

      if (needsDetails.length > 0) {
        Promise.all(
          needsDetails.map((item: any) =>
            fetch(`https://api.tmdb.org/3/${item.mediaType === 'tv' ? 'tv' : 'movie'}/${item.tmdbId}?api_key=${KEY}&language=en-US`)
              .then(r => r.ok ? r.json() : null).catch(() => null)
          )
        ).then(details => {
          const detailMap: Record<string, any> = {};
          needsDetails.forEach((item: any, i: number) => { if (details[i]) detailMap[`${item.tmdbId}-${item.mediaType}`] = details[i]; });
          const enriched = enrich(merged, detailMap);
          setContinueWatchingItems(enriched);
          if (enriched.length > 0) {
            const first = enriched[0];
            setPersonalRecsLabel(first.title || 'Something You Watched');
            fetch(`https://api.tmdb.org/3/${first.mediaType === 'tv' ? 'tv' : 'movie'}/${first.tmdbId}/recommendations?api_key=${KEY}&language=en-US`)
              .then(r => r.json()).then(data => setPersonalRecs(filterReleasedMedia((data.results || []).map((m: any) => ({ ...m, media_type: first.mediaType }))).slice(0, 14))).catch(() => {});
          }
        });
      } else {
        // Fetch details anyway for runtime to ensure accuracy
        Promise.all(
          merged.map((item: any) =>
            fetch(`https://api.tmdb.org/3/${item.mediaType === 'tv' ? 'tv' : 'movie'}/${item.tmdbId}?api_key=${KEY}&language=en-US`)
              .then(r => r.ok ? r.json() : null).catch(() => null)
          )
        ).then(details => {
          const detailMap: Record<string, any> = {};
          merged.forEach((item: any, i: number) => { if (details[i]) detailMap[`${item.tmdbId}-${item.mediaType}`] = details[i]; });
          const enriched = enrich(merged, detailMap);
          setContinueWatchingItems(enriched);
        });

        if (merged.length > 0) {
          const first = merged[0];
          setPersonalRecsLabel(first.title || 'Something You Watched');
          fetch(`https://api.tmdb.org/3/${first.mediaType === 'tv' ? 'tv' : 'movie'}/${first.tmdbId}/recommendations?api_key=${KEY}&language=en-US`)
            .then(r => r.json()).then(data => setPersonalRecs((data.results || []).slice(0, 14).map((m: any) => ({ ...m, media_type: first.mediaType })))).catch(() => {});
        }
      }
    } else {
      setContinueWatchingItems([]);
      setPersonalRecs([]);
      setPersonalRecsLabel('');
    }

  }, [continueWatching]);

  useEffect(() => {
    const onViewerChanged = () => {
      removedCWKeysRef.current.clear();
      const nextLocal = readLocalCW();
      if (nextLocal.length === 0 && continueWatching.length === 0) {
        setContinueWatchingItems([]);
        setPersonalRecs([]);
        setPersonalRecsLabel('');
      }
    };
    window.addEventListener('vouxa:viewer-changed', onViewerChanged);
    return () => window.removeEventListener('vouxa:viewer-changed', onViewerChanged);
  }, [continueWatching.length]);

  const handleConfirmRemoveCW = async () => {
    if (!confirmRemoveCW || removingCW) return;
    const { tmdbId, mediaType } = confirmRemoveCW;
    const key = `${tmdbId}-${mediaType}`;
    setRemovingCW(true);
    try {
      removedCWKeysRef.current.add(key);
      removeLocalContinueWatching(tmdbId, mediaType);
      await removeHistoryItem(tmdbId, mediaType).catch(() => null);

      const nextItems = continueWatchingItems.filter(
        (item: any) => `${item.tmdbId}-${item.mediaType}` !== key
      );
      setContinueWatchingItems(nextItems);

      if (nextItems.length === 0) {
        setPersonalRecs([]);
        setPersonalRecsLabel('');
      } else if (`${continueWatchingItems[0]?.tmdbId}-${continueWatchingItems[0]?.mediaType}` === key) {
        const nextFirst = nextItems[0];
        const apiKey = process.env.NEXT_PUBLIC_TMDB_API_KEY;
        setPersonalRecsLabel(nextFirst.title || 'Something You Watched');
        if (apiKey) {
          fetch(`https://api.tmdb.org/3/${nextFirst.mediaType === 'tv' ? 'tv' : 'movie'}/${nextFirst.tmdbId}/recommendations?api_key=${apiKey}&language=en-US`)
            .then(r => r.json())
            .then(data => setPersonalRecs((data.results || []).slice(0, 14).map((m: any) => ({ ...m, media_type: nextFirst.mediaType }))))
            .catch(() => setPersonalRecs([]));
        }
      }
      setConfirmRemoveCW(null);
    } finally {
      setRemovingCW(false);
    }
  };

  if (fatalError) {
    return (
      <div style={{ background: '#080808', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
        <p style={{ color: '#7E7E7E', fontFamily: 'Inter, sans-serif', fontSize: '16px' }}>{fatalError}</p>
        <button onClick={() => { localStorage.removeItem(CACHE_KEY); window.location.reload(); }}
          style={{ background: 'linear-gradient(135deg,#5D0F14,#7B1016)', color: '#ECE8DD', border: 'none', borderRadius: '8px', padding: '10px 24px', cursor: 'pointer', fontWeight: 600, fontSize: '13px' }}>
          Retry
        </button>
      </div>
    );
  }

  if (!phase1Done) {
    return <VouxaLoader fullScreen={true} />;
  }

  return (
    <div className={homeStyles.home} style={{ background: '#080808', minHeight: '100vh', overflowX: 'hidden' }}>
      <MobileHomeHeader />
      <HeroSection movies={heroMovies} />
      <div className={homeStyles.desktopCategories}><CategoryNavigation /></div>

      <style>{`
        .home-content-wrap {
          padding-bottom: 100px;
        }
        .home-section {
          margin-top: 56px;
        }
        .cw-card-wrapper {
          width: 320px;
        }
        .cw-card-inner {
          width: 320px;
        }
        .cw-image-wrapper {
          width: 320px;
          height: 180px;
        }
        
        @media (max-width: 850px) {
          .home-content-wrap {
            padding-bottom: 48px !important;
          }
          .home-section {
            margin-top: 22px !important;
          }
          .cw-section-padding {
            padding-left: 14px !important;
            padding-right: 14px !important;
            scroll-padding-inline-start: 14px !important;
          }
          .cw-header-row {
            margin-bottom: 11px !important;
          }
          .cw-eyebrow {
            display: none !important;
          }
          .cw-play-wrap {
            align-items: flex-end !important;
            justify-content: flex-start !important;
            padding: 8px !important;
          }
          .cw-play-circle {
            width: 30px !important;
            height: 30px !important;
            background: rgba(16, 16, 18, 0.78) !important;
            border: 1px solid rgba(236, 232, 221, 0.25);
            backdrop-filter: blur(8px);
          }
          .cw-play-circle svg {
            width: 13px !important;
            height: 13px !important;
            fill: #ECE8DD !important;
          }
        }
      `}</style>

      <div className="home-content-wrap">
        {/* ── Continue Watching ── */}
        {continueWatchingItems.length > 0 && (
          <div className="home-section">
            <div className="cw-section-padding cw-header-row" style={{ paddingLeft: '48px', paddingRight: '48px', marginBottom: '20px', display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                <span className="cw-eyebrow" style={{ fontFamily: 'Inter, system-ui, sans-serif', fontSize: '10px', fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#8E8882' }}>
                  Resume Screening
                </span>
                <h2 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontWeight: 600, fontSize: 'clamp(1.2rem, 2.2vw, 1.55rem)', color: '#ECE8DD', margin: 0, letterSpacing: '-0.02em', lineHeight: 1.15 }}>
                  Continue Watching
                </h2>
              </div>
              <Link className="cw-see-all" href="/history">View archive ›</Link>
            </div>
            <div className="cw-section-padding cw-scroll" style={{ paddingLeft: '48px', paddingRight: '48px', scrollPaddingInlineStart: '48px', display: 'flex', gap: '16px', overflowX: 'auto', scrollbarWidth: 'none', WebkitOverflowScrolling: 'touch', scrollSnapType: 'x mandatory' }}>
              <style>{`
                .cw-scroll::-webkit-scrollbar{display:none;}
                .cw-card-wrapper { scroll-snap-align: start; position: relative; }
                .cw-footer-remove {
                  width: 26px;
                  height: 26px;
                  border-radius: 7px;
                  background: rgba(255, 255, 255, 0.045);
                  border: 1px solid rgba(255, 255, 255, 0.08);
                  color: #7E7E86;
                  display: inline-flex;
                  align-items: center;
                  justify-content: center;
                  cursor: pointer;
                  flex-shrink: 0;
                  transition: color 0.15s, background 0.15s, border-color 0.15s;
                }
                .cw-footer-remove:hover {
                  color: #ff8b8b;
                  background: rgba(177, 34, 46, 0.18);
                  border-color: rgba(255, 107, 107, 0.35);
                }
              `}</style>
              {continueWatchingItems.map((item: any) => {
                const posterUrl = item.posterPath ? `https://image.tmdb.org/t/p/w780${item.posterPath}` : ''; // Use higher resolution poster/backdrop
                const href = item.mediaType === 'tv' ? `/tv/${item.tmdbId}?play=true` : `/movie/${item.tmdbId}?play=true`;
                const estimatedTotalMinutes = item.totalDuration || (item.mediaType === 'tv' ? 45 : 100);
                const estimatedTotalSeconds = estimatedTotalMinutes * 60;
                const pct = Math.min(100, Math.round(((item.runtime || 0) / estimatedTotalSeconds) * 100));
                return (
                  <div key={`${item.tmdbId}-${item.mediaType}`} className="cw-card-wrapper" style={{ flexShrink: 0 }}>
                    <div className="cw-card-inner" style={{ borderRadius: '8px', overflow: 'hidden', background: '#0E0E11', border: '1px solid rgba(236,232,221,0.08)', transition: 'transform 0.25s, box-shadow 0.25s, border-color 0.25s' }}
                      onMouseEnter={e => { (e.currentTarget as HTMLElement).style.transform = 'translateY(-4px)'; (e.currentTarget as HTMLElement).style.boxShadow = '0 20px 48px rgba(0,0,0,0.7)'; (e.currentTarget as HTMLElement).style.borderColor = 'rgba(236,232,221,0.22)'; }}
                      onMouseLeave={e => { (e.currentTarget as HTMLElement).style.transform = 'none'; (e.currentTarget as HTMLElement).style.boxShadow = 'none'; (e.currentTarget as HTMLElement).style.borderColor = 'rgba(236,232,221,0.08)'; }}>
                      <a href={href} style={{ textDecoration: 'none', display: 'block' }}>
                        <div className="cw-image-wrapper" style={{ position: 'relative', background: '#111' }}>
                          {posterUrl
                            ? <img src={posterUrl} alt={item.title} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                            : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#333' }}><svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="2" y="2" width="20" height="20" rx="2.18"/></svg></div>
                          }
                          <div className="cw-play-wrap" style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(to top, rgba(8,8,8,0.6) 0%, transparent 60%)', transition: 'background 0.2s' }}
                            onMouseEnter={e => e.currentTarget.style.background = 'rgba(0,0,0,0.45)'}
                            onMouseLeave={e => e.currentTarget.style.background = 'linear-gradient(to top, rgba(8,8,8,0.6) 0%, transparent 60%)'}>
                            <div className="cw-play-circle" style={{ width: '46px', height: '46px', borderRadius: '50%', background: 'rgba(236, 232, 221, 0.92)', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 4px 24px #0006' }}>
                              <svg width="20" height="20" viewBox="0 0 24 24" fill="#080808"><path d="M8 5v14l11-7z"/></svg>
                            </div>
                          </div>
                          <div style={{ position: 'absolute', top: '8px', left: '8px', background: 'rgba(8,8,8,0.8)', backdropFilter: 'blur(6px)', border: '1px solid rgba(236,232,221,0.12)', padding: '2px 7px', borderRadius: '4px', fontSize: '9.5px', fontWeight: 600, color: '#ECE8DD', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', letterSpacing: '0.06em' }}>
                            {item.mediaType === 'tv' && item.season && item.episode ? `S${String(item.season).padStart(2, '0')} · E${String(item.episode).padStart(2, '0')}` : item.mediaType === 'tv' ? 'SERIES' : 'FILM'}
                          </div>
                        </div>
                        {/* Edge-to-edge timeline progress rail */}
                        <div className="cw-progress" style={{ height: '2px', background: 'rgba(236,232,221,0.14)' }}>
                          <div style={{ height: '100%', width: `${Math.max(pct, 3)}%`, background: 'linear-gradient(90deg, #9E1B28, #C8A96A)', transition: 'width 0.4s' }} />
                        </div>
                      </a>
                      <div className="cw-caption" style={{ padding: '10px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                        <a href={href} style={{ textDecoration: 'none', minWidth: 0, flex: 1 }}>
                          <p style={{ color: '#ECE8DD', fontSize: '13px', fontWeight: 600, margin: '0 0 3px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontFamily: 'Inter, sans-serif' }}>{item.title || 'Unknown'}</p>
                          <p style={{ color: '#9E9890', fontSize: '11px', margin: 0, fontFamily: 'Inter, sans-serif', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {(() => {
                              const watchedMins = item.runtime ? Math.max(1, Math.round(item.runtime / 60)) : 0;
                              const remainMins = Math.max(0, Math.round(estimatedTotalMinutes - watchedMins));
                              if (watchedMins <= 0) return 'Just started · Tap to resume';
                              if (remainMins > 5 && estimatedTotalMinutes > watchedMins) return `${remainMins}m left`;
                              return watchedMins >= 60 ? `${Math.floor(watchedMins / 60)}h ${watchedMins % 60}m in` : `${watchedMins}m in`;
                            })()}
                          </p>
                        </a>
                        <button
                          type="button"
                          data-compact="true"
                          className="cw-footer-remove"
                          title="Remove from Continue Watching"
                          aria-label={`Remove ${item.title || 'title'} from Continue Watching`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setConfirmRemoveCW({
                              tmdbId: item.tmdbId,
                              mediaType: item.mediaType,
                              title: item.title || 'this title',
                            });
                          }}
                        >
                          <X size={13} />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="home-section">
          <CategoryRow title="TOP 10 Today" eyebrow="01 · Today’s Ranking" movies={top10Row} variant="portrait" showTop10 />
        </div>

        <div className="home-section">
          <CategoryRow title="Trending Now" eyebrow="Curated Selection" movies={trendingRow} variant="portrait" showToggles />
        </div>

        {phase2Done && (() => {
          const picked = pickAcclaimedSpotlight(
            spotlightPool.length > 0 ? spotlightPool : [...topRated, ...popularGrid],
            heroMovies[0]?.id,
            spotlightOffset,
            1200,
            7.4
          );
          return picked ? (
            <EditorialSpotlight movie={picked} eyebrow="Critics & Audience Highlight" />
          ) : null;
        })()}

        <div className="home-section" style={{ transition: 'opacity 0.5s', opacity: phase2Done ? 1 : 0.3 }}>
          <CategoryRow title="Top Rated" eyebrow="Acclaimed Editions" movies={topRated} variant="landscape" showToggles />
        </div>

        {personalRecs.length > 0 && (
          <div className="home-section">
            <CategoryRow title={`Because you watched ${personalRecsLabel}`} eyebrow="Private Curations" movies={personalRecs} variant="landscape" showToggles />
          </div>
        )}

        <div className="home-section" style={{ transition: 'opacity 0.5s', opacity: phase2Done ? 1 : 0.3 }}>
          <CategoryRow title="Comedy" eyebrow="Lighter Screenings" movies={comedy} variant="landscape" showToggles />
        </div>

        {phase2Done && popularGrid.length > 0 && (
          <div className="explore-more-section" style={{ marginTop: '72px', paddingLeft: '48px', paddingRight: '48px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '26px', paddingBottom: '12px', borderBottom: '1px solid rgba(236, 232, 221, 0.08)' }}>
              <span style={{ fontFamily: 'Inter, system-ui, sans-serif', fontSize: '10px', fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#8E8882' }}>Full Archive</span>
              <h2 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontWeight: 600, fontSize: 'clamp(1.25rem, 2.2vw, 1.55rem)', color: '#ECE8DD', margin: 0, letterSpacing: '-0.02em' }}>Explore More</h2>
            </div>
            <style>{`
              .explore-grid {
                display: grid;
                grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
                gap: 32px 16px;
                align-items: start;
              }
              @media (max-width: 768px) {
                .explore-more-section {
                  display: none !important;
                }
              }
            `}</style>
            <div className="explore-grid">
              {popularGrid.map((movie, idx) => <MovieCard key={movie.id} movie={movie} index={idx % 12} variant="portrait" gridMode={true} />)}
            </div>
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={!!confirmRemoveCW}
        title="Remove from Continue Watching?"
        message={
          confirmRemoveCW
            ? `Remove "${confirmRemoveCW.title}" from your Continue Watching row and Watch History? Your watch progress for this title will be permanently deleted.`
            : ''
        }
        confirmLabel="Remove"
        loading={removingCW}
        onConfirm={handleConfirmRemoveCW}
        onCancel={() => setConfirmRemoveCW(null)}
      />
    </div>
  );
}
