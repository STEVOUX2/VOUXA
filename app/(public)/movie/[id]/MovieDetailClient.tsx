'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import actionStyles from '@/components/ui/MediaActions.module.css';
import { useRouter, useSearchParams } from 'next/navigation';
import { addToWatchlist, removeFromWatchlist, checkWatchlist, logHistory, toggleFavorite, checkFavorite, createWatchParty } from '@/app/actions/user';
import { buildCineSrcWatchPartyUrl } from '@/lib/utils/cinesrc';
import { buildServerEmbedUrl } from '@/lib/utils/embedUrl';
import { usePlayerShield } from '@/lib/hooks/usePlayerShield';
import { readLocalContinueWatching, upsertLocalContinueWatching } from '@/lib/utils/continue-watching';
import { useHeroTrailer } from '@/lib/hooks/useHeroTrailer';
import { PlayerShieldNotice } from '@/components/ui/PlayerShieldNotice';
import { PlayerToolbar, ExitPlayerFullscreen, getVideoFitTransform, useFullscreenHudVisibility, type ExternalSubtitleOption, type VideoFitMode } from '@/components/ui/PlayerToolbar';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { AuthModal } from '@/components/ui/AuthModal';
import { DownloadModal } from '@/components/ui/DownloadModal';
import { AddToPlaylistModal } from '@/components/ui/AddToPlaylistModal';
import { CastStrip } from '@/components/ui/CastStrip';
import { MovieCard } from '@/components/ui/MovieCard';
import { AvengersDoomsdayTribute } from '@/components/tributes/AvengersDoomsdayTribute';
import { DunePartThreeTribute } from '@/components/tributes/DunePartThreeTribute';
import { filterReleasedMedia, getSpecialTributeType } from '@/lib/utils/releaseFilter';
import { resolveRegionalRelease } from '@/lib/utils/regionalRelease';
import dynamic from 'next/dynamic';

const ReviewSection = dynamic(
  () => import('@/components/ui/ReviewSection').then(mod => mod.ReviewSection),
  { loading: () => <div style={{ padding: '40px', textAlign: 'center', color: '#7E7E7E' }}>Loading reviews...</div> }
);

import { Sparkles, CheckCircle, AlertCircle } from 'lucide-react';

function pickMovieTrailer(videosData: any): string | null {
  const allVideos = (videosData?.results || []).filter((v: any) => v.site === 'YouTube');
  const pick =
    allVideos.find((v: any) => v.type === 'Trailer' && v.official) ||
    allVideos.find((v: any) => v.type === 'Trailer') ||
    allVideos.find((v: any) => v.type === 'Teaser' && v.official) ||
    allVideos[0];
  return pick?.key || null;
}

function mergeMovieWithTmdb(initialMovie: any, detail: any) {
  if (!detail) return initialMovie;
  if (!initialMovie) {
    return {
      id: detail.id.toString(),
      tmdb_id: detail.id,
      title: detail.title,
      overview: detail.overview,
      tagline: detail.tagline,
      poster_path: detail.poster_path,
      backdrop_path: detail.backdrop_path,
      release_date: detail.release_date,
      runtime: detail.runtime,
      vote_average: detail.vote_average,
      release_dates: detail.release_dates,
      genres: detail.genres?.map((g: any) => g.name) || [],
      cast: detail.credits?.cast?.slice(0, 15) || [],
    };
  }
  return {
    ...initialMovie,
    release_dates: detail.release_dates || initialMovie.release_dates,
    genres: detail.genres?.map((g: any) => g.name) || initialMovie.genres || [],
    cast: detail.credits?.cast?.slice(0, 15) || initialMovie.cast || [],
    runtime: detail.runtime || initialMovie.runtime,
    tagline: detail.tagline || initialMovie.tagline,
  };
}

