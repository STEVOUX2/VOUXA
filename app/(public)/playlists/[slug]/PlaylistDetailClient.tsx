'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle,
  Film,
  Globe,
  Lock,
  Play,
  Plus,
  Search,
  Settings2,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  addToPlaylist,
  deletePlaylist,
  removeFromPlaylist,
  reorderPlaylistItems,
  searchMedia,
  updatePlaylist,
} from '@/app/actions/user';
import { ConfirmModal } from '@/components/ui/ConfirmModal';
import {
  PLAYLIST_COVER_THEMES,
  PlaylistCoverArtwork,
  getPlaylistCoverGradient,
  getPlaylistHref,
} from '@/lib/playlist-themes';

interface PlaylistDetailClientProps {
  playlist: any;
  initialItems: any[];
  isOwner: boolean;
  authorProfile: any;
  authorDisplayName: string;
  useUsernameSlug?: boolean;
}

type TypeFilter = 'all' | 'movie' | 'tv';
type SortMode = 'order' | 'rating' | 'year' | 'title';

function formatTotalRuntime(items: any[]): string {
  const totalMins = items.reduce((sum, it) => sum + (Number(it.runtime) || 0), 0);
  if (totalMins <= 0) return '';
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return hrs > 0 ? `${hrs}h ${mins}m` : `${mins}m`;
}

