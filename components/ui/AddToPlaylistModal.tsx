'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Globe, ListPlus, Lock, Plus, X } from 'lucide-react';
import { addToPlaylist, createPlaylist, getMyPlaylists, removeFromPlaylist } from '@/app/actions/user';
import { PlaylistCoverArtwork } from '@/lib/playlist-themes';

interface AddToPlaylistModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: {
    id: number;
    mediaType: 'movie' | 'tv';
    title: string;
    posterPath: string | null;
  };
  onNotify?: (message: string, type?: 'success' | 'error') => void;
}

export function AddToPlaylistModal({ isOpen, onClose, item, onNotify }: AddToPlaylistModalProps) {
  const [playlists, setPlaylists] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPublic, setNewPublic] = useState(true);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setLoading(true);
    getMyPlaylists()
      .then((res) => {
        if (!cancelled) {
          setPlaylists(res.playlists || []);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const hasItem = (pl: any) =>
    Array.isArray(pl.playlist_items) &&
    pl.playlist_items.some(
      (pi: any) => Number(pi.item_id) === Number(item.id) && pi.media_type === item.mediaType
    );

  const togglePlaylistItem = async (pl: any) => {
    if (busyId) return;
    setBusyId(pl.id);
    const already = hasItem(pl);

    if (already) {
      const res = await removeFromPlaylist(pl.id, item.id, item.mediaType);
      if (res.error) {
        onNotify?.(res.error, 'error');
      } else {
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === pl.id
              ? {
                  ...p,
                  playlist_items: (p.playlist_items || []).filter(
                    (pi: any) =>
                      !(Number(pi.item_id) === Number(item.id) && pi.media_type === item.mediaType)
                  ),
                }
              : p
          )
        );
        onNotify?.(`Removed from "${pl.name}"`, 'success');
      }
    } else {
      const res = await addToPlaylist(pl.id, item.id, item.mediaType, item.title, item.posterPath || '');
      if (res.error) {
        onNotify?.(res.error, 'error');
      } else {
        setPlaylists((prev) =>
          prev.map((p) =>
            p.id === pl.id
              ? {
                  ...p,
                  playlist_items: [
                    ...(p.playlist_items || []),
                    {
                      id: res.item?.id || Math.random().toString(),
                      item_id: item.id,
                      media_type: item.mediaType,
                      title: item.title,
                      poster_path: item.posterPath,
                    },
                  ],
                }
              : p
          )
        );
        onNotify?.(`Added to "${pl.name}"`, 'success');
      }
    }
    setBusyId(null);
  };

  const handleQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean || creating) return;
    setCreating(true);
    const created = await createPlaylist(clean, '', newPublic, 'auto');
    if (created.playlist) {
      const added = await addToPlaylist(
        created.playlist.id,
        item.id,
        item.mediaType,
        item.title,
        item.posterPath || ''
      );
      setPlaylists((prev) => [
        {
          ...created.playlist,
          playlist_items: added.success
            ? [
                {
                  id: added.item?.id || Math.random().toString(),
                  item_id: item.id,
                  media_type: item.mediaType,
                  title: item.title,
                  poster_path: item.posterPath,
                },
              ]
            : [],
        },
        ...prev,
      ]);
      setNewName('');
      onNotify?.(`Created "${clean}" and added title`, 'success');
    } else if (created.error) {
      onNotify?.(created.error, 'error');
    }
    setCreating(false);
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          className="vp-pl-backdrop"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 2100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '16px',
            background: 'rgba(0,0,0,0.8)',
            backdropFilter: 'blur(12px)',
            WebkitBackdropFilter: 'blur(12px)',
            fontFamily: 'Inter, system-ui, sans-serif',
          }}
        >
          <style>{`
            @media (max-width: 640px) {
              .vp-pl-backdrop {
                padding: 0 !important;
                align-items: flex-end !important;
              }
              .vp-pl-sheet {
                border-radius: 20px 20px 0 0 !important;
                max-width: 100% !important;
                padding-bottom: max(20px, env(safe-area-inset-bottom)) !important;
              }
            }
          `}</style>
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.96 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="vp-pl-sheet"
            style={{
              width: '100%',
              maxWidth: '430px',
              maxHeight: '86dvh',
              background: '#111114',
              border: '1px solid rgba(255,255,255,0.1)',
              borderRadius: '20px',
              padding: '22px',
              color: '#F2F2F0',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              boxShadow: '0 24px 72px rgba(0,0,0,0.72)',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '10px',
                    background: 'rgba(123, 16, 22, 0.2)',
                    border: '1px solid rgba(177, 34, 46, 0.35)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ff8b8b',
                    flexShrink: 0,
                  }}
                >
                  <ListPlus size={17} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 700 }}>Save to Playlist</h3>
                  <div
                    style={{
                      fontSize: '12px',
                      color: '#8E8E93',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {item.title}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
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

            {/* Existing Playlists */}
            <div
              style={{
                flex: 1,
                minHeight: 0,
                maxHeight: '260px',
                overflowY: 'auto',
                WebkitOverflowScrolling: 'touch',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              {loading ? (
                <div style={{ padding: '28px', textAlign: 'center', color: '#7E7E86', fontSize: '13px' }}>
                  Loading playlists...
                </div>
              ) : playlists.length === 0 ? (
                <div
                  style={{
                    padding: '22px 14px',
                    textAlign: 'center',
                    borderRadius: '12px',
                    background: 'rgba(255,255,255,0.02)',
                    border: '1px dashed rgba(255,255,255,0.1)',
                    color: '#8E8E93',
                    fontSize: '13px',
                  }}
                >
                  You haven&apos;t created a playlist yet. Create one below.
                </div>
              ) : (
                playlists.map((pl) => {
                  const selected = hasItem(pl);
                  const posters = (pl.playlist_items || []).map((pi: any) => pi.poster_path);
                  const count = Array.isArray(pl.playlist_items) ? pl.playlist_items.length : 0;
                  const isBusy = busyId === pl.id;

                  return (
                    <button
                      key={pl.id}
                      type="button"
                      disabled={isBusy}
                      onClick={() => togglePlaylistItem(pl)}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '12px',
                        padding: '9px 10px',
                        borderRadius: '12px',
                        background: selected ? 'rgba(123, 16, 22, 0.16)' : 'rgba(255,255,255,0.03)',
                        border: `1px solid ${
                          selected ? 'rgba(177, 34, 46, 0.42)' : 'rgba(255,255,255,0.07)'
                        }`,
                        color: '#F2F2F0',
                        cursor: isBusy ? 'wait' : 'pointer',
                        textAlign: 'left',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                        <div
                          style={{
                            width: '42px',
                            height: '42px',
                            borderRadius: '9px',
                            overflow: 'hidden',
                            flexShrink: 0,
                          }}
                        >
                          <PlaylistCoverArtwork
                            coverStyle={pl.cover_style}
                            posters={posters}
                            title={pl.name}
                            size="thumb"
                          />
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <div
                            style={{
                              fontSize: '14px',
                              fontWeight: 600,
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {pl.name}
                          </div>
                          <div
                            style={{
                              fontSize: '11.5px',
                              color: '#8E8E93',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '6px',
                              marginTop: '2px',
                            }}
                          >
                            {pl.is_public ? <Globe size={11} /> : <Lock size={11} />}
                            <span>{count} {count === 1 ? 'title' : 'titles'}</span>
                          </div>
                        </div>
                      </div>
                      <div
                        style={{
                          width: '28px',
                          height: '28px',
                          borderRadius: '8px',
                          background: selected ? '#B1222E' : 'rgba(255,255,255,0.07)',
                          color: '#fff',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          flexShrink: 0,
                        }}
                      >
                        {selected ? <Check size={14} /> : <Plus size={14} />}
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Quick Create Playlist */}
            <form
              onSubmit={handleQuickCreate}
              style={{
                paddingTop: '14px',
                borderTop: '1px solid rgba(255,255,255,0.08)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', gap: '8px' }}>
                <input
                  type="text"
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="New playlist name..."
                  maxLength={80}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    height: '42px',
                    background: 'rgba(255,255,255,0.045)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    borderRadius: '10px',
                    padding: '0 12px',
                    color: '#F2F2F0',
                    fontSize: '16px',
                    outline: 'none',
                  }}
                />
                <button
                  type="button"
                  onClick={() => setNewPublic((v) => !v)}
                  title={newPublic ? 'Public playlist' : 'Private playlist'}
                  style={{
                    height: '42px',
                    padding: '0 10px',
                    borderRadius: '10px',
                    background: 'rgba(255,255,255,0.045)',
                    border: '1px solid rgba(255,255,255,0.1)',
                    color: newPublic ? '#D1D1D6' : '#ff8b8b',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    fontSize: '12px',
                    fontWeight: 600,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {newPublic ? <Globe size={13} /> : <Lock size={13} />}
                  <span>{newPublic ? 'Public' : 'Private'}</span>
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <Link
                  href="/playlists"
                  onClick={onClose}
                  style={{ fontSize: '12.5px', color: '#8E8E93', textDecoration: 'none', fontWeight: 500 }}
                >
                  Manage all playlists →
                </Link>
                <button
                  type="submit"
                  disabled={!newName.trim() || creating}
                  style={{
                    height: '40px',
                    padding: '0 16px',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#7B1016',
                    color: '#fff',
                    fontSize: '13px',
                    fontWeight: 700,
                    cursor: !newName.trim() || creating ? 'not-allowed' : 'pointer',
                    opacity: !newName.trim() || creating ? 0.5 : 1,
                  }}
                >
                  {creating ? 'Adding...' : 'Create & Add'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
