'use client';

import { useState, useEffect } from 'react';
import { MovieCard } from '@/components/ui/MovieCard';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { filterReleasedMedia } from '@/lib/utils/releaseFilter';

interface CategoryClientProps {
  title: string;
  endpoint: string;
}

export function CategoryClient({ title, endpoint }: CategoryClientProps) {
  const [movies, setMovies] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function fetchAll() {
      try {
        const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
        if (!KEY) throw new Error('Missing TMDB key');

        // Fetch 2 pages of results to fill the grid nicely
        const [page1, page2] = await Promise.all([
          fetch(`https://api.tmdb.org/3/${endpoint}${endpoint.includes('?') ? '&' : '?'}api_key=${KEY}&language=en-US&page=1`),
          fetch(`https://api.tmdb.org/3/${endpoint}${endpoint.includes('?') ? '&' : '?'}api_key=${KEY}&language=en-US&page=2`),
        ]);

        const data1 = await page1.json();
        const data2 = await page2.json();

        const all = [...(data1.results || []), ...(data2.results || [])];
        
        // Ensure media_type is set for MovieCard formatting
        const mapped = filterReleasedMedia(all.map((m: any) => ({
          ...m,
          media_type: m.media_type || (endpoint.includes('movie') ? 'movie' : 'tv')
        })));

        setMovies(mapped);
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchAll();
  }, [endpoint]);

  return (
    <>
    <style>{`
      .category-container {
        padding: 120px 48px 80px !important;
      }
      .category-title-header {
        margin-bottom: 80px !important;
        height: 140px !important;
      }
      .category-title-text {
        font-size: 56px !important;
        text-shadow: 0 0 60px rgba(123,16,22,0.6), 0 10px 30px rgba(0,0,0,0.8) !important;
      }
      .category-subtitle-text {
        font-size: 15px !important;
      }
      .category-grid {
        display: grid;
        grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
        gap: 28px 14px;
        align-items: start;
      }
      @media (max-width: 850px) {
        .category-container {
          padding: max(24px, env(safe-area-inset-top)) 14px calc(114px + env(safe-area-inset-bottom)) !important;
        }
        .category-title-header {
          margin-bottom: 28px !important;
          height: auto !important;
          min-height: 64px !important;
        }
        .category-title-text {
          font-size: 30px !important;
        }
        .category-subtitle-text {
          font-size: 13px !important;
          margin-top: 4px !important;
        }
        .category-grid {
          grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
          gap: 14px 8px !important;
        }
      }
    `}</style>
    <div className="category-container" style={{ background: '#080808', minHeight: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      
      {/* Editorial Category Header */}
      <div className="category-title-header" style={{ position: 'relative', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderBottom: '1px solid rgba(236, 232, 221, 0.08)', paddingBottom: '28px' }}>
        <span style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.22em', textTransform: 'uppercase', color: '#C8A96A', marginBottom: '10px' }}>
          VOUXA Archive
        </span>
        <h1 className="category-title-text" style={{
          fontFamily: 'var(--font-display), Georgia, serif',
          fontWeight: 600, color: '#ECE8DD',
          margin: '0 0 10px 0', letterSpacing: '-0.025em',
          lineHeight: 1.05,
          textAlign: 'center',
        }}>
          {title}
        </h1>
        <p className="category-subtitle-text" style={{ margin: 0, color: '#9E9890', letterSpacing: '0.01em', fontWeight: 400, textAlign: 'center' }}>
          {title.toLowerCase() === 'movies' && 'Discover cinema milestones, recent releases, and modern classics.'}
          {title.toLowerCase() === 'tv shows' && 'Binge-worthy episodic series and acclaimed television.'}
          {title.toLowerCase() === 'anime' && 'Visually striking animated worlds, epics, and theatrical features.'}
          {title.toLowerCase() === 'watchlist' && 'Your curated collection of titles saved for later.'}
          {title.toLowerCase() === 'history' && 'A look back at your previously watched screenings.'}
        </p>
      </div>

      {loading ? (
        <VouxaLoader fullScreen={false} />
      ) : error ? (
        <div style={{ color: '#7E7E7E', textAlign: 'center', padding: '80px 0' }}>Failed to load content.</div>
      ) : (
        <div className="category-grid">
          {movies.map((movie, idx) => (
            <MovieCard key={`${movie.id}-${idx}`} movie={movie} index={idx % 12} variant="portrait" gridMode={true} />
          ))}
        </div>
      )}
    </div>
    </>
  );
}
