'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import actionStyles from '@/components/ui/MediaActions.module.css';
import { useRouter, useSearchParams } from 'next/navigation';
import { MovieCard } from '@/components/ui/MovieCard';
import Image from 'next/image';
import { PlayerToolbar, ExitPlayerFullscreen, getVideoFitTransform, useFullscreenHudVisibility, type VideoFitMode } from '@/components/ui/PlayerToolbar';
import { PlayerShieldNotice } from '@/components/ui/PlayerShieldNotice';
import { VouxaLoader } from '@/components/ui/VouxaLoader';
import { usePlayerShield } from '@/lib/hooks/usePlayerShield';
import { readLocalContinueWatching, upsertLocalContinueWatching } from '@/lib/utils/continue-watching';
import { useHeroTrailer } from '@/lib/hooks/useHeroTrailer';
import { AuthModal } from '@/components/ui/AuthModal';
import { DownloadModal } from '@/components/ui/DownloadModal';
import { AddToPlaylistModal } from '@/components/ui/AddToPlaylistModal';
import { ReviewSection } from '@/components/ui/ReviewSection';
import { CastStrip } from '@/components/ui/CastStrip';
import { addToWatchlist, removeFromWatchlist, checkWatchlist, toggleFavorite, checkFavorite, logHistory, createWatchParty } from '@/app/actions/user';
import { buildCineSrcWatchPartyUrl } from '@/lib/utils/cinesrc';
import { buildServerEmbedUrl } from '@/lib/utils/embedUrl';
import { resolveAnimeEpisodeTarget, type AnimeMalMapping } from '@/lib/utils/animeMal';
import { Sparkles, CheckCircle, AlertCircle } from 'lucide-react';

function pickTvTrailer(videosData: any): string | null {
  const allVideos = (videosData?.results || []).filter((v: any) => v.site === 'YouTube');
  const pick =
    allVideos.find((v: any) => v.type === 'Trailer' && v.official) ||
    allVideos.find((v: any) => v.type === 'Trailer') ||
    allVideos[0];
  return pick?.key || null;
}

