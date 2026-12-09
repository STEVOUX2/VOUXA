'use client';

import { useState, useEffect, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import { MovieCard } from '@/components/ui/MovieCard';
import { fastClientDiscover, fastClientSearch, getCachedTrendingCatalog, searchCachedCatalog } from '@/lib/tmdb/clientSearch';

const GENRES = [
  { id: 28, name: 'Action' },
  { id: 53, name: 'Thriller' },
  { id: 27, name: 'Horror' },
  { id: 878, name: 'Sci-Fi' },
  { id: 35, name: 'Comedy' },
  { id: 18, name: 'Drama' },
  { id: 10749, name: 'Romance' },
  { id: 16, name: 'Animation' },
  { id: 12, name: 'Adventure' },
  { id: 9648, name: 'Mystery' },
  { id: 14, name: 'Fantasy' },
  { id: 99, name: 'Documentary' },
];

const LANGUAGES = [
  { code: 'en', name: 'English' },
  { code: 'ko', name: 'Korean' },
  { code: 'ja', name: 'Japanese' },
  { code: 'es', name: 'Spanish' },
  { code: 'fr', name: 'French' },
  { code: 'hi', name: 'Hindi' },
];

function SearchResults() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryParam = searchParams.get('q') || '';
  const genreParam = searchParams.get('genre');
  const openFiltersParam = searchParams.get('filters') === '1';

  const [inputVal, setInputVal] = useState(queryParam);
  const [results, setResults] = useState<any[]>([]);
  const [browseDefault, setBrowseDefault] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(openFiltersParam);

  // Discover filters
  const [selectedGenre, setSelectedGenre] = useState<number | null>(
    genreParam && Number.isFinite(Number(genreParam)) ? Number(genreParam) : null
  );
  const [selectedLanguage, setSelectedLanguage] = useState('');
  const [yearFrom, setYearFrom] = useState('');
  const [yearTo, setYearTo] = useState('');
  const [minRating, setMinRating] = useState('');
  const [activeMode, setActiveMode] = useState<'search' | 'discover' | 'browse'>(
    queryParam ? 'search' : genreParam ? 'discover' : 'browse'
  );

  useEffect(() => {
    setInputVal(queryParam);
  }, [queryParam]);

  const discover = async (overrideGenre?: number | null) => {
    setLoading(true);
    try {
      const genreVal = overrideGenre !== undefined ? overrideGenre : selectedGenre;
      const items = await fastClientDiscover({
        genre: genreVal,
        language: selectedLanguage,
        yearFrom,
        yearTo,
        minRating,
      });
      const valid = items.filter((m: any) => m.poster_path);
      setResults(valid.length > 0 ? valid : items);
    } catch {
      setResults([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (queryParam) {
      setActiveMode('search');
      setShowFilters(false);
    } else if (genreParam) {
      const parsed = Number(genreParam);
      if (Number.isFinite(parsed) && parsed > 0) {
        setSelectedGenre(parsed);
        setActiveMode('discover');
        discover(parsed);
      }
    } else {
      setActiveMode('browse');
      const cached = getCachedTrendingCatalog(18);
      if (cached.length > 0) {
        setBrowseDefault(cached);
      } else {
        fastClientDiscover({})
          .then((items) => setBrowseDefault(items.filter((m: any) => m.poster_path).slice(0, 18)))
          .catch(() => {});
      }
    }
  }, [queryParam, genreParam]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const trimmed = inputVal.trim();
    if (!trimmed) {
      if (!selectedGenre && activeMode === 'search') {
        setActiveMode('browse');
        setResults([]);
      }
      return;
    }

    setActiveMode('search');
    setShowFilters(false);
    const controller = new AbortController();
    const instant = searchCachedCatalog(trimmed).filter((m: any) => m.poster_path);
    if (instant.length > 0) setResults(instant);

    const timer = setTimeout(async () => {
      setLoading(instant.length === 0);
      try {
        const [p1, p2] = await Promise.all([
          fastClientSearch(trimmed, 1, controller.signal),
          fastClientSearch(trimmed, 2, controller.signal).catch(() => []),
        ]);
        const merged = [...p1, ...p2];
        const unique = Array.from(
          new Map(merged.map((m: any) => [`${m.media_type}-${m.id}`, m])).values()
        );
        const withPosters = unique.filter((m: any) => m.poster_path);
        setResults(withPosters.length > 0 ? withPosters : unique);
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        if (instant.length === 0) setResults([]);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 220);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [inputVal]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputVal.trim();
    if (!trimmed) {
      router.push('/search');
      return;
    }
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleGenrePick = (genreId: number | null) => {
    setSelectedGenre(genreId);
    if (genreId === null) {
      setActiveMode('browse');
      if (queryParam) router.push('/search');
      return;
    }
    setActiveMode('discover');
    discover(genreId);
  };

  const labelStyle = {
    fontSize: '10.5px',
    fontWeight: 600,
    color: '#9E9890',
    textTransform: 'uppercase' as const,
    letterSpacing: '0.12em',
    marginBottom: '6px',
    display: 'block',
  };
  const inputStyle = {
    width: '100%',
    background: 'rgba(255,255,255,0.035)',
    border: '1px solid rgba(236,232,221,0.12)',
    color: '#ECE8DD',
    padding: '9px 11px',
    borderRadius: '8px',
    fontSize: '13.5px',
    outline: 'none',
    fontFamily: 'Inter, sans-serif',
  };

  const activeItems = activeMode === 'browse' ? browseDefault : results;

  return (
    <div style={{ background: '#080808', minHeight: '100dvh', fontFamily: 'Inter, system-ui, sans-serif' }} className="search-page">
      <style>{`
        .search-page {
          padding: 104px 48px 80px;
        }
        .search-wrap {
          max-width: 1240px;
          margin: 0 auto;
        }
        .search-top-row {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-bottom: 14px;
        }
        .search-bar-form {
          flex: 1;
          min-width: 0;
          display: flex;
          align-items: center;
          height: 46px;
          background: #131316;
          border: 1px solid rgba(236, 232, 221, 0.14);
          border-radius: 10px;
          padding: 0 6px 0 14px;
          gap: 8px;
          transition: border-color 0.2s;
        }
        .search-bar-form:focus-within {
          border-color: rgba(200, 169, 106, 0.5);
        }
        .search-bar-form input {
          flex: 1;
          min-width: 0;
          background: transparent;
          border: 0;
          color: #ECE8DD;
          font-size: 16px;
          outline: none;
        }
        .search-bar-form input::placeholder {
          color: #77726C;
        }
        .search-bar-form input::-webkit-search-cancel-button,
        .search-bar-form input::-webkit-search-decoration {
          -webkit-appearance: none;
          appearance: none;
          display: none;
        }
        .search-submit-btn {
          height: 34px;
          padding: 0 14px;
          border-radius: 7px;
          background: #ECE8DD;
          color: #080808;
          border: 0;
          font-size: 12.5px;
          font-weight: 700;
          cursor: pointer;
          flex-shrink: 0;
        }
        .search-filter-toggle {
          height: 46px;
          padding: 0 14px;
          border-radius: 10px;
          border: 1px solid rgba(236, 232, 221, 0.14);
          background: #131316;
          color: #ECE8DD;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          flex-shrink: 0;
        }
        .search-filter-toggle.is-open {
          border-color: rgba(200, 169, 106, 0.5);
          background: rgba(200, 169, 106, 0.1);
        }
        .search-genre-strip {
          display: flex;
          align-items: center;
          gap: 8px;
          overflow-x: auto;
          scrollbar-width: none;
          -webkit-overflow-scrolling: touch;
          margin-bottom: 22px;
          padding-bottom: 2px;
        }
        .search-genre-strip::-webkit-scrollbar {
          display: none;
        }
        .search-genre-pill {
          flex-shrink: 0;
          padding: 7px 14px;
          border-radius: 999px;
          border: 1px solid rgba(236, 232, 221, 0.1);
          background: transparent;
          color: #9E9890;
          font-size: 12.5px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
        }
        .search-genre-pill.is-active {
          background: #ECE8DD;
          border-color: #ECE8DD;
          color: #080808;
        }
        .search-drawer {
          background: #101013;
          border: 1px solid rgba(236, 232, 221, 0.1);
          border-radius: 12px;
          padding: 18px;
          margin-bottom: 24px;
        }
        .search-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(175px, 1fr));
          gap: 24px 16px;
          align-items: start;
        }
        .search-grid > *, .search-filter-grid > * { min-width: 0; max-width: 100%; }
        .search-grid .home-media-card { width: 100% !important; min-width: 0; }
        @media (max-width: 850px) {
          .search-page {
            padding: max(16px, env(safe-area-inset-top)) 14px calc(108px + env(safe-area-inset-bottom));
          }
          .search-submit-btn {
            display: none;
          }
          .search-filter-toggle span {
            display: none;
          }
          .search-filter-toggle {
            padding: 0 13px;
          }
          .search-genre-strip {
            gap: 6px;
            margin-bottom: 18px;
          }
          .search-genre-pill {
            padding: 6px 12px;
            font-size: 12px;
          }
          .search-filter-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
            gap: 10px !important;
          }
          .search-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 14px 9px !important;
          }
        }
      `}</style>

      <div className="search-wrap">
        {/* Clean Single-Row Search & Filter Bar */}
        <div className="search-top-row">
          <form onSubmit={handleSubmit} role="search" className="search-bar-form">
            <Search size={17} color="#8E8882" style={{ flexShrink: 0 }} />
            <input
              type="search"
              name="q"
              value={inputVal}
              onChange={(e) => setInputVal(e.target.value)}
              placeholder="Search titles, directors, series..."
              aria-label="Search movies and TV shows"
            />
            {inputVal && (
              <button
                type="button"
                data-compact="true"
                aria-label="Clear search"
                onClick={() => { setInputVal(''); router.push('/search'); }}
                style={{ background: 'transparent', border: 0, color: '#8E8882', cursor: 'pointer', display: 'grid', placeItems: 'center', width: '28px', height: '28px', flexShrink: 0 }}
              >
                <X size={16} />
              </button>
            )}
            <button type="submit" data-compact="true" className="search-submit-btn">
              Search
            </button>
          </form>

          <button
            type="button"
            data-compact="true"
            onClick={() => setShowFilters(!showFilters)}
            className={`search-filter-toggle ${showFilters ? 'is-open' : ''}`}
            aria-label="Toggle filters"
          >
            <SlidersHorizontal size={16} />
            <span>Filters</span>
          </button>
        </div>

        {/* Clean Single-Line Genre Strip */}
        <div className="search-genre-strip" role="tablist" aria-label="Filter by genre">
          <button
            type="button"
            data-compact="true"
            onClick={() => handleGenrePick(null)}
            className={`search-genre-pill ${selectedGenre === null && activeMode !== 'search' ? 'is-active' : ''}`}
          >
            Trending
          </button>
          {GENRES.map((g) => (
            <button
              key={g.id}
              type="button"
              data-compact="true"
              onClick={() => handleGenrePick(g.id)}
              className={`search-genre-pill ${selectedGenre === g.id && activeMode === 'discover' ? 'is-active' : ''}`}
            >
              {g.name}
            </button>
          ))}
        </div>

        {/* Optional Refine Drawer */}
        {showFilters && (
          <div className="search-drawer">
            <div className="search-filter-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: '14px' }}>
              <div>
                <label style={labelStyle}>Genre</label>
                <select value={selectedGenre || ''} onChange={e => setSelectedGenre(e.target.value ? Number(e.target.value) : null)} style={inputStyle}>
                  <option value="" style={{ background: '#121212' }}>All Genres</option>
                  {GENRES.map(g => <option key={g.id} value={g.id} style={{ background: '#121212' }}>{g.name}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>Language</label>
                <select value={selectedLanguage} onChange={e => setSelectedLanguage(e.target.value)} style={inputStyle}>
                  <option value="" style={{ background: '#121212' }}>Any Language</option>
                  {LANGUAGES.map(l => <option key={l.code} value={l.code} style={{ background: '#121212' }}>{l.name}</option>)}
                </select>
              </div>
              <div>
                <label style={labelStyle}>From Year</label>
                <input type="number" placeholder="2000" value={yearFrom} onChange={e => setYearFrom(e.target.value)} style={inputStyle} min="1900" max="2030" />
              </div>
              <div>
                <label style={labelStyle}>To Year</label>
                <input type="number" placeholder="2026" value={yearTo} onChange={e => setYearTo(e.target.value)} style={inputStyle} min="1900" max="2030" />
              </div>
              <div>
                <label style={labelStyle}>Min Rating</label>
                <input type="number" placeholder="7.0" value={minRating} onChange={e => setMinRating(e.target.value)} style={inputStyle} min="1" max="10" step="0.5" />
              </div>
            </div>
            <div style={{ display: 'flex', gap: '10px', marginTop: '16px', flexWrap: 'wrap' }}>
              <button
                type="button"
                data-compact="true"
                onClick={() => { setActiveMode('discover'); discover(); }}
                style={{ background: '#ECE8DD', border: 'none', color: '#080808', padding: '9px 22px', borderRadius: '8px', fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}
              >
                Apply Filters
              </button>
              <button
                type="button"
                data-compact="true"
                onClick={() => { setSelectedGenre(null); setSelectedLanguage(''); setYearFrom(''); setYearTo(''); setMinRating(''); setActiveMode('browse'); }}
                style={{ background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(236,232,221,0.12)', color: '#D8CFBE', padding: '9px 16px', borderRadius: '8px', fontWeight: 500, fontSize: '13px', cursor: 'pointer' }}
              >
                Reset
              </button>
            </div>
          </div>
        )}

        {/* Immediate Results */}
        {loading ? (
          <div className="search-grid">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} style={{ aspectRatio: '2/3', background: '#121215', borderRadius: '8px', animation: 'pulse 1.5s infinite' }} />
            ))}
            <style>{`@keyframes pulse{0%,100%{opacity:0.5}50%{opacity:0.95}}`}</style>
          </div>
        ) : activeItems.length > 0 ? (
          <>
            <h2 style={{
              fontFamily: 'var(--font-display), Georgia, serif',
              fontSize: '18px',
              fontWeight: 600,
              color: '#ECE8DD',
              margin: '0 0 14px',
              letterSpacing: '-0.015em',
            }}>
              {activeMode === 'search'
                ? `Results for “${inputVal.trim() || queryParam}”`
                : activeMode === 'discover'
                  ? (GENRES.find((g) => g.id === selectedGenre)?.name || 'Filtered Titles')
                  : 'Popular Titles'}
            </h2>
            <div className="search-grid">
              {activeItems.map((movie, idx) => (
                <MovieCard key={`${movie.media_type}-${movie.id}-${idx}`} movie={movie} index={idx % 12} variant="portrait" gridMode={true} />
              ))}
            </div>
          </>
        ) : (queryParam || activeMode === 'discover') ? (
          <div style={{ textAlign: 'center', padding: '56px 16px' }}>
            <h3 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontSize: '20px', color: '#ECE8DD', fontWeight: 600, margin: '0 0 6px' }}>
              No matching titles
            </h3>
            <p style={{ color: '#8E8882', fontSize: '13.5px', margin: 0 }}>
              Try another keyword or clear your filters.
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default function SearchPage() {
  return (
    <Suspense fallback={<div style={{ background: '#080808', minHeight: '100vh' }} />}>
      <SearchResults />
    </Suspense>
  );
}
