'use client';

import { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Clock, Film, Play, Search, Trash2, Tv, X } from 'lucide-react';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import { clearFullHistory, removeHistoryItem } from '@/app/actions/history';
import {
  clearLocalContinueWatching,
  readLocalContinueWatching,
  removeLocalContinueWatching,
} from '@/lib/utils/continue-watching';

type InitialItem = {
  tmdb_id: string | number;
  media_type: string;
  runtime?: number;
  last_watched_at?: string;
};

type FilterType = 'All' | 'Movies' | 'TV Shows' | 'Anime';
type SortType = 'Recent' | 'Oldest' | 'A-Z';

function formatWatchDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  if (safe < 15) return 'Started';
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) return `${h}h ${m}m watched`;
  if (m > 0) return `${m}m watched`;
  return `${s}s watched`;
}

export default function HistoryClient({
  initialItems,
  viewerName,
}: {
  initialItems: InitialItem[];
  viewerName?: string;
}) {
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [confirmAction, setConfirmAction] = useState<
    | { type: 'single'; tmdbId: string | number; mediaType: string; title: string }
    | { type: 'all' }
    | null
  >(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const [filter, setFilter] = useState<FilterType>('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortType>('Recent');

  useEffect(() => {
    const fetchDetails = async () => {
      setLoading(true);
      try {
        const localItems = readLocalContinueWatching();
        const mergedMap = new Map<string, InitialItem & { season?: number; episode?: number }>();

        initialItems.forEach((item) => {
          mergedMap.set(`${item.tmdb_id}-${item.media_type}`, item);
        });

        localItems.forEach((item: any) => {
          const key = `${item.tmdbId}-${item.mediaType}`;
          const existing = mergedMap.get(key);
          if (!existing) {
            mergedMap.set(key, {
              tmdb_id: item.tmdbId,
              media_type: item.mediaType,
              runtime: item.runtime || 0,
              season: item.season,
              episode: item.episode,
              last_watched_at: item.watchedAt ? new Date(item.watchedAt).toISOString() : undefined,
            });
          } else if ((item.runtime || 0) > (existing.runtime || 0)) {
            mergedMap.set(key, {
              ...existing,
              runtime: item.runtime,
              season: item.season ?? existing.season,
              episode: item.episode ?? existing.episode,
            });
          }
        });

        const allItems = Array.from(mergedMap.values());
        if (allItems.length === 0) {
          setItems([]);
          setLoading(false);
          return;
        }

        const results = await Promise.all(
          allItems.map(async (item, index) => {
            try {
              const tmdbEndpointType = item.media_type === 'movie' ? 'movie' : 'tv';
              const res = await fetch(
                `https://api.tmdb.org/3/${tmdbEndpointType}/${item.tmdb_id}?api_key=${process.env.NEXT_PUBLIC_TMDB_API_KEY}&language=en-US`
              );
              if (!res.ok) return null;
              const data = await res.json();
              return {
                ...data,
                media_type: item.media_type,
                title: data.title || data.name || 'Untitled',
                original_index: index,
                runtime_watched: item.runtime || 0,
                season: item.season,
                episode: item.episode,
                total_duration_sec:
                  ((item.media_type === 'tv' ? data.episode_run_time?.[0] : data.runtime) ||
                    (item.media_type === 'tv' ? 45 : 105)) * 60,
              };
            } catch {
              return null;
            }
          })
        );

        setItems(results.filter((r) => r !== null));
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    };

    fetchDetails();
  }, [initialItems]);

  const stats = useMemo(() => {
    const total = items.length;
    const movies = items.filter((i) => i.media_type === 'movie').length;
    const tv = items.filter((i) => i.media_type === 'tv').length;
    return { total, movies, tv };
  }, [items]);

  const filteredAndSortedItems = useMemo(() => {
    let result = [...items];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      result = result.filter((i) => i.title?.toLowerCase().includes(q));
    }

    if (filter === 'Movies') {
      result = result.filter((i) => i.media_type === 'movie');
    } else if (filter === 'TV Shows') {
      result = result.filter((i) => i.media_type === 'tv' && i.original_language !== 'ja');
    } else if (filter === 'Anime') {
      result = result.filter((i) => i.media_type === 'tv' && i.original_language === 'ja');
    }

    if (sortBy === 'Recent') {
      result.sort((a, b) => a.original_index - b.original_index);
    } else if (sortBy === 'Oldest') {
      result.sort((a, b) => b.original_index - a.original_index);
    } else if (sortBy === 'A-Z') {
      result.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    }

    return result;
  }, [items, searchQuery, filter, sortBy]);

  const handleConfirmAction = async () => {
    if (!confirmAction || confirmBusy) return;
    setConfirmBusy(true);

    try {
      if (confirmAction.type === 'all') {
        clearLocalContinueWatching();
        await clearFullHistory().catch(() => null);
        setItems([]);
      } else {
        const { tmdbId, mediaType } = confirmAction;
        setDeletingId(`${tmdbId}-${mediaType}`);
        removeLocalContinueWatching(tmdbId, mediaType);
        await removeHistoryItem(tmdbId, mediaType).catch(() => null);
        setItems((prev) =>
          prev.filter((i) => !(String(i.id) === String(tmdbId) && i.media_type === mediaType))
        );
        setDeletingId(null);
      }
      setConfirmAction(null);
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div className="vh-page">
      <style>{`
        .vh-page {
          min-height: 100dvh;
          background: #08080A;
          color: #F2F2F0;
          font-family: Inter, system-ui, sans-serif;
        }
        .vh-wrap {
          max-width: 1280px;
          margin: 0 auto;
          padding: 112px 48px 96px;
          box-sizing: border-box;
        }
        .vh-top {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 24px;
          flex-wrap: wrap;
        }
        .vh-title-row {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .vh-stat-chips {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 10px;
          flex-wrap: wrap;
        }
        .vh-stat-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 11px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.07);
          font-size: 12px;
          color: #9D9DA5;
        }
        .vh-stat-chip strong {
          color: #F2F2F0;
          font-weight: 700;
        }
        .vh-clear-btn {
          height: 38px;
          padding: 0 14px;
          border-radius: 10px;
          background: rgba(177, 34, 46, 0.12);
          border: 1px solid rgba(255, 107, 107, 0.25);
          color: #ff8b8b;
          font-size: 13px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          cursor: pointer;
          transition: background 0.15s, border-color 0.15s;
        }
        .vh-clear-btn:hover {
          background: rgba(177, 34, 46, 0.22);
          border-color: rgba(255, 107, 107, 0.45);
        }
        .vh-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 12px;
          border-radius: 14px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.07);
          margin-bottom: 24px;
          flex-wrap: wrap;
        }
        .vh-filters {
          display: flex;
          align-items: center;
          gap: 6px;
          overflow-x: auto;
          scrollbar-width: none;
          -webkit-overflow-scrolling: touch;
        }
        .vh-filters::-webkit-scrollbar {
          display: none;
        }
        .vh-filter-pill {
          height: 34px;
          padding: 0 14px;
          border-radius: 9px;
          border: 1px solid transparent;
          background: transparent;
          color: #8E8E93;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          transition: background 0.15s, color 0.15s;
        }
        .vh-filter-pill.active {
          background: #7B1016;
          color: #FFFFFF;
        }
        .vh-search-sort {
          display: flex;
          align-items: center;
          gap: 8px;
          flex: 1;
          justify-content: flex-end;
          min-width: 240px;
        }
        .vh-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
          gap: 14px;
        }
        .vh-card {
          display: flex;
          align-items: stretch;
          gap: 14px;
          padding: 12px;
          border-radius: 16px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.07);
          position: relative;
          transition: border-color 0.2s, background 0.2s, transform 0.2s;
        }
        .vh-card:hover {
          background: rgba(255, 255, 255, 0.048);
          border-color: rgba(255, 255, 255, 0.14);
        }
        .vh-poster {
          position: relative;
          width: 78px;
          height: 114px;
          border-radius: 10px;
          overflow: hidden;
          background: #141418;
          flex-shrink: 0;
        }
        .vh-card-body {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          justify-content: space-between;
          padding: 2px 0;
        }
        .vh-remove-btn {
          width: 34px;
          height: 34px;
          border-radius: 9px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          color: #8E8E93;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          align-self: flex-start;
          transition: color 0.15s, background 0.15s, border-color 0.15s;
        }
        .vh-remove-btn:hover {
          color: #ff8b8b;
          background: rgba(177, 34, 46, 0.18);
          border-color: rgba(255, 107, 107, 0.35);
        }
        @media (max-width: 768px) {
          .vh-wrap {
            padding: max(82px, env(safe-area-inset-top)) 16px calc(114px + env(safe-area-inset-bottom));
          }
          .vh-top {
            align-items: flex-start;
            gap: 12px;
            margin-bottom: 16px;
          }
          .vh-toolbar {
            padding: 10px;
            gap: 10px;
            margin-bottom: 18px;
          }
          .vh-filters {
            width: 100%;
          }
          .vh-search-sort {
            width: 100%;
            min-width: 100%;
          }
          .vh-grid {
            grid-template-columns: 1fr;
            gap: 10px;
          }
          .vh-card {
            padding: 10px;
            gap: 12px;
            border-radius: 14px;
          }
          .vh-poster {
            width: 68px;
            height: 100px;
          }
          .vh-remove-btn {
            width: 36px;
            height: 36px;
          }
        }
      `}</style>

      <div className="vh-wrap">
        {/* Header */}
        <div className="vh-top" style={{ paddingBottom: '20px', borderBottom: '1px solid var(--hairline, rgba(236, 232, 221, 0.08))' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', fontSize: '11px', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--brass, #C8A96A)' }}>
              <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--brass, #C8A96A)', display: 'inline-block' }} />
              Screening Archive
            </div>
            <div className="vh-title-row">
              <h1
                style={{
                  margin: 0,
                  fontFamily: 'var(--font-display), Georgia, serif',
                  fontSize: 'clamp(1.65rem, 3.6vw, 2.35rem)',
                  fontWeight: 700,
                  letterSpacing: '-0.02em',
                  color: '#ECE8DD',
                }}
              >
                Watch History
              </h1>
              {viewerName && (
                <span
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 600,
                    padding: '4px 10px',
                    borderRadius: '999px',
                    background: 'rgba(255,255,255,0.06)',
                    border: '1px solid rgba(255,255,255,0.09)',
                    color: '#D1D1D6',
                  }}
                >
                  {viewerName}
                </span>
              )}
            </div>

            <div className="vh-stat-chips">
              <span className="vh-stat-chip">
                <Clock size={12} color="#B1222E" />
                <strong>{stats.total}</strong> Total
              </span>
              <span className="vh-stat-chip">
                <Film size={12} color="#8E8E93" />
                <strong>{stats.movies}</strong> Movies
              </span>
              <span className="vh-stat-chip">
                <Tv size={12} color="#8E8E93" />
                <strong>{stats.tv}</strong> Series
              </span>
            </div>
          </div>

          {items.length > 0 && (
            <button
              type="button"
              className="vh-clear-btn"
              onClick={() => setConfirmAction({ type: 'all' })}
              disabled={confirmBusy}
            >
              <Trash2 size={14} />
              <span>Clear All History</span>
            </button>
          )}
        </div>

        {/* Filter + Search + Sort Bar */}
        <div className="vh-toolbar">
          <div className="vh-filters">
            {(['All', 'Movies', 'TV Shows', 'Anime'] as FilterType[]).map((f) => (
              <button
                key={f}
                type="button"
                className={`vh-filter-pill ${filter === f ? 'active' : ''}`}
                onClick={() => setFilter(f)}
              >
                {f}
              </button>
            ))}
          </div>

          <div className="vh-search-sort">
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <Search
                size={14}
                color="#7E7E86"
                style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search history..."
                style={{
                  width: '100%',
                  height: '38px',
                  background: 'rgba(255,255,255,0.045)',
                  border: '1px solid rgba(255,255,255,0.09)',
                  borderRadius: '10px',
                  padding: '0 30px 0 32px',
                  color: '#F2F2F0',
                  fontSize: '16px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear search"
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#8E8E93',
                    cursor: 'pointer',
                    padding: '2px',
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortType)}
              aria-label="Sort history"
              style={{
                height: '38px',
                background: 'rgba(255,255,255,0.045)',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: '10px',
                padding: '0 10px',
                color: '#F2F2F0',
                fontSize: '13px',
                fontWeight: 500,
                outline: 'none',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <option value="Recent" style={{ background: '#111114' }}>Recent</option>
              <option value="Oldest" style={{ background: '#111114' }}>Oldest</option>
              <option value="A-Z" style={{ background: '#111114' }}>A–Z</option>
            </select>
          </div>
        </div>

        {/* Feed Content */}
        {loading ? (
          <VouxaLoader fullScreen={false} />
        ) : filteredAndSortedItems.length > 0 ? (
          <motion.div layout className="vh-grid">
            <AnimatePresence>
              {filteredAndSortedItems.map((item) => {
                const itemKey = `${item.id}-${item.media_type}`;
                const isDeleting = deletingId === itemKey;
                const href =
                  item.media_type === 'tv'
                    ? `/tv/${item.id}?play=true`
                    : `/movie/${item.id}?play=true`;
                const detailsHref = item.media_type === 'tv' ? `/tv/${item.id}` : `/movie/${item.id}`;
                const posterUrl = item.poster_path
                  ? `https://image.tmdb.org/t/p/w342${item.poster_path}`
                  : null;
                const year = (item.release_date || item.first_air_date || '').slice(0, 4);
                const pct = Math.min(
                  100,
                  Math.max(4, Math.round(((item.runtime_watched || 0) / (item.total_duration_sec || 5400)) * 100))
                );

                return (
                  <motion.div
                    key={`${item.id}-${item.media_type}`}
                    layout
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: isDeleting ? 0.45 : 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.96 }}
                    transition={{ duration: 0.18 }}
                    className="vh-card"
                  >
                    <Link href={href} className="vh-poster" aria-label={`Resume ${item.title}`}>
                      {posterUrl ? (
                        <img
                          src={posterUrl}
                          alt={item.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <div
                          style={{
                            width: '100%',
                            height: '100%',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            color: '#3F3F46',
                          }}
                        >
                          <Film size={22} />
                        </div>
                      )}
                      <div
                        style={{
                          position: 'absolute',
                          left: 0,
                          right: 0,
                          bottom: 0,
                          height: '3px',
                          background: 'rgba(0,0,0,0.65)',
                        }}
                      >
                        <div
                          style={{
                            width: `${pct}%`,
                            height: '100%',
                            background: '#B1222E',
                          }}
                        />
                      </div>
                    </Link>

                    <div className="vh-card-body">
                      <div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '11px',
                            fontWeight: 600,
                            color: '#8E8E93',
                            marginBottom: '4px',
                          }}
                        >
                          <span style={{ color: '#ff8b8b', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
                            {item.media_type === 'tv' ? 'Series' : 'Film'}
                          </span>
                          {year && <span>· {year}</span>}
                          {item.vote_average > 0 && (
                            <span>· ★ {Number(item.vote_average).toFixed(1)}</span>
                          )}
                        </div>
                        <Link
                          href={detailsHref}
                          style={{
                            textDecoration: 'none',
                            color: '#F2F2F0',
                            fontSize: '15px',
                            fontWeight: 700,
                            lineHeight: 1.3,
                            display: '-webkit-box',
                            WebkitLineClamp: 2,
                            WebkitBoxOrient: 'vertical',
                            overflow: 'hidden',
                          }}
                        >
                          {item.title}
                        </Link>
                      </div>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          marginTop: '10px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <span style={{ fontSize: '12px', color: '#8E8E93' }}>
                          {item.season && item.episode ? `S${item.season} E${item.episode} · ` : ''}
                          {formatWatchDuration(item.runtime_watched)}
                        </span>

                        <Link
                          href={href}
                          style={{
                            textDecoration: 'none',
                            padding: '5px 11px',
                            borderRadius: '8px',
                            background: 'rgba(123, 16, 22, 0.2)',
                            border: '1px solid rgba(177, 34, 46, 0.36)',
                            color: '#ffb4b4',
                            fontSize: '12px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                          }}
                        >
                          <Play size={11} fill="currentColor" />
                          <span>Resume</span>
                        </Link>
                      </div>
                    </div>

                    <button
                      type="button"
                      className="vh-remove-btn"
                      onClick={() =>
                        setConfirmAction({
                          type: 'single',
                          tmdbId: item.id,
                          mediaType: item.media_type,
                          title: item.title,
                        })
                      }
                      aria-label={`Remove ${item.title} from history`}
                      title="Remove from history"
                    >
                      <Trash2 size={14} />
                    </button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </motion.div>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '72px 20px',
              background: 'rgba(255,255,255,0.02)',
              borderRadius: '18px',
              border: '1px dashed rgba(255,255,255,0.1)',
              textAlign: 'center',
            }}
          >
            <Clock size={40} color="#63636A" style={{ marginBottom: '14px' }} />
            <h3 style={{ fontSize: '18px', fontWeight: 700, margin: '0 0 6px', color: '#F2F2F0' }}>
              No history found
            </h3>
            <p style={{ margin: '0 0 20px', color: '#8E8E93', fontSize: '14px', maxWidth: '360px' }}>
              {searchQuery || filter !== 'All'
                ? 'Try adjusting your search or media filter.'
                : 'Titles you watch under this profile will show up here.'}
            </p>
            {!searchQuery && filter === 'All' && (
              <Link
                href="/"
                style={{
                  textDecoration: 'none',
                  padding: '10px 20px',
                  borderRadius: '10px',
                  background: '#7B1016',
                  color: '#fff',
                  fontSize: '13.5px',
                  fontWeight: 600,
                }}
              >
                Browse Titles
              </Link>
            )}
          </div>
        )}
      </div>

      <ConfirmModal
        isOpen={!!confirmAction}
        title={confirmAction?.type === 'all' ? 'Clear Entire Watch History?' : 'Remove from Watch History?'}
        message={
          confirmAction?.type === 'all'
            ? `This will permanently delete all ${stats.total} watched titles from your Watch History and Continue Watching. This action cannot be undone.`
            : confirmAction
              ? `Remove "${confirmAction.title}" from your Watch History and Continue Watching? This action cannot be undone.`
              : ''
        }
        confirmLabel={confirmAction?.type === 'all' ? 'Clear All' : 'Remove'}
        loading={confirmBusy}
        onConfirm={handleConfirmAction}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
