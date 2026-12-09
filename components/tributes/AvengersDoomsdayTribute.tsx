'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Bookmark, Check, Heart, ListPlus, Play, Share2, X } from 'lucide-react';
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

const DOOMSDAY_FALLBACK_DATES: Record<string, string> = {
  IN: '2026-12-17',
  AU: '2026-12-16',
  DE: '2026-12-16',
  FR: '2026-12-16',
  GB: '2026-12-16',
  AE: '2026-12-17',
  JP: '2026-12-18',
  US: '2026-12-18',
  CA: '2026-12-18',
};

const DOSSIERS = [
  {
    index: '01 // EARTH-616',
    title: 'The Avengers',
    figures: 'Steve · Thor · Sam · Yelena',
    note: 'A fractured world faces the final collision of sacred time.',
  },
  {
    index: '02 // EARTH-828',
    title: 'First Family',
    figures: 'Reed · Sue · Ben · Johnny',
    note: 'Two realities cross the exact coordinates with no retreat.',
  },
  {
    index: '03 // LATVERIA',
    title: 'Victor von Doom',
    figures: 'Sovereign Will · Arcane Iron',
    note: 'Where every timeline breaks, one architect stands unshaken.',
  },
];

type AnomalyKind = 'thor' | 'loki' | 'strange' | 'spidey' | 'doom' | 'incursion' | 'telemetry';

interface ActiveAnomaly {
  kind: AnomalyKind;
  startMs: number;
  durationMs: number;
  seedX: number;
  seedY: number;
  boltSegments?: Array<{ x1: number; y1: number; x2: number; y2: number; branch?: boolean }>;
}

function generateBolt(startX: number, startY: number, endX: number, endY: number) {
  const segments: Array<{ x1: number; y1: number; x2: number; y2: number; branch?: boolean }> = [];
  const steps = 11;
  let px = startX;
  let py = startY;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const jitter = i === steps ? 0 : (Math.random() - 0.5) * 62;
    const nx = startX + (endX - startX) * t + jitter;
    const ny = startY + (endY - startY) * t;
    segments.push({ x1: px, y1: py, x2: nx, y2: ny });
    if (i >= 3 && i <= 8 && Math.random() > 0.45) {
      const bx = nx + (Math.random() > 0.5 ? 1 : -1) * (35 + Math.random() * 55);
      const by = ny + 38 + Math.random() * 65;
      segments.push({ x1: nx, y1: ny, x2: bx, y2: by, branch: true });
    }
    px = nx;
    py = ny;
  }
  return segments;
}

