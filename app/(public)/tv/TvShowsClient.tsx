'use client';

import { useState, useEffect } from 'react';
import { HeroSection } from '@/components/ui/HeroSection';
import { CategoryRow } from '@/components/ui/CategoryRow';
import { EditorialSpotlight } from '@/components/ui/EditorialSpotlight';
import { MobileHomeHeader } from '@/components/ui/MobileHomeHeader';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { pickAcclaimedSpotlight, useHourlySlot } from '@/lib/utils/spotlight';

const TV_CACHE_KEY = 'vouxa_tv_cache_v3';
const CACHE_TTL = 5 * 60 * 1000;

function isAnimeShow(m: any): boolean {
  const genres: number[] = Array.isArray(m?.genre_ids) ? m.genre_ids : [];
  const countries: string[] = Array.isArray(m?.origin_country) ? m.origin_country : [];
  const isJa = m?.original_language === 'ja' || countries.includes('JP');
  return genres.includes(16) && isJa;
}

interface TvData {
  hero: any[];
  trending: any[];
  popular: any[];
  topRated: any[];
  action: any[];
  comedy: any[];
  scifi: any[];
  animation: any[];
  drama: any[];
  crime: any[];
}

export function TvShowsClient() {
  const [data, setData] = useState<TvData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const spotlightOffset = useHourlySlot();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(TV_CACHE_KEY);
      if (raw) {
        const { ts, payload } = JSON.parse(raw);
        if (Date.now() - ts < CACHE_TTL && payload?.hero?.length > 0) {
          setData(payload);
          return;
        }
      }
    } catch {}

    const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
    if (!KEY) { setError('Missing TMDB API key'); return; }

    const get = (endpoint: string) =>
      fetch(`https://api.tmdb.org/3/${endpoint}${endpoint.includes('?') ? '&' : '?'}api_key=${KEY}&language=en-US`, {
        signal: AbortSignal.timeout(8000),
      })
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => (j.results || j).map((m: any) => ({ ...m, media_type: 'tv' })))
        .catch(() => []);

    const phase2Promise = Promise.all([
      get('tv/popular'),
      get('discover/tv?sort_by=vote_average.desc&vote_count.gte=2500&without_genres=16'),
      get('discover/tv?with_genres=10759&without_genres=16'),
      get('discover/tv?with_genres=35&without_genres=16'),
      get('discover/tv?with_genres=10765&without_genres=16'),
      get('discover/tv?with_genres=16'),
      get('discover/tv?with_genres=18&without_genres=16'),
      get('discover/tv?with_genres=80&without_genres=16'),
    ]);

    get('trending/tv/day').then((rawTrending) => {
      const trending = rawTrending.filter((m: any) => !isAnimeShow(m));
      const initialTrending = (trending.length ? trending : rawTrending).slice(0, 20);
      if (initialTrending.length > 0) {
        setData({
          hero: initialTrending,
          trending: initialTrending,
          popular: [],
          topRated: [],
          action: [],
          comedy: [],
          scifi: [],
          animation: [],
          drama: [],
          crime: [],
        });
      }

      phase2Promise.then(([popular, topRated, action, comedy, scifi, animation, drama, crime]) => {
        const cleanTrending = trending.length ? trending : rawTrending;
        const cleanPopular = popular.filter((m: any) => !isAnimeShow(m));
        const cleanTopRated = topRated.filter((m: any) => !isAnimeShow(m));
        const fallbackHero = cleanTrending.length ? cleanTrending : cleanPopular.length ? cleanPopular : cleanTopRated;
        const payload: TvData = {
          hero: fallbackHero.slice(0, 20),
          trending: cleanTrending.slice(0, 20),
          popular: cleanPopular.slice(0, 20),
          topRated: cleanTopRated.slice(0, 20),
          action: action.filter((m: any) => !isAnimeShow(m)).slice(0, 20),
          comedy: comedy.filter((m: any) => !isAnimeShow(m)).slice(0, 20),
          scifi: scifi.filter((m: any) => !isAnimeShow(m)).slice(0, 20),
          animation: animation.filter((m: any) => !isAnimeShow(m)).slice(0, 20),
          drama: drama.filter((m: any) => !isAnimeShow(m)).slice(0, 20),
          crime: crime.filter((m: any) => !isAnimeShow(m)).slice(0, 20),
        };
        setData(payload);
        if (payload.hero.length > 0) {
          try { localStorage.setItem(TV_CACHE_KEY, JSON.stringify({ ts: Date.now(), payload })); } catch {}
        }
      });
    }).catch(() => setError('Failed to load TV shows'));
  }, []);

  if (error) {
    return <div style={{ background: '#080808', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ff6b6b' }}>{error}</div>;
  }

  if (!data) {
    return <VouxaLoader fullScreen={true} />;
  }

  const spotlightMovie = pickAcclaimedSpotlight(
    [...data.trending, ...data.popular, ...data.topRated].filter((m) => !isAnimeShow(m)),
    data.hero[0]?.id,
    spotlightOffset,
    1000,
    7.6
  );

  return (
    <div style={{ background: '#080808', minHeight: '100vh', overflowX: 'hidden', position: 'relative' }}>
      <MobileHomeHeader />
      <HeroSection movies={data.hero} />

      <style>{`
        .tv-content-wrap {
          padding-bottom: 100px;
          position: relative;
          z-index: 1;
        }
        .home-section {
          margin-top: 56px;
        }
        .desktop-watermark, .desktop-section-header {
          display: none;
        }
        @media (min-width: 1024px) {
          .desktop-section-header {
            display: flex;
            flex-direction: column;
            align-items: flex-start;
            padding: 0 48px;
            margin-bottom: 12px;
            margin-top: -12px;
            position: relative;
            z-index: 10;
          }
          .desktop-eyebrow {
            font-size: 10.5px;
            font-weight: 600;
            letter-spacing: 0.22em;
            text-transform: uppercase;
            color: #C8A96A;
            margin-bottom: 6px;
          }
          .desktop-title {
            font-family: var(--font-display), Georgia, serif;
            font-size: 40px;
            font-weight: 600;
            color: #ECE8DD;
            letter-spacing: -0.025em;
            margin: 0;
          }
          .desktop-title span {
            color: #D8CFBE;
            font-style: italic;
          }
        }
        @media (max-width: 850px) {
          .tv-content-wrap {
            padding-bottom: 48px !important;
          }
          .home-section {
            margin-top: 22px !important;
          }
        }
      `}</style>

      <div className="tv-content-wrap">
        <div className="desktop-section-header">
          <span className="desktop-eyebrow">Episodic Editions</span>
          <h1 className="desktop-title">Television <span>Series</span></h1>
        </div>

        <div className="home-section">
          <CategoryRow title="Trending Now" eyebrow="On Air Tonight" movies={data.trending} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Popular Shows" eyebrow="Most Followed" movies={data.popular} variant="portrait" />
        </div>

        {spotlightMovie && (
          <EditorialSpotlight movie={spotlightMovie} eyebrow="Prestige Television" />
        )}

        <div className="home-section">
          <CategoryRow title="Top Rated" eyebrow="Modern Classics" movies={data.topRated} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Action & Adventure" movies={data.action} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Comedy" movies={data.comedy} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Sci-Fi & Fantasy" movies={data.scifi} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Animation" movies={data.animation} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Drama" eyebrow="Character Studies" movies={data.drama} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Crime" eyebrow="Dark Mysteries" movies={data.crime} variant="portrait" />
        </div>

      </div>
    </div>
  );
}
