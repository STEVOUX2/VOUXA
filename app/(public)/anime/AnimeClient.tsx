'use client';

import { useState, useEffect } from 'react';
import { HeroSection } from '@/components/ui/HeroSection';
import { CategoryRow } from '@/components/ui/CategoryRow';
import { EditorialSpotlight } from '@/components/ui/EditorialSpotlight';
import { MobileHomeHeader } from '@/components/ui/MobileHomeHeader';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { pickAcclaimedSpotlight, useHourlySlot } from '@/lib/utils/spotlight';

const ANIME_CACHE_KEY = 'vouxa_anime_cache_v2';
const CACHE_TTL = 5 * 60 * 1000;

interface AnimeData {
  hero: any[];
  trending: any[];
  topRated: any[];
  action: any[];
  comedy: any[];
  fantasy: any[];
  drama: any[];
  movies: any[];
}

export function AnimeClient() {
  const [data, setData] = useState<AnimeData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const spotlightOffset = useHourlySlot();

  useEffect(() => {
    try {
      const raw = localStorage.getItem(ANIME_CACHE_KEY);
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

    const get = (endpoint: string, mediaType: string = 'tv') =>
      fetch(`https://api.tmdb.org/3/${endpoint}${endpoint.includes('?') ? '&' : '?'}api_key=${KEY}&language=en-US`, {
        signal: AbortSignal.timeout(8000),
      })
        .then(r => r.ok ? r.json() : Promise.reject(r.status))
        .then(j => (j.results || j).map((m: any) => ({ ...m, media_type: mediaType })))
        .catch(() => []);

    const customHeroUrls = [
      'tv/37854',   // One Piece
      'tv/85937',   // Demon Slayer
      'tv/46260',   // Naruto
      'tv/30984',   // Bleach
      'tv/86986',   // Doraemon (2005)
      'tv/211089',  // Solo Leveling
      'tv/65336',   // Erased
      'movie/12477' // Grave of the Fireflies
    ];

    const getCustomHero = () => Promise.all(
      customHeroUrls.map(endpoint => 
        fetch(`https://api.tmdb.org/3/${endpoint}?api_key=${KEY}&language=en-US`, { signal: AbortSignal.timeout(5000) })
          .then(r => r.ok ? r.json() : null)
          .then(j => j ? { ...j, media_type: endpoint.startsWith('tv') ? 'tv' : 'movie' } : null)
          .catch(() => null)
      )
    ).then(res => res.filter(Boolean));

    const phase2Promise = Promise.all([
      get('discover/tv?with_genres=16&with_original_language=ja&sort_by=vote_average.desc&vote_count.gte=100'),
      get('discover/tv?with_genres=16,10759&with_original_language=ja'),
      get('discover/tv?with_genres=16,35&with_original_language=ja'),
      get('discover/tv?with_genres=16,10765&with_original_language=ja'),
      get('discover/tv?with_genres=16,18&with_original_language=ja'),
      get('discover/movie?with_genres=16&with_original_language=ja&sort_by=popularity.desc', 'movie'),
    ]);

    Promise.all([
      getCustomHero(),
      get('discover/tv?with_genres=16&with_original_language=ja&sort_by=popularity.desc'),
    ]).then(([heroCustom, trending]) => {
      const hero = heroCustom.length > 0 ? heroCustom : trending.slice(0, 8);
      setData({
        hero,
        trending: trending.slice(0, 20),
        topRated: [],
        action: [],
        comedy: [],
        fantasy: [],
        drama: [],
        movies: [],
      });

      phase2Promise.then(([topRated, action, comedy, fantasy, drama, movies]) => {
        const payload = {
          hero,
          trending: trending.slice(0, 20),
          topRated: topRated.slice(0, 20),
          action: action.slice(0, 20),
          comedy: comedy.slice(0, 20),
          fantasy: fantasy.slice(0, 20),
          drama: drama.slice(0, 20),
          movies: movies.slice(0, 20),
        };
        setData(payload);
        if (payload.hero.length > 0) {
          try { localStorage.setItem(ANIME_CACHE_KEY, JSON.stringify({ ts: Date.now(), payload })); } catch {}
        }
      });
    }).catch(() => setError('Failed to load Anime'));
  }, []);

  if (error) {
    return <div style={{ background: '#080808', minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ff6b6b' }}>{error}</div>;
  }

  if (!data) {
    return <VouxaLoader fullScreen={true} />;
  }

  const spotlightMovie = pickAcclaimedSpotlight(
    [...data.topRated, ...data.movies, ...data.trending],
    data.hero[0]?.id,
    spotlightOffset,
    600,
    7.6
  );

  return (
    <div style={{ background: '#080808', minHeight: '100vh', overflowX: 'hidden', position: 'relative' }}>
      <MobileHomeHeader />
      <HeroSection movies={data.hero} />

      <style>{`
        .anime-content-wrap {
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
          .anime-content-wrap {
            padding-bottom: 48px !important;
          }
          .home-section {
            margin-top: 22px !important;
          }
        }
      `}</style>

      <div className="anime-content-wrap">
        <div className="desktop-section-header">
          <span className="desktop-eyebrow">Japanese Animation</span>
          <h1 className="desktop-title">Curated <span>Anime</span></h1>
        </div>

        <div className="home-section">
          <CategoryRow title="Trending Anime" eyebrow="Current Simulcasts" movies={data.trending} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Top Rated Anime" eyebrow="All-Time Greats" movies={data.topRated} variant="portrait" />
        </div>

        {spotlightMovie && (
          <EditorialSpotlight movie={spotlightMovie} eyebrow="Animated Feature" />
        )}

        <div className="home-section">
          <CategoryRow title="Action Anime" movies={data.action} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Comedy Anime" movies={data.comedy} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Fantasy & Sci-Fi" movies={data.fantasy} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Drama Anime" movies={data.drama} variant="portrait" />
        </div>

        <div className="home-section">
          <CategoryRow title="Anime Movies" eyebrow="Theatrical Features" movies={data.movies} variant="portrait" />
        </div>

      </div>
    </div>
  );
}