export function AvengersDoomsdayTribute({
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
  const keyBufRef = useRef('');
  const triggerDoomPulseRef = useRef<(() => void) | null>(null);

  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [doomAwakened, setDoomAwakened] = useState(false);
  const [crestTaps, setCrestTaps] = useState(0);
  const [trailerOpen, setTrailerOpen] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  const resolvedRelease = useMemo(
    () => resolveRegionalRelease(movie, null, DOOMSDAY_FALLBACK_DATES),
    [movie]
  );

  useEffect(() => {
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key.length !== 1) return;
      keyBufRef.current = (keyBufRef.current + e.key.toLowerCase()).slice(-4);
      if (keyBufRef.current === 'doom') {
        setDoomAwakened((v) => !v);
        triggerDoomPulseRef.current?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Living Marvel FX + Emerald Particle Field (Thor Thunder, Loki Time Strands, Dr. Strange Mandala, Spider-Man Web, Doom Arc)
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let pointerX = 0.5;
    let pointerY = 0.35;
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

    const particles = Array.from({ length: 54 }, (_, i) => ({
      x: Math.random() * (stage.clientWidth || window.innerWidth),
      y: Math.random() * (stage.clientHeight || window.innerHeight),
      vx: (Math.random() - 0.5) * 0.28,
      vy: -0.18 - Math.random() * 0.42,
      size: 0.9 + Math.random() * 1.8,
      alpha: 0.14 + Math.random() * 0.45,
      pale: i % 6 === 0,
    }));

    const cycleOrder: AnomalyKind[] = ['thor', 'strange', 'loki', 'incursion', 'spidey', 'telemetry', 'doom'];
    let cycleIdx = 0;
    const activeAnomalies: ActiveAnomaly[] = [];
    // Frequent, staggered zero-lag Marvel FX (~2.1s–2.8s cadence, max 2 concurrent, zero heavy shadowBlur)
    let nextAnomalyAt = performance.now() + 700;

    const spawnAnomaly = (kind: AnomalyKind, now: number) => {
      const w = canvas.width / dpr;
      const h = Math.min(canvas.height / dpr, 860);
      if (kind === 'thor') {
        const sx = w * (0.2 + Math.random() * 0.6);
        const ex = sx + (Math.random() - 0.5) * 165;
        activeAnomalies.push({
          kind,
          startMs: now,
          durationMs: 1100,
          seedX: sx,
          seedY: 0,
          boltSegments: generateBolt(sx, 0, ex, h * 0.55),
        });
      } else if (kind === 'loki') {
        activeAnomalies.push({
          kind,
          startMs: now,
          durationMs: 2500,
          seedX: Math.random() > 0.5 ? 0.16 : 0.84,
          seedY: 0.35,
        });
      } else if (kind === 'strange') {
        activeAnomalies.push({
          kind,
          startMs: now,
          durationMs: 2500,
          seedX: Math.random() > 0.5 ? 0.84 : 0.16,
          seedY: 0.25,
        });
      } else if (kind === 'spidey') {
        activeAnomalies.push({
          kind,
          startMs: now,
          durationMs: 1950,
          seedX: Math.random() > 0.5 ? 0 : w,
          seedY: 0,
        });
      } else if (kind === 'incursion') {
        activeAnomalies.push({
          kind,
          startMs: now,
          durationMs: 2200,
          seedX: Math.random() > 0.5 ? 0.22 : 0.78,
          seedY: 0.38,
        });
      } else if (kind === 'telemetry') {
        activeAnomalies.push({
          kind,
          startMs: now,
          durationMs: 2000,
          seedX: Math.random() > 0.5 ? 0.19 : 0.81,
          seedY: 0.64,
        });
      } else {
        activeAnomalies.push({
          kind: 'doom',
          startMs: now,
          durationMs: 2150,
          seedX: w * 0.5,
          seedY: h * 0.42,
        });
      }
      if (activeAnomalies.length > 2) {
        activeAnomalies.shift();
      }
    };

    triggerDoomPulseRef.current = () => {
      const now = performance.now();
      spawnAnomaly('doom', now);
      nextAnomalyAt = now + 2200;
    };

    const onMove = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerX = (e.clientX - rect.left) / rect.width;
      pointerY = (e.clientY - rect.top) / rect.height;
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('resize', resize);

    const draw = (now: number) => {
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const heroH = Math.min(h, 860);
      ctx.clearRect(0, 0, w, h);

      // Base drifting emerald dust
      const speed = doomAwakened ? 1.85 : 1;
      for (const p of particles) {
        p.x += (p.vx + (pointerX - 0.5) * 0.25) * speed;
        p.y += p.vy * speed;
        if (p.y < -10) {
          p.y = h + 10;
          p.x = Math.random() * w;
        }
        if (p.x < -10) p.x = w + 10;
        if (p.x > w + 10) p.x = -10;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.pale
          ? `rgba(220, 245, 232, ${p.alpha * 0.6})`
          : `rgba(16, 185, 129, ${doomAwakened ? p.alpha * 1.2 : p.alpha})`;
        ctx.fill();
      }

      if (w >= 900) {
        const cx = pointerX * w;
        const cy = pointerY * heroH;
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, doomAwakened ? 340 : 230);
        grad.addColorStop(0, doomAwakened ? 'rgba(52, 211, 153, 0.11)' : 'rgba(16, 185, 129, 0.055)');
        grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }

      // Frequent staggered FX spawn (smooth 2.0–2.7s rhythm without lag)
      if (now >= nextAnomalyAt) {
        spawnAnomaly(cycleOrder[cycleIdx % cycleOrder.length], now);
        cycleIdx += 1;
        nextAnomalyAt = now + 2050 + Math.random() * 650;
      }

      for (let idx = activeAnomalies.length - 1; idx >= 0; idx--) {
        const fx = activeAnomalies[idx];
        const progress = (now - fx.startMs) / fx.durationMs;
        if (progress >= 1) {
          activeAnomalies.splice(idx, 1);
          continue;
        }

        ctx.save();
        if (fx.kind === 'thor' && fx.boltSegments) {
          // Branched azure thunderstrike + zero-lag layered core glow + double strobe sky flash
          const pulse =
            progress < 0.22
              ? Math.sin((progress / 0.22) * Math.PI)
              : progress < 0.55
                ? Math.sin(((progress - 0.22) / 0.33) * Math.PI) * 0.85
                : Math.max(0, 1 - (progress - 0.55) / 0.45) * 0.35;

          if (pulse > 0.02) {
            const skyFlash = ctx.createRadialGradient(fx.seedX, 40, 10, fx.seedX, 180, w * 0.6);
            skyFlash.addColorStop(0, `rgba(125, 211, 252, ${pulse * 0.24})`);
            skyFlash.addColorStop(1, 'rgba(0, 0, 0, 0)');
            ctx.fillStyle = skyFlash;
            ctx.fillRect(0, 0, w, heroH);

            for (const seg of fx.boltSegments) {
              // Fast outer azure glow pass + crisp white core pass (no slow shadowBlur)
              ctx.beginPath();
              ctx.moveTo(seg.x1, seg.y1);
              ctx.lineTo(seg.x2, seg.y2);
              ctx.lineWidth = seg.branch ? 3 : 6;
              ctx.strokeStyle = `rgba(56, 189, 248, ${pulse * (seg.branch ? 0.2 : 0.32)})`;
              ctx.stroke();

              ctx.lineWidth = seg.branch ? 1 : 2.1;
              ctx.strokeStyle = `rgba(224, 242, 254, ${pulse * (seg.branch ? 0.6 : 0.94)})`;
              ctx.stroke();
            }
          }
        } else if (fx.kind === 'loki') {
          const env = Math.sin(progress * Math.PI);
          const anchorX = fx.seedX * w;
          for (let s = 0; s < 5; s++) {
            ctx.beginPath();
            const spread = (s - 2) * (w < 600 ? 18 : 34);
            const startX = anchorX + spread;
            ctx.moveTo(startX, heroH + 20);
            const wave = Math.sin(progress * Math.PI * 2 + s * 0.9) * (w < 600 ? 32 : 68);
            ctx.bezierCurveTo(
              startX + wave,
              heroH * 0.68,
              anchorX - spread * 0.6 - wave * 0.7,
              heroH * 0.34,
              w * 0.5 + spread * 1.9,
              -20
            );
            ctx.lineWidth = s % 2 === 0 ? 1.5 : 1;
            ctx.strokeStyle =
              s % 2 === 0
                ? `rgba(52, 211, 153, ${env * 0.38})`
                : `rgba(251, 191, 36, ${env * 0.28})`;
            ctx.stroke();
          }
        } else if (fx.kind === 'strange') {
          const env = Math.sin(progress * Math.PI);
          const cx = fx.seedX * w;
          const cy = fx.seedY * heroH;
          const maxR = w < 600 ? 64 : 115;
          const r = maxR * (0.45 + 0.55 * Math.sin(progress * Math.PI * 0.85));

          ctx.translate(cx, cy);
          ctx.save();
          ctx.rotate(progress * Math.PI * 1.5);
          ctx.strokeStyle = `rgba(251, 146, 60, ${env * 0.45})`;
          ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.arc(0, 0, r, 0, Math.PI * 2);
          ctx.stroke();
          const sq = r * 0.7;
          ctx.strokeRect(-sq, -sq, sq * 2, sq * 2);
          ctx.rotate(Math.PI / 4);
          ctx.strokeRect(-sq, -sq, sq * 2, sq * 2);
          ctx.restore();

          ctx.save();
          ctx.rotate(-progress * Math.PI * 2.2);
          ctx.setLineDash([4, 7]);
          ctx.strokeStyle = `rgba(253, 186, 116, ${env * 0.38})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(0, 0, r * 0.48, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else if (fx.kind === 'spidey') {
          const env = Math.sin(progress * Math.PI);
          const ox = fx.seedX;
          const oy = 0;
          const dir = ox === 0 ? 1 : -1;
          const reach = w < 600 ? 155 : 270;
          const spokes = 6;

          ctx.strokeStyle = `rgba(226, 232, 240, ${env * 0.32})`;
          ctx.lineWidth = 0.95;
          for (let i = 0; i <= spokes; i++) {
            const angle = (Math.PI / 2) * (i / spokes);
            ctx.beginPath();
            ctx.moveTo(ox, oy);
            ctx.lineTo(ox + dir * Math.cos(angle) * reach, oy + Math.sin(angle) * reach);
            ctx.stroke();
          }
          for (let ring = 1; ring <= 4; ring++) {
            const rr = (reach / 4.2) * ring;
            ctx.beginPath();
            for (let i = 0; i <= spokes; i++) {
              const angle = (Math.PI / 2) * (i / spokes);
              const px = ox + dir * Math.cos(angle) * rr;
              const py = oy + Math.sin(angle) * rr;
              if (i === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.stroke();
          }
        } else if (fx.kind === 'incursion') {
          // Diagonal Multiversal Incursion Fracture opening & stitching shut cleanly
          const env = Math.sin(progress * Math.PI);
          const cx = fx.seedX * w;
          const cy = fx.seedY * heroH;
          const span = (w < 600 ? 70 : 120) * Math.sin(progress * Math.PI * 0.85);
          ctx.translate(cx, cy);
          ctx.rotate(-0.55);
          ctx.beginPath();
          ctx.moveTo(-span, 0);
          ctx.quadraticCurveTo(0, -14 * env, span, 0);
          ctx.quadraticCurveTo(0, 14 * env, -span, 0);
          ctx.fillStyle = `rgba(16, 185, 129, ${env * 0.16})`;
          ctx.fill();
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = `rgba(167, 243, 208, ${env * 0.55})`;
          ctx.stroke();
        } else if (fx.kind === 'telemetry') {
          // Stark / Latverian HUD Targeting Lock Arcs
          const env = Math.sin(progress * Math.PI);
          const cx = fx.seedX * w;
          const cy = fx.seedY * heroH;
          const rad = w < 600 ? 28 : 44;
          ctx.translate(cx, cy);
          ctx.rotate(progress * 2.4);
          ctx.strokeStyle = `rgba(52, 211, 153, ${env * 0.38})`;
          ctx.lineWidth = 1.1;
          for (let q = 0; q < 3; q++) {
            ctx.beginPath();
            ctx.arc(0, 0, rad, q * 2.09, q * 2.09 + 1.25);
            ctx.stroke();
          }
          ctx.beginPath();
          ctx.arc(0, 0, rad * 0.45, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(251, 191, 36, ${env * 0.3})`;
          ctx.stroke();
        } else if (fx.kind === 'doom') {
          // Doctor Doom Sovereign Latverian Hex + Expanding Ring Surge
          const env = Math.sin(progress * Math.PI);
          const r = (w < 600 ? 165 : 350) * progress;
          ctx.beginPath();
          ctx.arc(fx.seedX, fx.seedY, r, 0, Math.PI * 2);
          ctx.lineWidth = 2.4;
          ctx.strokeStyle = `rgba(16, 185, 129, ${env * 0.34})`;
          ctx.stroke();

          ctx.lineWidth = 1.2;
          ctx.strokeStyle = `rgba(167, 243, 208, ${env * 0.48})`;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(fx.seedX, fx.seedY, r * 0.66, 0, Math.PI * 2);
          ctx.lineWidth = 0.95;
          ctx.strokeStyle = `rgba(52, 211, 153, ${env * 0.3})`;
          ctx.stroke();
        }
        ctx.restore();
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('resize', resize);
    };
  }, [doomAwakened]);

  const handleCrestTap = () => {
    const next = crestTaps + 1;
    setCrestTaps(next);
    triggerDoomPulseRef.current?.();
    if (next % 3 === 0 || doomAwakened) {
      setDoomAwakened((prev) => !prev);
    }
  };

  const handleShare = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    const text = `Avengers: Doomsday — In Theaters ${resolvedRelease.formattedDate}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Avengers: Doomsday', text, url });
      } else {
        await navigator.clipboard.writeText(`${text}\n${url}`);
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 2000);
      }
    } catch {}
  };

  const parts = getCalendarCountdownParts(resolvedRelease.targetTimestampMs, nowMs);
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
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: '#050706',
        color: '#ECE8DD',
        fontFamily: 'Inter, system-ui, sans-serif',
      }}
    >
      <style>{`
        .doom-stage-bg {
          position: absolute;
          inset: 0;
          pointer-events: none;
          z-index: 0;
        }
        .doom-content {
          position: relative;
          z-index: 4;
          max-width: 1240px;
          margin: 0 auto;
          padding: 96px 40px 64px;
        }
        .doom-hero {
          min-height: calc(100svh - 170px);
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          text-align: center;
          padding: 18px 0 36px;
        }
        .doom-kicker {
          margin: 0 0 6px;
          font-size: clamp(11px, 1.35vw, 13px);
          font-weight: 700;
          letter-spacing: 0.32em;
          text-transform: uppercase;
        }
        .doom-countdown-row {
          display: inline-flex;
          align-items: flex-start;
          justify-content: center;
          gap: clamp(8px, 1.8vw, 22px);
          margin: 16px 0 20px;
          font-variant-numeric: tabular-nums;
        }
        .doom-col {
          display: flex;
          flex-direction: column;
          align-items: center;
          min-width: clamp(44px, 8vw, 96px);
        }
        .doom-digit {
          font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
          font-size: clamp(1.75rem, 6.2vw, 5.1rem);
          font-weight: 600;
          line-height: 0.95;
          letter-spacing: 0.04em;
          color: #F4F5F3;
          text-shadow: 0 0 36px rgba(16, 185, 129, 0.22);
        }
        .doom-colon {
          font-size: clamp(1.4rem, 5vw, 4.1rem);
          font-weight: 300;
          line-height: 0.92;
          color: rgba(236, 232, 221, 0.42);
          padding-top: 2px;
          user-select: none;
        }
        .doom-sublabel {
          margin-top: 9px;
          font-size: clamp(7px, 1.1vw, 10px);
          font-weight: 600;
          letter-spacing: 0.22em;
          color: rgba(182, 198, 188, 0.72);
        }
        .doom-title {
          font-family: var(--font-display), Georgia, serif;
          font-size: clamp(2rem, 4.8vw, 4rem);
          font-weight: 700;
          line-height: 1.02;
          letter-spacing: -0.02em;
          color: #ECE8DD;
          margin: 8px 0 8px;
        }
        .doom-date {
          margin: 0 0 16px;
          font-size: 12px;
          font-weight: 600;
          letter-spacing: 0.24em;
          text-transform: uppercase;
          color: #34D399;
        }
        .doom-overview {
          margin: 0;
          max-width: 600px;
          font-size: 14.5px;
          line-height: 1.68;
          color: #AEB8B3;
        }
        .doom-actions-strip {
          display: flex;
          align-items: center;
          justify-content: center;
          gap: 10px;
          flex-wrap: wrap;
          margin-top: 26px;
        }
        .doom-primary-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          height: 44px;
          padding: 0 22px;
          border-radius: 999px;
          border: none;
          background: #ECE8DD;
          color: #080B09;
          font-weight: 700;
          font-size: 13.5px;
          white-space: nowrap;
          cursor: pointer;
        }
        .doom-secondary-btn {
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
        .doom-icon-btn {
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
        .doom-hairline-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          border-top: 1px solid rgba(255, 255, 255, 0.09);
          border-bottom: 1px solid rgba(255, 255, 255, 0.09);
          margin: 20px 0 52px;
        }
        .doom-dossier-cell {
          padding: 26px 24px;
          border-right: 1px solid rgba(255, 255, 255, 0.08);
          min-width: 0;
        }
        .doom-dossier-cell:last-child {
          border-right: none;
        }
        .doom-cell-idx {
          display: block;
          font-size: 10px;
          font-weight: 700;
          letter-spacing: 0.2em;
          color: #34D399;
          margin-bottom: 7px;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .doom-cell-title {
          font-family: var(--font-display), Georgia, serif;
          font-size: 1.35rem;
          font-weight: 700;
          color: #ECE8DD;
          margin: 0 0 6px;
        }
        .doom-cell-fig {
          font-size: 12px;
          color: #8DA399;
          margin: 0 0 8px;
        }
        .doom-cell-note {
          font-size: 13px;
          line-height: 1.58;
          color: #A3AEA8;
          margin: 0;
        }
        @keyframes doomGearSlow {
          to { transform: rotate(360deg); }
        }
        @keyframes doomGearCounter {
          to { transform: rotate(-360deg); }
        }
        @media (max-width: 900px) {
          .doom-content {
            padding: max(16px, env(safe-area-inset-top)) 12px 44px;
          }
          .doom-hero {
            min-height: calc(100svh - 88px);
            padding: 12px 0 24px;
          }
          .doom-kicker {
            font-size: 9.5px;
            letter-spacing: 0.26em;
          }
          .doom-countdown-row {
            gap: 5px;
            margin: 12px 0 14px;
          }
          .doom-col {
            min-width: 44px;
          }
          .doom-digit {
            font-size: 1.62rem;
          }
          .doom-colon {
            font-size: 1.32rem;
          }
          .doom-sublabel {
            font-size: 6.5px;
            letter-spacing: 0.13em;
            margin-top: 5px;
          }
          .doom-title {
            font-size: 1.9rem;
            margin: 6px 0;
          }
          .doom-date {
            font-size: 10px;
            letter-spacing: 0.18em;
            margin-bottom: 12px;
          }
          .doom-overview {
            font-size: 12.5px;
            line-height: 1.55;
            max-width: 340px;
          }
          .doom-actions-strip {
            flex-wrap: nowrap;
            gap: 6px;
            margin-top: 20px;
          }
          .doom-primary-btn {
            height: 40px;
            min-height: 40px;
            padding: 0 15px;
            font-size: 12px;
            gap: 6px;
          }
          .doom-secondary-btn {
            height: 40px;
            min-height: 40px;
            padding: 0 12px;
            font-size: 11.5px;
            gap: 5px;
          }
          .doom-icon-btn {
            width: 40px;
            height: 40px;
            min-width: 40px;
            min-height: 40px;
            padding: 0;
          }
          .doom-icon-btn svg {
            width: 17px;
            height: 17px;
          }
          /* Keep all 3 points side-by-side in 1 crisp horizontal column row like desktop */
          .doom-hairline-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
            margin: 8px 0 34px;
          }
          .doom-dossier-cell {
            padding: 16px 8px;
            border-right: 1px solid rgba(255, 255, 255, 0.08);
          }
          .doom-cell-idx {
            font-size: 8px;
            letter-spacing: 0.08em;
            margin-bottom: 6px;
          }
          .doom-cell-title {
            font-size: 13.5px;
            margin-bottom: 5px;
            line-height: 1.18;
          }
          .doom-cell-fig {
            font-size: 10px;
            line-height: 1.32;
            margin-bottom: 6px;
          }
          .doom-cell-note {
            font-size: 10.5px;
            line-height: 1.42;
          }
        }
      `}</style>

      {/* Atmospheric Background + Living Marvel Canvas */}
      <div className="doom-stage-bg" aria-hidden="true">
        {backdropUrl && (
          <div
            style={{
              position: 'absolute',
              inset: 0,
              height: '920px',
              backgroundImage: `url(${backdropUrl})`,
              backgroundSize: 'cover',
              backgroundPosition: 'center 18%',
              opacity: doomAwakened ? 0.25 : 0.2,
              filter: 'grayscale(0.35) contrast(1.18) brightness(0.75)',
              transition: 'opacity 0.6s ease',
            }}
          />
        )}

        <div
          style={{
            position: 'absolute',
            inset: 0,
            background: doomAwakened
              ? 'radial-gradient(ellipse 68% 55% at 50% 24%, rgba(16, 185, 129, 0.24), transparent 70%), linear-gradient(125deg, rgba(16,185,129,0.12) 15%, transparent 52%), linear-gradient(180deg, rgba(5,7,6,0.5) 0%, rgba(5,7,6,0.88) 72%, #080808 100%)'
              : 'radial-gradient(ellipse 62% 52% at 50% 26%, rgba(16, 185, 129, 0.14), transparent 72%), linear-gradient(125deg, rgba(52,211,153,0.07) 18%, transparent 50%), linear-gradient(180deg, rgba(5,7,6,0.56) 0%, rgba(5,7,6,0.9) 72%, #080808 100%)',
            transition: 'background 0.6s ease',
          }}
        />

        <svg
          viewBox="0 0 1000 1000"
          style={{
            position: 'absolute',
            left: '50%',
            top: '380px',
            transform: 'translate(-50%, -50%)',
            width: 'min(940px, 145vw)',
            height: 'min(940px, 145vw)',
            opacity: doomAwakened ? 0.34 : 0.17,
            transition: 'opacity 0.6s ease',
          }}
        >
          <g style={{ transformOrigin: '500px 500px', animation: `doomGearSlow ${doomAwakened ? 38 : 80}s linear infinite` }}>
            <circle cx="500" cy="500" r="410" fill="none" stroke="rgba(52, 211, 153, 0.38)" strokeWidth="1" strokeDasharray="3 18" />
            <circle cx="500" cy="500" r="355" fill="none" stroke="rgba(236, 232, 221, 0.18)" strokeWidth="1" />
            <path d="M500 80 L500 120 M500 880 L500 920 M80 500 L120 500 M880 500 L920 500" stroke="rgba(52,211,153,0.45)" strokeWidth="1.5" />
          </g>
          <g style={{ transformOrigin: '500px 500px', animation: `doomGearCounter ${doomAwakened ? 26 : 56}s linear infinite` }}>
            <circle cx="500" cy="500" r="265" fill="none" stroke="rgba(16, 185, 129, 0.32)" strokeWidth="1" strokeDasharray="12 10" />
            <path d="M500 220 Q600 360 500 500 Q400 360 500 220 Z" fill="none" stroke="rgba(236, 232, 221, 0.08)" strokeWidth="1" />
            <path d="M220 500 Q360 600 500 500 Q360 400 220 500 Z" fill="none" stroke="rgba(236, 232, 221, 0.08)" strokeWidth="1" />
          </g>
        </svg>

        <canvas
          ref={canvasRef}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
        />
      </div>

      {/* Main Content */}
      <div className="doom-content">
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
              color: '#DCE3DF',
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

        {/* Full-Area Centered Countdown Stage (Identical structure Desktop & Mobile) */}
        <section className="doom-hero">
          <motion.button
            type="button"
            data-compact="true"
            whileTap={{ scale: 0.9 }}
            onClick={handleCrestTap}
            aria-label="Doom Crest"
            title="Doom"
            style={{
              background: 'transparent',
              border: 'none',
              color: doomAwakened ? '#34D399' : 'rgba(236, 232, 221, 0.5)',
              cursor: 'pointer',
              padding: '6px',
              marginBottom: '10px',
              filter: doomAwakened ? 'drop-shadow(0 0 14px rgba(52, 211, 153, 0.65))' : 'none',
              transition: 'color 0.35s ease, filter 0.35s ease',
            }}
          >
            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.35">
              <path d="M12 2L5 6v6.5c0 4.6 3.1 8 7 8.5 3.9-.5 7-3.9 7-8.5V6l-7-4z" />
              <path d="M8.5 10l2.8 1.3M15.5 10l-2.8 1.3M9.5 15.8h5" />
            </svg>
          </motion.button>

          <p
            className="doom-kicker"
            style={{
              color: doomAwakened ? '#34D399' : '#ECE8DD',
              transition: 'color 0.35s ease',
            }}
          >
            {doomAwakened ? 'VICTOR VON DOOM ARRIVES' : 'DOOMSDAY IS COMING'}
          </p>

          <div className="doom-countdown-row" role="timer" aria-label="Countdown to release">
            {clockUnits.map((unit, idx) => (
              <React.Fragment key={unit.label}>
                {idx > 0 && <span className="doom-colon" aria-hidden="true">:</span>}
                <div className="doom-col">
                  <span className="doom-digit" suppressHydrationWarning>
                    {String(unit.value).padStart(2, '0')}
                  </span>
                  <span className="doom-sublabel">{unit.label}</span>
                </div>
              </React.Fragment>
            ))}
          </div>

          <h1 className="doom-title">Avengers: Doomsday</h1>

          <p className="doom-date">In Theaters · {resolvedRelease.formattedDate}</p>

          <p className="doom-overview">{movie?.overview}</p>

          <div className="doom-actions-strip">
            {trailerKey && (
              <button type="button" onClick={() => setTrailerOpen(true)} className="doom-primary-btn">
                <Play size={13} fill="#080B09" />
                Watch Teaser
              </button>
            )}

            <button
              type="button"
              onClick={onToggleWatchlist}
              disabled={watchlistLoading}
              className="doom-secondary-btn"
              style={{
                background: inWatchlist ? 'rgba(16, 185, 129, 0.18)' : 'transparent',
                border: inWatchlist ? '1px solid #34D399' : '1px solid rgba(255, 255, 255, 0.2)',
                color: '#ECE8DD',
              }}
            >
              {inWatchlist ? <Check size={13} color="#34D399" /> : <Bookmark size={13} />}
              <span>{inWatchlist ? 'Saved' : 'Notify Me'}</span>
            </button>

            <button
              type="button"
              aria-label="Favorite"
              onClick={onToggleFavorite}
              className="doom-icon-btn"
              style={{
                background: isFavorite ? 'rgba(255, 107, 107, 0.14)' : 'transparent',
                border: isFavorite ? '1px solid rgba(255, 107, 107, 0.55)' : '1px solid rgba(255, 255, 255, 0.2)',
                color: isFavorite ? '#ff6b6b' : '#DCE3DF',
              }}
            >
              <Heart size={15} fill={isFavorite ? 'currentColor' : 'none'} />
            </button>

            <button
              type="button"
              aria-label="Save to Playlist"
              onClick={onOpenPlaylist}
              className="doom-icon-btn"
              style={{
                background: 'transparent',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                color: '#DCE3DF',
              }}
            >
              <ListPlus size={15} />
            </button>

            <button
              type="button"
              aria-label="Share"
              onClick={handleShare}
              className="doom-icon-btn"
              style={{
                background: 'transparent',
                border: '1px solid rgba(255, 255, 255, 0.2)',
                color: copiedShare ? '#34D399' : '#DCE3DF',
              }}
            >
              {copiedShare ? <Check size={15} /> : <Share2 size={14} />}
            </button>
          </div>
        </section>

        {/* 3-Column Horizontal Dossier Strip (Maintained across Desktop & Mobile) */}
        <section className="doom-hairline-grid" aria-label="Multiverse Overview">
          {DOSSIERS.map((entry) => (
            <div key={entry.index} className="doom-dossier-cell">
              <span className="doom-cell-idx">{entry.index}</span>
              <h2 className="doom-cell-title">{entry.title}</h2>
              <p className="doom-cell-fig">{entry.figures}</p>
              <p className="doom-cell-note">{entry.note}</p>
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
              background: 'rgba(4, 6, 5, 0.92)',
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
                border: '1px solid rgba(52, 211, 153, 0.35)',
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
                  color: '#ECE8DD',
                  display: 'grid',
                  placeItems: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={16} />
              </button>
              <iframe
                title="Avengers: Doomsday Teaser"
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
