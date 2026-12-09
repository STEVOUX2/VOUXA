'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Bookmark, Check, Eye, Heart, ListPlus, Play, Share2, X } from 'lucide-react';
import { CastStrip } from '@/components/ui/CastStrip';
import {
  getCalendarCountdownParts,
  resolveRegionalRelease,
} from '@/lib/utils/regionalRelease';

interface TributeProps {
  movie: any;
  cast: any[];
  trailerKey: string | null;
  inWatchlist: boolean;
  watchlistLoading: boolean;
  isFavorite: boolean;
  onToggleWatchlist: () => void;
  onToggleFavorite: () => void;
  onOpenPlaylist: () => void;
  onBack: () => void;
}

const DUNE3_FALLBACK_DATES: Record<string, string> = {
  IN: '2026-12-18',
  US: '2026-12-18',
  GB: '2026-12-18',
  JP: '2026-12-18',
  CA: '2026-12-18',
  AE: '2026-12-17',
  DE: '2026-12-17',
  AU: '2026-12-16',
  FR: '2026-12-16',
};

const CODEX_COLUMNS = [
  {
    index: '01 // GOLDEN PATH',
    title: 'Paul Atreides',
    subtitle: 'Year 12 · Arrakeen',
    note: 'Every vision of prescience tightens around the throne he built.',
  },
  {
    index: '02 // SIETCH TABR',
    title: 'Chani',
    subtitle: 'Deep Desert Oath',
    note: 'The sands preserve a loyalty that no empire can rewrite.',
  },
  {
    index: '03 // IMPERIUM',
    title: 'Scytale & Irulan',
    subtitle: 'Tleilaxu Plot',
    note: 'Rival houses and forbidden craft converge on House Atreides.',
  },
];

type DuneFxKind = 'voice' | 'ornithopter' | 'wormsign' | 'holtzman' | 'solar';

interface ActiveDuneFx {
  kind: DuneFxKind;
  startMs: number;
  durationMs: number;
  dir: 1 | -1;
}

function getConciseSynopsis(rawOverview?: string): string {
  const clean = String(rawOverview || '').trim();
  if (!clean) {
    return 'Twelve years into his reign over the Imperium, Paul Atreides faces a conspiracy closing in from both the throne and the deep desert.';
  }
  const firstSentence = clean.split(/(?<=[.!?])\s+/)[0] || clean;
  if (firstSentence.length <= 155) return firstSentence;
  return `${firstSentence.slice(0, 148).replace(/\s+\S*$/, '')}…`;
}

