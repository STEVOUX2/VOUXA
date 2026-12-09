'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import Link from 'next/link';
import { Search, X, ArrowUpRight, SlidersHorizontal } from 'lucide-react';
import { VouxaLoader } from './VouxaLoader';
import { fastClientSearch, fastClientDiscover, getCachedTrendingCatalog, searchCachedCatalog } from '@/lib/tmdb/clientSearch';

interface SearchModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const QUICK_GENRES = [
  { id: 28, name: 'Action' },
  { id: 53, name: 'Thriller' },
  { id: 27, name: 'Horror' },
  { id: 878, name: 'Sci-Fi' },
  { id: 35, name: 'Comedy' },
  { id: 18, name: 'Drama' },
  { id: 10749, name: 'Romance' },
];

export function SearchModal({ isOpen, onClose }: SearchModalProps) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<any[]>([]);
  const [trendingPicks, setTrendingPicks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchError, setSearchError] = useState(false);
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 40);
      document.body.style.overflow = 'hidden';

      const cached = getCachedTrendingCatalog(8);
      if (cached.length > 0) {
        setTrendingPicks(cached);
      } else {
        fastClientDiscover({})
          .then((items) => setTrendingPicks(items.filter((m: any) => m.poster_path).slice(0, 8)))
          .catch(() => {});
      }
    } else {
      setQuery('');
      setResults([]);
      setLoading(false);
      setSearchError(false);
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  useEffect(() => {
    const trimmed = query.trim();
    if (!trimmed) {
      setResults([]);
      setLoading(false);
      setSearchError(false);
      return;
    }

    const instantMatches = searchCachedCatalog(trimmed).filter((m: any) => m.poster_path).slice(0, 10);
    if (instantMatches.length > 0) {
      setResults(instantMatches);
    }

    const controller = new AbortController();
    setLoading(instantMatches.length === 0);
    setSearchError(false);

    const timer = setTimeout(async () => {
      try {
        const combined = await fastClientSearch(trimmed, 1, controller.signal);
        const withPosters = combined.filter((m: any) => m.poster_path);
        setResults((withPosters.length > 0 ? withPosters : combined).slice(0, 10));
      } catch (err: any) {
        if (err?.name === 'AbortError' || controller.signal.aborted) return;
        console.error('Search error', err);
        if (instantMatches.length === 0) setSearchError(true);
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 140);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = query.trim();
    if (!trimmed) return;
    onClose();
    router.push(`/search?q=${encodeURIComponent(trimmed)}`);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      onClose();
    }
  };

  const displayList = query.trim() ? results : trendingPicks;

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          onClick={onClose}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2000,
            background: 'rgba(6, 6, 8, 0.92)',
            backdropFilter: 'blur(18px)',
            WebkitBackdropFilter: 'blur(18px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: 'max(14px, env(safe-area-inset-top)) 14px 24px',
            overflowY: 'auto',
          }}
        >
          <style>{`
            .sm-shell {
              width: 100%;
              max-width: 720px;
              margin-top: min(6vh, 44px);
              display: flex;
              flex-direction: column;
              gap: 14px;
            }
            .sm-bar-row {
              display: flex;
              align-items: center;
              gap: 10px;
            }
            .sm-input-box {
              flex: 1;
              min-width: 0;
              display: flex;
              align-items: center;
              gap: 10px;
              height: 48px;
              padding: 0 12px 0 14px;
              border-radius: 12px;
              background: #141417;
              border: 1px solid rgba(236, 232, 221, 0.16);
              transition: border-color 0.2s;
            }
            .sm-input-box:focus-within {
              border-color: rgba(200, 169, 106, 0.55);
            }
            .sm-input {
              flex: 1;
              min-width: 0;
              background: transparent;
              border: 0;
              color: #ECE8DD;
              font-size: 16px;
              outline: none;
              font-family: Inter, system-ui, sans-serif;
            }
            .sm-input::placeholder {
              color: #77726C;
            }
            .sm-input::-webkit-search-cancel-button,
            .sm-input::-webkit-search-decoration {
              -webkit-appearance: none;
              appearance: none;
              display: none;
            }
            .sm-close-btn {
              height: 48px;
              padding: 0 14px;
              border-radius: 12px;
              border: 1px solid rgba(236, 232, 221, 0.1);
              background: rgba(255, 255, 255, 0.04);
              color: #ECE8DD;
              font-size: 13px;
              font-weight: 600;
              cursor: pointer;
              flex-shrink: 0;
            }
            .sm-genres {
              display: flex;
              align-items: center;
              gap: 8px;
              overflow-x: auto;
              scrollbar-width: none;
              padding-bottom: 2px;
            }
            .sm-genres::-webkit-scrollbar {
              display: none;
            }
            .sm-genre-chip {
              flex-shrink: 0;
              padding: 6px 12px;
              border-radius: 999px;
              background: rgba(255, 255, 255, 0.04);
              border: 1px solid rgba(236, 232, 221, 0.08);
              color: #D8CFBE;
              font-size: 12px;
              font-weight: 500;
              text-decoration: none;
              white-space: nowrap;
            }
            .sm-genre-chip:hover {
              background: rgba(255, 255, 255, 0.09);
              color: #ECE8DD;
            }
            .sm-list {
              display: grid;
              grid-template-columns: repeat(2, minmax(0, 1fr));
              gap: 10px;
              max-height: 62dvh;
              overflow-y: auto;
              overscroll-behavior: contain;
            }
            .sm-row {
              display: flex;
              align-items: center;
              gap: 12px;
              padding: 8px;
              border-radius: 10px;
              background: rgba(255, 255, 255, 0.025);
              border: 1px solid rgba(255, 255, 255, 0.05);
              text-decoration: none;
              transition: background 0.16s, border-color 0.16s;
              min-width: 0;
            }
            .sm-row:hover {
              background: rgba(255, 255, 255, 0.06);
              border-color: rgba(236, 232, 221, 0.14);
            }
            @media (max-width: 680px) {
              .sm-shell {
                margin-top: 4px;
              }
              .sm-list {
                grid-template-columns: 1fr;
                max-height: 64dvh;
                gap: 8px;
              }
            }
          `}</style>

          <div className="sm-shell" onClick={(e) => e.stopPropagation()}>
            <form onSubmit={handleSubmit} className="sm-bar-row">
              <div className="sm-input-box">
                <Search size={18} color="#9E9890" style={{ flexShrink: 0 }} />
                <input
                  ref={inputRef}
                  type="search"
                  className="sm-input"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder="Search movies, series, anime..."
                  aria-label="Search titles"
                />
                {query && (
                  <button
                    type="button"
                    data-compact="true"
                    aria-label="Clear query"
                    onClick={() => { setQuery(''); inputRef.current?.focus(); }}
                    style={{ background: 'transparent', border: 0, color: '#9E9890', cursor: 'pointer', display: 'grid', placeItems: 'center', width: '28px', height: '28px', flexShrink: 0 }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
              <button type="button" onClick={onClose} className="sm-close-btn">
                Cancel
              </button>
            </form>

            {/* Quick Genres / Filters link */}
            {!query.trim() && (
              <div className="sm-genres">
                <Link
                  href="/search?filters=1"
                  onClick={onClose}
                  className="sm-genre-chip"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', color: '#ECE8DD', borderColor: 'rgba(200,169,106,0.3)' }}
                >
                  <SlidersHorizontal size={12} />
                  Filters
                </Link>
                {QUICK_GENRES.map((g) => (
                  <Link
                    key={g.id}
                    href={`/search?genre=${g.id}`}
                    onClick={onClose}
                    className="sm-genre-chip"
                  >
                    {g.name}
                  </Link>
                ))}
              </div>
            )}

            {/* Results or Trending List */}
            {loading ? (
              <div style={{ padding: '32px 0' }}>
                <VouxaLoader fullScreen={false} size={28} label="" />
              </div>
            ) : searchError ? (
              <div style={{ color: '#ff8e97', fontSize: '14px', textAlign: 'center', padding: '28px' }}>
                Could not reach search right now. Try again.
              </div>
            ) : displayList.length > 0 ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 2px' }}>
                  <span style={{ fontSize: '11.5px', fontWeight: 600, color: '#8E8882' }}>
                    {query.trim() ? 'Top matches' : 'Popular on VOUXA'}
                  </span>
                  {query.trim() && (
                    <button
                      type="button"
                      data-compact="true"
                      onClick={() => handleSubmit()}
                      style={{ background: 'none', border: 0, color: '#C8A96A', fontSize: '12px', fontWeight: 600, cursor: 'pointer', padding: 0 }}
                    >
                      All results ›
                    </button>
                  )}
                </div>

                <div className="sm-list">
                  {displayList.map((item) => {
                    const yr = (item.release_date || item.first_air_date || '').substring(0, 4);
                    const href = item.media_type === 'tv' ? `/tv/${item.id}` : `/movie/${item.id}`;
                    return (
                      <Link key={`${item.media_type}-${item.id}`} href={href} onClick={onClose} className="sm-row">
                        {item.poster_path ? (
                          <img
                            src={`https://image.tmdb.org/t/p/w185${item.poster_path}`}
                            alt={item.title || item.name || 'Title'}
                            width={44}
                            height={66}
                            style={{ width: '44px', height: '66px', objectFit: 'cover', borderRadius: '6px', flexShrink: 0, display: 'block', background: '#17171A' }}
                          />
                        ) : (
                          <div style={{ width: '44px', height: '66px', background: '#17171A', borderRadius: '6px', flexShrink: 0 }} />
                        )}
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ color: '#ECE8DD', fontSize: '14px', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', marginBottom: '3px' }}>
                            {item.title || item.name}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '11.5px', color: '#8E8882' }}>
                            <span>{item.media_type === 'tv' ? 'Series' : 'Film'}</span>
                            {yr && <><span>·</span><span>{yr}</span></>}
                            {Number(item.vote_average) > 0 && <><span>·</span><span style={{ color: '#C8A96A' }}>★ {Number(item.vote_average).toFixed(1)}</span></>}
                          </div>
                        </div>
                        <ArrowUpRight size={15} color="#6E6A66" style={{ flexShrink: 0 }} />
                      </Link>
                    );
                  })}
                </div>
              </>
            ) : query.trim() ? (
              <div style={{ color: '#8E8882', fontSize: '14px', textAlign: 'center', padding: '36px 16px' }}>
                No results found for “{query}”.
              </div>
            ) : null}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
