'use client';

import { motion, AnimatePresence } from 'framer-motion';
import Image from 'next/image';
import Link from 'next/link';
import { useState, useEffect, memo } from 'react';
import { checkWatchlist, addToWatchlist, removeFromWatchlist } from '@/app/actions/user';
import { AuthModal } from '@/components/ui/AuthModal';

export interface Movie {
  id: string;
  tmdb_id: number;
  title: string;
  name?: string;
  poster_path: string | null;
  backdrop_path: string | null;
  overview: string;
  release_date?: string;
  first_air_date?: string;
  vote_average: number;
  media_type?: 'movie' | 'tv';
  genres?: string[];
}

interface MovieCardProps {
  movie: Movie;
  index?: number;
  variant?: 'portrait' | 'landscape';
  top10Number?: number;
  gridMode?: boolean;
}

export const MovieCard = memo(function MovieCard({ movie, index = 0, variant = 'portrait', top10Number, gridMode }: MovieCardProps) {
  const isLandscape = variant === 'landscape';
  
  const [isHovered, setIsHovered] = useState(false);
  const [watchlistStatus, setWatchlistStatus] = useState<'loading' | 'in' | 'out' | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [isTouch, setIsTouch] = useState(false);

  const cardId = String(movie.tmdb_id || movie.id);
  const cardMediaType = (movie.media_type || 'movie') as 'movie' | 'tv';

  useEffect(() => {
    setIsTouch(window.matchMedia('(hover: none)').matches);
  }, []);

  useEffect(() => {
    const onWatchlistChanged = (ev: Event) => {
      const detail = (ev as CustomEvent<{ id: string; mediaType: string; inWatchlist: boolean }>).detail;
      if (detail && detail.id === cardId && detail.mediaType === cardMediaType) {
        setWatchlistStatus(detail.inWatchlist ? 'in' : 'out');
      }
    };
    window.addEventListener('vouxa:watchlist-changed', onWatchlistChanged);
    return () => window.removeEventListener('vouxa:watchlist-changed', onWatchlistChanged);
  }, [cardId, cardMediaType]);

  useEffect(() => {
    if (isHovered && watchlistStatus === null) {
      setWatchlistStatus('loading');
      checkWatchlist(cardId, cardMediaType)
        .then(res => {
          setWatchlistStatus(res.inWatchlist ? 'in' : 'out');
        })
        .catch(() => {
          setWatchlistStatus('out');
        });
    }
  }, [isHovered, watchlistStatus, cardId, cardMediaType]);

  const handleWatchlistClick = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    if (watchlistStatus === 'loading') return;

    const prevStatus = watchlistStatus === 'in' ? 'in' : 'out';
    setSaveError(null);
    setWatchlistStatus('loading');

    try {
      if (prevStatus === 'in') {
        const res = await removeFromWatchlist(cardId, cardMediaType);
        if (res.success) {
          setWatchlistStatus('out');
          window.dispatchEvent(new CustomEvent('vouxa:watchlist-changed', {
            detail: { id: cardId, mediaType: cardMediaType, inWatchlist: false },
          }));
          return;
        }
        if (res.error?.toLowerCase().includes('logged in')) {
          setWatchlistStatus(prevStatus);
          setAuthOpen(true);
          return;
        }
        if (res.error) setSaveError(res.error);
      } else {
        const res = await addToWatchlist(cardId, cardMediaType);
        if (res.success) {
          setWatchlistStatus('in');
          window.dispatchEvent(new CustomEvent('vouxa:watchlist-changed', {
            detail: { id: cardId, mediaType: cardMediaType, inWatchlist: true },
          }));
          return;
        }
        if (res.error?.toLowerCase().includes('logged in')) {
          setWatchlistStatus(prevStatus);
          setAuthOpen(true);
          return;
        }
        if (res.error) setSaveError(res.error);
      }

      const res = await checkWatchlist(cardId, cardMediaType);
      setWatchlistStatus(res.inWatchlist ? 'in' : 'out');
    } catch {
      setWatchlistStatus(prevStatus);
      setSaveError('Failed to update watchlist.');
    }
  };

  const imageUrl = isLandscape
    ? (movie.backdrop_path ? `https://image.tmdb.org/t/p/w500${movie.backdrop_path}` : '/placeholder-poster.svg')
    : (movie.poster_path ? `https://image.tmdb.org/t/p/w342${movie.poster_path}` : '/placeholder-poster.svg');

  const title = movie.title || movie.name || 'Untitled';
  const rawDate = movie.release_date || movie.first_air_date;
  const year = rawDate ? new Date(rawDate).getFullYear() : '';
  const type = movie.media_type === 'tv' ? 'Series' : 'Film';

  const cardWidth = gridMode
    ? '100%'
    : top10Number
      ? 'clamp(144px, calc(11.5vw - 8px), 192px)'
      : isLandscape
        ? '300px'
        : '175px';
  const cardHeight = gridMode || top10Number ? 'auto' : isLandscape ? '169px' : '262px';
  const hasRating = Number(movie.vote_average) > 0;
  const formattedRuntime = (movie as any).runtime_watched !== undefined
    ? (() => {
        const secs = Math.floor((movie as any).runtime_watched);
        const h = Math.floor(secs / 3600);
        const m = Math.max(1, Math.floor((secs % 3600) / 60));
        return h > 0 ? `${h}h ${m}m in` : `${m}m in`;
      })()
    : null;

  return (
    <motion.div
      className={`home-media-card ${isLandscape ? 'landscape-card' : ''} ${top10Number !== undefined ? 'top10-card' : ''}`}
      data-grid={gridMode ? 'true' : undefined}
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.24, delay: Math.min(index * 0.015, 0.15), ease: [0.22, 1, 0.36, 1] }}
      style={{
        flexShrink: 0,
        cursor: 'pointer',
        width: cardWidth,
        position: 'relative',
        paddingLeft: top10Number !== undefined ? '14px' : undefined,
      }}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <Link href={movie.media_type === 'tv' ? `/tv/${movie.id}` : `/movie/${movie.id}`} style={{ textDecoration: 'none', display: 'block' }}>
        {/* Archival Sharp Print Frame */}
        <div className="media-image"
          style={{
            position: 'relative',
            width: '100%',
            height: (gridMode || top10Number) ? 0 : cardHeight,
            paddingTop: (gridMode || top10Number) ? '150%' : 0,
            borderRadius: '8px',
            overflow: 'hidden',
            backgroundColor: '#121214',
            transition: 'transform 0.32s cubic-bezier(.22,1,.36,1), box-shadow 0.32s cubic-bezier(.22,1,.36,1)',
            transform: (isHovered && !isTouch) ? 'translateY(-5px)' : 'translateY(0)',
            boxShadow: (isHovered && !isTouch)
              ? '0 22px 48px rgba(0,0,0,0.65), inset 0 0 0 1px rgba(236,232,221,0.28)'
              : '0 10px 28px rgba(0,0,0,0.38)',
          }}
        >
          <Image src={imageUrl} alt={title} fill sizes={isLandscape ? '300px' : '192px'} style={{ objectFit: 'cover' }} />

          {/* Deep matte vignette */}
          <div style={{
            position: 'absolute', inset: 0,
            background: top10Number !== undefined
              ? 'linear-gradient(to top, rgba(8,8,8,0.88) 0%, rgba(8,8,8,0.22) 38%, transparent 72%)'
              : isLandscape
                ? 'linear-gradient(to top, rgba(8,8,8,0.72) 0%, transparent 58%)'
                : 'linear-gradient(to top, rgba(8,8,8,0.5) 0%, transparent 45%)',
          }} />

          {/* Sculpted Playfair Display Index Numeral for TOP 10 */}
          {top10Number !== undefined && (
            <div
              className="top10-numeral"
              aria-hidden="true"
              style={{
                position: 'absolute',
                left: '10px',
                bottom: '8px',
                zIndex: 12,
                fontFamily: 'var(--font-display), Georgia, serif',
                fontWeight: 700,
                fontStyle: 'italic',
                fontSize: 'clamp(40px, 4.4vw, 56px)',
                lineHeight: 0.85,
                letterSpacing: '-0.05em',
                color: top10Number === 1 ? '#C8A96A' : '#ECE8DD',
                textShadow: '0 8px 26px rgba(0,0,0,0.95)',
                pointerEvents: 'none',
                userSelect: 'none',
              }}
            >
              {String(top10Number).padStart(2, '0')}
            </div>
          )}

          {/* Subtle frosted studio action cue on desktop hover */}
          {top10Number === undefined && isHovered && !isTouch && (
            <div style={{
              position: 'absolute',
              left: '8px',
              right: '46px',
              bottom: '8px',
              zIndex: 12,
              padding: '5px 10px',
              borderRadius: '6px',
              background: 'rgba(12,12,15,0.78)',
              backdropFilter: 'blur(8px)',
              border: '1px solid rgba(236,232,221,0.14)',
              color: '#ECE8DD',
              fontSize: '11px',
              fontWeight: 600,
              letterSpacing: '0.02em',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}>
              View Screening →
            </div>
          )}
        </div>

        <style>{`
          @media (max-width: 850px) {
            .top10-numeral {
              font-size: 32px !important;
              left: 7px !important;
              bottom: 6px !important;
            }
            .mc-title {
              font-size: 11.5px !important;
              margin-bottom: 2px !important;
            }
            .mc-meta {
              gap: 4px !important;
            }
            .mc-meta span {
              font-size: 9.5px !important;
            }
            .mc-meta-dot {
              font-size: 8px !important;
            }
          }
        `}</style>
        {/* Clean text below cards */}
        <div style={{ marginTop: '8px', paddingLeft: '2px' }}>
          <h3 className="mc-title" style={{
            fontFamily: 'Inter, system-ui, sans-serif',
            fontWeight: 600,
            fontSize: '13px',
            color: '#ECE8DD',
            margin: '0 0 4px 0',
            overflow: 'hidden',
            whiteSpace: 'nowrap',
            textOverflow: 'ellipsis',
            letterSpacing: '-0.01em',
          }}>
            {title}
          </h3>
          <div className="mc-meta" style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
            {hasRating && (
              <>
                <span style={{ color: '#C8A96A', fontWeight: 600, fontSize: '11px' }}>
                  ★ {Number(movie.vote_average).toFixed(1)}
                </span>
                {(year || formattedRuntime) && <span className="mc-meta-dot" style={{ color: '#5A5651', fontSize: '11px' }}>·</span>}
              </>
            )}
            {year && <span style={{ color: '#8E8882', fontSize: '11px' }}>{year}</span>}
            {!hasRating && !year && <span style={{ color: '#8E8882', fontSize: '11px' }}>{type}</span>}
            {formattedRuntime && (
              <>
                {(hasRating || year) && <span className="mc-meta-dot" style={{ color: '#5A5651', fontSize: '11px' }}>·</span>}
                <span style={{ color: '#DF8B93', fontWeight: 600, fontSize: '11px' }}>{formattedRuntime}</span>
              </>
            )}
          </div>
        </div>
      </Link>
      
      {/* Watchlist Action Pill Overlay - OUTSIDE of Link for valid HTML */}
      <AnimatePresence>
        {(isHovered && !isTouch) && (
          <motion.button
            data-compact="true"
            initial={{ opacity: 0, scale: 0.85 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.85 }}
            transition={{ duration: 0.18 }}
            onClick={handleWatchlistClick}
            aria-label={watchlistStatus === 'in' ? 'Remove from Watchlist' : 'Add to Watchlist'}
            style={{
              position: 'absolute',
              bottom: top10Number !== undefined ? '10px' : '56px',
              right: '8px',
              zIndex: 20,
              width: '30px', height: '30px', borderRadius: '6px',
              background: saveError
                ? 'rgba(180,25,35,0.9)'
                : watchlistStatus === 'in'
                  ? '#8F1622'
                  : 'rgba(12,12,15,0.82)',
              border: saveError
                ? '1px solid rgba(255,120,120,0.6)'
                : watchlistStatus === 'in'
                  ? '1px solid rgba(215,71,85,0.45)'
                  : '1px solid rgba(236,232,221,0.2)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: watchlistStatus === 'loading' ? 'wait' : 'pointer',
              color: '#ECE8DD', backdropFilter: 'blur(10px)',
              WebkitBackdropFilter: 'blur(10px)',
              transition: 'all 0.2s',
              boxShadow: '0 4px 16px rgba(0,0,0,0.45)'
            }}
            onMouseEnter={e => {
              if (watchlistStatus !== 'in' && watchlistStatus !== 'loading') {
                e.currentTarget.style.background = 'rgba(255,255,255,0.18)';
                e.currentTarget.style.borderColor = 'rgba(236,232,221,0.4)';
              }
            }}
            onMouseLeave={e => {
              if (watchlistStatus !== 'in' && watchlistStatus !== 'loading') {
                e.currentTarget.style.background = 'rgba(12,12,15,0.82)';
                e.currentTarget.style.borderColor = 'rgba(236,232,221,0.2)';
              }
            }}
            title={saveError ? saveError : (watchlistStatus === 'in' ? 'Remove from Watchlist' : 'Add to Watchlist')}
          >
            {watchlistStatus === 'loading' ? (
              <div style={{ width: '12px', height: '12px', border: '2px solid rgba(255,255,255,0.2)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin 1s linear infinite' }} />
            ) : watchlistStatus === 'in' ? (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
              </svg>
            ) : (
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"></path>
              </svg>
            )}
          </motion.button>
        )}
      </AnimatePresence>

      {/* Auth Modal for when clicked while logged out */}
      {authOpen && <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />}
    </motion.div>
  );
});