export function DunePartThreeTribute({
  movie,
  cast,
  trailerKey,
  inWatchlist,
  watchlistLoading,
  isFavorite,
  onToggleWatchlist,
  onToggleFavorite,
  onOpenPlaylist,
  onBack,
}: TributeProps) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const triggerManualFxRef = useRef<(() => void) | null>(null);
  const keyBufRef = useRef('');

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [ibadPrescience, setIbadPrescience] = useState(false);
  const [thumperCount, setThumperCount] = useState(0);
  const [tremorKey, setTremorKey] = useState(0);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const resolvedRelease = useMemo(
    () => resolveRegionalRelease(movie, null, DUNE3_FALLBACK_DATES),
    [movie]
  );

  const shortOverview = useMemo(() => getConciseSynopsis(movie?.overview), [movie?.overview]);

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.length !== 1) return;
      keyBufRef.current = (keyBufRef.current + e.key.toLowerCase()).slice(-5);
      if (keyBufRef.current === 'spice') {
        setIbadPrescience((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Distinct Arrakis Canvas Physics & Iconic Dune Franchise Timed FX:
  // Horizontal desert sand-wind streaks + (The Voice wave, Ornithopter flight, Shai-Hulud sand plume, Holtzman shield shimmer, Solar flare)
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = stage.clientWidth || window.innerWidth;
      const h = stage.clientHeight || window.innerHeight;
      canvas.width = w * dpr;
      canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    // Sweeping horizontal spice wind ribbons & fine sand motes across dunes (not rising dots!)
    const windStreaks = Array.from({ length: 46 }, () => ({
      x: Math.random() * (stage.clientWidth || window.innerWidth),
      y: Math.random() * Math.min(stage.clientHeight || window.innerHeight, 900),
      len: 10 + Math.random() * 28,
      vx: 0.75 + Math.random() * 1.45,
      vy: (Math.random() - 0.5) * 0.14,
      alpha: 0.08 + Math.random() * 0.24,
    }));

    const sandPlumes: Array<{ x: number; y: number; vx: number; vy: number; r: number; alpha: number }> = [];
    const fxOrder: DuneFxKind[] = ['ornithopter', 'voice', 'wormsign', 'holtzman', 'solar'];
    let fxIdx = 0;
    let activeFx: ActiveDuneFx | null = null;
    let nextFxAt = performance.now() + 1200;

    const spawnFx = (kind: DuneFxKind, now: number) => {
      const durations: Record<DuneFxKind, number> = {
        ornithopter: 3400,
        voice: 2200,
        wormsign: 2800,
        holtzman: 1900,
        solar: 2600,
      };
      activeFx = {
        kind,
        startMs: now,
        durationMs: durations[kind],
        dir: Math.random() > 0.5 ? 1 : -1,
      };
      if (kind === 'wormsign') {
        const w = canvas.width / dpr;
        const ridgeY = Math.min(canvas.height / dpr, 860) * 0.78;
        for (let i = 0; i < 24; i++) {
          sandPlumes.push({
            x: w * (0.28 + Math.random() * 0.44),
            y: ridgeY + Math.random() * 18,
            vx: (Math.random() - 0.5) * 1.4,
            vy: -0.65 - Math.random() * 1.35,
            r: 2 + Math.random() * 4.5,
            alpha: 0.2 + Math.random() * 0.3,
          });
        }
      }
    };

    triggerManualFxRef.current = () => {
      const now = performance.now();
      spawnFx('holtzman', now);
      const w = canvas.width / dpr;
      const ridgeY = Math.min(canvas.height / dpr, 860) * 0.78;
      for (let i = 0; i < 18; i++) {
        sandPlumes.push({
          x: w * (0.32 + Math.random() * 0.36),
          y: ridgeY,
          vx: (Math.random() - 0.5) * 1.6,
          vy: -0.8 - Math.random() * 1.4,
          r: 2 + Math.random() * 4,
          alpha: 0.26 + Math.random() * 0.28,
        });
      }
      nextFxAt = now + 5200;
    };

    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const heroH = Math.min(h, 860);
      ctx.clearRect(0, 0, w, h);

      if (!activeFx && now >= nextFxAt) {
        spawnFx(fxOrder[fxIdx % fxOrder.length], now);
        fxIdx += 1;
        nextFxAt = now + 4800 + Math.random() * 1400;
      }

      // Wind-swept horizontal Arrakis sand filaments
      const windMult = activeFx?.kind === 'wormsign' ? 2.1 : 1;
      for (const s of windStreaks) {
        s.x += s.vx * windMult;
        s.y += s.vy;
        if (s.x > w + 40) {
          s.x = -40;
          s.y = Math.random() * heroH;
        }
        ctx.beginPath();
        ctx.moveTo(s.x, s.y);
        ctx.lineTo(s.x + s.len, s.y + s.vy * 4);
        ctx.lineWidth = 1;
        ctx.strokeStyle = ibadPrescience
          ? `rgba(56, 189, 248, ${s.alpha})`
          : `rgba(226, 168, 86, ${s.alpha})`;
        ctx.stroke();
      }

      // Rising sand-plume spray from Shai-Hulud ridge disturbance
      for (let i = sandPlumes.length - 1; i >= 0; i--) {
        const sp = sandPlumes[i];
        sp.x += sp.vx + 0.45;
        sp.y += sp.vy;
        sp.vy *= 0.982;
        sp.alpha *= 0.972;
        if (sp.alpha <= 0.01) {
          sandPlumes.splice(i, 1);
          continue;
        }
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fillStyle = ibadPrescience
          ? `rgba(56, 189, 248, ${sp.alpha})`
          : `rgba(218, 155, 68, ${sp.alpha})`;
        ctx.fill();
      }

      if (activeFx) {
        const elapsed = now - activeFx.startMs;
        const p = elapsed / activeFx.durationMs;
        if (p >= 1) {
          activeFx = null;
        } else {
          ctx.save();
          if (activeFx.kind === 'ornithopter') {
            // Two distant dragonfly-winged Imperial Ornithopters gliding across solar horizon
            const env = Math.sin(p * Math.PI);
            for (let b = 0; b < 2; b++) {
              const offset = b * 0.07;
              const prog = Math.max(0, Math.min(1, p - offset));
              const bx =
                activeFx.dir === 1
                  ? w * (0.12 + prog * 0.76)
                  : w * (0.88 - prog * 0.76);
              const by = heroH * (0.21 + b * 0.045) - Math.sin(prog * Math.PI) * 18;
              const wingFlap = Math.sin(now * 0.06 + b) * 7;

              ctx.save();
              ctx.translate(bx, by);
              if (activeFx.dir === -1) ctx.scale(-1, 1);
              ctx.strokeStyle = `rgba(239, 224, 196, ${env * (b === 0 ? 0.55 : 0.35)})`;
              ctx.fillStyle = `rgba(239, 224, 196, ${env * (b === 0 ? 0.45 : 0.28)})`;
              ctx.lineWidth = 1.1;

              // Slim dragonfly fuselage
              ctx.beginPath();
              ctx.moveTo(-10, 0);
              ctx.lineTo(7, -1);
              ctx.lineTo(10, 1);
              ctx.lineTo(-10, 0.5);
              ctx.fill();

              // Articulated twin flapping blades
              ctx.beginPath();
              ctx.moveTo(1, 0);
              ctx.lineTo(-9, -6 - wingFlap);
              ctx.moveTo(2, 0);
              ctx.lineTo(-7, 5 + wingFlap * 0.7);
              ctx.stroke();
              ctx.restore();
            }
          } else if (activeFx.kind === 'voice') {
            // "THE VOICE" — Bene Gesserit sonic harmonic distortion bands expanding outward
            const env = Math.sin(p * Math.PI);
            const cx = w * 0.5;
            const cy = heroH * 0.44;
            for (let ring = 0; ring < 3; ring++) {
              const rp = Math.max(0, p - ring * 0.14);
              if (rp <= 0) continue;
              const rx = (w < 600 ? 150 : 340) * rp;
              const ry = (w < 600 ? 44 : 76) * rp;
              ctx.beginPath();
              ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
              ctx.lineWidth = 1.4 - ring * 0.3;
              ctx.strokeStyle = ibadPrescience
                ? `rgba(56, 189, 248, ${env * (0.42 - ring * 0.1)})`
                : `rgba(226, 178, 102, ${env * (0.42 - ring * 0.1)})`;
              ctx.stroke();
            }
          } else if (activeFx.kind === 'wormsign') {
            // Shai-Hulud seismic horizon wave rolling across desert crest
            const env = Math.sin(p * Math.PI);
            const waveX = w * p;
            const crestY = heroH * 0.78;
            const glow = ctx.createRadialGradient(waveX, crestY, 6, waveX, crestY, w < 600 ? 110 : 210);
            glow.addColorStop(0, `rgba(226, 168, 86, ${env * 0.32})`);
            glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = glow;
            ctx.fillRect(0, crestY - 120, w, 240);
          } else if (activeFx.kind === 'holtzman') {
            // Holtzman Personal Shield — iridescent amber/blue faceted diamond kinetic shimmer
            const env = Math.sin(p * Math.PI);
            const flicker = 0.65 + 0.35 * Math.sin(now * 0.045);
            const cx = w * 0.5;
            const cy = heroH * 0.43;
            const rw = (w < 600 ? 140 : 250) * (0.75 + p * 0.25);
            const rh = rw * 0.62;

            ctx.beginPath();
            ctx.moveTo(cx, cy - rh);
            ctx.lineTo(cx + rw, cy);
            ctx.lineTo(cx, cy + rh);
            ctx.lineTo(cx - rw, cy);
            ctx.closePath();

            ctx.lineWidth = 1.3;
            ctx.shadowBlur = 16;
            ctx.shadowColor = p < 0.5 ? '#38BDF8' : '#E2A856';
            ctx.strokeStyle =
              p < 0.5
                ? `rgba(56, 189, 248, ${env * flicker * 0.48})`
                : `rgba(226, 168, 86, ${env * flicker * 0.45})`;
            ctx.stroke();
          } else if (activeFx.kind === 'solar') {
            // Brutalist Arrakis Solar Corona breathing glare
            const env = Math.sin(p * Math.PI);
            const corona = ctx.createRadialGradient(w * 0.5, heroH * 0.22, 16, w * 0.5, heroH * 0.22, w < 600 ? 230 : 460);
            corona.addColorStop(
              0,
              ibadPrescience ? `rgba(56, 189, 248, ${env * 0.24})` : `rgba(234, 152, 58, ${env * 0.26})`
            );
            corona.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = corona;
            ctx.fillRect(0, 0, w, heroH);
          }
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [ibadPrescience]);

  const handleEclipsePulse = () => {
    triggerManualFxRef.current?.();
    const next = thumperCount + 1;
    setThumperCount(next);
    if (next % 3 === 0) {
      setTremorKey((k) => k + 1);
    }
  };

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const text = `Dune: Part Three — In Theaters ${resolvedRelease.formattedDate}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Dune: Part Three', text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      }
    } catch {}
  };

  const parts = getCalendarCountdownParts(resolvedRelease.targetTimestampMs, nowMs);
  const accentColor = ibadPrescience ? '#38BDF8' : '#E2A856';
  const backdropUrl = movie?.backdrop_path
    ? `https://image.tmdb.org/t/p/original${movie.backdrop_path}`
    : movie?.poster_path
      ? `https://image.tmdb.org/t/p/w1280${movie.poster_path}`
      : '';

  const clockUnits = [
    { label: 'MONTHS', value: parts.months },
    { label: 'DAYS', value: parts.days },
    { label: 'HOURS', value: parts.hours },
    { label: 'MINUTES', value: parts.minutes },
    { label: 'SECONDS', value: parts.seconds },
  ];

  return (
    <div
      ref={stageRef}
      key={tremorKey}
      className={tremorKey > 0 ? 'dune-tremor' : undefined}
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: '#090705',
        color: '#EFE6D5',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <style>{`
        .dune-stage-bg {
          position: absolute;
          inset: 0;
          pointer-events: none;
          z-index: 0;
        }
        .dune-content {
          position: relative;
          z-index: 4;
          max-width: 1240px;
          margin: 0 auto;
          padding: 96px 40px 64px;
        }
        .dune-hero {
          min-height: calc(100svh - 170px);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 18px 0 36px;
        }
        .dune-kicker {
          margin: 0 0 6px;
          font-size: clamp(11px, 1.35vw, 13px);
          font-weight: 700;
          letter-spacing: 0.34em;
          text-transform: uppercase;
        }
        .dune-countdown-row {
          display: inline-flex;
          align-items: flex-start;
          justify-content: center;
          gap: clamp(8px, 1.8vw, 22px);
          margin: 16px 0 20px;
          font-variant-numeric: tabular-nums;
        }
        .dune-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          min-width: clamp(44px, 8vw, 96px);
        }
        .dune-digit {
          font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
          font-size: clamp(1.75rem, 6.2vw, 5.1rem);
          font-weight: 600;
          line-height: 0.95;
          letter-spacing: 0.04em;
          color: #F6EFE2;
          text-shadow: 0 0 36px ${ibadPrescience ? 'rgba(56, 189, 248, 0.25)' : 'rgba(218, 162, 82, 0.22)'};
        }
        .dune-colon {
          font-size: clamp(1.4rem, 5vw, 4.1rem);
          font-weight: 300;
          line-height: 0.92;
          color: rgba(239, 230, 213, 0.42);
          padding-top: 2px;
          user-select: none;
        }
        .dune-sublabel {
          margin-top: 9px;
          font-size: clamp(7px, 1.1vw, 10px);
          font-weight: 600;
          letter-spacing: 0.22em;
          color: rgba(212, 198, 174, 0.72);
        }
        .dune-title {
          font-family: var(--font-display), Georgia, serif;
          font-size: clamp(2rem, 4.8vw, 4rem);
          font-weight: 700;
          line-height: 1.02;
          letter-spacing: 0.02em;
          color: #EFE6D5;
          margin: 8px 0 8px;
        }
        .dune-date {
          margin: 0 0 16px;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.24em;
          text-transform: uppercase;
        }
        .dune-overview {
          margin: 0;
          max-width: 580px;
          font-size: 14.5px;
          line-height: 1.68;
          color: #C7BBA7;
        }
        .dune-actions-strip {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          flex-wrap: wrap;
          margin-top: 26px;
        }
        .dune-primary-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          height: 44px;
          padding: 0 22px;
          border-radius: 999px;
          border: none;
          background: #EFE6D5;
          color: #090705;
          font-weight: 700;
          font-size: 13.5px;
          white-space: nowrap;
          cursor: pointer;
        }
        .dune-secondary-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          height: 44px;
          padding: 0 18px;
          border-radius: 999px;
          font-size: 13px;
          font-weight: 600;
          white-space: nowrap;
          cursor: pointer;
        }
        .dune-icon-btn {
          width: 44px;
          height: 44px;
          min-width: 44px;
          min-height: 44px;
          padding: 0;
          aspect-ratio: 1 / 1;
          border-radius: 50%;
          display: grid;
          place-items: center;
          flex-shrink: 0;
          cursor: pointer;
        }
        .dune-hairline-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          border-top: 1px solid rgba(255, 255, 255, 0.09);
          border-bottom: 1px solid rgba(255, 255, 255, 0.09);
          margin: 20px 0 52px;
        }
        .dune-codex-cell {
          padding: 26px 24px;
          border-right: 1px solid rgba(255, 255, 255, 0.08);
          min-width: 0;
        }
        .dune-codex-cell:last-child {
          border-right: none;
        }
        .dune-cell-idx {
          display: block;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.2em;
          margin-bottom: 7px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .dune-cell-title {
          font-family: var(--font-display), Georgia, serif;
          font-size: 1.35rem;
          font-weight: 700;
          color: #EFE6D5;
          margin: 0 0 6px;
        }
        .dune-cell-sub {
          font-size: 12px;
          color: #B5A894;
          margin: 0 0 8px;
        }
        .dune-cell-note {
          font-size: 13px;
          line-height: 1.58;
          color: #ACA18F;
          margin: 0;
        }
        @keyframes duneTremor {
          0%, 100% { transform: translate(0, 0); }
          20% { transform: translate(-2px, 1.5px); }
          40% { transform: translate(2px, -1.5px); }
          60% { transform: translate(-1.5px, -1px); }
          80% { transform: translate(1.5px, 1px); }
        }
        .dune-tremor {
          animation: duneTremor 0.38s ease-in-out 2;
        }
        @media (max-width: 900px) {
          .dune-content {
            padding: max(16px, env(safe-area-inset-top)) 12px 44px;
          }
          .dune-hero {
            min-height: calc(100svh - 88px);
            padding: 12px 0 24px;
          }
          .dune-kicker {
            font-size: 9.5px;
            letter-spacing: 0.26em;
          }
          .dune-countdown-row {
            gap: 5px;
            margin: 12px 0 14px;
          }
          .dune-col {
            min-width: 44px;
          }
          .dune-digit {
            font-size: 1.62rem;
          }
          .dune-colon {
            font-size: 1.32rem;
          }
          .dune-sublabel {
            font-size: 6.5px;
            letter-spacing: 0.13em;
            margin-top: 5px;
          }
          .dune-title {
            font-size: 1.9rem;
            margin: 6px 0;
          }
          .dune-date {
            font-size: 10px;
            letter-spacing: 0.18em;
            margin-bottom: 12px;
          }
          .dune-overview {
            font-size: 12.5px;
            line-height: 1.55;
            max-width: 340px;
          }
          .dune-actions-strip {
            flex-wrap: nowrap;
            gap: 5px;
            margin-top: 20px;
          }
          .dune-primary-btn {
            height: 38px;
            min-height: 38px;
            padding: 0 11px;
            font-size: 11px;
            gap: 4px;
          }
          .dune-secondary-btn {
            height: 38px;
            min-height: 38px;
            padding: 0 9px;
            font-size: 10.5px;
            gap: 4px;
          }
          .dune-icon-btn {
            width: 38px;
            height: 38px;
            min-width: 38px;
            min-height: 38px;
            padding: 0;
          }
          .dune-icon-btn svg {
            width: 16px;
            height: 16px;
          }
          .dune-hairline-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
            margin: 8px 0 34px;
          }
          .dune-codex-cell {
            padding: 16px 8px;
            border-right: 1px solid rgba(255, 255, 255, 0.08);
          }
          .dune-cell-idx {
            font-size: 8px;
            letter-spacing: 0.08em;
            margin-bottom: 6px;
          }
          .dune-cell-title {
            font-size: 13.5px;
            margin-bottom: 5px;
            line-height: 1.18;
          }
          .dune-cell-sub {
            font-size: 10px;
            line-height: 1.32;
            margin-bottom: 6px;
          }
          .dune-cell-note {
            font-size: 10.5px;
            line-height: 1.42;
          }
        }
      `}</style>

      {/* Distinct Brutalist Arrakis Monolith & Dune Ridge Horizon Stage */}
      <div className="dune-stage-bg" aria-hidden="true">
        {backdropUrl && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              height: '920px',
              backgroundImage: `url(${backdropUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center 20%',
              opacity: 0.24,
              filter: ibadPrescience
                ? 'hue-rotate(170deg) saturate(0.78) brightness(0.72)'
                : 'sepia(0.32) contrast(1.16) brightness(0.72)',
              transition: 'filter 0.7s ease',
            }}
          />
        )}

        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: ibadPrescience
              ? 'radial-gradient(ellipse 58% 44% at 50% 24%, rgba(56, 189, 248, 0.22), rgba(14, 116, 144, 0.06) 50%, transparent 76%), linear-gradient(180deg, rgba(6,9,13,0.46) 0%, rgba(7,9,11,0.88) 72%, #080808 100%)'
              : 'radial-gradient(ellipse 58% 44% at 50% 24%, rgba(226, 168, 86, 0.26), rgba(180, 83, 9, 0.08) 50%, transparent 76%), linear-gradient(180deg, rgba(9,7,5,0.46) 0%, rgba(9,7,5,0.88) 72%, #080808 100%)',
            transition: 'background 0.7s ease',
          }}
        />

        {/* Colossal Arrakis Solar Disk + Brutalist Monolith Pylons + Sculpted Dune Crests (No spinning circles!) */}
        <svg
          viewBox="0 0 1440 860"
          preserveAspectRatio="xMidYMid slice"
          style={{
            position: 'absolute',
            inset: '0 0 auto 0',
            width: '100%',
            height: '860px',
            opacity: 0.42,
          }}
        >
          {/* Massive stationary Arrakis Solar Eclipse disk */}
          <circle
            cx="720"
            cy="230"
            r="168"
            fill="none"
            stroke={ibadPrescience ? 'rgba(56,189,248,0.28)' : 'rgba(226,168,86,0.28)'}
            strokeWidth="1.2"
          />
          <circle
            cx="720"
            cy="230"
            r="152"
            fill="rgba(5, 4, 3, 0.36)"
          />

          {/* Twin Brutalist Imperium Citadel Monoliths */}
          <polygon points="150,740 215,180 245,180 285,740" fill="rgba(18, 13, 9, 0.58)" />
          <polygon points="1290,740 1225,180 1195,180 1155,740" fill="rgba(18, 13, 9, 0.58)" />

          {/* Sweeping Arrakis Desert Dune Horizon Ridges */}
          <path
            d="M0 645 Q360 585 720 640 T1440 615 L1440 860 L0 860 Z"
            fill="rgba(14, 10, 7, 0.65)"
          />
          <path
            d="M0 690 Q440 635 880 685 T1440 660"
            fill="none"
            stroke={ibadPrescience ? 'rgba(56,189,248,0.2)' : 'rgba(226,168,86,0.22)'}
            strokeWidth="1.1"
          />
        </svg>

        <canvas
          ref={canvasRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        />
      </div>

      {/* Main Content */}
      <div className="dune-content">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <button
            type="button"
            data-compact="true"
            onClick={onBack}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
              background: 'transparent',
              border: 'none',
              borderBottom: '1px solid rgba(255,255,255,0.16)',
              color: '#EFE6D5',
              padding: '6px 2px',
              fontSize: '12px',
              fontWeight: 500,
              letterSpacing: '0.08em',
              textTransform: 'uppercase',
              cursor: 'pointer',
            }}
          >
            <ArrowLeft size={14} /> Back
          </button>
        </div>

        {/* Centerpiece Arrakis Countdown Stage */}
        <section className="dune-hero">
          {/* Minimalist Atreides Monolith / Diamond Pulse Emblem */}
          <motion.button
            type="button"
            data-compact="true"
            whileTap={{ scale: 0.9 }}
            onClick={handleEclipsePulse}
            aria-label="Atreides Pulse"
            style={{
              background: 'transparent',
              border: 'none',
              color: accentColor,
              cursor: 'pointer',
              padding: '6px',
              marginBottom: '10px',
              filter: `drop-shadow(0 0 12px ${ibadPrescience ? 'rgba(56,189,248,0.55)' : 'rgba(226,168,86,0.55)'})`,
              transition: 'color 0.45s ease, filter 0.45s ease',
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35">
              <polygon points="12,3 21,12 12,21 3,12" />
              <line x1="12" y1="7" x2="12" y2="17" />
              <line x1="7" y1="12" x2="17" y2="12" />
            </svg>
          </motion.button>

          <p className="dune-kicker" style={{ color: accentColor, transition: 'color 0.45s ease' }}>
            THE GOLDEN PATH AWAITS
          </p>

          <div className="dune-countdown-row" role="timer" aria-label="Countdown to release">
            {clockUnits.map((unit, idx) => (
              <React.Fragment key={unit.label}>
                {idx > 0 && <span className="dune-colon" aria-hidden="true">:</span>}
                <div className="dune-col">
                  <span className="dune-digit" suppressHydrationWarning>
                    {String(unit.value).padStart(2, '0')}
                  </span>
                  <span className="dune-sublabel">{unit.label}</span>
                </div>
              </React.Fragment>
            ))}
          </div>

          <h1 className="dune-title">Dune: Part Three</h1>

          <p className="dune-date" style={{ color: accentColor, transition: 'color 0.45s ease' }}>
            In Theaters · {resolvedRelease.formattedDate}
          </p>

          {/* Concise 2-line Editorial Synopsis matching Doomsday scale */}
          <p className="dune-overview">{shortOverview}</p>

          <div className="dune-actions-strip">
            {trailerKey && (
              <button type="button" onClick={() => setTrailerOpen(true)} className="dune-primary-btn">
                <Play size={13} fill="#090705" />
                Watch Teaser
              </button>
            )}

            <button
              type="button"
              onClick={onToggleWatchlist}
              disabled={watchlistLoading}
              className="dune-secondary-btn"
              style={{
                background: inWatchlist ? 'rgba(226, 168, 86, 0.16)' : 'transparent',
                border: inWatchlist ? `1px solid ${accentColor}` : '1px solid rgba(255, 255, 255, 0.2)',
                color: '#EFE6D5',
              }}
            >
              {inWatchlist ? <Check size={13} color={accentColor} /> : <Bookmark size={13} />}
              <span>{inWatchlist ? 'Saved' : 'Notify Me'}</span>
            </button>

            <button
              type="button"
              aria-label="Favorite"
              onClick={onToggleFavorite}
              className="dune-icon-btn"
              style={{
                background: isFavorite ? 'rgba(255, 107, 107, 0.14)' : 'transparent',
                border: isFavorite ? '1px solid rgba(255, 107, 107, 0.55)' : '1px solid rgba(255, 255, 255, 0.2)',
                color: isFavorite ? '#ff6b6b' : '#EFE6D5',
              }}
            >
              <Heart size={14} fill={isFavorite ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              aria-label="Save to Playlist"
              onClick={onOpenPlaylist}
              className="dune-icon-btn"
              style={{
                background: 'transparent',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                color: '#EFE6D5',
              }}
            >
              <ListPlus size={14} />
            </button>

            <button
              type="button"
              aria-label="Toggle Eyes of Ibad"
              title="Eyes of Ibad"
              onClick={() => setIbadPrescience((v) => !v)}
              className="dune-icon-btn"
              style={{
                background: ibadPrescience ? 'rgba(56, 189, 248, 0.16)' : 'transparent',
                border: ibadPrescience ? '1px solid #38BDF8' : '1px solid rgba(255, 255, 255, 0.2)',
                color: ibadPrescience ? '#38BDF8' : '#EFE6D5',
              }}
            >
              <Eye size={14} />
            </button>

            <button
              type="button"
              aria-label="Share"
              onClick={handleShare}
              className="dune-icon-btn"
              style={{
                background: 'transparent',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                color: copiedShare ? accentColor : '#EFE6D5',
              }}
            >
              {copiedShare ? <Check size={14} /> : <Share2 size={14} />}
            </button>
          </div>
        </section>

        {/* 3-Column Horizontal Codex Strip */}
        <section className="dune-hairline-grid" aria-label="Arrakis Codex">
          {CODEX_COLUMNS.map((entry) => (
            <div key={entry.index} className="dune-codex-cell">
              <span
                className="dune-cell-idx"
                style={{ color: accentColor, transition: 'color 0.45s ease' }}
              >
                {entry.index}
              </span>
              <h2 className="dune-cell-title">{entry.title}</h2>
              <p className="dune-cell-sub">{entry.subtitle}</p>
              <p className="dune-cell-note">{entry.note}</p>
            </div>
          ))}
        </section>

        {cast.length > 0 && (
          <section style={{ paddingBottom: '12px' }}>
            <CastStrip cast={cast} />
          </section>
        )}
      </div>

      {/* Teaser Lightbox */}
      <AnimatePresence>
        {trailerOpen && trailerKey && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setTrailerOpen(false)}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 9999,
              background: 'rgba(6, 5, 4, 0.92)',
              backdropFilter: 'blur(16px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '20px',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                width: '100%',
                maxWidth: '960px',
                aspectRatio: '16 / 9',
                borderRadius: '10px',
                overflow: 'hidden',
                position: 'relative',
                border: `1px solid ${accentColor}`,
                background: '#000',
              }}
            >
              <button
                type="button"
                data-compact="true"
                aria-label="Close teaser"
                onClick={() => setTrailerOpen(false)}
                style={{
                  position: 'absolute',
                  top: '12px',
                  right: '12px',
                  zIndex: 10,
                  width: '36px',
                  height: '36px',
                  borderRadius: '50%',
                  background: 'rgba(8,8,8,0.85)',
                  border: '1px solid rgba(255,255,255,0.2)',
                  color: '#EFE6D5',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
              <iframe
                title="Dune: Part Three Teaser"
                src={`https://www.youtube-nocookie.com/embed/${trailerKey}?autoplay=1&rel=0`}
                allow="autoplay; encrypted-media; fullscreen"
                allowFullScreen
                style={{ width: '100%', height: '100%', border: 'none' }}
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
