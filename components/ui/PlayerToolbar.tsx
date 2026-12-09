'use client';

import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CircleHelp,
  Expand,
  FastForward,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  ShieldAlert,
  ShieldCheck,
  Subtitles,
} from 'lucide-react';
import type { ServerCapabilities } from '@/lib/utils/serverCapabilities';
import styles from './PlayerToolbar.module.css';

export type VideoFitMode = 'fit' | 'fill' | 'zoom';

const FIT_MODE_LABELS: Record<VideoFitMode, string> = {
  fit: 'Fit',
  fill: 'Fill',
  zoom: 'Zoom',
};

export function getVideoFitTransform(mode: VideoFitMode): string {
  if (mode === 'fill') return 'scale(1.16)';
  if (mode === 'zoom') return 'scale(1.34)';
  return 'scale(1)';
}

const SPEED_OPTIONS = [0.75, 1, 1.25, 1.5, 2];

export type ExternalSubtitleOption = {
  id?: string | number;
  label: string;
  url: string;
};

type Props = {
  title: string;
  episode?: string;
  servers: { name: string }[];
  selectedServer: number;
  onServerChange: (index: number) => void;
  onClose: () => void;
  onFullscreen: () => void;
  warningText?: string;
  shieldEnabled?: boolean;
  onToggleShield?: () => void;
  capabilities?: ServerCapabilities;
  canRemoteControl?: boolean;
  isPlaying?: boolean;
  isMuted?: boolean;
  playbackRate?: number;
  onTogglePlayPause?: () => void;
  onSeekBy?: (deltaSeconds: number) => void;
  onToggleMute?: () => void;
  onChangeSpeed?: (rate: number) => void;
  /** Shown ONLY on VidLink & VidPrime when viewing mapped Anime episodes */
  showAnimeSubDub?: boolean;
  animeVoice?: 'sub' | 'dub';
  onChangeAnimeVoice?: (voice: 'sub' | 'dub') => void;
  /** Shown ONLY on CineSrc for TV & Anime */
  showAutoSkip?: boolean;
  autoSkip?: boolean;
  onToggleAutoSkip?: () => void;
  /** Shown ONLY on VidLink when custom DB VTT subtitles exist */
  showExternalSubs?: boolean;
  externalSubtitles?: ExternalSubtitleOption[];
  selectedExternalSubIndex?: number;
  onChangeExternalSub?: (index: number) => void;
  /** Video display framing mode: fit (1x), fill (1.16x), zoom (1.34x) */
  videoFitMode?: VideoFitMode;
  onCycleVideoFit?: () => void;
};

