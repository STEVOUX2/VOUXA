'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ClipboardPaste,
  Film,
  Loader2,
  MessageSquare,
  Play,
  Radio,
  Search,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { createWatchParty, joinWatchParty } from '@/app/actions/user';
import { AuthModal } from '@/components/ui/AuthModal';
import { resolveWatchPartyUrl } from '@/lib/utils/cinesrc';

export type ActiveHostedRoom = {
  id: string;
  room_code: string;
  movie_title: string;
  movie_poster: string | null;
  media_type: string;
  created_at: string;
};

export type SuggestedScreeningTitle = {
  id: number;
  mediaType: 'movie' | 'tv';
  title: string;
  posterPath: string;
  backdropPath: string | null;
  year: string;
  rating: string;
};

export type LobbyServerRecord = {
  name?: string | null;
  url_template?: string | null;
  embed_url?: string | null;
  media_type?: string | null;
};

const PROFILE_DOT_COLORS = ['#B1222E', '#8E257C', '#2463EB', '#0E8A72', '#C2781A'];

interface WatchPartyLobbyProps {
  isLoggedIn: boolean;
  viewerName?: string | null;
  viewerColor?: number | null;
  activeRooms?: ActiveHostedRoom[];
  suggestedTitles?: SuggestedScreeningTitle[];
  servers?: LobbyServerRecord[];
}

