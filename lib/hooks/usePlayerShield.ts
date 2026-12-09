'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getServerCapabilities, type ServerCapabilities } from '@/lib/utils/serverCapabilities';

const SHIELD_BYPASS_KEY = 'vouxa_shield_compat_hosts';

export const STRICT_SANDBOX = 'allow-scripts allow-same-origin allow-forms allow-presentation';

function getHostKey(url: string): string {
  if (!url) return 'default';
  try {
    return new URL(url).hostname || 'default';
  } catch {
    return 'default';
  }
}

function readBypassHosts(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(SHIELD_BYPASS_KEY);
    return raw ? (JSON.parse(raw) as Record<string, boolean>) : {};
  } catch {
    return {};
  }
}

function writeBypassHost(host: string, bypassed: boolean) {
  if (typeof window === 'undefined') return;
  try {
    const current = readBypassHosts();
    if (bypassed) {
      current[host] = true;
    } else {
      delete current[host];
    }
    localStorage.setItem(SHIELD_BYPASS_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage errors in private browsing / restricted environments.
  }
}

export type PlayerProgressPayload = {
  currentTime: number;
  duration: number;
};

export type EpisodeChangePayload = {
  season: number;
  episode: number;
  internalNavigation?: boolean;
};

type UsePlayerShieldOptions = {
  active: boolean;
  embedUrl: string;
  iframeRef: React.RefObject<HTMLIFrameElement | null>;
  enableRemoteControl?: boolean;
  onProgress?: (payload: PlayerProgressPayload) => void;
  onEnded?: () => void;
  onEpisodeChange?: (payload: EpisodeChangePayload) => void;
};

export function usePlayerShield({
  active,
  embedUrl,
  iframeRef,
  enableRemoteControl = true,
  onProgress,
  onEnded,
  onEpisodeChange,
}: UsePlayerShieldOptions) {
  const hostKey = useMemo(() => getHostKey(embedUrl), [embedUrl]);
  const capabilities: ServerCapabilities = useMemo(() => getServerCapabilities(embedUrl), [embedUrl]);
  const provider = capabilities.provider;
  const supportsAnyControl =
    enableRemoteControl &&
    (capabilities.canPlayPause || capabilities.canSeek || capabilities.canVolume || capabilities.canSpeed);

  const [shieldEnabled, setShieldEnabled] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [redirectNotice, setRedirectNotice] = useState<string | null>(null);

  const interactedRef = useRef(false);
  const hiddenAtRef = useRef<number | null>(null);
  const noticedSessionRef = useRef(false);

  const onProgressRef = useRef(onProgress);
  const onEndedRef = useRef(onEnded);
  const onEpisodeChangeRef = useRef(onEpisodeChange);
  useEffect(() => {
    onProgressRef.current = onProgress;
    onEndedRef.current = onEnded;
    onEpisodeChangeRef.current = onEpisodeChange;
  }, [onProgress, onEnded, onEpisodeChange]);

  // Sync per-server shield preference from localStorage whenever the active embed host changes.
  useEffect(() => {
    const bypassed = readBypassHosts();
    setShieldEnabled(!bypassed[hostKey]);
    setIsPlaying(false);
    setIsMuted(false);
    setPlaybackRate(1);
    setCurrentTime(0);
    setDuration(0);
  }, [hostKey]);

  const toggleShield = useCallback(() => {
    setShieldEnabled((prev) => {
      const next = !prev;
      writeBypassHost(hostKey, !next);
      if (next) setRedirectNotice(null);
      return next;
    });
  }, [hostKey]);

  // Track user interaction so beforeunload works when in Compatibility Mode.
  useEffect(() => {
    if (!active) return;
    const markInteracted = () => {
      interactedRef.current = true;
    };
    window.addEventListener('pointerdown', markInteracted, { capture: true });
    window.addEventListener('keydown', markInteracted, { capture: true });
    return () => {
      window.removeEventListener('pointerdown', markInteracted, { capture: true });
      window.removeEventListener('keydown', markInteracted, { capture: true });
    };
  }, [active]);

  // In Compatibility Mode (no strict sandbox), guard against top-level same-tab hijacks.
  useEffect(() => {
    if (!active || shieldEnabled) return;

    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (!interactedRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
    };
  }, [active, shieldEnabled]);

  // Detect tab-hijack/popup bounces when Shield is off and surface a one-time helpful notice on return.
  useEffect(() => {
    if (!active || shieldEnabled) return;

    const handleVisibility = () => {
      if (document.hidden) {
        hiddenAtRef.current = Date.now();
        return;
      }
      if (hiddenAtRef.current && !noticedSessionRef.current) {
        noticedSessionRef.current = true;
        window.focus();
        setRedirectNotice('A popup tab opened from this server. Turn Ad Shield ON or switch servers to block redirects.');
      }
      hiddenAtRef.current = null;
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [active, shieldEnabled]);

  // Listen to player events across all 8 servers for real-time progress, ended auto-advance, and toolbar sync.
  useEffect(() => {
    if (!active) return;

    const handleMessage = (event: MessageEvent) => {
      if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) return;
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data || typeof data !== 'object') return;

        let nextTime: number | undefined;
        let nextDuration: number | undefined;

        if (provider === 'cinesrc' && typeof data.type === 'string' && data.type.startsWith('cinesrc:')) {
          const evt = data.type.split(':')[1];
          if (evt === 'play') setIsPlaying(true);
          else if (evt === 'pause') setIsPlaying(false);
          else if (evt === 'ended') {
            setIsPlaying(false);
            onEndedRef.current?.();
          } else if (evt === 'volumechange' && typeof data.muted === 'boolean') {
            setIsMuted(data.muted);
          } else if (evt === 'ratechange' && typeof data.playbackRate === 'number') {
            setPlaybackRate(data.playbackRate);
          } else if (evt === 'nextepisode' && typeof data.season === 'number' && typeof data.episode === 'number') {
            onEpisodeChangeRef.current?.({
              season: data.season,
              episode: data.episode,
              internalNavigation: Boolean(data.internalNavigation),
            });
          }
          if (typeof data.currentTime === 'number') nextTime = data.currentTime;
          if (typeof data.duration === 'number') nextDuration = data.duration;
        } else if (data.type === 'PLAYER_EVENT' && data.data && typeof data.data === 'object') {
          const payload = data.data;
          if (payload.event === 'play') setIsPlaying(true);
          else if (payload.event === 'pause') setIsPlaying(false);
          else if (payload.event === 'ended') {
            setIsPlaying(false);
            onEndedRef.current?.();
          } else if (typeof payload.playing === 'boolean') {
            setIsPlaying(payload.playing);
          }
          if (typeof payload.muted === 'boolean') setIsMuted(payload.muted);
          if (typeof payload.currentTime === 'number') nextTime = payload.currentTime;
          if (typeof payload.duration === 'number') nextDuration = payload.duration;
        } else if (
          (data.source === 'vidnext-player' || data.source === 'vidprime-player') &&
          typeof data.event === 'string'
        ) {
          if (data.event === 'play') setIsPlaying(true);
          else if (data.event === 'pause') setIsPlaying(false);
          else if (data.event === 'ended') {
            setIsPlaying(false);
            onEndedRef.current?.();
          } else if (typeof data.paused === 'boolean') {
            setIsPlaying(!data.paused);
          }
          if (data.event === 'episodechange' && typeof data.season === 'number' && typeof data.episode === 'number') {
            onEpisodeChangeRef.current?.({
              season: data.season,
              episode: data.episode,
              internalNavigation: true,
            });
          }
          if (typeof data.currentTime === 'number') nextTime = data.currentTime;
          if (typeof data.duration === 'number') nextDuration = data.duration;
        } else if (data.type === 'MEDIA_DATA' && data.data && typeof data.data === 'object') {
          const entries = Object.values(data.data) as any[];
          const latest = entries[entries.length - 1];
          if (latest?.progress && typeof latest.progress.watched === 'number') {
            nextTime = latest.progress.watched;
            if (typeof latest.progress.duration === 'number') {
              nextDuration = latest.progress.duration;
            }
          }
        }

        if (typeof nextTime === 'number' && Number.isFinite(nextTime) && nextTime >= 0) {
          setCurrentTime(nextTime);
        }
        if (typeof nextDuration === 'number' && Number.isFinite(nextDuration) && nextDuration > 0) {
          setDuration(nextDuration);
        }
        if (typeof nextTime === 'number' && nextTime > 0) {
          onProgressRef.current?.({
            currentTime: nextTime,
            duration: typeof nextDuration === 'number' && nextDuration > 0 ? nextDuration : duration,
          });
        }
      } catch {
        // Ignore non-JSON messages.
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [active, provider, iframeRef, duration]);

  const togglePlayPause = useCallback(() => {
    if (!enableRemoteControl || !capabilities.canPlayPause) return;
    const targetWindow = iframeRef.current?.contentWindow;
    if (!targetWindow) return;
    const nextPlaying = !isPlaying;
    const cmd = nextPlaying ? 'play' : 'pause';

    if (provider === 'cinesrc') {
      targetWindow.postMessage({ type: 'cinesrc:command', command: cmd, args: [] }, '*');
    } else if (provider === 'vidfast' || provider === 'vidzen') {
      targetWindow.postMessage({ command: cmd }, '*');
    } else if (provider === 'vidnext' || provider === 'vidprime') {
      targetWindow.postMessage({ action: cmd }, '*');
    }
    setIsPlaying(nextPlaying);
  }, [enableRemoteControl, capabilities.canPlayPause, iframeRef, isPlaying, provider]);

  const seekBy = useCallback(
    (deltaSeconds: number) => {
      if (!enableRemoteControl || !capabilities.canSeek) return;
      const targetWindow = iframeRef.current?.contentWindow;
      if (!targetWindow) return;
      const rawTarget = currentTime + deltaSeconds;
      const target = Math.max(0, duration > 0 ? Math.min(duration, rawTarget) : rawTarget);

      if (provider === 'cinesrc') {
        targetWindow.postMessage({ type: 'cinesrc:command', command: 'seek', args: [target] }, '*');
      } else if (provider === 'vidfast' || provider === 'vidzen') {
        targetWindow.postMessage({ command: 'seek', time: target }, '*');
      } else if (provider === 'vidnext' || provider === 'vidprime') {
        targetWindow.postMessage({ action: 'seek', time: target }, '*');
      } else if (provider === 'vidmario') {
        targetWindow.postMessage({ type: 'SET_TIME', time: Math.floor(target) }, 'https://player.vidmario.net');
      }
      setCurrentTime(target);
    },
    [enableRemoteControl, capabilities.canSeek, iframeRef, currentTime, duration, provider]
  );

  const toggleMute = useCallback(() => {
    if (!enableRemoteControl || !capabilities.canVolume) return;
    const targetWindow = iframeRef.current?.contentWindow;
    if (!targetWindow) return;
    const nextMuted = !isMuted;

    if (provider === 'cinesrc') {
      targetWindow.postMessage({ type: 'cinesrc:command', command: 'setMuted', args: [nextMuted] }, '*');
    } else if (provider === 'vidfast' || provider === 'vidzen') {
      targetWindow.postMessage({ command: 'mute', muted: nextMuted }, '*');
    } else if (provider === 'vidnext' || provider === 'vidprime') {
      targetWindow.postMessage({ action: nextMuted ? 'mute' : 'unmute' }, '*');
    }
    setIsMuted(nextMuted);
  }, [enableRemoteControl, capabilities.canVolume, iframeRef, isMuted, provider]);

  const changeSpeed = useCallback(
    (rate: number) => {
      if (!enableRemoteControl || !capabilities.canSpeed) return;
      const targetWindow = iframeRef.current?.contentWindow;
      if (!targetWindow) return;

      if (provider === 'cinesrc') {
        targetWindow.postMessage({ type: 'cinesrc:command', command: 'setPlaybackRate', args: [rate] }, '*');
      } else if (provider === 'vidnext' || provider === 'vidprime') {
        targetWindow.postMessage({ action: 'setPlaybackRate', rate }, '*');
      }
      setPlaybackRate(rate);
    },
    [enableRemoteControl, capabilities.canSpeed, iframeRef, provider]
  );

  // Parent keyboard shortcuts trigger whichever remote controls the active server supports.
  useEffect(() => {
    if (!active || !supportsAnyControl) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && ['INPUT', 'TEXTAREA', 'SELECT', 'BUTTON'].includes(target.tagName)) return;
      const key = event.key.toLowerCase();
      if ((event.code === 'Space' || key === 'k') && capabilities.canPlayPause) {
        event.preventDefault();
        togglePlayPause();
      } else if ((event.key === 'ArrowLeft' || key === 'j') && capabilities.canSeek) {
        event.preventDefault();
        seekBy(-10);
      } else if ((event.key === 'ArrowRight' || key === 'l') && capabilities.canSeek) {
        event.preventDefault();
        seekBy(10);
      } else if (key === 'm' && capabilities.canVolume) {
        event.preventDefault();
        toggleMute();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [active, supportsAnyControl, capabilities, togglePlayPause, seekBy, toggleMute]);

  const iframeProps = useMemo(
    () => ({
      referrerPolicy: 'no-referrer' as const,
      ...(shieldEnabled ? { sandbox: STRICT_SANDBOX } : {}),
    }),
    [shieldEnabled]
  );

  return {
    shieldEnabled,
    toggleShield,
    iframeProps,
    iframeKeySuffix: shieldEnabled ? 'shield' : 'compat',
    capabilities,
    canRemoteControl: capabilities.canPlayPause && enableRemoteControl,
    isPlaying,
    isMuted,
    playbackRate,
    togglePlayPause,
    seekBy,
    toggleMute,
    changeSpeed,
    currentTime,
    duration,
    redirectNotice,
    dismissRedirectNotice: () => setRedirectNotice(null),
  };
}
