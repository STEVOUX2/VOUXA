'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import { motion, AnimatePresence } from 'framer-motion';
import { Check, Film, Globe, Lock, Plus, Search, Share2, X } from 'lucide-react';
import { createPlaylist } from '@/app/actions/user';
import {
  PLAYLIST_COVER_THEMES,
  PlaylistCoverArtwork,
  getPlaylistHref,
} from '@/lib/playlist-themes';

export default function PlaylistsClient({
  initialPlaylists,
  username,
  isPrimaryViewer = true,
  viewerName,
}: {
  initialPlaylists: any[];
  username: string;
  isPrimaryViewer?: boolean;
  viewerName?: string;
}) {
  const [playlists, setPlaylists] = useState(initialPlaylists);
  const [visibilityFilter, setVisibilityFilter] = useState<'all' | 'public' | 'private'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Create modal state
  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [isPublic, setIsPublic] = useState(true);
  const [coverStyle, setCoverStyle] = useState('auto');
  const [loading, setLoading] = useState(false);
  const [createError, setCreateError] = useState('');

  const stats = useMemo(() => {
    const pub = playlists.filter((p) => p.is_public).length;
    return { total: playlists.length, publicCount: pub, privateCount: playlists.length - pub };
  }, [playlists]);

  const filteredPlaylists = useMemo(() => {
    let list = [...playlists];
    if (visibilityFilter === 'public') list = list.filter((p) => p.is_public);
    if (visibilityFilter === 'private') list = list.filter((p) => !p.is_public);
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.name?.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q)
      );
    }
    return list;
  }, [playlists, visibilityFilter, searchQuery]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || loading) return;
    setLoading(true);
    setCreateError('');
    const res = await createPlaylist(name, description, isPublic, coverStyle);
    if (res.playlist) {
      setPlaylists((prev) => [{ ...res.playlist, playlist_items: [] }, ...prev]);
      setName('');
      setDescription('');
      setIsPublic(true);
      setCoverStyle('auto');
      setShowCreate(false);
    } else if (res.error) {
      setCreateError(res.error);
    }
    setLoading(false);
  };

  const handleCopyShare = (e: React.MouseEvent, pl: any) => {
    e.preventDefault();
    e.stopPropagation();
    const href = getPlaylistHref(pl, username, isPrimaryViewer);
    navigator.clipboard.writeText(`${window.location.origin}${href}`);
    setCopiedId(pl.id);
    setTimeout(() => setCopiedId((curr) => (curr === pl.id ? null : curr)), 1800);
  };

  return (
    <div className="vpl-page">
      <style>{`
        .vpl-page {
          min-height: 100dvh;
          background: #08080A;
          color: #F2F2F0;
          font-family: Inter, system-ui, sans-serif;
        }
        .vpl-wrap {
          max-width: 1280px;
          margin: 0 auto;
          padding: 112px 48px 96px;
          box-sizing: border-box;
        }
        .vpl-header {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 24px;
          flex-wrap: wrap;
        }
        .vpl-chips {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-top: 10px;
          flex-wrap: wrap;
        }
        .vpl-chip {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 5px 11px;
          border-radius: 999px;
          background: rgba(255,255,255,0.04);
          border: 1px solid rgba(255,255,255,0.07);
          font-size: 12px;
          color: #9D9DA5;
        }
        .vpl-chip strong { color: #F2F2F0; }
        .vpl-new-btn {
          height: 42px;
          padding: 0 18px;
          border-radius: 11px;
          border: none;
          background: linear-gradient(135deg, #7B1016, #B1222E);
          color: #FFFFFF;
          font-size: 14px;
          font-weight: 700;
          display: inline-flex;
          align-items: center;
          gap: 7px;
          cursor: pointer;
          box-shadow: 0 8px 24px rgba(123, 16, 22, 0.35);
          transition: transform 0.15s, opacity 0.15s;
        }
        .vpl-new-btn:hover { transform: translateY(-1px); }
        .vpl-toolbar {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 12px;
          border-radius: 14px;
          background: rgba(255,255,255,0.03);
          border: 1px solid rgba(255,255,255,0.07);
          margin-bottom: 24px;
          flex-wrap: wrap;
        }
        .vpl-filter-btn {
          height: 34px;
          padding: 0 14px;
          border-radius: 9px;
          border: none;
          background: transparent;
          color: #8E8E93;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .vpl-filter-btn.active {
          background: #7B1016;
          color: #FFFFFF;
        }
        .vpl-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 24px 18px;
          padding-top: 8px;
        }
        .vpl-sleeve-wrap {
          position: relative;
          height: 100%;
          padding-top: 8px;
        }
        .vpl-sleeve-back-2 {
          position: absolute;
          top: 0;
          left: 14px;
          right: 14px;
          height: 16px;
          border-radius: 10px 10px 0 0;
          background: rgba(200, 169, 106, 0.1);
          border: 1px solid rgba(200, 169, 106, 0.16);
          border-bottom: none;
          transition: transform 0.25s ease;
        }
        .vpl-sleeve-back-1 {
          position: absolute;
          top: 4px;
          left: 7px;
          right: 7px;
          height: 16px;
          border-radius: 10px 10px 0 0;
          background: #141215;
          border: 1px solid rgba(236, 232, 221, 0.12);
          border-bottom: none;
          transition: transform 0.25s ease;
        }
        .vpl-card {
          position: relative;
          z-index: 2;
          background: #0F0D10;
          border: 1px solid rgba(236, 232, 221, 0.1);
          border-radius: 10px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          height: calc(100% - 8px);
          transition: transform 0.22s ease, border-color 0.22s ease, background 0.22s ease;
        }
        @media (hover: hover) {
          .vpl-sleeve-wrap:hover .vpl-sleeve-back-2 {
            transform: translateY(-4px);
          }
          .vpl-sleeve-wrap:hover .vpl-sleeve-back-1 {
            transform: translateY(-2px);
          }
          .vpl-sleeve-wrap:hover .vpl-card {
            transform: translateY(-2px);
            background: #141216;
            border-color: rgba(200, 169, 106, 0.35);
          }
        }
        @media (max-width: 768px) {
          .vpl-wrap {
            padding: max(82px, env(safe-area-inset-top)) 16px calc(114px + env(safe-area-inset-bottom));
          }
          .vpl-new-btn {
            width: 100%;
            justify-content: center;
          }
          .vpl-toolbar {
            gap: 10px;
          }
          .vpl-search-wrap {
            width: 100% !important;
          }
          .vpl-grid {
            grid-template-columns: 1fr;
            gap: 14px;
          }
          .vpl-modal-backdrop {
            padding: 0 !important;
            align-items: flex-end !important;
          }
          .vpl-modal-card {
            border-radius: 20px 20px 0 0 !important;
            max-width: 100% !important;
            padding: 22px 18px max(24px, env(safe-area-inset-bottom)) !important;
            max-height: 92dvh !important;
            overflow-y: auto !important;
          }
        }
      `}</style>

      <div className="vpl-wrap">
        <div className="vpl-header" style={{ paddingBottom: '20px', borderBottom: '1px solid var(--hairline, rgba(236, 232, 221, 0.08))' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px', fontSize: '11px', fontWeight: 700, letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--brass, #C8A96A)' }}>
              <span style={{ width: '5px', height: '5px', borderRadius: '50%', background: 'var(--brass, #C8A96A)', display: 'inline-block' }} />
              Curated Shelves
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
              <h1 style={{ margin: 0, fontFamily: 'var(--font-display), Georgia, serif', fontSize: 'clamp(1.65rem, 3.6vw, 2.35rem)', fontWeight: 700, letterSpacing: '-0.02em', color: '#ECE8DD' }}>
                My Playlists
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
            <div className="vpl-chips">
              <span className="vpl-chip">
                <strong>{stats.total}</strong> Collections
              </span>
              <span className="vpl-chip">
                <Globe size={11} /> <strong>{stats.publicCount}</strong> Public
              </span>
              <span className="vpl-chip">
                <Lock size={11} /> <strong>{stats.privateCount}</strong> Private
              </span>
            </div>
          </div>

          <button type="button" className="vpl-new-btn" onClick={() => setShowCreate(true)}>
            <Plus size={16} />
            <span>New Playlist</span>
          </button>
        </div>

        {/* Filter & Search Toolbar */}
        {playlists.length > 0 && (
          <div className="vpl-toolbar">
            <div style={{ display: 'flex', gap: '6px' }}>
              {(['all', 'public', 'private'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  className={`vpl-filter-btn ${visibilityFilter === tab ? 'active' : ''}`}
                  onClick={() => setVisibilityFilter(tab)}
                >
                  {tab === 'all' ? 'All' : tab === 'public' ? 'Public' : 'Private'}
                </button>
              ))}
            </div>

            <div className="vpl-search-wrap" style={{ position: 'relative', width: '260px' }}>
              <Search
                size={14}
                color="#7E7E86"
                style={{ position: 'absolute', left: '11px', top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter playlists..."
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
                  aria-label="Clear filter"
                  style={{
                    position: 'absolute',
                    right: '8px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: '#8E8E93',
                    cursor: 'pointer',
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>
        )}

        {/* Playlists Grid / Empty State */}
        {playlists.length === 0 ? (
          <div
            style={{
              textAlign: 'center',
              padding: '76px 20px',
              border: '1px dashed rgba(255,255,255,0.1)',
              borderRadius: '18px',
              background: 'rgba(255,255,255,0.02)',
            }}
          >
            <Film size={44} color="#63636A" style={{ marginBottom: '14px' }} />
            <h2 style={{ margin: '0 0 8px', fontSize: '19px', fontWeight: 700 }}>No playlists yet</h2>
            <p style={{ margin: '0 auto 22px', maxWidth: '340px', color: '#8E8E93', fontSize: '14px', lineHeight: 1.55 }}>
              Build themed movie collections, binge lists, and shareable watchlists.
            </p>
            <button type="button" className="vpl-new-btn" onClick={() => setShowCreate(true)} style={{ margin: '0 auto' }}>
              <Plus size={16} />
              <span>Create First Playlist</span>
            </button>
          </div>
        ) : filteredPlaylists.length === 0 ? (
          <div style={{ padding: '48px 20px', textAlign: 'center', color: '#8E8E93', fontSize: '14px' }}>
            No playlists match your current filter.
          </div>
        ) : (
          <div className="vpl-grid">
            {filteredPlaylists.map((pl: any) => {
              const itemsArr = Array.isArray(pl.playlist_items) ? pl.playlist_items : [];
              const count =
                itemsArr.length === 1 && typeof itemsArr[0]?.count === 'number'
                  ? itemsArr[0].count
                  : itemsArr.length;
              const posters = itemsArr.map((it: any) => it.poster_path).filter(Boolean);
              const href = getPlaylistHref(pl, username, isPrimaryViewer);
              const date = new Date(pl.created_at).toLocaleDateString('en-US', {
                month: 'short',
                day: 'numeric',
                year: 'numeric',
              });

              return (
                <Link key={pl.id} href={href} style={{ textDecoration: 'none' }}>
                  <div className="vpl-sleeve-wrap">
                    {posters.length >= 2 && <div className="vpl-sleeve-back-2" aria-hidden="true" />}
                    <div className="vpl-sleeve-back-1" aria-hidden="true" />
                    <div className="vpl-card">
                      <div style={{ position: 'relative', height: '176px', background: '#0F0F12', overflow: 'hidden' }}>
                      <PlaylistCoverArtwork
                        coverStyle={pl.cover_style}
                        posters={posters}
                        title={pl.name}
                        size="card"
                      />
                      <div
                        style={{
                          position: 'absolute',
                          inset: 0,
                          background: 'linear-gradient(to top, rgba(8,8,10,0.85) 0%, transparent 55%)',
                          pointerEvents: 'none',
                        }}
                      />
                      <div
                        style={{
                          position: 'absolute',
                          top: '10px',
                          left: '10px',
                          padding: '4px 9px',
                          borderRadius: '999px',
                          background: 'rgba(10,10,14,0.78)',
                          border: '1px solid rgba(255,255,255,0.12)',
                          backdropFilter: 'blur(8px)',
                          fontSize: '11px',
                          fontWeight: 600,
                          color: pl.is_public ? '#D1D1D6' : '#ff8b8b',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                        }}
                      >
                        {pl.is_public ? <Globe size={11} /> : <Lock size={11} />}
                        <span>{pl.is_public ? 'Public' : 'Private'}</span>
                      </div>
                      <div
                        style={{
                          position: 'absolute',
                          top: '10px',
                          right: '10px',
                          padding: '4px 10px',
                          borderRadius: '999px',
                          background: 'rgba(10,10,14,0.78)',
                          border: '1px solid rgba(255,255,255,0.12)',
                          backdropFilter: 'blur(8px)',
                          fontSize: '11.5px',
                          fontWeight: 700,
                          color: '#F2F2F0',
                        }}
                      >
                        {count} {count === 1 ? 'title' : 'titles'}
                      </div>
                    </div>

                    <div style={{ padding: '16px 18px', display: 'flex', flexDirection: 'column', flex: 1 }}>
                      <h3
                        style={{
                          margin: '0 0 6px',
                          fontFamily: 'var(--font-display), Georgia, serif',
                          fontSize: '18px',
                          fontWeight: 700,
                          color: '#ECE8DD',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {pl.name}
                      </h3>
                      <p
                        style={{
                          margin: '0 0 14px',
                          fontSize: '13px',
                          color: '#8E8E93',
                          lineHeight: 1.48,
                          display: '-webkit-box',
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden',
                          flex: 1,
                        }}
                      >
                        {pl.description || 'Curated VOUXA collection'}
                      </p>

                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          paddingTop: '12px',
                          borderTop: '1px solid rgba(255,255,255,0.06)',
                          fontSize: '11.5px',
                          color: '#7E7E86',
                        }}
                      >
                        <span>{date}</span>
                        {pl.is_public && (
                          <button
                            type="button"
                            data-compact="true"
                            onClick={(e) => handleCopyShare(e, pl)}
                            style={{
                              background: 'rgba(255,255,255,0.05)',
                              border: '1px solid rgba(255,255,255,0.09)',
                              borderRadius: '8px',
                              padding: '5px 10px',
                              color: copiedId === pl.id ? '#4ade80' : '#D1D1D6',
                              fontSize: '11.5px',
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              cursor: 'pointer',
                            }}
                          >
                            {copiedId === pl.id ? <Check size={12} /> : <Share2 size={12} />}
                            <span>{copiedId === pl.id ? 'Copied' : 'Share'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </div>

      {/* Create Playlist Modal */}
      <AnimatePresence>
        {showCreate && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => !loading && setShowCreate(false)}
            className="vpl-modal-backdrop"
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 1300,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'rgba(0,0,0,0.82)',
              WebkitBackdropFilter: 'blur(12px)',
              backdropFilter: 'blur(12px)',
              padding: '20px',
            }}
          >
            <motion.div
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              onClick={(e) => e.stopPropagation()}
              className="vpl-modal-card"
              style={{
                width: '100%',
                maxWidth: '470px',
                maxHeight: '92dvh',
                overflowY: 'auto',
                background: '#111114',
                border: '1px solid rgba(255,255,255,0.1)',
                borderRadius: '20px',
                padding: '26px',
                boxShadow: '0 24px 72px rgba(0,0,0,0.7)',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px' }}>
                <h2 style={{ fontSize: '20px', fontWeight: 700, color: '#F2F2F0', margin: 0 }}>
                  New Playlist
                </h2>
                <button
                  type="button"
                  onClick={() => setShowCreate(false)}
                  aria-label="Close modal"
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

              <form onSubmit={handleCreate} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#8E8E93', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '7px' }}>
                    Playlist Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Late Night Sci-Fi, Comfort Watch..."
                    maxLength={80}
                    required
                    autoFocus
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#F2F2F0',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      fontSize: '16px',
                      outline: 'none',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#8E8E93', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '7px' }}>
                    Description <span style={{ fontWeight: 400, opacity: 0.7 }}>(Optional)</span>
                  </label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="What connects the titles in this collection?"
                    maxLength={400}
                    style={{
                      width: '100%',
                      background: 'rgba(255,255,255,0.04)',
                      border: '1px solid rgba(255,255,255,0.1)',
                      color: '#F2F2F0',
                      padding: '12px 14px',
                      borderRadius: '11px',
                      fontSize: '16px',
                      outline: 'none',
                      resize: 'vertical',
                      minHeight: '84px',
                      boxSizing: 'border-box',
                      fontFamily: 'Inter, sans-serif',
                    }}
                  />
                </div>

                {/* Theme Picker */}
                <div>
                  <label style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#8E8E93', textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: '8px' }}>
                    Cover Style
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                    {PLAYLIST_COVER_THEMES.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => setCoverStyle(theme.id)}
                        style={{
                          padding: '9px 10px',
                          borderRadius: '10px',
                          background: theme.gradient,
                          border:
                            coverStyle === theme.id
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
                </div>

                {/* Visibility Toggle */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '12px 14px',
                    background: 'rgba(255,255,255,0.03)',
                    border: '1px solid rgba(255,255,255,0.07)',
                    borderRadius: '12px',
                  }}
                >
                  <div>
                    <div style={{ fontSize: '14px', color: '#F2F2F0', fontWeight: 600 }}>Public Playlist</div>
                    <div style={{ fontSize: '12px', color: '#8E8E93' }}>Shareable and shown on your public profile</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={isPublic}
                    onClick={() => setIsPublic((v) => !v)}
                    style={{
                      width: '46px',
                      height: '26px',
                      borderRadius: '999px',
                      border: 'none',
                      background: isPublic ? '#7B1016' : 'rgba(255,255,255,0.14)',
                      position: 'relative',
                      cursor: 'pointer',
                      flexShrink: 0,
                      transition: 'background 0.2s',
                    }}
                  >
                    <span
                      style={{
                        position: 'absolute',
                        top: '3px',
                        left: isPublic ? '23px' : '3px',
                        width: '20px',
                        height: '20px',
                        borderRadius: '50%',
                        background: '#fff',
                        transition: 'left 0.2s',
                      }}
                    />
                  </button>
                </div>

                {createError && (
                  <div style={{ color: '#ff8b8b', fontSize: '13px' }}>{createError}</div>
                )}

                <div style={{ display: 'flex', gap: '10px', marginTop: '4px' }}>
                  <button
                    type="button"
                    onClick={() => setShowCreate(false)}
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
                    disabled={loading || !name.trim()}
                    style={{
                      flex: 1,
                      minHeight: '44px',
                      background: '#7B1016',
                      border: 'none',
                      borderRadius: '11px',
                      color: '#fff',
                      fontSize: '14px',
                      fontWeight: 700,
                      cursor: loading || !name.trim() ? 'not-allowed' : 'pointer',
                      opacity: loading || !name.trim() ? 0.55 : 1,
                    }}
                  >
                    {loading ? 'Creating...' : 'Create Playlist'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