export function WatchPartyLobby({
  isLoggedIn,
  viewerName = null,
  viewerColor = null,
  activeRooms = [],
  suggestedTitles = [],
  servers = [],
}: WatchPartyLobbyProps) {
  const router = useRouter();
  const [mobileTab, setMobileTab] = useState<'join' | 'host'>('join');
  const [joinCode, setJoinCode] = useState('');
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState('');
  const [authOpen, setAuthOpen] = useState(false);
  const [pasteHint, setPasteHint] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchResults, setSearchResults] = useState<SuggestedScreeningTitle[] | null>(null);
  const [hostingKey, setHostingKey] = useState<string | null>(null);
  const [hostError, setHostError] = useState('');

  const abortRef = useRef<AbortController | null>(null);

  const heroArt = suggestedTitles[0]?.backdropPath || suggestedTitles[0]?.posterPath || null;

  useEffect(() => {
    const trimmed = searchQuery.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      setSearchResults(null);
      setSearching(false);
      return;
    }

    setSearching(true);
    const timer = setTimeout(async () => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await fetch(`/api/tmdb-search?query=${encodeURIComponent(trimmed)}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error('Search failed');
        const data = await res.json();
        const normalized: SuggestedScreeningTitle[] = (Array.isArray(data?.results) ? data.results : [])
          .filter((item: any) => (item?.media_type === 'movie' || item?.media_type === 'tv') && item?.poster_path)
          .slice(0, 8)
          .map((item: any) => {
            const date = String(item.release_date || item.first_air_date || '');
            return {
              id: Number(item.id),
              mediaType: item.media_type === 'tv' ? 'tv' : 'movie',
              title: String(item.title || item.name || 'Untitled').trim(),
              posterPath: String(item.poster_path),
              backdropPath: item.backdrop_path ? String(item.backdrop_path) : null,
              year: date ? date.slice(0, 4) : '',
              rating: item.vote_average ? Number(item.vote_average).toFixed(1) : '',
            };
          });
        setSearchResults(normalized);
      } catch (err: any) {
        if (err?.name !== 'AbortError') {
          setSearchResults([]);
        }
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => clearTimeout(timer);
  }, [searchQuery]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = joinCode.replace(/[^a-zA-Z0-9]/g, '').trim().toUpperCase();
    if (clean.length < 4) {
      setJoinError('Enter a valid 6-character invite code.');
      return;
    }
    if (!isLoggedIn) {
      setAuthOpen(true);
      return;
    }
    setJoining(true);
    setJoinError('');
    const res = await joinWatchParty(clean);
    if (res.error) {
      setJoinError(res.error);
      setJoining(false);
      return;
    }
    router.push(`/watch-party/${clean}`);
  };

  const handlePasteCode = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      const cleaned = clip
        .trim()
        .toUpperCase()
        .replace(/^.*\/WATCH-PARTY\//, '')
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8);
      if (cleaned) {
        setJoinCode(cleaned);
        setJoinError('');
        setPasteHint(true);
        setTimeout(() => setPasteHint(false), 1400);
      }
    } catch {
      // Clipboard read may be blocked outside secure interaction
    }
  };

  const handleStartHosting = async (item: SuggestedScreeningTitle) => {
    if (!isLoggedIn) {
      setAuthOpen(true);
      return;
    }
    const key = `${item.mediaType}-${item.id}`;
    if (hostingKey) return;
    setHostingKey(key);
    setHostError('');
    try {
      const defaultServerUrl = resolveWatchPartyUrl(item.mediaType, item.id, servers);
      const res = await createWatchParty(
        item.id,
        item.mediaType,
        item.title,
        item.posterPath,
        defaultServerUrl
      );
      if (res?.error || !res?.roomCode) {
        setHostError(res?.error || 'Could not start screening room.');
        setHostingKey(null);
        return;
      }
      router.push(`/watch-party/${res.roomCode}`);
    } catch {
      setHostError('Unable to create room right now.');
      setHostingKey(null);
    }
  };

  const displayedTitles = searchQuery.trim() ? searchResults ?? [] : suggestedTitles;

  return (
    <div className="wp-lobby-shell">
      {heroArt && (
        <div
          className="wp-ambient-backdrop"
          style={{
            backgroundImage: `url(https://image.tmdb.org/t/p/w1280${heroArt})`,
          }}
          aria-hidden="true"
        />
      )}
      <div className="wp-ambient-glow" aria-hidden="true" />

      <div className="wp-lobby-container">
        <header className="wp-header">
          <div className="wp-header-main">
            <h1>Watch Party</h1>
            <p>Watch together in real time with host-synced playback and live room chat.</p>
          </div>

          {isLoggedIn && viewerName ? (
            <div className="wp-profile-badge">
              <span
                className="wp-profile-dot"
                style={{
                  backgroundColor:
                    typeof viewerColor === 'number'
                      ? PROFILE_DOT_COLORS[Math.abs(viewerColor) % PROFILE_DOT_COLORS.length]
                      : '#B1222E',
                }}
              />
              <span>
                Joining as <strong>{viewerName}</strong>
              </span>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="wp-signin-chip"
            >
              Sign in to host or join
            </button>
          )}
        </header>

        {activeRooms.length > 0 && (
          <section className="wp-active-strip" aria-label="Your recent rooms">
            <span className="wp-active-label">Recent Room</span>
            <div className="wp-active-list">
              {activeRooms.map((room) => (
                <Link
                  key={room.id}
                  href={`/watch-party/${room.room_code}`}
                  className="wp-active-pill"
                >
                  {room.movie_poster ? (
                    <img
                      src={`https://image.tmdb.org/t/p/w92${room.movie_poster}`}
                      alt=""
                      className="wp-active-thumb"
                    />
                  ) : (
                    <span className="wp-active-thumb wp-active-thumb-fallback">
                      <Film size={14} />
                    </span>
                  )}
                  <span className="wp-active-meta">
                    <strong>{room.movie_title}</strong>
                    <small>Code {room.room_code}</small>
                  </span>
                  <span className="wp-resume-tag">
                    Resume <ArrowRight size={13} />
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}

        <div className="wp-mobile-tabs" role="tablist" aria-label="Watch Party Mode">
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'join'}
            onClick={() => setMobileTab('join')}
            className={`wp-mobile-tab ${mobileTab === 'join' ? 'is-active' : ''}`}
          >
            <Radio size={15} />
            Join with Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mobileTab === 'host'}
            onClick={() => setMobileTab('host')}
            className={`wp-mobile-tab ${mobileTab === 'host' ? 'is-active' : ''}`}
          >
            <Film size={15} />
            Host Screening
          </button>
        </div>

        <div className="wp-stage-grid">
          <section
            className={`wp-card wp-join-card ${mobileTab === 'join' ? 'is-mobile-visible' : 'is-mobile-hidden'}`}
          >
            <div className="wp-card-head">
              <h2>Join a Room</h2>
              <p>Enter the invite code shared by your host.</p>
            </div>

            <form onSubmit={handleJoin} className="wp-join-form" noValidate>
              <label htmlFor="wp-code-field" className="wp-field-label">
                Room Code
              </label>

              <div className="wp-code-box">
                <input
                  id="wp-code-field"
                  type="text"
                  inputMode="text"
                  autoCapitalize="characters"
                  autoComplete="off"
                  spellCheck={false}
                  value={joinCode}
                  onChange={(e) => {
                    setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8));
                    setJoinError('');
                  }}
                  placeholder="E.G. K7M9P2"
                  maxLength={8}
                  className="wp-code-input"
                />
                <button
                  type="button"
                  onClick={handlePasteCode}
                  className="wp-paste-btn"
                  title="Paste room code from clipboard"
                >
                  <ClipboardPaste size={14} />
                  <span>{pasteHint ? 'Pasted' : 'Paste'}</span>
                </button>
              </div>

              {joinError && <p className="wp-error-banner">{joinError}</p>}

              <button
                type="submit"
                disabled={joining || joinCode.trim().length < 4}
                className="wp-primary-btn"
              >
                {joining ? (
                  <>
                    <Loader2 size={17} className="wp-spin" />
                    Connecting...
                  </>
                ) : (
                  <>
                    Join Room
                    <ArrowRight size={17} />
                  </>
                )}
              </button>
            </form>

            <div className="wp-specs">
              <div className="wp-spec-row">
                <span className="wp-spec-icon">
                  <Radio size={15} />
                </span>
                <div>
                  <strong>Host-Locked Sync</strong>
                  <span>Play, pause, seek, and late joins stay synced with your host.</span>
                </div>
              </div>
              <div className="wp-spec-row">
                <span className="wp-spec-icon">
                  <MessageSquare size={15} />
                </span>
                <div>
                  <strong>Live Theater Chat</strong>
                  <span>Chat side-by-side on desktop or tucked neatly below mobile video.</span>
                </div>
              </div>
              <div className="wp-spec-row">
                <span className="wp-spec-icon">
                  <UserCheck size={15} />
                </span>
                <div>
                  <strong>Profile Identity</strong>
                  <span>Guests see your selected VOUXA profile name and color.</span>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMobileTab('host')}
              className="wp-switch-host-link"
            >
              Hosting tonight? Pick a movie or series <ArrowRight size={14} />
            </button>
          </section>

          <section
            className={`wp-card wp-host-card ${mobileTab === 'host' ? 'is-mobile-visible' : 'is-mobile-hidden'}`}
          >
            <div className="wp-host-head">
              <div>
                <h2>Host a Screening</h2>
                <p>Pick any movie or show to open a synced private room immediately.</p>
              </div>
              <div className="wp-browse-links">
                <Link href="/movies" className="wp-pill-link">
                  Movies
                </Link>
                <Link href="/tv" className="wp-pill-link">
                  Series
                </Link>
              </div>
            </div>

            <div className="wp-search-box">
              <span className="wp-search-icon" aria-hidden="true">
                <Search size={16} />
              </span>
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setHostError('');
                }}
                placeholder="Search movies or series..."
                className="wp-search-input"
                aria-label="Search titles to host a Watch Party"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="wp-search-clear"
                  aria-label="Clear search"
                >
                  <X size={15} />
                </button>
              )}
            </div>

            {hostError && <p className="wp-error-banner">{hostError}</p>}

            <div className="wp-section-bar">
              <span className="wp-section-title">
                {searchQuery.trim() ? (
                  searching ? 'Searching catalog...' : `Results for "${searchQuery.trim()}"`
                ) : (
                  <>
                    <Sparkles size={13} /> Trending Tonight
                  </>
                )}
              </span>
            </div>

            {searching && displayedTitles.length === 0 ? (
              <div className="wp-title-grid">
                {[0, 1, 2, 3, 4, 5].map((idx) => (
                  <div key={idx} className="wp-title-skeleton" />
                ))}
              </div>
            ) : displayedTitles.length === 0 ? (
              <div className="wp-empty-results">
                <p>No matching movies or series found.</p>
                <button type="button" onClick={() => setSearchQuery('')} className="wp-pill-link">
                  Show Trending
                </button>
              </div>
            ) : (
              <div className="wp-title-grid">
                {displayedTitles.map((item) => {
                  const key = `${item.mediaType}-${item.id}`;
                  const isCreating = hostingKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleStartHosting(item)}
                      disabled={Boolean(hostingKey)}
                      className={`wp-title-item ${isCreating ? 'is-loading' : ''}`}
                    >
                      <div className="wp-title-poster">
                        <img
                          src={`https://image.tmdb.org/t/p/w185${item.posterPath}`}
                          alt=""
                          loading="lazy"
                        />
                        <span className="wp-title-type">
                          {item.mediaType === 'tv' ? 'TV' : 'FILM'}
                        </span>
                      </div>
                      <div className="wp-title-info">
                        <strong>{item.title}</strong>
                        <span>
                          {[item.year, item.rating ? `★ ${item.rating}` : '']
                            .filter(Boolean)
                            .join(' · ') || 'Ready to stream'}
                        </span>
                      </div>
                      <span className="wp-host-action">
                        {isCreating ? (
                          <Loader2 size={15} className="wp-spin" />
                        ) : (
                          <>
                            <Play size={13} fill="currentColor" />
                            <span>Host</span>
                          </>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      </div>

      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />

      <style jsx>{`
        .wp-lobby-shell {
          position: relative;
          min-height: 100dvh;
          background: #080808;
          color: #ece8dd;
          overflow-x: clip;
          box-sizing: border-box;
          padding: clamp(104px, 11vh, 132px) clamp(20px, 4vw, 48px) 72px;
        }

        .wp-ambient-backdrop {
          position: fixed;
          inset: 0;
          background-size: cover;
          background-position: center 20%;
          opacity: 0.14;
          filter: blur(28px) saturate(1.1);
          transform: scale(1.06);
          pointer-events: none;
          mask-image: radial-gradient(ellipse at 50% 25%, #000 10%, transparent 72%);
          -webkit-mask-image: radial-gradient(ellipse at 50% 25%, #000 10%, transparent 72%);
        }

        .wp-ambient-glow {
          position: fixed;
          inset: 0;
          background:
            radial-gradient(ellipse 75% 48% at 50% 0%, rgba(123, 16, 22, 0.24), transparent 62%),
            linear-gradient(180deg, rgba(8, 8, 8, 0.15) 0%, #080808 82%);
          pointer-events: none;
        }

        .wp-lobby-container {
          position: relative;
          z-index: 2;
          max-width: 1120px;
          margin: 0 auto;
        }

        .wp-header {
          display: flex;
          align-items: flex-end;
          justify-content: space-between;
          gap: 18px;
          margin-bottom: 24px;
        }

        .wp-header-main h1 {
          margin: 0 0 8px;
          font-size: clamp(2rem, 3.8vw, 3rem);
          font-weight: 800;
          letter-spacing: -0.04em;
          line-height: 1.04;
          color: #ece8dd;
        }

        .wp-header-main p {
          margin: 0;
          font-size: 15px;
          line-height: 1.5;
          color: #9e9896;
          max-width: 540px;
        }

        .wp-profile-badge {
          display: inline-flex;
          align-items: center;
          gap: 9px;
          padding: 9px 14px;
          border-radius: 999px;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid rgba(255, 255, 255, 0.09);
          font-size: 13px;
          color: #bcb4b0;
          white-space: nowrap;
        }

        .wp-profile-badge strong {
          color: #ece8dd;
          font-weight: 600;
        }

        .wp-profile-dot {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          flex-shrink: 0;
        }

        .wp-signin-chip {
          min-height: 40px;
          padding: 0 16px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.14);
          background: rgba(255, 255, 255, 0.05);
          color: #ece8dd;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
          transition: background 0.18s ease, border-color 0.18s ease;
        }

        .wp-signin-chip:hover {
          background: rgba(255, 255, 255, 0.1);
          border-color: rgba(255, 255, 255, 0.24);
        }

        .wp-active-strip {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-bottom: 20px;
          padding: 10px 14px;
          border-radius: 16px;
          background: rgba(18, 17, 20, 0.85);
          border: 1px solid rgba(255, 255, 255, 0.08);
          overflow-x: auto;
          scrollbar-width: none;
        }

        .wp-active-strip::-webkit-scrollbar {
          display: none;
        }

        .wp-active-label {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          color: #d97882;
          white-space: nowrap;
          flex-shrink: 0;
        }

        .wp-active-list {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }

        .wp-active-pill {
          display: inline-flex;
          align-items: center;
          gap: 10px;
          padding: 6px 12px 6px 6px;
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(255, 255, 255, 0.08);
          text-decoration: none;
          color: #ece8dd;
          white-space: nowrap;
          transition: border-color 0.18s ease, background 0.18s ease;
        }

        .wp-active-pill:hover {
          background: rgba(177, 34, 46, 0.14);
          border-color: rgba(215, 71, 85, 0.35);
        }

        .wp-active-thumb {
          width: 30px;
          height: 40px;
          border-radius: 6px;
          object-fit: cover;
          flex-shrink: 0;
        }

        .wp-active-thumb-fallback {
          display: grid;
          place-items: center;
          background: rgba(255, 255, 255, 0.06);
          color: #888;
        }

        .wp-active-meta {
          display: grid;
          gap: 2px;
          max-width: 170px;
        }

        .wp-active-meta strong {
          font-size: 12.5px;
          font-weight: 650;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .wp-active-meta small {
          font-size: 11px;
          font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
          letter-spacing: 0.08em;
          color: #9e9896;
        }

        .wp-resume-tag {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 12px;
          font-weight: 600;
          color: #ff8e99;
          margin-left: 4px;
        }

        .wp-mobile-tabs {
          display: none;
        }

        .wp-stage-grid {
          display: grid;
          grid-template-columns: minmax(320px, 380px) minmax(0, 1fr);
          gap: 22px;
          align-items: start;
        }

        .wp-card {
          background: rgba(16, 16, 19, 0.84);
          backdrop-filter: blur(18px);
          -webkit-backdrop-filter: blur(18px);
          border: 1px solid rgba(255, 255, 255, 0.085);
          border-radius: 20px;
          padding: 26px;
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
          box-sizing: border-box;
        }

        .wp-card-head h2,
        .wp-host-head h2 {
          margin: 0 0 5px;
          font-size: 19px;
          font-weight: 700;
          letter-spacing: -0.025em;
          color: #ece8dd;
        }

        .wp-card-head p,
        .wp-host-head p {
          margin: 0;
          font-size: 13.5px;
          line-height: 1.45;
          color: #948e8c;
        }

        .wp-join-form {
          display: grid;
          gap: 12px;
          margin-top: 20px;
        }

        .wp-field-label {
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.12em;
          color: #8f8987;
        }

        .wp-code-box {
          position: relative;
          width: 100%;
          height: 56px;
        }

        .wp-code-input {
          display: block;
          width: 100%;
          height: 56px;
          box-sizing: border-box;
          padding: 0 92px 0 18px;
          border-radius: 13px;
          border: 1px solid rgba(255, 255, 255, 0.12);
          background: rgba(255, 255, 255, 0.04);
          color: #f4f1ea;
          font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          font-size: 18px;
          font-weight: 700;
          letter-spacing: 0.22em;
          text-transform: uppercase;
          outline: none;
          transition: border-color 0.18s ease, background 0.18s ease, box-shadow 0.18s ease;
        }

        .wp-code-input::placeholder {
          font-family: inherit;
          font-size: 13px;
          font-weight: 500;
          letter-spacing: 0.14em;
          color: #635e5c;
        }

        .wp-code-input:focus {
          border-color: rgba(196, 38, 52, 0.72);
          background: rgba(255, 255, 255, 0.06);
          box-shadow: 0 0 0 3px rgba(177, 34, 46, 0.16);
        }

        .wp-paste-btn {
          position: absolute;
          top: 50%;
          right: 8px;
          transform: translateY(-50%);
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 36px;
          min-height: 36px;
          padding: 0 11px;
          border-radius: 9px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.05);
          color: #c8c1be;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: background 0.16s ease, color 0.16s ease;
        }

        .wp-paste-btn:hover {
          background: rgba(255, 255, 255, 0.11);
          color: #ffffff;
        }

        .wp-error-banner {
          margin: 2px 0 0;
          padding: 10px 12px;
          border-radius: 10px;
          background: rgba(177, 34, 46, 0.14);
          border: 1px solid rgba(229, 85, 100, 0.34);
          color: #ffb3ba;
          font-size: 13px;
          line-height: 1.4;
        }

        .wp-primary-btn {
          width: 100%;
          height: 52px;
          min-height: 52px;
          border: 1px solid rgba(235, 76, 94, 0.36);
          border-radius: 13px;
          background: linear-gradient(135deg, #a31624, #740d17);
          color: #ffffff;
          font-size: 15px;
          font-weight: 700;
          letter-spacing: -0.01em;
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 8px;
          box-shadow: 0 10px 28px rgba(123, 16, 22, 0.35);
          transition: transform 0.15s ease, filter 0.15s ease, opacity 0.15s ease;
        }

        .wp-primary-btn:hover:not(:disabled) {
          filter: brightness(1.08);
          transform: translateY(-1px);
        }

        .wp-primary-btn:disabled {
          opacity: 0.42;
          cursor: not-allowed;
          box-shadow: none;
        }

        .wp-specs {
          margin-top: 24px;
          padding-top: 20px;
          border-top: 1px solid rgba(255, 255, 255, 0.07);
          display: grid;
          gap: 14px;
        }

        .wp-spec-row {
          display: grid;
          grid-template-columns: 30px minmax(0, 1fr);
          gap: 12px;
          align-items: start;
        }

        .wp-spec-icon {
          width: 30px;
          height: 30px;
          border-radius: 8px;
          background: rgba(177, 34, 46, 0.12);
          border: 1px solid rgba(177, 34, 46, 0.24);
          color: #e26d78;
          display: grid;
          place-items: center;
          margin-top: 1px;
        }

        .wp-spec-row strong {
          display: block;
          font-size: 13px;
          font-weight: 650;
          color: #e4dfd6;
          margin-bottom: 2px;
        }

        .wp-spec-row span {
          display: block;
          font-size: 12.5px;
          line-height: 1.4;
          color: #847e7c;
        }

        .wp-switch-host-link {
          display: none;
        }

        .wp-host-head {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 14px;
          margin-bottom: 18px;
        }

        .wp-browse-links {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-shrink: 0;
        }

        .wp-pill-link {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-height: 34px;
          padding: 0 12px;
          border-radius: 999px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.04);
          color: #d6d0c9;
          font-size: 12px;
          font-weight: 600;
          text-decoration: none;
          cursor: pointer;
          transition: background 0.16s ease, border-color 0.16s ease;
        }

        .wp-pill-link:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: rgba(255, 255, 255, 0.2);
          color: #fff;
        }

        .wp-search-box {
          position: relative;
          width: 100%;
          height: 48px;
        }

        .wp-search-icon {
          position: absolute;
          top: 50%;
          left: 15px;
          transform: translateY(-50%);
          color: #7c7674;
          pointer-events: none;
        }

        .wp-search-input {
          display: block;
          width: 100%;
          height: 48px;
          box-sizing: border-box;
          padding: 0 42px 0 42px;
          border-radius: 12px;
          border: 1px solid rgba(255, 255, 255, 0.1);
          background: rgba(255, 255, 255, 0.04);
          color: #ece8dd;
          font-size: 14.5px;
          outline: none;
          transition: border-color 0.18s ease, background 0.18s ease;
        }

        .wp-search-input::placeholder {
          color: #6b6563;
        }

        .wp-search-input:focus {
          border-color: rgba(255, 255, 255, 0.24);
          background: rgba(255, 255, 255, 0.06);
        }

        .wp-search-clear {
          position: absolute;
          top: 50%;
          right: 8px;
          transform: translateY(-50%);
          width: 32px;
          height: 32px;
          min-height: 32px;
          border: 0;
          border-radius: 8px;
          background: transparent;
          color: #9e9896;
          display: grid;
          place-items: center;
          cursor: pointer;
        }

        .wp-search-clear:hover {
          color: #fff;
          background: rgba(255, 255, 255, 0.07);
        }

        .wp-section-bar {
          margin: 18px 0 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }

        .wp-section-title {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          font-size: 11.5px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.1em;
          color: #9b9592;
        }

        .wp-title-grid {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          gap: 10px;
        }

        .wp-title-item {
          display: grid;
          grid-template-columns: 44px minmax(0, 1fr) auto;
          align-items: center;
          gap: 12px;
          padding: 8px 10px 8px 8px;
          border-radius: 13px;
          border: 1px solid rgba(255, 255, 255, 0.065);
          background: rgba(255, 255, 255, 0.028);
          color: #ece8dd;
          text-align: left;
          cursor: pointer;
          min-height: 76px;
          transition: background 0.16s ease, border-color 0.16s ease, transform 0.16s ease;
        }

        .wp-title-item:hover:not(:disabled) {
          background: rgba(255, 255, 255, 0.06);
          border-color: rgba(255, 255, 255, 0.16);
          transform: translateY(-1px);
        }

        .wp-title-item:disabled {
          opacity: 0.65;
          cursor: wait;
        }

        .wp-title-item.is-loading {
          border-color: rgba(215, 71, 85, 0.45);
          background: rgba(177, 34, 46, 0.14);
        }

        .wp-title-poster {
          position: relative;
          width: 44px;
          height: 62px;
          border-radius: 8px;
          overflow: hidden;
          background: #17171a;
          flex-shrink: 0;
        }

        .wp-title-poster img {
          width: 100%;
          height: 100%;
          object-fit: cover;
          display: block;
        }

        .wp-title-type {
          position: absolute;
          left: 3px;
          bottom: 3px;
          padding: 1px 4px;
          border-radius: 4px;
          background: rgba(8, 8, 8, 0.85);
          color: #ece8dd;
          font-size: 8.5px;
          font-weight: 700;
          letter-spacing: 0.06em;
        }

        .wp-title-info {
          min-width: 0;
          display: grid;
          gap: 3px;
        }

        .wp-title-info strong {
          font-size: 13.5px;
          font-weight: 650;
          line-height: 1.25;
          display: -webkit-box;
          -webkit-line-clamp: 2;
          -webkit-box-orient: vertical;
          overflow: hidden;
          color: #ece8dd;
        }

        .wp-title-info span {
          font-size: 11.5px;
          color: #88827f;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }

        .wp-host-action {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          height: 32px;
          padding: 0 9px;
          border-radius: 8px;
          background: rgba(177, 34, 46, 0.18);
          border: 1px solid rgba(215, 71, 85, 0.28);
          color: #ff99a4;
          font-size: 12px;
          font-weight: 650;
          white-space: nowrap;
        }

        @media (max-width: 1120px) and (min-width: 851px) {
          .wp-title-grid {
            grid-template-columns: 1fr;
          }
        }

        .wp-title-item:hover:not(:disabled) .wp-host-action {
          background: #a31624;
          border-color: #c93342;
          color: #ffffff;
        }

        .wp-title-skeleton {
          height: 78px;
          border-radius: 13px;
          background: rgba(255, 255, 255, 0.04);
          animation: wpPulse 1.4s ease-in-out infinite;
        }

        .wp-empty-results {
          padding: 36px 16px;
          text-align: center;
          color: #88827f;
          font-size: 14px;
          display: grid;
          gap: 12px;
          justify-items: center;
        }

        .wp-empty-results p {
          margin: 0;
        }

        .wp-spin {
          animation: wpSpin 0.85s linear infinite;
        }

        @keyframes wpSpin {
          to {
            transform: rotate(360deg);
          }
        }

        @keyframes wpPulse {
          0%,
          100% {
            opacity: 0.45;
          }
          50% {
            opacity: 0.9;
          }
        }

        @media (max-width: 900px) {
          .wp-stage-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 850px) {
          /* Header top bar is hidden on <=850px; clear bottom dock + safe area cleanly */
          .wp-lobby-shell {
            padding: max(22px, env(safe-area-inset-top)) 16px calc(130px + env(safe-area-inset-bottom));
          }

          .wp-header {
            flex-direction: column;
            align-items: flex-start;
            gap: 10px;
            margin-bottom: 14px;
          }

          .wp-header-main h1 {
            font-size: clamp(1.75rem, 7vw, 2.2rem);
            margin-bottom: 4px;
          }

          .wp-header-main p {
            font-size: 13.5px;
          }

          .wp-mobile-tabs {
            display: grid;
            grid-template-columns: repeat(2, minmax(0, 1fr));
            gap: 6px;
            padding: 4px;
            margin-bottom: 14px;
            border-radius: 14px;
            background: rgba(255, 255, 255, 0.045);
            border: 1px solid rgba(255, 255, 255, 0.085);
          }

          .wp-mobile-tab {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 7px;
            min-height: 44px;
            border: 1px solid transparent;
            border-radius: 10px;
            background: transparent;
            color: #9d9693;
            font-size: 13.5px;
            font-weight: 600;
            cursor: pointer;
            transition: background 0.16s ease, color 0.16s ease, border-color 0.16s ease;
          }

          .wp-mobile-tab.is-active {
            background: linear-gradient(135deg, rgba(163, 22, 36, 0.42), rgba(116, 13, 23, 0.28));
            border-color: rgba(215, 71, 85, 0.36);
            color: #ffffff;
          }

          .wp-card {
            padding: 18px 16px;
            border-radius: 18px;
          }

          .wp-join-form {
            margin-top: 14px;
            gap: 10px;
          }

          .wp-specs {
            margin-top: 16px;
            padding-top: 14px;
            gap: 10px;
          }

          .is-mobile-hidden {
            display: none;
          }

          .is-mobile-visible {
            display: block;
          }

          .wp-switch-host-link {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            gap: 6px;
            width: 100%;
            min-height: 44px;
            margin-top: 12px;
            border: 1px solid rgba(255, 255, 255, 0.08);
            border-radius: 12px;
            background: rgba(255, 255, 255, 0.03);
            color: #d6cfc8;
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
          }

          .wp-title-grid {
            grid-template-columns: 1fr;
          }

          .wp-paste-btn {
            min-height: 40px;
            height: 40px;
          }
        }
      `}</style>
    </div>
  );
}