export function MovieDetailClient({ initialMovie, initialTmdbDetail, initialSubtitles, initialServers = [], warningText, idParam, initialReviews = [], currentUserId, preferences, initialStartSeconds = 0 }: { initialMovie: any, initialTmdbDetail?: any, initialSubtitles: any[], initialServers?: any[], warningText?: string, idParam: string, initialReviews?: any[], currentUserId?: string, preferences?: any, initialStartSeconds?: number }) {
  const router = useRouter();
  const [movie, setMovie] = useState(() => mergeMovieWithTmdb(initialMovie, initialTmdbDetail));
  const [loading, setLoading] = useState(!initialMovie && !initialTmdbDetail);
  const [error, setError] = useState<string | null>(null);
  const [trailerKey, setTrailerKey] = useState<string | null>(() => pickMovieTrailer(initialTmdbDetail?.videos));
  const [similar, setSimilar] = useState<any[]>(() => filterReleasedMedia((initialTmdbDetail?.similar?.results || []).slice(0, 15)));
  const [watchMovie, setWatchMovie] = useState(false);
  const [selectedServerIndex, setSelectedServerIndex] = useState(0);
  const [isVirtualFullscreen, setIsVirtualFullscreen] = useState(false);
  const { hudVisible: fullscreenHudVisible, revealHud: revealFullscreenHud } = useFullscreenHudVisibility(isVirtualFullscreen);
  const [inWatchlist, setInWatchlist] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [watchlistLoading, setWatchlistLoading] = useState(true);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [watchPartyLoading, setWatchPartyLoading] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [showAuthMsg, setShowAuthMsg] = useState(false);
  const [showNotification, setShowNotification] = useState<{message: string, type: 'success' | 'error'} | null>(null);
  const [recommendations, setRecommendations] = useState<any[]>(() =>
    filterReleasedMedia((initialTmdbDetail?.recommendations?.results || []).map((m: any) => ({ ...m, media_type: 'movie' }))).slice(0, 20)
  );
  const {
    iframeRef,
    embedUrl: trailerEmbedUrl,
    muted,
    showTrailer,
    handleIframeLoad,
    toggleMute,
  } = useHeroTrailer(trailerKey, watchMovie);
  const playerIframeRef = useRef<HTMLIFrameElement>(null);
  const playerOverlayRef = useRef<HTMLDivElement>(null);
  const [videoFitMode, setVideoFitMode] = useState<VideoFitMode>(() => {
    if (typeof window === 'undefined') return 'fit';
    const saved = localStorage.getItem('vouxa_player_fit_mode');
    return saved === 'fill' || saved === 'zoom' ? saved : 'fit';
  });
  const cycleVideoFit = useCallback(() => {
    setVideoFitMode((prev) => {
      const next: VideoFitMode = prev === 'fit' ? 'fill' : prev === 'fill' ? 'zoom' : 'fit';
      try { localStorage.setItem('vouxa_player_fit_mode', next); } catch {}
      return next;
    });
  }, []);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  
  const showToast = (message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const searchParams = useSearchParams();
  const [startSeconds, setStartSeconds] = useState(initialStartSeconds);
  const [selectedExternalSubIndex, setSelectedExternalSubIndex] = useState(-1);
  const hasPlayerProgressRef = useRef(false);
  const lastCwSaveRef = useRef(0);
  const lastRemoteSaveRef = useRef(0);

  const externalSubOptions: ExternalSubtitleOption[] = useMemo(
    () =>
      (initialSubtitles || [])
        .map((s: any) => ({ ...s, resolvedUrl: s?.file_url || s?.url }))
        .filter((s: any) => typeof s?.resolvedUrl === 'string' && s.resolvedUrl.startsWith('http'))
        .map((s: any) => ({ id: s.id, label: s.language || 'Subtitle', url: s.resolvedUrl })),
    [initialSubtitles]
  );

  const selectedExternalSub =
    selectedExternalSubIndex >= 0 ? externalSubOptions[selectedExternalSubIndex] ?? null : null;

  const siteLogoUrl = useMemo(() => {
    const base = process.env.NEXT_PUBLIC_SITE_URL || '';
    if (base.startsWith('https://')) return `${base.replace(/\/$/, '')}/icon.png`;
    return null;
  }, []);

  const playerEmbedUrl = useMemo(() => {
    const server = initialServers[selectedServerIndex];
    if (!server || !movie) return '';
    return buildServerEmbedUrl(server, {
      id: movie.tmdb_id || movie.id,
      mediaType: 'movie',
      startSeconds,
      externalSub: selectedExternalSub,
      logoUrl: siteLogoUrl,
      defaultQuality: preferences?.default_quality,
      preferredLang: preferences?.language,
    });
  }, [initialServers, selectedServerIndex, movie, startSeconds, selectedExternalSub, siteLogoUrl, preferences]);

  const handlePlayerProgress = useCallback(
    ({ currentTime, duration: playerDuration }: { currentTime: number; duration: number }) => {
      if (!movie || currentTime <= 0) return;
      hasPlayerProgressRef.current = true;
      const now = Date.now();
      const exactSec = Math.floor(currentTime);
      const tmdbIdInt = parseInt(movie?.tmdb_id || idParam);

      if (now - lastCwSaveRef.current >= 5000) {
        lastCwSaveRef.current = now;
        upsertLocalContinueWatching({
          tmdbId: tmdbIdInt,
          mediaType: 'movie',
          title: movie.title,
          posterPath: movie.poster_path,
          runtime: exactSec,
          duration: movie.runtime || (playerDuration > 0 ? Math.round(playerDuration / 60) : 0),
          watchedAt: now,
        });
      }

      if (now - lastRemoteSaveRef.current >= 15000) {
        lastRemoteSaveRef.current = now;
        import('@/app/actions/user').then(({ saveExactTime }) => {
          saveExactTime(movie.tmdb_id || movie.id, 'movie', exactSec);
        });
      }
    },
    [movie, idParam]
  );

  const {
    shieldEnabled,
    toggleShield,
    iframeProps: playerIframeProps,
    iframeKeySuffix,
    capabilities,
    canRemoteControl,
    isPlaying,
    isMuted: isPlayerMuted,
    playbackRate,
    togglePlayPause,
    seekBy,
    toggleMute: togglePlayerMute,
    changeSpeed,
    redirectNotice,
    dismissRedirectNotice,
  } = usePlayerShield({
    active: watchMovie,
    embedUrl: playerEmbedUrl,
    iframeRef: playerIframeRef,
    onProgress: handlePlayerProgress,
  });

  const tributeType = getSpecialTributeType(movie || { id: idParam, tmdb_id: idParam });
  const isTributePreRelease = useMemo(() => {
    if (!tributeType || !movie) return false;
    const resolved = resolveRegionalRelease(
      movie,
      null,
      tributeType === 'doomsday'
        ? { IN: '2026-12-17', US: '2026-12-18', GB: '2026-12-16', AU: '2026-12-16', DE: '2026-12-16', FR: '2026-12-16', JP: '2026-12-18' }
        : { IN: '2026-12-18', US: '2026-12-18', GB: '2026-12-18', AU: '2026-12-16', DE: '2026-12-17', FR: '2026-12-16', JP: '2026-12-18' }
    );
    return !resolved.isReleased;
  }, [tributeType, movie]);

  useEffect(() => {
    if (isTributePreRelease) return;
    if (searchParams && searchParams.get('play') === 'true') {
      if (currentUserId) {
        setWatchMovie(true);
      } else {
        setShowAuthMsg(true);
      }
    }
  }, [searchParams, currentUserId, isTributePreRelease]);

  useEffect(() => {
    if (initialStartSeconds > 0) {
      setStartSeconds((prev) => Math.max(prev, initialStartSeconds));
    }
    try {
      const list = readLocalContinueWatching();
      const tmdbIdInt = parseInt(movie?.tmdb_id || idParam);
      const found = list.find((i: any) => i.tmdbId === tmdbIdInt && i.mediaType === 'movie');
      if (found && found.runtime > 0) {
        setStartSeconds(Math.floor(Math.max(found.runtime, initialStartSeconds)));
      }
    } catch (e) {
      console.error(e);
    }
  }, [movie, idParam, initialStartSeconds]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsVirtualFullscreen(false);
        if (document.fullscreenElement && document.exitFullscreen) {
          document.exitFullscreen().catch(() => {});
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, []);

  useEffect(() => {
    const syncFullscreen = () => {
      if (!document.fullscreenElement) {
        setIsVirtualFullscreen(false);
        screen.orientation?.unlock?.();
      }
    };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);

  const enterFullscreen = () => {
    setIsVirtualFullscreen(true);
    const targetEl = playerOverlayRef.current || document.documentElement;
    if (targetEl.requestFullscreen) {
      targetEl.requestFullscreen().then(() => {
        const orientation: any = screen.orientation;
        if (orientation && orientation.lock) {
          orientation.lock('landscape').catch(() => {});
        }
      }).catch(() => {});
    }
  };

  const exitFullscreen = () => {
    setIsVirtualFullscreen(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().then(() => {
        const orientation: any = screen.orientation;
        if (orientation && orientation.unlock) {
          orientation.unlock();
        }
      }).catch(() => {});
    }
  };

  const handlePlay = () => {
    setWatchMovie(true);
  };

  const tmdbId = Number(movie?.tmdb_id) || Number(movie?.id) || parseInt(idParam, 10);

  const handleWatchlistToggle = async () => {
    if (watchlistLoading || !movie) return;
    if (!currentUserId) { setAuthOpen(true); return; }
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      showToast('Unable to identify movie ID.', 'error');
      return;
    }
    setWatchlistLoading(true);
    try {
      if (inWatchlist) {
        const res = await removeFromWatchlist(tmdbId, 'movie');
        if (res.success) {
          setInWatchlist(false);
          showToast('Removed from My List', 'success');
        } else if (res.error?.toLowerCase().includes('logged in')) {
          setAuthOpen(true);
        } else if (res.error) {
          showToast(res.error, 'error');
        }
      } else {
        const res = await addToWatchlist(tmdbId, 'movie');
        if (res.success) {
          setInWatchlist(true);
          showToast('Added to My List', 'success');
        } else if (res.error?.toLowerCase().includes('logged in')) {
          setAuthOpen(true);
        } else if (res.error) {
          showToast(res.error, 'error');
        }
      }
    } catch {
      showToast('Failed to update My List.', 'error');
    } finally {
      setWatchlistLoading(false);
    }
  };

  const handleFavoriteToggle = async () => {
    if (!movie || favoriteLoading) return;
    if (!currentUserId) { setAuthOpen(true); return; }
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      showToast('Unable to identify movie ID.', 'error');
      return;
    }
    setFavoriteLoading(true);
    try {
      const res = await toggleFavorite(tmdbId, 'movie', movie.title, movie.poster_path || '');
      if ('error' in res && res.error) {
        if (res.error.toLowerCase().includes('logged in')) setAuthOpen(true);
        else showToast(res.error, 'error');
      } else if ('action' in res) {
        const added = res.action === 'added';
        setIsFavorite(added);
        showToast(added ? 'Added to Favorites' : 'Removed from Favorites', 'success');
      }
    } catch {
      showToast('Failed to update Favorites.', 'error');
    } finally {
      setFavoriteLoading(false);
    }
  };

  const handleWatchParty = async () => {
    if (!movie || !currentUserId) { setAuthOpen(true); return; }
    setWatchPartyLoading(true);
    const tmdbId = Number(movie.tmdb_id) || Number(movie.id) || parseInt(idParam);
    const serverUrl = buildCineSrcWatchPartyUrl('movie', tmdbId, initialServers);
    const res = await createWatchParty(tmdbId, 'movie', movie.title, movie.poster_path || '', serverUrl);
    setWatchPartyLoading(false);
    if ('roomCode' in res && res.roomCode) {
      window.open(`/watch-party/${res.roomCode}`, '_blank');
    } else if ('error' in res) {
      showToast(res.error || 'An error occurred', 'error');
    }
  };

  useEffect(() => {
    let interval: NodeJS.Timeout;
    const tmdbIdInt = parseInt(movie?.tmdb_id || idParam);

    if (watchMovie && movie) {
      document.body.style.overflow = 'hidden';

      let currentSeconds = 0;

      const saveToLocal = (secondsWatched: number) => {
        currentSeconds = upsertLocalContinueWatching({
          tmdbId: tmdbIdInt,
          mediaType: 'movie',
          title: movie.title,
          posterPath: movie.poster_path,
          runtime: secondsWatched,
          duration: movie.runtime || 0,
          incrementRuntime: true,
        });
      };

      // Initial tracking trigger
      saveToLocal(0);

      // Log to watch history when user starts watching
      import('@/app/actions/user').then(({ logHistory }) => {
        logHistory(movie.tmdb_id || movie.id, 'movie', 0, movie.title, movie.poster_path, movie.runtime || 0);
      });
      // Fallback timer only when the active server has not emitted live postMessage time updates yet.
      interval = setInterval(() => {
        if (hasPlayerProgressRef.current) return;
        saveToLocal(5);
        import('@/app/actions/user').then(({ saveExactTime }) => {
          saveExactTime(movie.tmdb_id || movie.id, 'movie', currentSeconds);
        });
      }, 5000);
    } else {
      document.body.style.overflow = '';
    }
    return () => { 
      document.body.style.overflow = ''; 
      if (interval) clearInterval(interval);
    };
  }, [watchMovie, movie]);

  // Check initial watchlist & favorite status using canonical TMDB ID
  useEffect(() => {
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      setWatchlistLoading(false);
      return;
    }
    if (!currentUserId) {
      setInWatchlist(false);
      setIsFavorite(false);
      setWatchlistLoading(false);
      return;
    }

    let cancelled = false;
    setWatchlistLoading(true);
    Promise.all([
      checkWatchlist(tmdbId, 'movie'),
      checkFavorite(tmdbId, 'movie'),
    ])
      .then(([wlRes, favRes]) => {
        if (cancelled) return;
        setInWatchlist(!!wlRes.inWatchlist);
        if ('isFavorite' in favRes) setIsFavorite(!!favRes.isFavorite);
      })
      .finally(() => {
        if (!cancelled) setWatchlistLoading(false);
      });

    return () => { cancelled = true; };
  }, [tmdbId, currentUserId]);

  useEffect(() => {
    if (initialTmdbDetail) return;

    async function fetchAll() {
      try {
        const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
        if (!KEY) throw new Error('Missing TMDB key');

        const targetTmdbId = initialMovie?.tmdb_id ? Number(initialMovie.tmdb_id) : parseInt(idParam, 10);
        if (!Number.isInteger(targetTmdbId) || targetTmdbId <= 0) throw new Error('Invalid movie ID');

        const res = await fetch(
          `https://api.tmdb.org/3/movie/${targetTmdbId}?api_key=${KEY}&append_to_response=credits,videos,similar,recommendations,release_dates&language=en-US`
        );
        const detail = await res.json();

        const key = pickMovieTrailer(detail?.videos);
        if (key) setTrailerKey(key);
        setSimilar(filterReleasedMedia((detail?.similar?.results || []).slice(0, 15)));
        setRecommendations(filterReleasedMedia((detail?.recommendations?.results || []).map((m: any) => ({ ...m, media_type: 'movie' }))).slice(0, 20));
        setMovie((prev: any) => mergeMovieWithTmdb(prev || initialMovie, detail));
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchAll();
  }, [idParam, initialMovie, initialTmdbDetail]);

  if (loading) {
    return <VouxaLoader fullScreen={true} />;
  }

  if (error || !movie) {
    return (
      <div style={{ background: '#080808', minHeight: '100vh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: '20px' }}>
        <p style={{ color: '#7E7E7E', fontFamily: 'Inter, sans-serif' }}>Movie not found.</p>
        <Link href="/" style={{ color: '#ECE8DD', fontFamily: 'Inter, sans-serif', fontSize: '14px', textDecoration: 'none', border: '1px solid rgba(255,255,255,0.1)', padding: '8px 20px', borderRadius: '8px' }}>← Back Home</Link>
      </div>
    );
  }

  const cast    = movie.cast   ? (typeof movie.cast   === 'string' ? JSON.parse(movie.cast)   : movie.cast)   : [];
  const genres  = movie.genres ? (typeof movie.genres === 'string' ? JSON.parse(movie.genres) : movie.genres) : [];
  const year    = movie.release_date ? new Date(movie.release_date).getFullYear() : '';
  const runtime = movie.runtime ? `${Math.floor(movie.runtime / 60)}h ${movie.runtime % 60}m` : '';
  const backdropUrl = movie.backdrop_path ? `https://image.tmdb.org/t/p/original${movie.backdrop_path}` : '';

  if (isTributePreRelease && tributeType) {
    const TributeComponent =
      tributeType === 'doomsday' ? AvengersDoomsdayTribute : DunePartThreeTribute;
    return (
      <>
        <TributeComponent
          movie={movie}
          cast={cast}
          trailerKey={trailerKey}
          inWatchlist={inWatchlist}
          watchlistLoading={watchlistLoading}
          isFavorite={isFavorite}
          onToggleWatchlist={handleWatchlistToggle}
          onToggleFavorite={handleFavoriteToggle}
          onOpenPlaylist={() => {
            if (!currentUserId) {
              setAuthOpen(true);
              return;
            }
            setPlaylistOpen(true);
          }}
          onBack={() => router.back()}
        />
        <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
        {movie && Number.isInteger(tmdbId) && tmdbId > 0 && (
          <AddToPlaylistModal
            isOpen={playlistOpen}
            onClose={() => setPlaylistOpen(false)}
            item={{
              id: tmdbId,
              mediaType: 'movie',
              title: movie.title || 'Untitled',
              posterPath: movie.poster_path || null,
            }}
            onNotify={showToast}
          />
        )}
        {toast && (
          <div
            className="detail-toast"
            style={{
              position: 'fixed',
              bottom: '32px',
              right: '32px',
              zIndex: 1000,
              background: toast.type === 'error' ? 'rgba(123,16,22,0.92)' : 'rgba(15,15,15,0.92)',
              border: toast.type === 'error' ? '1px solid rgba(239,68,68,0.3)' : '1px solid rgba(255,255,255,0.08)',
              color: '#F2F2F0',
              padding: '14px 24px',
              borderRadius: '12px',
              boxShadow: '0 12px 40px rgba(0,0,0,0.5)',
              backdropFilter: 'blur(10px)',
              fontFamily: 'Inter, sans-serif',
              fontSize: '13px',
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
            }}
          >
            {toast.type === 'error' ? <AlertCircle size={16} style={{ color: '#ff6b6b' }} /> : <CheckCircle size={16} style={{ color: '#22c55e' }} />}
            {toast.message}
          </div>
        )}
      </>
    );
  }

  return (
    <>
    <style>{`
      @media (max-width: 1023px) {
        .detail-hero-content { padding: 0 32px 40px 32px !important; }
        .detail-section { padding: 48px 32px 0 !important; }
        .detail-reviews { padding: 0 32px 64px !important; }
        .detail-cast { grid-template-columns: repeat(2, 1fr) !important; }
        .player-header { padding: 16px 24px !important; }
      }
      .detail-hero-box { height: 100vh; height: 100dvh; min-height: 540px; }
      @media (max-width: 850px) {
        .detail-hero-box { min-height: min(465px, 62dvh) !important; height: auto !important; display: flex !important; align-items: flex-end !important; }
        .detail-hero-content { position: relative !important; bottom: auto !important; width: 100%; padding: 84px 14px 18px 14px !important; }
        .detail-hero-title { font-size: clamp(1.65rem, 6.8vw, 2.3rem) !important; margin-bottom: 8px !important; }
        .detail-section { padding: 22px 14px 0 !important; }
        .detail-reviews { padding: 22px 14px calc(108px + env(safe-area-inset-bottom)) !important; }
        .detail-cast { grid-template-columns: 1fr !important; }
        .detail-recs { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 14px 9px !important; }
        .detail-buttons { gap: 6px !important; }
        .detail-back-btn, .detail-mute-btn { top: max(14px, env(safe-area-inset-top)) !important; width: 38px !important; height: 38px !important; }
        .detail-back-btn { left: 14px !important; }
        .detail-mute-btn { right: 14px !important; }
        .detail-toast { bottom: calc(96px + env(safe-area-inset-bottom)) !important; left: 14px !important; right: 14px !important; text-align: center; }
        .player-header { padding: 12px 16px !important; flex-wrap: wrap !important; gap: 12px 0 !important; flex-direction: row !important; background: rgba(10,10,10,0.35) !important; backdrop-filter: blur(24px) !important; -webkit-backdrop-filter: blur(24px) !important; border-bottom: 1px solid rgba(255,255,255,0.08) !important; box-shadow: 0 4px 30px rgba(0, 0, 0, 0.1) !important; }
        .player-header-center { position: static !important; transform: none !important; width: 100% !important; margin-top: 4px !important; order: 3; }
        .player-header-left { flex: 1; min-width: 0; }
        .player-header > button { order: 2; margin-left: auto; }
      }
    `}</style>
    <div className="detail-layout" style={{ background: '#080808', minHeight: '100dvh', fontFamily: 'Inter, system-ui, sans-serif' }}>

      <div className="detail-hero-box" style={{ position: 'relative', width: '100%', overflow: 'hidden', isolation: 'isolate' }}>

        {backdropUrl && (
          <div style={{
            position: 'absolute', inset: 0,
            zIndex: 0,
            backgroundImage: `url(${backdropUrl})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center 25%',
          }} />
        )}

        {trailerKey && trailerEmbedUrl && (
          <div style={{ 
            position: 'absolute', inset: 0, zIndex: 0, overflow: 'hidden', background: '#000',
            opacity: showTrailer ? 1 : 0, transition: 'opacity 1s ease-in-out',
            pointerEvents: 'none',
          }}>
            <iframe
              ref={iframeRef}
              onLoad={handleIframeLoad}
              src={trailerEmbedUrl}
              tabIndex={-1}
              aria-hidden="true"
              style={{
                position: 'absolute',
                top: '50%', left: '50%',
                width: 'max(100vw, 177.8vh)',
                height: 'max(100vh, 56.25vw)',
                transform: 'translate(-50%, -50%) scale(1.35)',
                border: 'none',
                pointerEvents: 'none',
              }}
              allow="autoplay; encrypted-media"
            />
            <div style={{
              position: 'absolute', inset: 0, zIndex: 2,
              background: 'transparent',
            }} />
          </div>
        )}

        <div style={{ position: 'absolute', inset: 0, zIndex: 1, background: 'linear-gradient(to right, rgba(8,8,8,0.92) 0%, rgba(8,8,8,0.55) 50%, rgba(8,8,8,0.08) 100%)' }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '320px', zIndex: 1, background: 'linear-gradient(to top, #080808 0%, transparent 100%)' }} />
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '180px', zIndex: 1, background: 'linear-gradient(to bottom, rgba(8,8,8,0.75) 0%, transparent 100%)' }} />

        <button
          className="detail-back-btn"
          onClick={() => router.back()}
          style={{
            position: 'absolute', top: '104px', left: '32px', zIndex: 200,
            width: '42px', height: '42px', borderRadius: '50%',
            background: 'rgba(8,8,8,0.85)',
            border: '1px solid rgba(255,255,255,0.15)',
            backdropFilter: 'blur(12px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', color: '#F2F2F0',
            transition: 'background 0.2s, border-color 0.2s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(30,30,30,0.95)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(8,8,8,0.85)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'; }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6"/>
          </svg>
        </button>

        {trailerKey && (
          <button
            className="detail-mute-btn"
            onClick={toggleMute}
            style={{
              position: 'absolute', top: '104px', right: '32px', zIndex: 200,
              width: '42px', height: '42px', borderRadius: '50%',
              background: 'rgba(8,8,8,0.85)',
              border: `1px solid ${muted ? 'rgba(255,255,255,0.15)' : 'rgba(123,16,22,0.6)'}`,
              backdropFilter: 'blur(12px)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer',
              color: muted ? '#7E7E7E' : '#ECE8DD',
              transition: 'background 0.2s, border-color 0.2s, color 0.2s',
            }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(30,30,30,0.95)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(8,8,8,0.85)'; }}
            title={muted ? 'Unmute' : 'Mute'}
          >
            {muted ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                <line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/>
                <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
              </svg>
            )}
          </button>
        )}

        <div className="detail-hero-content" style={{
          position: 'absolute', bottom: 0, left: 0, right: 0,
          zIndex: 20,
          padding: '0 64px 52px 64px',
        }}>
          <h1 className="detail-hero-title" style={{
            fontFamily: 'var(--font-display), Georgia, serif',
            fontWeight: 700, fontSize: '4.25rem',
            lineHeight: 0.98, letterSpacing: '-0.025em',
            color: '#ECE8DD',
            margin: '0 0 18px 0',
            textShadow: '0 4px 40px rgba(0,0,0,0.7)',
            maxWidth: '720px',
          }}>
            {movie.title}
          </h1>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '16px', flexWrap: 'wrap' }}>
            {Number(movie.vote_average) > 0 && (
              <>
                <span style={{ color: '#C8A96A', fontWeight: 600, fontSize: '14px' }}>★ {Number(movie.vote_average).toFixed(1)}</span>
                <span style={{ color: '#5A5651' }}>·</span>
              </>
            )}
            {year && <span style={{ color: '#D8CFBE', fontSize: '14px', fontWeight: 500 }}>{year}</span>}
            {runtime && <><span style={{ color: '#5A5651' }}>·</span><span style={{ color: '#9E9890', fontSize: '14px' }}>{runtime}</span></>}
            {genres.slice(0, 3).map((g: string) => (
              <span key={g} style={{ color: '#9E9890', fontSize: '14px' }}>
                <span style={{ color: '#5A5651', marginRight: '10px' }}>·</span>{g}
              </span>
            ))}
          </div>

          <p style={{
            color: '#B9B9B9', fontSize: '14px', lineHeight: 1.65,
            maxWidth: '560px', marginBottom: '28px',
            display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
          }}>
            {movie.overview}
          </p>

          <div className={`detail-buttons ${actionStyles.actions}`} style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {/* Play Button */}
            <button className={actionStyles.play}
              onClick={() => {
                if (!currentUserId) { setShowAuthMsg(true); return; }
                setWatchMovie(true);
              }} 
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                background: '#F2F2F0', color: '#080808', fontWeight: 700, fontSize: '16px',
                height: '54px', padding: '0 48px', borderRadius: '999px', border: 'none', cursor: 'pointer', whiteSpace: 'nowrap',
                boxShadow: '0 4px 16px rgba(0,0,0,0.4)', transition: 'all 0.2s',
              }}
              onMouseEnter={e => { e.currentTarget.style.opacity='0.88'; e.currentTarget.style.transform='translateY(-1px)'; }}
              onMouseLeave={e => { e.currentTarget.style.opacity='1'; e.currentTarget.style.transform='translateY(0)'; }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="#080808"><path d="M8 5v14l11-7z"/></svg>
              <span>Play</span>
            </button>

            {/* Watchlist Toggle */}
            <button className={actionStyles.secondary} onClick={handleWatchlistToggle} style={{
              width: '42px', height: '42px', borderRadius: '50%', flexShrink: 0,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: inWatchlist ? '#7B1016' : 'rgba(255,255,255,0.06)', 
              border: inWatchlist ? '1px solid #7B1016' : '1px solid rgba(255,255,255,0.15)',
              cursor: watchlistLoading ? 'wait' : 'pointer', 
              color: '#F2F2F0', backdropFilter: 'blur(16px)',
              transition: 'all 0.2s',
              opacity: watchlistLoading ? 0.7 : 1,
            }}
              onMouseEnter={e => { 
                if(!inWatchlist && !watchlistLoading) {
                  e.currentTarget.style.background='rgba(255,255,255,0.15)'; 
                  e.currentTarget.style.borderColor='rgba(255,255,255,0.3)';
                }
              }}
              onMouseLeave={e => { 
                if(!inWatchlist && !watchlistLoading) {
                  e.currentTarget.style.background='rgba(255,255,255,0.06)'; 
                  e.currentTarget.style.borderColor='rgba(255,255,255,0.15)';
                }
              }}
              title={inWatchlist ? "Remove from Watchlist" : "Add to Watchlist"}
            >
              {inWatchlist ? (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              ) : (
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
                  <line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>
                </svg>
              )}
            <span className={actionStyles.mobileName}>My List</span>
</button>

            {/* Favorite Heart Button */}
            <button className={actionStyles.secondary} onClick={handleFavoriteToggle} style={{
              width: '42px', height: '42px', borderRadius: '50%', flexShrink: 0,
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              background: isFavorite ? 'rgba(255,107,107,0.15)' : 'rgba(255,255,255,0.06)',
              border: isFavorite ? '1px solid rgba(255,107,107,0.5)' : '1px solid rgba(255,255,255,0.15)',
              cursor: 'pointer', color: isFavorite ? '#ff6b6b' : '#7E7E7E',
              backdropFilter: 'blur(16px)', transition: 'all 0.25s',
            }}
              onMouseEnter={e => { if (!isFavorite) { e.currentTarget.style.background = 'rgba(255,107,107,0.1)'; e.currentTarget.style.borderColor = 'rgba(255,107,107,0.3)'; e.currentTarget.style.color = '#ff6b6b'; } }}
              onMouseLeave={e => { if (!isFavorite) { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#7E7E7E'; } }}
              title={isFavorite ? 'Remove from Favorites' : 'Add to Favorites'}
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill={isFavorite ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"/>
              </svg>
            <span className={actionStyles.mobileName}>Favorite</span>
</button>

            {/* Download Button */}
            <span className={actionStyles.slot}><button className={actionStyles.icon} aria-label="Download" onClick={() => setDownloadOpen(true)} style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0,
              background: 'rgba(15,15,15,0.85)', border: '1px solid rgba(255,255,255,0.14)',
              color: '#B9B9B9', fontWeight: 500, fontSize: '13px',
               cursor: 'pointer',
              backdropFilter: 'blur(8px)', whiteSpace: 'nowrap',

            }}
              onMouseEnter={e => { e.currentTarget.style.color='#F2F2F0'; e.currentTarget.style.borderColor='rgba(255,255,255,0.25)'; }}
              onMouseLeave={e => { e.currentTarget.style.color='#B9B9B9'; e.currentTarget.style.borderColor='rgba(255,255,255,0.14)'; }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
              <span className={actionStyles.name} aria-hidden="true">Download</span>
            </button></span>

            {/* Watch Party Button */}
            <span className={actionStyles.slot}><button className={actionStyles.icon} aria-label={watchPartyLoading ? 'Creating watch party' : 'Watch Party'} onClick={handleWatchParty} disabled={watchPartyLoading} style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0,
              background: 'rgba(123, 16, 22, 0.15)', border: '1px solid rgba(123, 16, 22, 0.45)',
              color: '#ff6b6b', fontWeight: 600, fontSize: '13px',
               cursor: watchPartyLoading ? 'not-allowed' : 'pointer',
              backdropFilter: 'blur(8px)', whiteSpace: 'nowrap',

            }}
              onMouseEnter={e => { if(!watchPartyLoading){ e.currentTarget.style.background='rgba(123, 16, 22, 0.35)'; } }}
              onMouseLeave={e => { if(!watchPartyLoading){ e.currentTarget.style.background='rgba(123, 16, 22, 0.15)'; } }}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <rect x="2" y="2" width="20" height="20" rx="2.18" ry="2.18"/>
                <line x1="7" y1="2" x2="7" y2="22"/>
                <line x1="17" y1="2" x2="17" y2="22"/>
                <line x1="2" y1="12" x2="22" y2="12"/>
                <line x1="2" y1="7" x2="7" y2="7"/>
                <line x1="2" y1="17" x2="7" y2="17"/>
                <line x1="17" y1="17" x2="22" y2="17"/>
                <line x1="17" y1="7" x2="22" y2="7"/>
              </svg>
              <span className={actionStyles.name} aria-hidden="true">{watchPartyLoading ? 'Creating...' : 'Watch Party'}</span>
            </button></span>

            {/* Save to Playlist Button */}
            <span className={actionStyles.slot}><button
              className={actionStyles.icon}
              aria-label="Save to Playlist"
              onClick={() => {
                if (!currentUserId) { setAuthOpen(true); return; }
                setPlaylistOpen(true);
              }}
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0,
                background: 'rgba(15,15,15,0.85)', border: '1px solid rgba(255,255,255,0.14)',
                color: '#B9B9B9', fontWeight: 500, fontSize: '13px',
                cursor: 'pointer', backdropFilter: 'blur(8px)', whiteSpace: 'nowrap',
              }}
              onMouseEnter={e => { e.currentTarget.style.color='#F2F2F0'; e.currentTarget.style.borderColor='rgba(255,255,255,0.25)'; }}
              onMouseLeave={e => { e.currentTarget.style.color='#B9B9B9'; e.currentTarget.style.borderColor='rgba(255,255,255,0.14)'; }}
              title="Save to Playlist"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 12H3"/><path d="M16 6H3"/><path d="M16 18H3"/><path d="M18 9v6"/><path d="M21 12h-6"/>
              </svg>
              <span className={actionStyles.name} aria-hidden="true">Playlist</span>
            </button></span>


          </div>
        </div>
      </div>
      {watchMovie && (
        <div
          ref={playerOverlayRef}
          onPointerDownCapture={isVirtualFullscreen ? revealFullscreenHud : undefined}
          style={{
            position: 'fixed', inset: 0, width: '100vw', height: '100dvh', zIndex: 9999, background: '#000',
            display: 'flex', flexDirection: 'column', overflow: 'hidden',
          }}
        >
          {!isVirtualFullscreen && <PlayerToolbar
            title={movie.title}
            servers={initialServers} selectedServer={selectedServerIndex}
            onServerChange={setSelectedServerIndex} onClose={() => setWatchMovie(false)}
            onFullscreen={enterFullscreen} warningText={warningText}
            shieldEnabled={shieldEnabled} onToggleShield={toggleShield}
            capabilities={capabilities}
            canRemoteControl={canRemoteControl} isPlaying={isPlaying} isMuted={isPlayerMuted} playbackRate={playbackRate}
            onTogglePlayPause={togglePlayPause} onSeekBy={seekBy} onToggleMute={togglePlayerMute} onChangeSpeed={changeSpeed}
            showExternalSubs={capabilities.supportsExternalSubs && externalSubOptions.length > 0}
            externalSubtitles={externalSubOptions}
            selectedExternalSubIndex={selectedExternalSubIndex}
            onChangeExternalSub={setSelectedExternalSubIndex}
            videoFitMode={videoFitMode}
            onCycleVideoFit={cycleVideoFit}
          />}
          {!isVirtualFullscreen && (
            <PlayerShieldNotice message={redirectNotice} onEnableShield={toggleShield} onDismiss={dismissRedirectNotice} />
          )}
          <div style={{ flex: 1, minHeight: 0, backgroundColor: '#000', width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
            {isVirtualFullscreen && (
              <ExitPlayerFullscreen
                onExit={exitFullscreen}
                videoFitMode={videoFitMode}
                onCycleVideoFit={cycleVideoFit}
                hudVisible={fullscreenHudVisible}
                onRevealHud={revealFullscreenHud}
              />
            )}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 0 }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', border: '2px solid rgba(123,16,22,0.2)', borderTop: '2px solid #7B1016', animation: 'spin 1s linear infinite' }} />
            </div>
            <iframe
              ref={playerIframeRef}
              data-vouxa-player="true"
              key={`${selectedServerIndex}-${iframeKeySuffix}-${selectedExternalSubIndex}`}
              title={`Watch ${movie.title}`}
              src={playerEmbedUrl}
              width="100%" height="100%"
              frameBorder="0"
              allowFullScreen={true}
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              {...playerIframeProps}
              style={{
                border: 'none',
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                display: 'block',
                zIndex: 1,
                transform: getVideoFitTransform(videoFitMode),
                transformOrigin: 'center center',
                transition: 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            />
          </div>
        </div>
      )}

      {cast.length > 0 && (
        <section className="detail-section" style={{ padding: '52px 64px 0' }}>
          <CastStrip cast={cast} />
        </section>
      )}


      {/* Editorial Recommendations */}
      {recommendations.length > 0 && (
        <section className="detail-section" style={{ padding: '52px 64px 48px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '22px', paddingBottom: '10px', borderBottom: '1px solid rgba(236,232,221,0.08)' }}>
            <span style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#8E8882' }}>Companion Viewing</span>
            <h2 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontWeight: 600, fontSize: 'clamp(1.25rem, 2.2vw, 1.55rem)', color: '#ECE8DD', margin: 0, letterSpacing: '-0.02em' }}>You May Like</h2>
          </div>
          <div className="detail-recs" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(170px, 1fr))', gap: '20px 16px' }}>
            {recommendations.map((m: any, idx: number) => (
              <MovieCard key={m.id} movie={{ ...m, media_type: 'movie' }} index={idx % 12} variant="portrait" gridMode={true} />
            ))}
          </div>
        </section>
      )}

      {/* ════════ REVIEWS ════════ */}
      <section className="detail-reviews" style={{ padding: '0 64px 80px' }}>
        <ReviewSection
          itemId={Number(movie?.tmdb_id) || Number(movie?.id) || parseInt(idParam)}
          mediaType="movie"
          initialReviews={initialReviews}
          currentUserId={currentUserId}
        />
      </section>

      {/* Modals */}
      <DownloadModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        tmdbId={movie.tmdb_id || movie.id}
        mediaType="movie"
        title={movie.title}
        year={year}
        servers={initialServers}
        extraSubtitles={initialSubtitles}
        defaultQuality={preferences?.default_quality}
        onPlayOnServer={(srvIdx) => {
          if (!currentUserId) {
            setShowAuthMsg(true);
            return;
          }
          setSelectedServerIndex(srvIdx);
          setWatchMovie(true);
        }}
      />
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
      {movie && Number.isInteger(tmdbId) && tmdbId > 0 && (
        <AddToPlaylistModal
          isOpen={playlistOpen}
          onClose={() => setPlaylistOpen(false)}
          item={{
            id: tmdbId,
            mediaType: 'movie',
            title: movie.title || 'Untitled',
            posterPath: movie.poster_path || null,
          }}
          onNotify={showToast}
        />
      )}

      {showAuthMsg && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(8,8,8,0.8)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'rgba(15,15,15,0.95)', border: '1px solid rgba(255,255,255,0.1)', padding: '32px', borderRadius: '16px', textAlign: 'center', maxWidth: '400px', width: '90%' }}>
            <h3 style={{ color: '#F2F2F0', fontSize: '20px', fontWeight: 700, marginBottom: '12px' }}>Sign In Required</h3>
            <p style={{ color: '#B9B9B9', fontSize: '14px', lineHeight: 1.5, marginBottom: '24px' }}>
              To watch movies, you need to sign in to your account.
            </p>
            <div style={{ display: 'flex', gap: '12px', justifyContent: 'center' }}>
              <button onClick={() => setShowAuthMsg(false)} style={{ padding: '10px 24px', borderRadius: '999px', background: 'transparent', color: '#F2F2F0', border: '1px solid rgba(255,255,255,0.2)', cursor: 'pointer', fontWeight: 600 }}>Cancel</button>
              <Link href="/auth/signin" style={{ padding: '10px 24px', borderRadius: '999px', background: '#F2F2F0', color: '#080808', textDecoration: 'none', fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                Go to Sign In
              </Link>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className="detail-toast" style={{
          position: 'fixed', bottom: '32px', right: '32px', zIndex: 1000,
          background: toast.type === 'error' ? 'rgba(123,16,22,0.92)' : 'rgba(15,15,15,0.92)',
          border: toast.type === 'error' ? '1px solid rgba(239,68,68,0.3)' : '1px solid rgba(255,255,255,0.08)',
          color: '#F2F2F0', padding: '14px 24px', borderRadius: '12px',
          boxShadow: '0 12px 40px rgba(0,0,0,0.5)', backdropFilter: 'blur(10px)',
          fontFamily: 'Inter, sans-serif', fontSize: '13px', fontWeight: 600,
          display: 'flex', alignItems: 'center', gap: '10px',
          animation: 'slideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)'
        }}>
          {toast.type === 'error' ? <AlertCircle size={16} style={{ color: '#ff6b6b' }} /> : <CheckCircle size={16} style={{ color: '#22c55e' }} />}
          {toast.message}
        </div>
      )}
    </div>
    </>
  );
}
