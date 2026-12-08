'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/**
 * Controls a hero background YouTube trailer without ever exposing YouTube's
 * center play/pause/skip overlay (`|< (||) >|`):
 * - Omits `playlist=` (which spawns prev/next skip buttons) and loops via `seekTo(0)`.
 * - Subscribes to YouTube `infoDelivery` `playerState` and keeps the trailer hidden
 *   (`opacity: 0` over the crisp TMDB backdrop) until playback is actively running (`1`)
 *   and the initial player HUD fade has completed.
 */
export function useHeroTrailer(trailerKey: string | null, isPlayerOpen: boolean) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [muted, setMuted] = useState(true);
  const [showTrailer, setShowTrailer] = useState(false);
  const [origin, setOrigin] = useState('');
  const fadeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasPlayerOpenRef = useRef(false);

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const clearFadeTimer = useCallback(() => {
    if (fadeTimerRef.current) {
      clearTimeout(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
  }, []);

  const sendYtCmd = useCallback((func: string, args: unknown[] = []) => {
    iframeRef.current?.contentWindow?.postMessage(
      JSON.stringify({ event: 'command', func, args }),
      '*'
    );
  }, []);

  const embedUrl = useMemo(() => {
    if (!trailerKey) return '';
    const params = new URLSearchParams({
      autoplay: '1',
      mute: '1',
      controls: '0',
      disablekb: '1',
      fs: '0',
      iv_load_policy: '3',
      rel: '0',
      playsinline: '1',
      enablejsapi: '1',
    });
    if (origin) params.set('origin', origin);
    return `https://www.youtube-nocookie.com/embed/${trailerKey}?${params.toString()}`;
  }, [trailerKey, origin]);

  const handleIframeLoad = useCallback(() => {
    if (!iframeRef.current?.contentWindow) return;
    // Register for YouTube IFrame API state events cleanly without forcing a second playVideo flash.
    iframeRef.current.contentWindow.postMessage(JSON.stringify({ event: 'listening' }), '*');
    if (muted) sendYtCmd('mute');
    // Safety fallback in case cross-origin YouTube suppresses infoDelivery; still wait past HUD fade-out.
    clearFadeTimer();
    fadeTimerRef.current = setTimeout(() => {
      if (!isPlayerOpen) setShowTrailer(true);
    }, 2400);
  }, [muted, sendYtCmd, clearFadeTimer, isPlayerOpen]);

  useEffect(() => {
    if (!trailerKey) return;

    const handleYtMessage = (event: MessageEvent) => {
      if (iframeRef.current?.contentWindow && event.source !== iframeRef.current.contentWindow) return;
      try {
        const msg = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!msg || typeof msg !== 'object') return;
        const playerState =
          msg.event === 'infoDelivery' && typeof msg.info?.playerState === 'number'
            ? msg.info.playerState
            : msg.event === 'onStateChange' && typeof msg.info === 'number'
              ? msg.info
              : null;

        if (playerState === null) return;

        if (playerState === 1 && !isPlayerOpen) {
          clearFadeTimer();
          // Wait briefly after playback starts so YouTube's built-in center fade completely clears.
          fadeTimerRef.current = setTimeout(() => {
            setShowTrailer(true);
          }, 1200);
        } else if (playerState === 0) {
          // Seamless single-video loop without `playlist=` (which triggers |< and >| buttons).
          sendYtCmd('seekTo', [0, true]);
          sendYtCmd('playVideo');
        } else if (playerState === 2 || playerState === -1) {
          clearFadeTimer();
          setShowTrailer(false);
        }
      } catch {
        // Ignore non-JSON messages.
      }
    };

    window.addEventListener('message', handleYtMessage);
    return () => {
      window.removeEventListener('message', handleYtMessage);
      clearFadeTimer();
    };
  }, [trailerKey, isPlayerOpen, clearFadeTimer, sendYtCmd]);

  useEffect(() => {
    if (isPlayerOpen) {
      wasPlayerOpenRef.current = true;
      clearFadeTimer();
      setShowTrailer(false);
      sendYtCmd('pauseVideo');
    } else if (wasPlayerOpenRef.current) {
      wasPlayerOpenRef.current = false;
      sendYtCmd('playVideo');
    }
  }, [isPlayerOpen, clearFadeTimer, sendYtCmd]);

  const toggleMute = useCallback(() => {
    sendYtCmd(muted ? 'unMute' : 'mute');
    setMuted((m) => !m);
  }, [muted, sendYtCmd]);

  return {
    iframeRef,
    embedUrl,
    muted,
    showTrailer,
    handleIframeLoad,
    toggleMute,
  };
}
