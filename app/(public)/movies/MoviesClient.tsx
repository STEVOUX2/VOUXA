'use client';

import { useState, useEffect } from 'react';
import { HeroSection } from '@/components/ui/HeroSection';
import { CategoryRow } from '@/components/ui/CategoryRow';
import { EditorialSpotlight } from '@/components/ui/EditorialSpotlight';
import { MobileHomeHeader } from '@/components/ui/MobileHomeHeader';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { pickAcclaimedSpotlight, useHourlySlot } from '@/lib/utils/spotlight';
import { filterReleasedMedia, getLocalTodayIso } from '@/lib/utils/releaseFilter';

const MOVIES_CACHE_KEY = 'vouxa_movies_cache_v3';
const CACHE_TTL = 5 * 60 * 1000;

interface MoviesData {
  hero: any[];
  trending: any[];
  popular: any[];
  topRated: any[];
  action: any[];
  comedy: any[];
  scifi: any[];
  adventure: any[];
  horror: any[];
  romance: any[];
}

export function MoviesClient() {
  const [data, setData] = useState<MoviesData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const spotlightOffset = useHourlySlot();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(MOVIES_CACHE_KEY);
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
        .then(j => (j.results || j).map((m: any) => ({ ...m, media_type: 'movie' })))
        .catch(() => []);

    const today = getLocalTodayIso();
    const phase2Promise = Promise.all([
      get(`discover/movie?sort_by=popularity.desc&primary_release_date.lte=${today}`),
      get(`discover/movie?sort_by=vote_average.desc&vote_count.gte=4000&without_genres=99,10770&primary_release_date.lte=${today}`),
      get(`discover/movie?with_genres=28&primary_release_date.lte=${today}`),
      get(`discover/movie?with_genres=35&primary_release_date.lte=${today}`),
      get(`discover/movie?with_genres=878&primary_release_date.lte=${today}`),
      get(`discover/movie?with_genres=12&primary_release_date.lte=${today}`),
      get(`discover/movie?with_genres=27&primary_release_date.lte=${today}`),
      get(`discover/movie?with_genres=10749&primary_release_date.lte=${today}`),
    ]);

    get('trending/movie/day').then((rawTrending) => {
      const trending = filterReleasedMedia(rawTrending, today);
      if (trending.length > 0) {
        setData({
          hero: trending.slice(0, 20),
          trending: trending.slice(0, 20),
          popular: [],
          topRated: [],
          action: [],
          comedy: [],
          scifi: [],
          adventure: [],
          horror: [],
          romance: [],
        });
      }

      phase2Promise.then(([popular, topRated, action, comedy, scifi, adventure, horror, romance]) => {
        const cleanPopular = filterReleasedMedia(popular, today);
        const cleanTopRated = filterReleasedMedia(topRated, today);
        const fallbackHero = trending.length ? trending : cleanPopular.length ? cleanPopular : cleanTopRated;
        const payload: MoviesData = {
          hero: fallbackHero.slice(0, 20),
          trending: (trending.length ? trending : cleanPopular).slice(0, 20),
          popular: cleanPopular.slice(0, 20),
          topRated: cleanTopRated.slice(0, 20),
          action: filterReleasedMedia(action, today).slice(0, 20),
          comedy: filterReleasedMedia(comedy, today).slice(0, 20),
          scifi: filterReleasedMedia(scifi, today).slice(0, 20),
          adventure: filterReleasedMedia(adventure, today).slice(0, 20),
          horror: filterReleasedMedia(horror, today).slice(0, 20),
          romance: filterReleasedMedia(romance, today).slice(0, 20),
        };
        setData(payload);
        if (payload.hero.length > 0) {
          try { localStorage.setItem(MOVIES_CACHE_KEY, JSON.stringify({ ts: Date.now(), payload })); } catch {}
        }
      });
    }).catch(() => setError('Failed to load movies'));
  }, []);

  if (error) {
    return <div style={{ background: '#080808', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ff6b6b' }}>{error}</div>;
  }

  if (!data) {
    return <VouxaLoader fullScreen={true} />;
  }

  const spotlightMovie = pickAcclaimedSpotlight(
    [...data.trending, ...data.popular, ...data.topRated],
    data.hero[0]?.id,
    spotlightOffset,
    1200,
    7.4
  );

  return (
    <div style={{ background: '#080808', minHeight: '100vh', overflowX: 'hidden', position: 'relative' }}>
      <MobileHomeHeader />
      <HeroSection movies={data.hero} />

      <style>{`
        .movie-content-wrap {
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
            color: #DF8B93;
            font-style: italic;
          }
        }
        @media (max-width: 850px) {
          .movie-content-wrap {
            padding-bottom: 48px !important;
          }
          .home-section {
            margin-top: 22px !important;
          }
        }
      `}</style>

      <div className="movie-content-wrap">
        <div className="desktop-section-header">
          <span className="desktop-eyebrow">Cinema Archive</span>
          <h1 className="desktop-title">Feature <span>Films</span></h1>
        </div>

        <div className="home-section">
          <CategoryRow title="Trending Now" eyebrow="Box Office & Buzz" movies={data.trending} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Popular Movies" eyebrow="Most Watched" movies={data.popular} variant="portrait" />
        </div>

        {spotlightMovie && (
          <EditorialSpotlight movie={spotlightMovie} eyebrow="Critically Acclaimed" />
        )}

        <div className="home-section">
          <CategoryRow title="Top Rated" eyebrow="Essential Cinema" movies={data.topRated} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Action" eyebrow="High Momentum" movies={data.action} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Comedy" eyebrow="Levity & Wit" movies={data.comedy} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Sci-Fi" eyebrow="Speculative Worlds" movies={data.scifi} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Adventure" movies={data.adventure} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Horror" eyebrow="After Midnight" movies={data.horror} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Romance" movies={data.romance} variant="portrait" />
        </div>

      </div>
    </div>
  );
}