export function PlayerToolbar({
  title,
  episode,
  servers,
  selectedServer,
  onServerChange,
  onClose,
  onFullscreen,
  warningText,
  shieldEnabled = true,
  onToggleShield,
  capabilities,
  canRemoteControl = false,
  isPlaying = false,
  isMuted = false,
  playbackRate = 1,
  onTogglePlayPause,
  onSeekBy,
  onToggleMute,
  onChangeSpeed,
  showAnimeSubDub = false,
  animeVoice = 'sub',
  onChangeAnimeVoice,
  showAutoSkip = false,
  autoSkip = true,
  onToggleAutoSkip,
  showExternalSubs = false,
  externalSubtitles = [],
  selectedExternalSubIndex = -1,
  onChangeExternalSub,
  videoFitMode = 'fit',
  onCycleVideoFit,
}: Props) {
  const selectId = useId();
  const help = useRef<HTMLDetailsElement>(null);
  const helpSummary = useRef<HTMLElement>(null);
  const serverMenu = useRef<HTMLDivElement>(null);
  const serverTrigger = useRef<HTMLButtonElement>(null);
  const [serverOpen, setServerOpen] = useState(false);
  const [menuPos, setMenuPos] = useState<{ top: number; right: number } | null>(null);
  const [helpPos, setHelpPos] = useState<{ top: number; right: number } | null>(null);

  const canPlayPause = capabilities ? capabilities.canPlayPause : canRemoteControl;
  const canSeek = capabilities ? capabilities.canSeek : canRemoteControl;
  const canSpeed = capabilities ? capabilities.canSpeed : false;

  const updateFloatingPositions = () => {
    const srvRect = serverTrigger.current?.getBoundingClientRect();
    if (srvRect) {
      setMenuPos({
        top: Math.round(srvRect.bottom + 8),
        right: Math.max(10, Math.round(window.innerWidth - srvRect.right)),
      });
    }
    const helpRect = helpSummary.current?.getBoundingClientRect();
    if (helpRect) {
      setHelpPos({
        top: Math.round(helpRect.bottom + 8),
        right: Math.max(12, Math.round(window.innerWidth - helpRect.right)),
      });
    }
  };

  useEffect(() => {
    if (serverOpen) {
      updateFloatingPositions();
      serverMenu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
    }
  }, [serverOpen]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (help.current && !help.current.contains(event.target as Node)) help.current.open = false;
      if (!serverMenu.current?.contains(event.target as Node)) setServerOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && help.current?.open) {
        help.current.open = false;
        help.current.querySelector('summary')?.focus();
      }
    };
    const blur = () => { if (help.current) help.current.open = false; setServerOpen(false); };
    const resize = () => {
      if (serverOpen || help.current?.open) updateFloatingPositions();
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', blur);
    window.addEventListener('resize', resize);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', resize);
    };
  }, [serverOpen]);

  const cycleSpeed = () => {
    if (!onChangeSpeed) return;
    const idx = SPEED_OPTIONS.indexOf(playbackRate);
    const next = SPEED_OPTIONS[(idx + 1) % SPEED_OPTIONS.length];
    onChangeSpeed(next);
  };

  return <header className={styles.toolbar} aria-label="Player controls">
    <button className={`${styles.iconButton} ${styles.backButton}`} onClick={onClose} aria-label="Close player and return to details" title="Back to details"><ArrowLeft size={19} /></button>
    <div className={styles.heading}>
      <h2 title={title}>{title}</h2>
      {episode && <p title={episode}>{episode}</p>}
    </div>
    <div className={styles.controls}>
      {canSeek && onSeekBy && (
        <button
          className={styles.iconButton}
          onClick={() => onSeekBy(-10)}
          aria-label="Rewind 10 seconds"
          title="Rewind 10s without clicking player (← / J)"
        >
          <RotateCcw size={16} />
        </button>
      )}
      {canPlayPause && onTogglePlayPause && (
        <button
          className={styles.iconButton}
          onClick={onTogglePlayPause}
          aria-label={isPlaying ? 'Pause video safely' : 'Play video safely'}
          title={isPlaying ? 'Pause without clicking player (Space)' : 'Play without clicking player (Space)'}
        >
          {isPlaying ? <Pause size={17} /> : <Play size={17} />}
        </button>
      )}
      {canSeek && onSeekBy && (
        <button
          className={styles.iconButton}
          onClick={() => onSeekBy(10)}
          aria-label="Forward 10 seconds"
          title="Forward 10s without clicking player (→ / L)"
        >
          <RotateCw size={16} />
        </button>
      )}
      {canSpeed && onChangeSpeed && (
        <button
          className={styles.pillButton}
          onClick={cycleSpeed}
          aria-label={`Playback speed ${playbackRate}x. Click to cycle speed.`}
          title="Playback speed (supported on this server)"
        >
          {playbackRate}×
        </button>
      )}
      {showAnimeSubDub && onChangeAnimeVoice && (
        <div className={styles.segmented} role="group" aria-label="Anime audio track">
          <button
            className={animeVoice === 'sub' ? styles.segmentActive : undefined}
            onClick={() => onChangeAnimeVoice('sub')}
            title="Japanese audio with subtitles"
          >
            SUB
          </button>
          <button
            className={animeVoice === 'dub' ? styles.segmentActive : undefined}
            onClick={() => onChangeAnimeVoice('dub')}
            title="English dubbed audio (falls back to Sub if unavailable)"
          >
            DUB
          </button>
        </div>
      )}
      {showAutoSkip && onToggleAutoSkip && (
        <button
          className={`${styles.pillButton} ${autoSkip ? styles.pillActive : ''}`}
          onClick={onToggleAutoSkip}
          aria-pressed={autoSkip}
          title="Auto-Skip intro & recap on CineSrc"
        >
          <FastForward size={13} aria-hidden="true" />
          <span>Skip {autoSkip ? 'ON' : 'OFF'}</span>
        </button>
      )}
      {showExternalSubs && externalSubtitles.length > 0 && onChangeExternalSub && (
        <label className={styles.subPicker} title="Inject custom Vouxa subtitles into VidLink">
          <Subtitles size={14} aria-hidden="true" />
          <span className={styles.subPickerText}>
            {selectedExternalSubIndex >= 0
              ? externalSubtitles[selectedExternalSubIndex]?.label || 'Sub'
              : 'Subs'}
          </span>
          <select
            aria-label="Custom subtitle track"
            value={selectedExternalSubIndex}
            onChange={(e) => onChangeExternalSub(Number(e.target.value))}
          >
            <option value={-1}>Subs: Default</option>
            {externalSubtitles.map((sub, idx) => (
              <option key={sub.id ?? idx} value={idx}>
                {sub.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {onToggleShield && (
        <button
          className={`${styles.shieldButton} ${shieldEnabled ? styles.shieldOn : styles.shieldOff}`}
          onClick={onToggleShield}
          aria-pressed={shieldEnabled}
          aria-label={shieldEnabled ? 'Ad & Redirect Shield is ON. Click to switch to compatibility mode.' : 'Ad & Redirect Shield is OFF (Compatibility Mode). Click to turn ON.'}
          title={shieldEnabled ? 'Ad Shield ON — blocks popups & redirects. Click if video refuses to load.' : 'Compatibility Mode — Shield OFF. Click to re-enable popup & redirect blocking.'}
        >
          {shieldEnabled ? <ShieldCheck size={15} aria-hidden="true" /> : <ShieldAlert size={15} aria-hidden="true" />}
          <span>{shieldEnabled ? 'Shield ON' : 'Compat'}</span>
        </button>
      )}
      <div ref={serverMenu} className={styles.server} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setServerOpen(false);
      }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation(); setServerOpen(false); serverTrigger.current?.focus();
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          if (!serverOpen) { setServerOpen(true); return; }
          const items = Array.from(serverMenu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') || []);
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}>
        <button ref={serverTrigger} className={styles.serverTrigger} aria-haspopup="menu" aria-expanded={serverOpen} aria-controls={selectId} aria-label={`Server: ${servers[selectedServer]?.name || 'Unavailable'}`} disabled={!servers.length} onClick={() => { setServerOpen(!serverOpen); if (help.current) help.current.open = false; }}>
          <span className={styles.serverLabel}>Server</span>
          <span className={styles.serverName}>{servers[selectedServer]?.name || 'Unavailable'}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {serverOpen && <div
          id={selectId}
          role="menu"
          aria-label="Playback server"
          className={styles.serverMenu}
          style={menuPos ? { position: 'fixed', top: menuPos.top, right: menuPos.right, left: 'auto', transform: 'none' } : undefined}
        >
          {servers.map((server, index) => <button key={`${server.name}-${index}`} role="menuitemradio" aria-checked={selectedServer === index} tabIndex={-1} onClick={() => { onServerChange(index); setServerOpen(false); serverTrigger.current?.focus(); }}>
            <span>{server.name}</span>{selectedServer === index && <Check size={15} aria-hidden="true" />}
          </button>)}
        </div>}
      </div>
      <details ref={help} className={styles.help} onToggle={() => { if (help.current?.open) updateFloatingPositions(); }}>
        <summary ref={helpSummary} className={styles.iconButton} aria-label="Playback help" title="Playback help"><CircleHelp size={18} /></summary>
        <div
          className={styles.popover}
          style={
            helpPos
              ? ({
                  '--help-top': `${helpPos.top}px`,
                  '--help-right': `${helpPos.right}px`,
                } as React.CSSProperties)
              : undefined
          }
        >
          <strong>Trouble playing?</strong>
          <p>{warningText || 'Ad Shield blocks popup tabs and redirects.'}</p>
          <p>If any server is not working, not showing, or showing an error like &quot;please disable sandbox&quot;, turn off Shield to Compat (tap &quot;Shield ON&quot; in the toolbar).</p>
          <span>Switching servers, audio, or Shield mode reloads the player.</span>
        </div>
      </details>
      <button className={styles.iconButton} onClick={onFullscreen} aria-label="Enter fullscreen" title="Fullscreen"><Maximize size={18} /></button>
      {onCycleVideoFit && (
        <button
          className={`${styles.pillButton} ${videoFitMode !== 'fit' ? styles.pillActive : ''}`}
          onClick={onCycleVideoFit}
          aria-label={`Screen mode: ${FIT_MODE_LABELS[videoFitMode]}. Click to switch Fit, Fill, or Zoom.`}
          title="Switch screen framing (Fit / Fill / Zoom) to remove black bars"
        >
          <Expand size={13} aria-hidden="true" />
          <span>{FIT_MODE_LABELS[videoFitMode]}</span>
        </button>
      )}
    </div>
  </header>;
}

export function useFullscreenHudVisibility(isFullscreen: boolean) {
  const [hudVisible, setHudVisible] = useState(true);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const scheduleHide = useCallback(
    (delayMs: number) => {
      clearTimer();
      timerRef.current = setTimeout(() => {
        setHudVisible(false);
      }, delayMs);
    },
    [clearTimer]
  );

  // When entering fullscreen: stay visible for 4s, then fade out
  useEffect(() => {
    if (!isFullscreen) {
      clearTimer();
      setHudVisible(true);
      return;
    }
    setHudVisible(true);
    scheduleHide(4000);
    return clearTimer;
  }, [isFullscreen, clearTimer, scheduleHide]);

  // Tap/interaction reveals overlay and fades out again after 3s of no interaction
  const revealHud = useCallback(() => {
    if (!isFullscreen) return;
    setHudVisible(true);
    scheduleHide(3000);
  }, [isFullscreen, scheduleHide]);

  return { hudVisible, revealHud };
}

export function ExitPlayerFullscreen({
  onExit,
  videoFitMode = 'fit',
  onCycleVideoFit,
  hudVisible,
  onRevealHud,
}: {
  onExit: () => void;
  videoFitMode?: VideoFitMode;
  onCycleVideoFit?: () => void;
  hudVisible?: boolean;
  onRevealHud?: () => void;
}) {
  const internal = useFullscreenHudVisibility(hudVisible === undefined);
  const isVisible = hudVisible !== undefined ? hudVisible : internal.hudVisible;
  const handleReveal = onRevealHud || internal.revealHud;

  return (
    <>
      {!isVisible && (
        <button
          type="button"
          data-compact="true"
          className={styles.revealSensor}
          onPointerDown={handleReveal}
          onClick={handleReveal}
          aria-label="Show player controls"
        />
      )}
      <div
        className={`${styles.exitGroup} ${!isVisible ? styles.exitGroupHidden : ''}`}
        onPointerDown={handleReveal}
      >
        <button
          className={styles.exitBtn}
          onClick={() => {
            handleReveal();
            onExit();
          }}
          aria-label="Exit fullscreen"
          title="Exit fullscreen"
        >
          <Minimize size={16} />
          <span>Exit fullscreen</span>
        </button>
        {onCycleVideoFit && (
          <button
            className={`${styles.exitBtn} ${videoFitMode !== 'fit' ? styles.exitBtnActive : ''}`}
            onClick={() => {
              handleReveal();
              onCycleVideoFit();
            }}
            aria-label={`Screen framing: ${FIT_MODE_LABELS[videoFitMode]}`}
            title="Switch screen framing (Fit / Fill / Zoom)"
          >
            <Expand size={15} />
            <span>{FIT_MODE_LABELS[videoFitMode]}</span>
          </button>
        )}
      </div>
    </>
  );
}