export function TvDetailClient({ idParam, initialTv = null, initialEpisodes = [], currentUserId, viewerId, initialReviews = [], initialServers = [], animeMapping = null, warningText, preferences, initialStartSeconds = 0 }: { idParam: string, initialTv?: any, initialEpisodes?: any[], currentUserId?: string, viewerId?: string, initialReviews?: any[], initialServers?: any[], animeMapping?: AnimeMalMapping | null, warningText?: string, preferences?: any, initialStartSeconds?: number }) {
  const router = useRouter();
  const initialValidSeasons = (initialTv?.seasons || []).filter((s: any) => s.season_number > 0);
  const defaultSeason = initialValidSeasons[0]?.season_number ?? 1;

  const [tv, setTv] = useState<any>(initialTv);
  const [loading, setLoading] = useState(!initialTv);
  const [error, setError] = useState<string | null>(null);
  
  const [trailerKey, setTrailerKey] = useState<string | null>(() => pickTvTrailer(initialTv?.videos));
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

  // Episodes specific state
  const [seasons, setSeasons] = useState<any[]>(initialValidSeasons);
  const [selectedSeason, setSelectedSeason] = useState<number>(defaultSeason);
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [episodes, setEpisodes] = useState<any[]>(defaultSeason === 1 ? initialEpisodes : []);
  const [episodesLoading, setEpisodesLoading] = useState(false);
  const usedInitialEpisodesRef = useRef(defaultSeason === 1 && initialEpisodes.length > 0);
  const [searchQuery, setSearchQuery] = useState('');
  const [startSeconds, setStartSeconds] = useState(0);

  const [watchEpisode, setWatchEpisode] = useState<{s: number, e: number, name: string} | null>(null);
  const {
    iframeRef,
    embedUrl: trailerEmbedUrl,
    muted,
    showTrailer,
    handleIframeLoad,
    toggleMute,
  } = useHeroTrailer(trailerKey, !!watchEpisode);
  const [embedEpisode, setEmbedEpisode] = useState<{s: number, e: number} | null>(null);
  const [selectedServerIndex, setSelectedServerIndex] = useState(0);
  const [isVirtualFullscreen, setIsVirtualFullscreen] = useState(false);
  const { hudVisible: fullscreenHudVisible, revealHud: revealFullscreenHud } = useFullscreenHudVisibility(isVirtualFullscreen);
  const [animeVoice, setAnimeVoice] = useState<'sub' | 'dub'>('sub');
  const [cinesrcAutoSkip, setCinesrcAutoSkip] = useState(true);
  const [watchedEpisodes, setWatchedEpisodes] = useState<Record<string, boolean>>({});
  const [upNext, setUpNext] = useState<{ s: number; e: number; name: string; countdown: number } | null>(null);

  const hasPlayerProgressRef = useRef(false);
  const lastCwSaveRef = useRef(0);
  const lastRemoteSaveRef = useRef(0);

  const siteLogoUrl = useMemo(() => {
    const base = process.env.NEXT_PUBLIC_SITE_URL || '';
    if (base.startsWith('https://')) return `${base.replace(/\/$/, '')}/icon.png`;
    return null;
  }, []);

  const watchedStorageKey = tv?.id ? `vouxa_watched_tv_${viewerId || currentUserId || 'guest'}_${tv.id}` : null;

  const openEpisode = useCallback((s: number, e: number, name: string, reloadIframe = true) => {
    setUpNext(null);
    setWatchEpisode({ s, e, name });
    if (reloadIframe) {
      hasPlayerProgressRef.current = false;
      try {
        const list = readLocalContinueWatching();
        const found = list.find((i: any) => i.tmdbId === Number(tv?.id) && i.mediaType === 'tv');
        if (found && found.season === s && found.episode === e && found.runtime > 0) {
          setStartSeconds(Math.floor(found.runtime));
        } else {
          setStartSeconds(0);
        }
      } catch {
        setStartSeconds(0);
      }
      setEmbedEpisode({ s, e });
    }
  }, [tv?.id]);

  const markEpisodeWatched = useCallback(
    (s: number, e: number) => {
      if (!watchedStorageKey) return;
      const key = `s${s}e${e}`;
      setWatchedEpisodes((prev) => {
        if (prev[key]) return prev;
        const next = { ...prev, [key]: true };
        try {
          localStorage.setItem(watchedStorageKey, JSON.stringify(next));
        } catch {}
        return next;
      });
    },
    [watchedStorageKey]
  );

  // Hydrate locally tracked watched episodes for this series & active viewer profile.
  useEffect(() => {
    if (!watchedStorageKey) return;
    try {
      const raw = localStorage.getItem(watchedStorageKey);
      setWatchedEpisodes(raw ? JSON.parse(raw) : {});
    } catch {
      setWatchedEpisodes({});
    }
  }, [watchedStorageKey]);

  const activeServer = initialServers[selectedServerIndex];
  const playerEmbedUrl = useMemo(() => {
    if (!activeServer || !tv || !embedEpisode) return '';
    return buildServerEmbedUrl(activeServer, {
      id: tv.id,
      mediaType: 'tv',
      season: embedEpisode.s,
      episode: embedEpisode.e,
      startSeconds,
      animeMapping,
      animeVoice,
      cinesrcAutoSkip,
      logoUrl: siteLogoUrl,
      defaultQuality: preferences?.default_quality,
      preferredLang: preferences?.language,
      autoplayNext: preferences?.autoplay_next,
    });
  }, [activeServer, tv, embedEpisode, startSeconds, animeMapping, animeVoice, cinesrcAutoSkip, siteLogoUrl, preferences]);

  const findNextEpisode = useCallback(
    (curS: number, curE: number): { s: number; e: number; name: string } | null => {
      if (curS === selectedSeason && episodes.length > 0) {
        const nextInSeason = episodes.find((ep: any) => ep.episode_number === curE + 1);
        if (nextInSeason) {
          return { s: curS, e: nextInSeason.episode_number, name: nextInSeason.name || `Episode ${nextInSeason.episode_number}` };
        }
      }
      const curSeasonMeta = seasons.find((sn: any) => sn.season_number === curS);
      if (curSeasonMeta?.episode_count && curE < curSeasonMeta.episode_count) {
        return { s: curS, e: curE + 1, name: `Episode ${curE + 1}` };
      }
      const sortedSeasons = [...seasons].sort((a: any, b: any) => a.season_number - b.season_number);
      const nextSeason = sortedSeasons.find((sn: any) => sn.season_number > curS && (sn.episode_count ?? 1) > 0);
      if (nextSeason) {
        return { s: nextSeason.season_number, e: 1, name: `Season ${nextSeason.season_number} Episode 1` };
      }
      return null;
    },
    [episodes, selectedSeason, seasons]
  );

  const handlePlayerProgress = useCallback(
    ({ currentTime, duration: playerDuration }: { currentTime: number; duration: number }) => {
      if (!tv || !watchEpisode || currentTime <= 0) return;
      hasPlayerProgressRef.current = true;
      const now = Date.now();
      const exactSec = Math.floor(currentTime);
      const tmdbIdInt = parseInt(tv.id);

      if (playerDuration > 0 && currentTime / playerDuration >= 0.85) {
        markEpisodeWatched(watchEpisode.s, watchEpisode.e);
      }

      if (now - lastCwSaveRef.current >= 5000) {
        lastCwSaveRef.current = now;
        upsertLocalContinueWatching({
          tmdbId: tmdbIdInt,
          mediaType: 'tv',
          title: tv.name,
          posterPath: tv.poster_path,
          runtime: exactSec,
          duration: tv.episode_run_time?.[0] || (playerDuration > 0 ? Math.round(playerDuration / 60) : 45),
          season: watchEpisode.s,
          episode: watchEpisode.e,
          watchedAt: now,
        });
      }

      if (now - lastRemoteSaveRef.current >= 15000) {
        lastRemoteSaveRef.current = now;
        import('@/app/actions/user').then(({ saveExactTime }) => {
          saveExactTime(tv.id, 'tv', exactSec);
        });
      }
    },
    [tv, watchEpisode, markEpisodeWatched]
  );

  const handlePlayerEnded = useCallback(() => {
    if (!watchEpisode) return;
    markEpisodeWatched(watchEpisode.s, watchEpisode.e);
    if (preferences?.autoplay_next === false) return;
    const nextEp = findNextEpisode(watchEpisode.s, watchEpisode.e);
    if (nextEp) {
      setUpNext({ ...nextEp, countdown: 5 });
    }
  }, [watchEpisode, markEpisodeWatched, findNextEpisode, preferences]);

  const handlePlayerEpisodeChange = useCallback(
    ({ season, episode, internalNavigation }: { season: number; episode: number; internalNavigation?: boolean }) => {
      if (watchEpisode) markEpisodeWatched(watchEpisode.s, watchEpisode.e);
      const matchingEp = season === selectedSeason ? episodes.find((ep: any) => ep.episode_number === episode) : null;
      const label = matchingEp?.name || `Season ${season} Episode ${episode}`;
      openEpisode(season, episode, label, !internalNavigation);
    },
    [watchEpisode, markEpisodeWatched, selectedSeason, episodes, openEpisode]
  );

  // Up Next auto-advance countdown timer.
  useEffect(() => {
    if (!upNext) return;
    if (upNext.countdown <= 0) {
      setStartSeconds(0);
      openEpisode(upNext.s, upNext.e, upNext.name, true);
      return;
    }
    const timer = setTimeout(() => {
      setUpNext((prev) => (prev ? { ...prev, countdown: prev.countdown - 1 } : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [upNext, openEpisode]);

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
    active: !!watchEpisode,
    embedUrl: playerEmbedUrl,
    iframeRef: playerIframeRef,
    onProgress: handlePlayerProgress,
    onEnded: handlePlayerEnded,
    onEpisodeChange: handlePlayerEpisodeChange,
  });

  const canShowAnimeSubDub = useMemo(
    () =>
      Boolean(
        capabilities.supportsAnimeSubDub &&
          embedEpisode &&
          resolveAnimeEpisodeTarget(animeMapping, embedEpisode.s, embedEpisode.e)
      ),
    [capabilities.supportsAnimeSubDub, animeMapping, embedEpisode]
  );

  const searchParams = useSearchParams();

  useEffect(() => {
    if (searchParams && searchParams.get('play') === 'true') {
      if (!currentUserId) {
        setShowAuthMsg(true);
        return;
      }
      const s = parseInt(searchParams.get('s') || '1');
      const e = parseInt(searchParams.get('e') || '1');
      openEpisode(s, e, `Season ${s} Episode ${e}`, true);
    }
  }, [searchParams, openEpisode, currentUserId]);

  useEffect(() => {
    if (initialStartSeconds > 0) {
      setStartSeconds((prev) => Math.max(prev, initialStartSeconds));
    }
    try {
      const list = readLocalContinueWatching();
      if (tv) {
        const tmdbIdInt = parseInt(tv.id);
        const found = list.find((i: any) => i.tmdbId === tmdbIdInt && i.mediaType === 'tv');
        if (found && found.runtime > 0) {
          setStartSeconds(Math.floor(Math.max(found.runtime, initialStartSeconds)));
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, [tv, idParam, initialStartSeconds]);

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

  // Watchlist, Favorite & Auth State
  const [inWatchlist, setInWatchlist] = useState(false);
  const [isFavorite, setIsFavorite] = useState(false);
  const [watchlistLoading, setWatchlistLoading] = useState(true);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [downloadOpen, setDownloadOpen] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [showAuthMsg, setShowAuthMsg] = useState(false);

  const tmdbId = Number(tv?.id) || parseInt(idParam, 10);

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
      checkWatchlist(tmdbId, 'tv'),
      checkFavorite(tmdbId, 'tv'),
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

  const handlePlay = (epNum: number, epName: string, runtime: number) => {
    if (!currentUserId) { setShowAuthMsg(true); return; }
    openEpisode(selectedSeason, epNum, epName, true);
  };

  const [watchPartyLoading, setWatchPartyLoading] = useState(false);
  const handleWatchParty = async () => {
    if (!currentUserId) { setAuthOpen(true); return; }
    if (!tv) return;
    setWatchPartyLoading(true);
    const serverUrl = buildCineSrcWatchPartyUrl('tv', tv.id, initialServers);
    const res = await createWatchParty(tv.id, 'tv', tv.name, tv.poster_path || '', serverUrl);
    setWatchPartyLoading(false);
    if (res && 'roomCode' in res && res.roomCode) {
      window.open(`/watch-party/${res.roomCode}`, '_blank');
    } else if (res && 'error' in res) {
      showToast(res.error || 'An error occurred', 'error');
    }
  };

  const handleWatchlistToggle = async () => {
    if (watchlistLoading || !tv) return;
    if (!currentUserId) { setAuthOpen(true); return; }
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      showToast('Unable to identify show ID.', 'error');
      return;
    }
    setWatchlistLoading(true);
    try {
      if (inWatchlist) {
        const res = await removeFromWatchlist(tmdbId, 'tv');
        if (res.success) {
          setInWatchlist(false);
          showToast('Removed from My List', 'success');
        } else if (res.error?.toLowerCase().includes('logged in')) {
          setAuthOpen(true);
        } else if (res.error) {
          showToast(res.error, 'error');
        }
      } else {
        const res = await addToWatchlist(tmdbId, 'tv');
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
    if (!tv || favoriteLoading) return;
    if (!currentUserId) { setAuthOpen(true); return; }
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      showToast('Unable to identify show ID.', 'error');
      return;
    }
    setFavoriteLoading(true);
    try {
      const res = await toggleFavorite(tmdbId, 'tv', tv.name, tv.poster_path || '');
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

  // When episode player opens, lock body scroll and track playback progress
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (watchEpisode && tv) {
      document.body.style.overflow = 'hidden';

      const tmdbIdInt = parseInt(tv.id);
      let currentSeconds = 0;
      
      const saveToLocal = (secondsWatched: number) => {
        currentSeconds = upsertLocalContinueWatching({
          tmdbId: tmdbIdInt,
          mediaType: 'tv',
          title: tv.name,
          posterPath: tv.poster_path,
          runtime: secondsWatched,
          duration: tv.episode_run_time?.[0] || 45,
          season: watchEpisode.s,
          episode: watchEpisode.e,
          incrementRuntime: true,
        });
      };

      // Initial tracking trigger
      saveToLocal(0);

      // Log to watch history when user starts watching
      import('@/app/actions/user').then(({ logHistory }) => {
        logHistory(tv.id, 'tv', 0, tv.name, tv.poster_path, tv.episode_run_time?.[0] || 45);
      });
      // Fallback timer only when the active server has not emitted live postMessage time updates yet.
      interval = setInterval(() => {
        if (hasPlayerProgressRef.current) return;
        saveToLocal(5);
        import('@/app/actions/user').then(({ saveExactTime }) => {
          saveExactTime(tv.id, 'tv', currentSeconds);
        });
      }, 5000);
    } else {
      document.body.style.overflow = '';
    }
    return () => { 
      document.body.style.overflow = ''; 
      if (interval) clearInterval(interval);
    };
  }, [watchEpisode?.s, watchEpisode?.e, tv]);

  useEffect(() => {
    if (initialTv) return;

    async function fetchTvDetails() {
      try {
        const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
        if (!KEY) throw new Error('Missing TMDB key');

        const tmdbId = parseInt(idParam);
        
        // Fetch everything in one go using append_to_response
        const res = await fetch(`https://api.tmdb.org/3/tv/${tmdbId}?api_key=${KEY}&append_to_response=credits,images,videos,similar&language=en-US`);
        const data = await res.json();
        
        if (data.success === false) {
          throw new Error('Show not found');
        }

        setTv(data);
        
        const key = pickTvTrailer(data.videos);
        if (key) setTrailerKey(key);

        const validSeasons = (data.seasons || []).filter((s: any) => s.season_number > 0);
        setSeasons(validSeasons);
        
        if (validSeasons.length > 0) {
          setSelectedSeason(validSeasons[0].season_number);
        }
      } catch (err: any) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }
    fetchTvDetails();
  }, [idParam, initialTv]);

  // Fetch episodes when selectedSeason changes
  useEffect(() => {
    if (!tv || !selectedSeason) return;
    if (usedInitialEpisodesRef.current && selectedSeason === 1) {
      usedInitialEpisodesRef.current = false;
      return;
    }
    
    async function fetchEpisodes() {
      setEpisodesLoading(true);
      try {
        const KEY = process.env.NEXT_PUBLIC_TMDB_API_KEY;
        const res = await fetch(`https://api.tmdb.org/3/tv/${tv.id}/season/${selectedSeason}?api_key=${KEY}&language=en-US`);
        const data = await res.json();
        setEpisodes(data.episodes || []);
      } catch (e) {
        console.error('Error fetching episodes', e);
      } finally {
        setEpisodesLoading(false);
      }
    }
    fetchEpisodes();
  }, [tv, selectedSeason]);

  if (loading) {
    return <VouxaLoader fullScreen={true} />;
  }
  if (error || !tv) {
    return <div style={{ background: '#080808', minHeight: '100vh', color: '#ECE8DD', padding: '100px' }}>Error: {error}</div>;
  }

  const backdropUrl = tv.backdrop_path ? `https://image.tmdb.org/t/p/original${tv.backdrop_path}` : null;
  const year = tv.first_air_date ? new Date(tv.first_air_date).getFullYear() : '';
  const genres = tv.genres?.map((g: any) => g.name) || [];
  
  // Find a logo (preferably english)
  const englishLogo = tv.images?.logos?.find((l: any) => l.iso_639_1 === 'en');
  const fallbackLogo = tv.images?.logos?.[0];
  const logo = englishLogo || fallbackLogo;
  const logoUrl = logo ? `https://image.tmdb.org/t/p/w500${logo.file_path}` : null;
  
  const cast = tv.credits?.cast?.slice(0, 10) || [];
  const similarShows = tv.similar?.results?.slice(0, 12) || [];

  const filteredEpisodes = episodes.filter(e => 
    e.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
    e.episode_number.toString().includes(searchQuery)
  );

  return (
    <>
    <style>{`
      .detail-hero-box { height: 100vh; height: 100dvh; min-height: 540px; }
      @media (max-width: 1023px) {
        .detail-hero-content { bottom: 48px !important; left: 32px !important; right: 32px !important; }
        .detail-main-content { padding: 40px 32px 80px 32px !important; }
        .detail-cast { grid-template-columns: 1fr !important; }
        .player-header { padding: 16px 24px !important; }
      }
      @media (max-width: 850px) {
        .detail-hero-box { min-height: min(465px, 62dvh) !important; height: auto !important; display: flex !important; align-items: flex-end !important; }
        .detail-hero-content { bottom: auto !important; position: relative !important; margin-top: 0 !important; left: 0 !important; right: 0 !important; width: 100%; padding: 84px 14px 18px 14px !important; }
        .detail-hero-title { font-size: clamp(1.65rem, 6.8vw, 2.3rem) !important; margin-bottom: 8px !important; }
        .detail-main-content { padding: 22px 14px calc(108px + env(safe-area-inset-bottom)) 14px !important; }
        .detail-buttons { gap: 6px !important; }
        .detail-meta-pill { display: none !important; }
        .detail-back-btn, .detail-mute-btn { top: max(14px, env(safe-area-inset-top)) !important; width: 38px !important; height: 38px !important; }
        .detail-back-btn { left: 14px !important; }
        .detail-mute-btn { right: 14px !important; }
        .detail-toast { bottom: calc(96px + env(safe-area-inset-bottom)) !important; left: 14px !important; right: 14px !important; text-align: center; }
        .tv-upnext-card { left: 14px !important; right: 14px !important; bottom: max(16px, env(safe-area-inset-bottom)) !important; max-width: none !important; }
        .episode-item { flex-direction: column !important; align-items: flex-start !important; gap: 12px !important; }
        .episode-item > div:first-child { width: 100% !important; height: auto !important; aspect-ratio: 16/9; }
        .episode-item > div:nth-child(2) { width: 100% !important; min-width: 0 !important; }
        .episode-chevron { display: none !important; }
        .detail-recs { grid-template-columns: repeat(3, minmax(0, 1fr)) !important; gap: 14px 9px !important; }
        .player-header { padding: 16px !important; flex-wrap: wrap !important; gap: 12px 0 !important; flex-direction: row !important; background: rgba(10,10,10,0.35) !important; backdrop-filter: blur(24px) !important; -webkit-backdrop-filter: blur(24px) !important; border-bottom: 1px solid rgba(255,255,255,0.08) !important; box-shadow: 0 4px 30px rgba(0, 0, 0, 0.1) !important; }
        .player-header-center { position: static !important; transform: none !important; width: 100% !important; margin-top: 4px !important; order: 3; }
        .player-header-left { flex: 1; min-width: 0; }
        .player-header-close { order: 2; margin-left: auto !important; }
        .episode-controls { flex-wrap: wrap !important; }
        .episode-search { width: 100% !important; }
      }
    `}</style>
    <div style={{ background: '#080808', minHeight: '100vh', fontFamily: 'Inter, system-ui, sans-serif' }}>
      
      {/* ── EPISODE PLAYER MODAL ── */}
      {watchEpisode && (
        <div
          ref={playerOverlayRef}
          onPointerDownCapture={isVirtualFullscreen ? revealFullscreenHud : undefined}
          style={{ position: 'fixed', inset: 0, width: '100vw', height: '100dvh', zIndex: 9999, background: '#000', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        >
          {!isVirtualFullscreen && <PlayerToolbar
            title={tv.name} episode={`S${watchEpisode.s} · E${watchEpisode.e} — ${watchEpisode.name}`}
            servers={initialServers} selectedServer={selectedServerIndex}
            onServerChange={setSelectedServerIndex} onClose={() => { setUpNext(null); setWatchEpisode(null); setEmbedEpisode(null); }}
            onFullscreen={enterFullscreen} warningText={warningText}
            shieldEnabled={shieldEnabled} onToggleShield={toggleShield}
            capabilities={capabilities}
            canRemoteControl={canRemoteControl} isPlaying={isPlaying} isMuted={isPlayerMuted} playbackRate={playbackRate}
            onTogglePlayPause={togglePlayPause} onSeekBy={seekBy} onToggleMute={togglePlayerMute} onChangeSpeed={changeSpeed}
            showAnimeSubDub={canShowAnimeSubDub}
            animeVoice={animeVoice}
            onChangeAnimeVoice={setAnimeVoice}
            showAutoSkip={capabilities.supportsAutoSkip}
            autoSkip={cinesrcAutoSkip}
            onToggleAutoSkip={() => setCinesrcAutoSkip((prev) => !prev)}
            videoFitMode={videoFitMode}
            onCycleVideoFit={cycleVideoFit}
          />}
          {!isVirtualFullscreen && (
            <PlayerShieldNotice message={redirectNotice} onEnableShield={toggleShield} onDismiss={dismissRedirectNotice} />
          )}
          <div style={{ flex: 1, minHeight: 0, backgroundColor: '#000', width: '100%', height: '100%', position: 'relative', overflow: 'hidden' }}>
            {/* Virtual Fullscreen Exit Button */}
            {isVirtualFullscreen && (
              <ExitPlayerFullscreen
                onExit={exitFullscreen}
                videoFitMode={videoFitMode}
                onCycleVideoFit={cycleVideoFit}
                hudVisible={fullscreenHudVisible}
                onRevealHud={revealFullscreenHud}
              />
            )}

            {/* Server loading pulse */}
            <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 0 }}>
              <div style={{ width: '40px', height: '40px', borderRadius: '50%', border: '2px solid rgba(123,16,22,0.2)', borderTop: '2px solid #7B1016', animation: 'spin 1s linear infinite' }} />
            </div>
            <iframe
              ref={playerIframeRef}
              data-vouxa-player="true"
              key={`${selectedServerIndex}-${embedEpisode?.s ?? watchEpisode.s}-${embedEpisode?.e ?? watchEpisode.e}-${animeVoice}-${cinesrcAutoSkip}-${iframeKeySuffix}`}
              title={`Watch ${tv.name}`}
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
            {upNext && (
              <div
                className="tv-upnext-card"
                style={{
                  position: 'absolute',
                  right: '24px',
                  bottom: '28px',
                  zIndex: 5,
                  background: 'rgba(18, 18, 20, 0.94)',
                  backdropFilter: 'blur(12px)',
                  WebkitBackdropFilter: 'blur(12px)',
                  border: '1px solid rgba(255,255,255,0.14)',
                  borderRadius: '12px',
                  padding: '14px 16px',
                  maxWidth: '320px',
                  boxShadow: '0 14px 40px rgba(0,0,0,0.65)',
                  color: '#F2F2F0',
                }}
              >
                <div style={{ fontSize: '11px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#aaa6a2', marginBottom: '4px' }}>
                  Up Next in {upNext.countdown}s
                </div>
                <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '10px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  S{upNext.s} · E{upNext.e} — {upNext.name}
                </div>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    onClick={() => {
                      setStartSeconds(0);
                      openEpisode(upNext.s, upNext.e, upNext.name, true);
                    }}
                    style={{
                      background: '#7B1016',
                      color: '#fff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '7px 12px',
                      fontSize: '12px',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    Play Next
                  </button>
                  <button
                    onClick={() => setUpNext(null)}
                    style={{
                      background: 'rgba(255,255,255,0.08)',
                      color: '#c5c1bd',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '8px',
                      padding: '7px 12px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── HERO SECTION ── */}
      <div className="detail-hero-box" style={{ position: 'relative', width: '100%', overflow: 'hidden', isolation: 'isolate', backgroundColor: '#080808' }}>
        
        {/* Fallback backdrop */}
        {backdropUrl && (
          <div style={{
            position: 'absolute', inset: 0, zIndex: 0,
            backgroundImage: `url(${backdropUrl})`, backgroundSize: 'cover', backgroundPosition: 'center 25%',
          }} />
        )}

        {/* YouTube Trailer Background */}
        {trailerKey && trailerEmbedUrl && (
          <div style={{
            position: 'absolute', top: 0, left: 0, width: '100%', height: '100%',
            overflow: 'hidden', zIndex: 0, background: '#000',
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
                position: 'absolute', top: '50%', left: '50%',
                width: 'max(100vw, 177.8vh)', height: 'max(100vh, 56.25vw)',
                transform: 'translate(-50%, -50%) scale(1.35)', border: 'none', pointerEvents: 'none',
              }}
              allow="autoplay; encrypted-media"
            />
            {/* Transparent blocker */}
            <div style={{ position: 'absolute', inset: 0, zIndex: 2, background: 'transparent' }} />
          </div>
        )}

        {/* Overlays */}
        <div style={{ position: 'absolute', inset: 0, zIndex: 1, background: 'linear-gradient(to right, rgba(8,8,8,0.95) 0%, rgba(8,8,8,0.4) 60%, rgba(8,8,8,0.1) 100%)' }} />
        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '320px', zIndex: 1, background: 'linear-gradient(to top, #080808 0%, transparent 100%)' }} />
        <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '180px', zIndex: 1, background: 'linear-gradient(to bottom, rgba(8,8,8,0.75) 0%, transparent 100%)' }} />

        {/* Top UI */}
        <button
          className="detail-back-btn"
          onClick={() => router.back()}
          style={{
            position: 'absolute', top: '104px', left: '32px', zIndex: 200,
            width: '42px', height: '42px', borderRadius: '50%', background: 'rgba(8,8,8,0.85)',
            border: '1px solid rgba(255,255,255,0.15)', backdropFilter: 'blur(12px)',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            cursor: 'pointer', color: '#F2F2F0', transition: 'background 0.2s, border-color 0.2s',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(30,30,30,0.95)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.3)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'rgba(8,8,8,0.85)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'; }}
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6"/></svg>
        </button>

        {trailerKey && (
          <button
            className="detail-mute-btn"
            onClick={toggleMute}
            style={{
              position: 'absolute', top: '104px', right: '32px', zIndex: 200,
              width: '42px', height: '42px', borderRadius: '50%', background: 'rgba(8,8,8,0.85)',
              border: `1px solid ${muted ? 'rgba(255,255,255,0.15)' : 'rgba(123,16,22,0.6)'}`,
              backdropFilter: 'blur(12px)', display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: 'pointer', color: muted ? '#7E7E7E' : '#ECE8DD',
              transition: 'all 0.2s',
            }}
          >
            {muted ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/>
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07"/>
              </svg>
            )}
          </button>
        )}

        {/* Hero Content (Logo and Actions) */}
        <div className="detail-hero-content" style={{ position: 'absolute', bottom: '64px', left: '64px', zIndex: 20 }}>
          
          {logoUrl ? (
            <div style={{ marginBottom: '24px', maxWidth: '400px' }}>
              <Image src={logoUrl} alt={tv.name} width={400} height={150} priority style={{ width: '100%', height: 'auto', filter: 'drop-shadow(0 10px 20px rgba(0,0,0,0.5))' }} />
            </div>
          ) : (
            <h1 className="detail-hero-title" style={{ fontFamily: 'var(--font-display), Georgia, serif', fontWeight: 700, fontSize: '3.85rem', lineHeight: 1.0, letterSpacing: '-0.025em', color: '#ECE8DD', margin: '0 0 22px 0', textShadow: '0 4px 40px rgba(0,0,0,0.7)', maxWidth: '680px' }}>
              {tv.name}
            </h1>
          )}

          <div className={`detail-buttons ${actionStyles.actions}`} style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {/* Play Button - defaults to first episode or S{selectedSeason} E1 */}
            <button className={actionStyles.play}
              onClick={() => {
                const ep = episodes.find(e => e.episode_number === 1) || episodes[0];
                if (ep) {
                  handlePlay(ep.episode_number, ep.name, ep.runtime || tv.episode_run_time?.[0] || 45);
                } else {
                  handlePlay(1, `Season ${selectedSeason} Episode 1`, tv.episode_run_time?.[0] || 45);
                }
              }}
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '8px',
                background: '#F2F2F0', color: '#080808', fontWeight: 700, fontSize: '16px',
                height: '54px', padding: '0 48px', borderRadius: '999px', border: 'none', cursor: 'pointer',
                boxShadow: '0 4px 16px rgba(0,0,0,0.4)', transition: 'all 0.2s',
              }}
              onMouseEnter={e => { e.currentTarget.style.opacity='0.88'; e.currentTarget.style.transform='translateY(-1px)'; }}
              onMouseLeave={e => { e.currentTarget.style.opacity='1'; e.currentTarget.style.transform='translateY(0)'; }}
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="#080808"><path d="M8 5v14l11-7z"/></svg>
              <span>Play</span>
            </button>

            {/* Watch Party Button */}
            <span className={actionStyles.slot}><button className={actionStyles.icon} aria-label={watchPartyLoading ? 'Creating watch party' : 'Watch Party'}
              onClick={handleWatchParty}
              disabled={watchPartyLoading}
              style={{
                display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 0,
                background: 'rgba(123, 16, 22, 0.15)', border: '1px solid rgba(123, 16, 22, 0.45)',
                color: '#ff6b6b', fontWeight: 600, fontSize: '13px',
                 cursor: watchPartyLoading ? 'not-allowed' : 'pointer',
                 backdropFilter: 'blur(8px)',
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
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="20 6 9 17 4 12"></polyline>
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
              cursor: favoriteLoading ? 'wait' : 'pointer',
              color: isFavorite ? '#ff6b6b' : '#7E7E7E',
              backdropFilter: 'blur(16px)', transition: 'all 0.25s',
              opacity: favoriteLoading ? 0.7 : 1,
            }}
              onMouseEnter={e => { if (!isFavorite && !favoriteLoading) { e.currentTarget.style.background = 'rgba(255,107,107,0.1)'; e.currentTarget.style.borderColor = 'rgba(255,107,107,0.3)'; e.currentTarget.style.color = '#ff6b6b'; } }}
              onMouseLeave={e => { if (!isFavorite && !favoriteLoading) { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.15)'; e.currentTarget.style.color = '#7E7E7E'; } }}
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

            {/* Episode Tag */}
            <div className="detail-meta-pill" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', height: '42px', padding: '0 20px', borderRadius: '999px', fontSize: '13px', fontWeight: 600, color: '#ECE8DD', backdropFilter: 'blur(8px)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
              {tv.number_of_episodes} Episodes
            </div>

            {/* Year Tag */}
            <div className="detail-meta-pill" style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', height: '42px', padding: '0 20px', borderRadius: '999px', fontSize: '13px', fontWeight: 600, color: '#ECE8DD', backdropFilter: 'blur(8px)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', whiteSpace: 'nowrap' }}>
              {year}
            </div>
          </div>
        </div>
      </div>

      <div className="detail-main-content" style={{ padding: '40px 64px 100px 64px' }}>
        
        {/* ── EPISODES SECTION ── */}
        <div style={{ marginBottom: '56px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '22px', paddingBottom: '10px', borderBottom: '1px solid rgba(236,232,221,0.08)' }}>
            <span style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#8E8882' }}>Season Guide</span>
            <h2 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontWeight: 600, fontSize: 'clamp(1.25rem, 2.2vw, 1.55rem)', color: '#ECE8DD', margin: 0, letterSpacing: '-0.02em' }}>Episodes</h2>
          </div>

          <div className="episode-controls" style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '24px' }}>
            {/* Custom Season Select Dropdown */}
            <div style={{ position: 'relative', minWidth: '160px' }}>
              <div 
                onClick={() => setDropdownOpen(!dropdownOpen)}
                style={{
                  display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                  background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                  color: '#ECE8DD', padding: '10px 16px', borderRadius: '8px', fontSize: '13px', fontWeight: 500,
                  cursor: 'pointer', outline: 'none', fontFamily: 'Inter, sans-serif', transition: 'background 0.2s'
                }}
                onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.08)'}
                onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.04)'}
              >
                <span>{seasons.find(s => s.season_number === selectedSeason)?.name || `Season ${selectedSeason}`}</span>
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: dropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                  <polyline points="6 9 12 15 18 9"/>
                </svg>
              </div>

              {dropdownOpen && (
                <div style={{
                  position: 'absolute', top: '100%', left: 0, right: 0, marginTop: '8px', zIndex: 100,
                  background: '#121212', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '8px',
                  maxHeight: '260px', overflowY: 'auto', boxShadow: '0 10px 30px rgba(0,0,0,0.5)',
                  display: 'flex', flexDirection: 'column', padding: '4px'
                }}>
                  {seasons.map((s) => (
                    <div 
                      key={s.id} 
                      onClick={() => { setSelectedSeason(s.season_number); setDropdownOpen(false); }}
                      style={{
                        padding: '10px 12px', fontSize: '13px', color: s.season_number === selectedSeason ? '#F2F2F0' : '#B9B9B9',
                        background: s.season_number === selectedSeason ? 'rgba(123,16,22,0.4)' : 'transparent',
                        borderRadius: '6px', cursor: 'pointer', transition: 'background 0.2s'
                      }}
                      onMouseEnter={e => { if (s.season_number !== selectedSeason) e.currentTarget.style.background = 'rgba(255,255,255,0.06)' }}
                      onMouseLeave={e => { if (s.season_number !== selectedSeason) e.currentTarget.style.background = 'transparent' }}
                    >
                      {s.name}
                    </div>
                  ))}
                </div>
              )}
            </div>
            
            {/* Search Episodes */}
            <div className="episode-search" style={{ position: 'relative', width: '280px' }}>
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7E7E7E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ position: 'absolute', left: '12px', top: '50%', transform: 'translateY(-50%)' }}>
                <circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>
              </svg>
              <input 
                type="text" 
                placeholder="Search episode name or number..." 
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                style={{
                  width: '100%', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.08)',
                  color: '#ECE8DD', padding: '10px 12px 10px 36px', borderRadius: '8px', fontSize: '13px',
                  outline: 'none', fontFamily: 'Inter, sans-serif'
                }}
              />
            </div>
          </div>

          {/* Episode List */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {episodesLoading ? (
              <div style={{ color: '#7E7E7E', padding: '20px 0' }}>Loading episodes...</div>
            ) : filteredEpisodes.length === 0 ? (
              <div style={{ color: '#7E7E7E', padding: '20px 0' }}>No episodes found.</div>
            ) : (
              filteredEpisodes.map((ep) => (
                <div 
                  key={ep.id} 
                  className="episode-item"
                  onClick={() => handlePlay(ep.episode_number, ep.name, ep.runtime || tv?.episode_run_time?.[0] || 45)}
                  style={{
                  display: 'flex', alignItems: 'center', gap: '20px', padding: '16px',
                  background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.04)',
                  borderRadius: '12px', transition: 'background 0.2s', cursor: 'pointer'
                }}
                  onMouseEnter={e => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                  onMouseLeave={e => e.currentTarget.style.background = 'rgba(255,255,255,0.02)'}
                >
                  <div style={{ position: 'relative', width: '160px', height: '90px', borderRadius: '8px', overflow: 'hidden', flexShrink: 0, background: '#111' }}>
                    {ep.still_path ? (
                      <img src={`https://image.tmdb.org/t/p/w300${ep.still_path}`} alt={ep.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#4E4E4E' }}>No Image</div>
                    )}
                    <div style={{ position: 'absolute', bottom: '6px', left: '6px', background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)', padding: '2px 6px', borderRadius: '4px', fontSize: '10px', fontWeight: 700, color: '#F2F2F0' }}>
                      {ep.episode_number}
                    </div>
                  </div>
                  
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', margin: '0 0 6px 0' }}>
                      <h3 style={{ margin: 0, fontSize: '15px', fontWeight: 600, color: '#F2F2F0' }}>{ep.name}</h3>
                      {watchedEpisodes[`s${selectedSeason}e${ep.episode_number}`] && (
                        <span style={{ fontSize: '10px', fontWeight: 700, padding: '2px 7px', borderRadius: '999px', background: 'rgba(34,197,94,0.14)', border: '1px solid rgba(34,197,94,0.35)', color: '#86efac', flexShrink: 0 }}>
                          Watched
                        </span>
                      )}
                    </div>
                    <div style={{ fontSize: '12px', color: '#7E7E7E', marginBottom: '8px' }}>{ep.runtime ? `${ep.runtime} min` : 'TBA'}</div>
                    <p style={{ margin: 0, fontSize: '12px', color: '#999', lineHeight: 1.5, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>
                      {ep.overview || 'No description available.'}
                    </p>
                  </div>
                  
                  <div className="episode-chevron" style={{ padding: '0 16px' }}>
                    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#4E4E4E" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* ── ACTORS SECTION ── */}
        {cast.length > 0 && (
          <div style={{ marginBottom: '56px' }}>
            <CastStrip cast={cast} />
          </div>
        )}

        {/* ── YOU MAY LIKE ── */}
        {similarShows.length > 0 && (
          <div style={{ marginBottom: '40px' }}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginBottom: '22px', paddingBottom: '10px', borderBottom: '1px solid rgba(236,232,221,0.08)' }}>
              <span style={{ fontSize: '10px', fontWeight: 600, letterSpacing: '0.18em', textTransform: 'uppercase', color: '#8E8882' }}>Companion Viewing</span>
              <h2 style={{ fontFamily: 'var(--font-display), Georgia, serif', fontWeight: 600, fontSize: 'clamp(1.25rem, 2.2vw, 1.55rem)', color: '#ECE8DD', margin: 0, letterSpacing: '-0.02em' }}>You May Like</h2>
            </div>
            
            <div className="detail-recs" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '24px' }}>
              {similarShows.map((show: any, idx: number) => (
                <MovieCard key={show.id} movie={{...show, media_type: 'tv'}} index={idx % 12} variant="portrait" gridMode={true} />
              ))}
            </div>
          </div>
        )}

        {/* ── REVIEWS SECTION ── */}
        {Number.isInteger(tmdbId) && tmdbId > 0 && (
          <ReviewSection
            itemId={tmdbId}
            mediaType="tv"
            initialReviews={initialReviews}
            currentUserId={currentUserId}
          />
        )}

      </div>
      {/* Modals */}
      <DownloadModal
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        tmdbId={tv.id}
        mediaType="tv"
        title={tv.name}
        servers={initialServers}
        seasons={seasons}
        initialSeason={watchEpisode?.s ?? selectedSeason}
        initialEpisode={watchEpisode?.e ?? 1}
        defaultQuality={preferences?.default_quality}
        onPlayOnServer={(srvIdx, sNum = 1, eNum = 1) => {
          if (!currentUserId) {
            setShowAuthMsg(true);
            return;
          }
          setSelectedServerIndex(srvIdx);
          openEpisode(sNum, eNum, `Season ${sNum} Episode ${eNum}`, true);
        }}
      />
      <AuthModal isOpen={authOpen} onClose={() => setAuthOpen(false)} />
      {tv && Number.isInteger(tmdbId) && tmdbId > 0 && (
        <AddToPlaylistModal
          isOpen={playlistOpen}
          onClose={() => setPlaylistOpen(false)}
          item={{
            id: tmdbId,
            mediaType: 'tv',
            title: tv.name || 'Untitled',
            posterPath: tv.poster_path || null,
          }}
          onNotify={showToast}
        />
      )}

      {showAuthMsg && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 99999, background: 'rgba(8,8,8,0.8)', backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ background: 'rgba(15,15,15,0.95)', border: '1px solid rgba(255,255,255,0.1)', padding: '32px', borderRadius: '16px', textAlign: 'center', maxWidth: '400px', width: '90%' }}>
            <h3 style={{ color: '#F2F2F0', fontSize: '20px', fontWeight: 700, marginBottom: '12px' }}>Sign In Required</h3>
            <p style={{ color: '#B9B9B9', fontSize: '14px', lineHeight: 1.5, marginBottom: '24px' }}>
              To watch TV shows, you need to sign in to your account.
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