export default function PlaylistDetailClient({
  playlist: initialPlaylist,
  initialItems,
  isOwner,
  authorProfile,
  authorDisplayName,
  useUsernameSlug = true,
}: PlaylistDetailClientProps) {
  const router = useRouter();
  const [playlist, setPlaylist] = useState(initialPlaylist);
  const [items, setItems] = useState<any[]>(initialItems);

  // Filter & Sort inside playlist
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('order');

  // Customize & Settings Modal
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(playlist.name);
  const [description, setDescription] = useState(playlist.description || '');
  const [isPublic, setIsPublic] = useState<boolean>(Boolean(playlist.is_public));
  const [coverStyle, setCoverStyle] = useState(playlist.cover_style || 'auto');
  const [customCoverUrl, setCustomCoverUrl] = useState(
    playlist.cover_style?.startsWith('http') ? playlist.cover_style : ''
  );
  const [saveLoading, setSaveLoading] = useState(false);

  // Search to Add
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [addingId, setAddingId] = useState<number | null>(null);

  // Confirm dialogs
  const [confirmDeletePlaylist, setConfirmDeletePlaylist] = useState(false);
  const [deletingPlaylist, setDeletingPlaylist] = useState(false);
  const [confirmRemoveItem, setConfirmRemoveItem] = useState<{
    tmdbId: number;
    mediaType: string;
    title: string;
  } | null>(null);
  const [removingItemBusy, setRemovingItemBusy] = useState(false);

  const [copiedShare, setCopiedShare] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const postersList = useMemo(
    () => items.map((i) => i.poster_path).filter(Boolean),
    [items]
  );

  const runtimeLabel = useMemo(() => formatTotalRuntime(items), [items]);

  const displayedItems = useMemo(() => {
    let list = [...items];
    if (typeFilter !== 'all') {
      list = list.filter((it) => it.media_type === typeFilter);
    }
    if (sortMode === 'rating') {
      list.sort((a, b) => (b.vote_average || 0) - (a.vote_average || 0));
    } else if (sortMode === 'year') {
      list.sort((a, b) => {
        const ya = parseInt((a.release_date || '0').slice(0, 4), 10) || 0;
        const yb = parseInt((b.release_date || '0').slice(0, 4), 10) || 0;
        return yb - ya;
      });
    } else if (sortMode === 'title') {
      list.sort((a, b) => (a.title || '').localeCompare(b.title || ''));
    }
    return list;
  }, [items, typeFilter, sortMode]);

  const canReorder = isOwner && typeFilter === 'all' && sortMode === 'order' && items.length > 1;

  const isInPlaylist = (id: number, mediaType: string) =>
    items.some((it) => Number(it.tmdb_id ?? it.item_id) === Number(id) && it.media_type === mediaType);

  const handleSearch = async (query: string) => {
    setSearchQuery(query);
    if (!query.trim()) {
      setSearchResults([]);
      return;
    }
    setSearchLoading(true);
    try {
      const res = await searchMedia(query);
      if (res.results) {
        setSearchResults(
          (res.results || [])
            .filter((r: any) => r.media_type === 'movie' || r.media_type === 'tv')
            .slice(0, 6)
        );
      } else if (res.error) {
        showToast(res.error, 'error');
      }
    } catch (err) {
      console.error(err);
    }
    setSearchLoading(false);
  };

  const handleAddItem = async (item: any) => {
    const title = item.title || item.name;
    const posterPath = item.poster_path || '';
    if (isInPlaylist(item.id, item.media_type)) {
      showToast(`${title} is already in this playlist`, 'error');
      return;
    }
    setAddingId(item.id);
    const res = await addToPlaylist(playlist.id, item.id, item.media_type, title, posterPath);
    if (res.error) {
      showToast(res.error, 'error');
    } else {
      showToast(`Added "${title}"`, 'success');
      setItems((prev) => [
        ...prev,
        {
          id: res.item?.id || `${item.id}-${Date.now()}`,
          playlist_id: playlist.id,
          item_id: item.id,
          tmdb_id: item.id,
          media_type: item.media_type,
          title,
          poster_path: posterPath,
          vote_average: item.vote_average,
          release_date: item.release_date || item.first_air_date,
        },
      ]);
      setSearchQuery('');
      setSearchResults([]);
    }
    setAddingId(null);
  };

  const handleConfirmRemoveItem = async () => {
    if (!confirmRemoveItem || removingItemBusy) return;
    setRemovingItemBusy(true);
    const { tmdbId, mediaType, title } = confirmRemoveItem;
    const res = await removeFromPlaylist(playlist.id, tmdbId, mediaType);
    if (res.error) {
      showToast(res.error, 'error');
    } else {
      setItems((prev) =>
        prev.filter(
          (it) => !(Number(it.tmdb_id ?? it.item_id) === Number(tmdbId) && it.media_type === mediaType)
        )
      );
      showToast(`Removed "${title}"`, 'success');
      setConfirmRemoveItem(null);
    }
    setRemovingItemBusy(false);
  };

  const handleMoveItem = async (index: number, direction: -1 | 1) => {
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= items.length) return;
    const next = [...items];
    const [moved] = next.splice(index, 1);
    next.splice(nextIndex, 0, moved);
    setItems(next);

    const ordered = next.map((it) => ({
      item_id: Number(it.tmdb_id ?? it.item_id),
      media_type: it.media_type,
    }));
    const res = await reorderPlaylistItems(playlist.id, ordered);
    if (res.error) {
      showToast(res.error, 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || saveLoading) return;
    setSaveLoading(true);
    const finalCover = customCoverUrl.trim() || coverStyle;
    const res = await updatePlaylist(playlist.id, name.trim(), description, isPublic, finalCover);
    if (res.error) {
      showToast(res.error, 'error');
    } else {
      const updated = {
        ...playlist,
        name: name.trim(),
        description,
        is_public: isPublic,
        cover_style: finalCover,
      };
      setPlaylist(updated);
      setIsEditing(false);
      showToast('Playlist updated', 'success');
      const nextHref = getPlaylistHref(updated, authorProfile?.username, useUsernameSlug);
      router.replace(nextHref);
    }
    setSaveLoading(false);
  };

  const handleConfirmDeletePlaylist = async () => {
    if (deletingPlaylist) return;
    setDeletingPlaylist(true);
    const res = await deletePlaylist(playlist.id);
    if (res.error) {
      showToast(res.error, 'error');
      setDeletingPlaylist(false);
    } else {
      router.push('/playlists');
    }
  };

  const handleShare = () => {
    const href = getPlaylistHref(playlist, authorProfile?.username, useUsernameSlug);
    navigator.clipboard.writeText(`${window.location.origin}${href}`);
    setCopiedShare(true);
    showToast('Playlist link copied', 'success');
    setTimeout(() => setCopiedShare(false), 1800);
  };

  const heroPosterBackdrop =
    (playlist.cover_style?.startsWith('http') ? playlist.cover_style : null) ||
    (postersList[0] ? `https://image.tmdb.org/t/p/w780${postersList[0]}` : null);

  const firstItem = items[0];
  const playFirstHref = firstItem
    ? firstItem.media_type === 'tv'
      ? `/tv/${firstItem.tmdb_id ?? firstItem.item_id}?play=true`
      : `/movie/${firstItem.tmdb_id ?? firstItem.item_id}?play=true`
    : null;

  return (
    <div className="vpd-page">
      <style>{`
        .vpd-page {
          min-height: 100dvh;
          background: #08080A;
          color: #F2F2F0;
          font-family: Inter, system-ui, sans-serif;
        }
        .vpd-wrap {
          max-width: 1120px;
          margin: 0 auto;
          padding: 108px 40px 96px;
          box-sizing: border-box;
        }
        .vpd-nav {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 20px;
          flex-wrap: wrap;
        }
        .vpd-hero {
          position: relative;
          border-radius: 22px;
          border: 1px solid rgba(255,255,255,0.08);
          overflow: hidden;
          padding: 28px;
          margin-bottom: 28px;
          background: #101014;
        }
        .vpd-hero-inner {
          position: relative;
          z-index: 2;
          display: flex;
          gap: 26px;
          align-items: center;
        }
        .vpd-cover {
          width: 164px;
          height: 164px;
          border-radius: 18px;
          overflow: hidden;
          flex-shrink: 0;
          border: 1px solid rgba(255,255,255,0.12);
          box-shadow: 0 18px 48px rgba(0,0,0,0.6);
        }
        .vpd-hero-actions {
          display: flex;
          align-items: center;
          gap: 10px;
          margin-top: 16px;
          flex-wrap: wrap;
        }
        .vpd-btn {
          height: 40px;
          padding: 0 16px;
          border-radius: 11px;
          font-size: 13.5px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          cursor: pointer;
          text-decoration: none;
          border: 1px solid rgba(255,255,255,0.11);
          background: rgba(255,255,255,0.06);
          color: #F2F2F0;
        }
        .vpd-btn-primary {
          background: linear-gradient(135deg, #7B1016, #B1222E);
          border-color: transparent;
          color: #fff;
        }
        .vpd-search-box {
          background: rgba(255,255,255,0.025);
          border: 1px solid rgba(255,255,255,0.08);
          border-radius: 16px;
          padding: 18px 20px;
          margin-bottom: 24px;
          position: relative;
        }
        .vpd-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
          gap: 18px;
        }
        .vpd-item-card {
          border-radius: 14px;
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.07);
          overflow: hidden;
          display: flex;
          flex-direction: column;
          transition: border-color 0.2s, transform 0.2s;
        }
        .vpd-item-actions {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          padding: 0 10px 10px;
        }
        .vpd-mini-btn {
          height: 30px;
          min-width: 30px;
          padding: 0 7px;
          border-radius: 8px;
          background: rgba(255,255,255,0.05);
          border: 1px solid rgba(255,255,255,0.08);
          color: #A1A1A6;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          font-size: 11px;
        }
        .vpd-mini-btn:disabled { opacity: 0.3; cursor: not-allowed; }
        @media (hover: hover) {
          .vpd-item-card:hover {
            transform: translateY(-3px);
            border-color: rgba(255,255,255,0.16);
          }
        }
        @media (max-width: 768px) {
          .vpd-wrap {
            padding: max(82px, env(safe-area-inset-top)) 16px calc(114px + env(safe-area-inset-bottom));
          }
          .vpd-hero {
            padding: 18px;
            border-radius: 18px;
          }
          .vpd-hero-inner {
            flex-direction: column;
            align-items: flex-start;
            gap: 16px;
          }
          .vpd-cover {
            width: 112px;
            height: 112px;
            border-radius: 14px;
          }
          .vpd-hero-actions {
            width: 100%;
          }
          .vpd-hero-actions > a,
          .vpd-hero-actions > button {
            flex: 1 1 auto;
            justify-content: center;
          }
          .vpd-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 12px;
          }
          .vpd-modal-backdrop {
            padding: 0 !important;
            align-items: flex-end !important;
          }
          .vpd-modal-card {
            border-radius: 20px 20px 0 0 !important;
            max-width: 100% !important;
            padding: 22px 18px max(24px, env(safe-area-inset-bottom)) !important;
            max-height: 92dvh !important;
            overflow-y: auto !important;
          }
          .vpd-toast {
            bottom: calc(96px + env(safe-area-inset-bottom)) !important;
            left: 16px !important;
            right: 16px !important;
          }
        }
      `}</style>

      <div className="vpd-wrap">
        {/* Top Navigation */}
        <div className="vpd-nav">
          <Link
            href="/playlists"
            style={{
              textDecoration: 'none',
              color: '#A1A1A6',
              fontSize: '13.5px',
              fontWeight: 600,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
            }}
          >
            <ArrowLeft size={15} />
            <span>Back to Playlists</span>
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {authorProfile?.username && (
              <Link
                href={`/u/${authorProfile.username}`}
                style={{
                  textDecoration: 'none',
                  fontSize: '13px',
                  color: '#8E8E93',
                  fontWeight: 500,
                }}
              >
                @{authorProfile.username}
              </Link>
            )}
          </div>
        </div>

        {/* Hero Banner */}
        <div className="vpd-hero">
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: getPlaylistCoverGradient(playlist.cover_style),
              opacity: 0.45,
              pointerEvents: 'none',
            }}
          />
          {heroPosterBackdrop && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                backgroundImage: `url(${heroPosterBackdrop})`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
                filter: 'blur(46px) brightness(0.3)',
                transform: 'scale(1.12)',
                pointerEvents: 'none',
              }}
            />
          )}

          <div className="vpd-hero-inner">
            <div className="vpd-cover">
              <PlaylistCoverArtwork
                coverStyle={playlist.cover_style}
                posters={postersList}
                title={playlist.name}
                size="hero"
              />
            </div>

            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.07em',
                    padding: '4px 10px',
                    borderRadius: '999px',
                    background: 'rgba(0,0,0,0.45)',
                    border: '1px solid rgba(255,255,255,0.12)',
                    color: playlist.is_public ? '#D1D1D6' : '#ff8b8b',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                  }}
                >
                  {playlist.is_public ? <Globe size={11} /> : <Lock size={11} />}
                  <span>{playlist.is_public ? 'Public Collection' : 'Private Collection'}</span>
                </span>
              </div>

              <h1
                style={{
                  margin: '0 0 8px',
                  fontSize: 'clamp(1.5rem, 3.6vw, 2.25rem)',
                  fontWeight: 800,
                  letterSpacing: '-0.025em',
                  color: '#F2F2F0',
                  lineHeight: 1.15,
                }}
              >
                {playlist.name}
              </h1>

              {playlist.description && (
                <p style={{ margin: '0 0 10px', fontSize: '14.5px', color: '#C7C7CC', lineHeight: 1.5, maxWidth: '640px' }}>
                  {playlist.description}
                </p>
              )}

              <div style={{ fontSize: '13px', color: '#9D9DA5', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <span>
                  Curated by <strong style={{ color: '#F2F2F0' }}>{authorDisplayName}</strong>
                </span>
                <span>·</span>
                <span>{items.length} {items.length === 1 ? 'title' : 'titles'}</span>
                {runtimeLabel && (
                  <>
                    <span>·</span>
                    <span>{runtimeLabel} total</span>
                  </>
                )}
              </div>

              <div className="vpd-hero-actions">
                {playFirstHref && (
                  <Link href={playFirstHref} className="vpd-btn vpd-btn-primary">
                    <Play size={14} fill="currentColor" />
                    <span>Play First</span>
                  </Link>
                )}

                <button type="button" className="vpd-btn" onClick={handleShare}>
                  {copiedShare ? <Check size={14} color="#4ade80" /> : <Share2 size={14} />}
                  <span>{copiedShare ? 'Copied Link' : 'Share'}</span>
                </button>

                {isOwner && (
                  <button type="button" className="vpd-btn" onClick={() => setIsEditing(true)}>
                    <Settings2 size={14} />
                    <span>Customize</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Owner Quick Add Search */}
        {isOwner && (
          <div className="vpd-search-box">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px' }}>
              <Plus size={15} color="#B1222E" />
              <h2 style={{ margin: 0, fontSize: '14.5px', fontWeight: 700 }}>Add Movies & Shows</h2>
            </div>
            <div style={{ position: 'relative' }}>
              <Search
                size={15}
                color="#7E7E86"
                style={{ position: 'absolute', left: '13px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="Search any movie or TV series to add..."
                style={{
                  width: '100%',
                  height: '44px',
                  background: 'rgba(255,255,255,0.045)',
                  border: '1px solid rgba(255,255,255,0.1)',
                  borderRadius: '11px',
                  padding: '0 36px 0 38px',
                  color: '#F2F2F0',
                  fontSize: '16px',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchQuery('');
                    setSearchResults([]);
                  }}
                  aria-label="Clear search"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#8E8E93',
                    cursor: 'pointer',
                  }}
                >
                  <X size={15} />
                </button>
              )}

              {(searchResults.length > 0 || searchLoading) && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 8px)',
                    left: 0,
                    right: 0,
                    background: '#111114',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '14px',
                    overflow: 'hidden',
                    zIndex: 80,
                    boxShadow: '0 22px 54px rgba(0,0,0,0.8)',
                  }}
                >
                  {searchLoading && (
                    <div style={{ padding: '14px 16px', fontSize: '13px', color: '#8E8E93' }}>
                      Searching catalog...
                    </div>
                  )}
                  {searchResults.map((resItem: any) => {
                    const added = isInPlaylist(resItem.id, resItem.media_type);
                    const poster = resItem.poster_path
                      ? `https://image.tmdb.org/t/p/w92${resItem.poster_path}`
                      : null;
                    const yr = (resItem.release_date || resItem.first_air_date || '').slice(0, 4);

                    return (
                      <div
                        key={`${resItem.id}-${resItem.media_type}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '12px',
                          padding: '10px 14px',
                          borderBottom: '1px solid rgba(255,255,255,0.05)',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                          <div
                            style={{
                              width: '36px',
                              height: '54px',
                              borderRadius: '6px',
                              background: '#18181D',
                              overflow: 'hidden',
                              flexShrink: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {poster ? (
                              <img
                                src={poster}
                                alt={resItem.title || resItem.name || 'Poster'}
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              />
                            ) : (
                              <Film size={16} color="#52525B" />
                            )}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div
                              style={{
                                fontSize: '14px',
                                fontWeight: 600,
                                color: '#F2F2F0',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {resItem.title || resItem.name}
                            </div>
                            <div style={{ fontSize: '12px', color: '#8E8E93', marginTop: '2px' }}>
                              {resItem.media_type === 'tv' ? 'Series' : 'Film'}
                              {yr ? ` · ${yr}` : ''}
                              {resItem.vote_average ? ` · ★ ${resItem.vote_average.toFixed(1)}` : ''}
                            </div>
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={added || addingId === resItem.id}
                          onClick={() => handleAddItem(resItem)}
                          style={{
                            height: '34px',
                            padding: '0 12px',
                            borderRadius: '9px',
                            border: 'none',
                            background: added ? 'rgba(34,197,94,0.16)' : '#7B1016',
                            color: added ? '#4ade80' : '#fff',
                            fontSize: '12.5px',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            cursor: added ? 'default' : 'pointer',
                            flexShrink: 0,
                          }}
                        >
                          {added ? <Check size={13} /> : <Plus size={13} />}
                          <span>{added ? 'Added' : 'Add'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Collection Filter & Sort */}
        {items.length > 0 && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: '18px',
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', gap: '6px' }}>
              {(['all', 'movie', 'tv'] as TypeFilter[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setTypeFilter(f)}
                  style={{
                    height: '32px',
                    padding: '0 12px',
                    borderRadius: '8px',
                    border: '1px solid rgba(255,255,255,0.08)',
                    background: typeFilter === f ? '#7B1016' : 'rgba(255,255,255,0.04)',
                    color: typeFilter === f ? '#fff' : '#9D9DA5',
                    fontSize: '12.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  {f === 'all' ? 'All' : f === 'movie' ? 'Movies' : 'TV Shows'}
                </button>
              ))}
            </div>

            <select
              value={sortMode}
              onChange={(e) => setSortMode(e.target.value as SortMode)}
              aria-label="Sort playlist items"
              style={{
                height: '34px',
                background: 'rgba(255,255,255,0.045)',
                border: '1px solid rgba(255,255,255,0.09)',
                borderRadius: '9px',
                padding: '0 10px',
                color: '#F2F2F0',
                fontSize: '12.5px',
                fontWeight: 600,
                outline: 'none',
                cursor: 'pointer',
              }}
            >
              <option value="order" style={{ background: '#111114' }}>Curator Order</option>
              <option value="rating" style={{ background: '#111114' }}>Highest Rated</option>
              <option value="year" style={{ background: '#111114' }}>Newest Release</option>
              <option value="title" style={{ background: '#111114' }}>Title A–Z</option>
            </select>
          </div>
        )}

        {/* Titles Grid */}
        {items.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '72px 20px',
              background: 'rgba(255,255,255,0.02)',
              borderRadius: '18px',
              border: '1px dashed rgba(255,255,255,0.1)',
            }}
          >
            <Film size={40} color="#52525B" style={{ marginBottom: '12px' }} />
            <p style={{ color: '#8E8E93', fontSize: '14.5px', margin: 0 }}>
              This collection doesn&apos;t have any titles yet.
            </p>
          </div>
        ) : (
          <div className="vpd-grid">
            {displayedItems.map((item: any, idx: number) => {
              const itemId = Number(item.tmdb_id ?? item.item_id);
              const posterUrl = item.poster_path
                ? `https://image.tmdb.org/t/p/w342${item.poster_path}`
                : '';
              const href = item.media_type === 'tv' ? `/tv/${itemId}` : `/movie/${itemId}`;
              const playHref = `${href}?play=true`;
              const year = item.release_date ? String(item.release_date).slice(0, 4) : '';

              return (
                <div key={`${itemId}-${item.media_type}`} className="vpd-item-card">
                  <Link href={href} style={{ textDecoration: 'none', display: 'block' }}>
                    <div style={{ position: 'relative', width: '100%', aspectRatio: '2/3', background: '#141418' }}>
                      {posterUrl ? (
                        <img
                          src={posterUrl}
                          alt={item.title}
                          style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        />
                      ) : (
                        <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#52525B' }}>
                          <Film size={28} />
                        </div>
                      )}
                      <div
                        style={{
                          position: 'absolute',
                          top: '8px',
                          left: '8px',
                          padding: '3px 7px',
                          borderRadius: '6px',
                          background: 'rgba(10,10,14,0.8)',
                          border: '1px solid rgba(255,255,255,0.12)',
                          fontSize: '10px',
                          fontWeight: 700,
                          color: '#F2F2F0',
                        }}
                      >
                        #{String(idx + 1).padStart(2, '0')}
                      </div>
                      <div
                        style={{
                          position: 'absolute',
                          top: '8px',
                          right: '8px',
                          padding: '3px 7px',
                          borderRadius: '6px',
                          background: 'rgba(10,10,14,0.8)',
                          fontSize: '9.5px',
                          fontWeight: 700,
                          color: '#D1D1D6',
                          textTransform: 'uppercase',
                        }}
                      >
                        {item.media_type === 'tv' ? 'Series' : 'Film'}
                      </div>
                    </div>

                    <div style={{ padding: '10px 11px 8px' }}>
                      <p
                        style={{
                          color: '#F2F2F0',
                          fontSize: '13.5px',
                          fontWeight: 700,
                          margin: '0 0 3px',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {item.title}
                      </p>
                      <p style={{ color: '#8E8E93', fontSize: '11.5px', margin: 0 }}>
                        ★ {item.vote_average ? Number(item.vote_average).toFixed(1) : '0.0'}
                        {year ? ` · ${year}` : ''}
                      </p>
                    </div>
                  </Link>

                  <div className="vpd-item-actions">
                    <Link
                      href={playHref}
                      className="vpd-mini-btn"
                      style={{
                        flex: 1,
                        textDecoration: 'none',
                        color: '#ffb4b4',
                        background: 'rgba(123,16,22,0.16)',
                        borderColor: 'rgba(177,34,46,0.32)',
                        gap: '4px',
                        fontWeight: 600,
                      }}
                    >
                      <Play size={11} fill="currentColor" />
                      <span>Watch</span>
                    </Link>

                    {canReorder && (
                      <>
                        <button
                          type="button"
                          className="vpd-mini-btn"
                          disabled={idx === 0}
                          onClick={() => handleMoveItem(idx, -1)}
                          title="Move up"
                          aria-label="Move item up"
                        >
                          <ArrowUp size={12} />
                        </button>
                        <button
                          type="button"
                          className="vpd-mini-btn"
                          disabled={idx === items.length - 1}
                          onClick={() => handleMoveItem(idx, 1)}
                          title="Move down"
                          aria-label="Move item down"
                        >
                          <ArrowDown size={12} />
                        </button>
                      </>
                    )}

                    {isOwner && (
                      <button
                        type="button"
                        className="vpd-mini-btn"
                        onClick={() =>
                          setConfirmRemoveItem({
                            tmdbId: itemId,
                            mediaType: item.media_type,
                            title: item.title,
                          })
                        }
                        title="Remove from playlist"
                        aria-label={`Remove ${item.title}`}
                        style={{ color: '#ff8b8b' }}
                      >
                        <Trash2 size={12} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Playlist Customizer Modal */}
      <AnimatePresence>
        {isEditing && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !saveLoading && setIsEditing(false)}
            className="vpd-modal-backdrop"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1300,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(0,0,0,0.82)',
              backdropFilter: 'blur(12px)',
              WebkitBackdropFilter: 'blur(12px)',
              padding: '20px',
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="vpd-modal-card"
              style={{
                width: '100%',
                maxWidth: '470px',
                maxHeight: '90dvh',
                overflowY: 'auto',
                background: '#111114',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '20px',
                padding: '26px',
                boxShadow: '0 24px 72px rgba(0,0,0,0.72)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '20px' }}>
                <h2 style={{ fontSize: '19px', fontWeight: 700, color: '#F2F2F0', margin: 0 }}>
                  Customize Playlist
                </h2>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  aria-label="Close"
                  style={{
                    width: '34px',
                    height: '34px',
                    borderRadius: '9px',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.08)',
                    color: '#A1A1A6',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              {/* Live Cover Preview */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '14px',
                  padding: '12px',
                  borderRadius: '14px',
                  background: 'rgba(255,255,255,0.03)',
                  border: '1px solid rgba(255,255,255,0.07)',
                  marginBottom: '18px',
                }}
              >
                <div style={{ width: '64px', height: '64px', borderRadius: '12px', overflow: 'hidden', flexShrink: 0 }}>
                  <PlaylistCoverArtwork
                    coverStyle={customCoverUrl.trim() || coverStyle}
                    posters={postersList}
                    title={name || playlist.name}
                    size="thumb"
                  />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: '14px', fontWeight: 700, color: '#F2F2F0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {name || 'Untitled Playlist'}
                  </div>
                  <div style={{ fontSize: '12px', color: '#8E8E93', marginTop: '2px' }}>
                    Live cover preview · {isPublic ? 'Public' : 'Private'}
                  </div>
                </div>
              </div>

              <form onSubmit={handleSaveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#8E8E93', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '7px' }}>
                    Playlist Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={80}
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#F2F2F0',
                      padding: '11px 14px',
                      borderRadius: '10px',
                      fontSize: '16px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#8E8E93', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '7px' }}>
                    Description
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    maxLength={400}
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#F2F2F0',
                      padding: '11px 14px',
                      borderRadius: '10px',
                      fontSize: '16px',
                      outline: 'none',
                      resize: 'vertical',
                      height: '78px',
                      boxSizing: 'border-box',
                      fontFamily: 'Inter, sans-serif',
                    }}
                  />
                </div>

                {/* Visibility */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    background: 'rgba(255,255,255,0.03)',
                    borderRadius: '12px',
                    border: '1px solid rgba(255,255,255,0.07)',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '14px', fontWeight: 600, color: '#F2F2F0' }}>Public Playlist</div>
                    <div style={{ fontSize: '11.5px', color: '#8E8E93' }}>Anyone with the link can view this list</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isPublic}
                    onClick={() => setIsPublic((v) => !v)}
                    style={{
                      width: '46px',
                      height: '26px',
                      background: isPublic ? '#7B1016' : 'rgba(255,255,255,0.14)',
                      borderRadius: '999px',
                      border: 'none',
                      position: 'relative',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        top: '3px',
                        left: isPublic ? '23px' : '3px',
                        width: '20px',
                        height: '20px',
                        background: '#fff',
                        borderRadius: '50%',
                        transition: 'left 0.2s',
                      }}
                    />
                  </button>
                </div>

                {/* Cover Theme + Custom URL */}
                <div>
                  <label style={{ display: 'block', fontSize: '11.5px', fontWeight: 700, color: '#8E8E93', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '8px' }}>
                    Cover Theme
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', marginBottom: '12px' }}>
                    {PLAYLIST_COVER_THEMES.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => {
                          setCoverStyle(theme.id);
                          setCustomCoverUrl('');
                        }}
                        style={{
                          padding: '9px 10px',
                          borderRadius: '10px',
                          background: theme.gradient,
                          border:
                            coverStyle === theme.id && !customCoverUrl
                              ? '2px solid #F2F2F0'
                              : '1px solid rgba(255,255,255,0.1)',
                          color: '#F2F2F0',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        {theme.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="url"
                    value={customCoverUrl}
                    onChange={(e) => setCustomCoverUrl(e.target.value)}
                    placeholder="Or paste custom cover image URL (https://...)"
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#F2F2F0',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      fontSize: '16px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setConfirmDeletePlaylist(true)}
                  style={{
                    width: '100%',
                    height: '42px',
                    background: 'rgba(239,68,68,0.1)',
                    border: '1px solid rgba(239,68,68,0.25)',
                    borderRadius: '11px',
                    color: '#ff8b8b',
                    fontSize: '13.5px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '7px',
                  }}
                >
                  <Trash2 size={14} />
                  <span>Delete Playlist</span>
                </button>

                <div style={{ display: 'flex', gap: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    style={{
                      flex: 1,
                      minHeight: '44px',
                      background: 'rgba(255,255,255,0.06)',
                      border: '1px solid rgba(255,255,255,0.09)',
                      borderRadius: '11px',
                      color: '#F2F2F0',
                      fontSize: '14px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saveLoading || !name.trim()}
                    style={{
                      flex: 1,
                      minHeight: '44px',
                      background: '#7B1016',
                      border: 'none',
                      borderRadius: '11px',
                      color: '#fff',
                      fontSize: '14px',
                      fontWeight: 700,
                      cursor: saveLoading ? 'not-allowed' : 'pointer',
                      opacity: saveLoading ? 0.65 : 1,
                    }}
                  >
                    {saveLoading ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Confirmations */}
      <ConfirmModal
        isOpen={confirmDeletePlaylist}
        title="Delete Playlist?"
        message={`Permanently delete "${playlist.name}" and remove all ${items.length} saved titles inside it? This cannot be undone.`}
        confirmLabel="Delete Playlist"
        loading={deletingPlaylist}
        onConfirm={handleConfirmDeletePlaylist}
        onCancel={() => setConfirmDeletePlaylist(false)}
      />

      <ConfirmModal
        isOpen={!!confirmRemoveItem}
        title="Remove from Playlist?"
        message={
          confirmRemoveItem
            ? `Remove "${confirmRemoveItem.title}" from "${playlist.name}"?`
            : ''
        }
        confirmLabel="Remove"
        loading={removingItemBusy}
        onConfirm={handleConfirmRemoveItem}
        onCancel={() => setConfirmRemoveItem(null)}
      />

      {/* Toast */}
      {toast && (
        <div
          className="vpd-toast"
          style={{
            position: 'fixed',
            bottom: '28px',
            right: '28px',
            zIndex: 1400,
            background: toast.type === 'error' ? 'rgba(123,16,22,0.94)' : 'rgba(16,16,20,0.94)',
            border:
              toast.type === 'error'
                ? '1px solid rgba(255,107,107,0.35)'
                : '1px solid rgba(255,255,255,0.1)',
            color: '#F2F2F0',
            padding: '12px 18px',
            borderRadius: '12px',
            boxShadow: '0 12px 36px rgba(0,0,0,0.55)',
            backdropFilter: 'blur(12px)',
            fontSize: '13px',
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: '9px',
          }}
        >
          {toast.type === 'error' ? (
            <AlertCircle size={15} color="#ff8b8b" />
          ) : (
            <CheckCircle size={15} color="#4ade80" />
          )}
          <span>{toast.message}</span>
        </div>
      )}
    </div>
  );
}
