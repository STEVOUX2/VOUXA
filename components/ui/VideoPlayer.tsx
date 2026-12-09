'use client';

import { useState, useEffect, useRef } from 'react';
import { motion } from 'framer-motion';
import { ShieldAlert, ShieldCheck } from 'lucide-react';
import { usePlayerShield } from '@/lib/hooks/usePlayerShield';
import { PlayerShieldNotice } from '@/components/ui/PlayerShieldNotice';

interface Subtitle {
  language: string;
  url: string;
}

interface VideoPlayerProps {
  tmdbId: number;
  title: string;
  subtitles?: Subtitle[];
  initialRuntime?: number;
}

export function VideoPlayer({ tmdbId, title, subtitles = [], initialRuntime = 0 }: VideoPlayerProps) {
  const [isTheaterMode, setIsTheaterMode] = useState(false);
  const [selectedSubtitle, setSelectedSubtitle] = useState<string | null>(null);
  const [syncOffset, setSyncOffset] = useState(0);
  const playerIframeRef = useRef<HTMLIFrameElement>(null);

  const embedUrl = `https://cinesrc.st/embed/movie/${tmdbId}${initialRuntime > 0 ? `?t=${initialRuntime}` : ''}`;

  const {
    shieldEnabled,
    toggleShield,
    iframeProps: playerIframeProps,
    iframeKeySuffix,
    redirectNotice,
    dismissRedirectNotice,
  } = usePlayerShield({
    active: true,
    embedUrl,
    iframeRef: playerIframeRef,
  });

  // Toggle body overflow when in theater mode
  useEffect(() => {
    if (isTheaterMode) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isTheaterMode]);

  return (
    <>
      {/* Theater Mode Overlay */}
      {isTheaterMode && (
        <div className="fixed inset-0 bg-black/95 z-[1200] transition-opacity duration-500" />
      )}

      <div className={`relative w-full max-w-6xl mx-auto transition-all duration-500 ${
        isTheaterMode ? 'fixed inset-3 md:inset-6 z-[1210] flex flex-col items-center justify-center max-w-none' : 'mt-4 mb-10'
      }`}>
        {/* Controls Bar */}
        <div className={`flex flex-wrap items-center justify-between gap-3 mb-4 w-full ${isTheaterMode ? 'max-w-6xl' : ''}`}>
          <h2 className="font-display text-lg md:text-xl text-white font-semibold truncate max-w-full sm:max-w-[55%]">
            Watching: <span className="text-primary">{title}</span>
          </h2>
          
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {subtitles.length > 0 && (
              <div className="flex items-center gap-2">
                <select 
                  className="bg-surface border border-white/10 text-white text-sm rounded-md px-3 py-1.5 focus:outline-none focus:border-primary/50"
                  value={selectedSubtitle || ''}
                  onChange={(e) => setSelectedSubtitle(e.target.value)}
                >
                  <option value="">No Subtitles</option>
                  {subtitles.map(sub => (
                    <option key={sub.language} value={sub.language}>{sub.language}</option>
                  ))}
                </select>
                
                {selectedSubtitle && (
                  <div className="flex items-center bg-surface border border-white/10 rounded-md overflow-hidden text-sm h-8">
                    <button 
                      onClick={() => setSyncOffset(prev => prev - 0.5)}
                      className="px-2 h-full hover:bg-surface-light hover:text-primary transition-colors text-white border-r border-white/10"
                      title="Delay subtitles (-0.5s)"
                    >
                      -
                    </button>
                    <span className="px-3 text-xs text-white/80 font-mono w-16 text-center">
                      {syncOffset > 0 ? '+' : ''}{syncOffset}s
                    </span>
                    <button 
                      onClick={() => setSyncOffset(prev => prev + 0.5)}
                      className="px-2 h-full hover:bg-surface-light hover:text-primary transition-colors text-white border-l border-white/10"
                      title="Advance subtitles (+0.5s)"
                    >
                      +
                    </button>
                  </div>
                )}
              </div>
            )}
            
            <button
              onClick={toggleShield}
              aria-pressed={shieldEnabled}
              title={shieldEnabled ? 'Ad Shield ON — blocks popups & redirects. Click if video refuses to load.' : 'Compatibility Mode — Shield OFF. Click to re-enable popup & redirect blocking.'}
              className={`flex items-center gap-1.5 border px-3 py-1.5 rounded-md transition-colors text-xs font-semibold ${
                shieldEnabled
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 hover:bg-emerald-500/25'
                  : 'bg-amber-500/15 border-amber-500/35 text-amber-300 hover:bg-amber-500/25'
              }`}
            >
              {shieldEnabled ? <ShieldCheck className="w-4 h-4" /> : <ShieldAlert className="w-4 h-4" />}
              <span>{shieldEnabled ? 'Shield ON' : 'Compat'}</span>
            </button>

            <button
              onClick={() => setIsTheaterMode(!isTheaterMode)}
              className="flex items-center gap-2 bg-surface hover:bg-surface-light border border-white/10 text-white px-4 py-1.5 rounded-md transition-colors text-sm font-medium"
            >
              {isTheaterMode ? (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" /></svg>
                  Exit Theater
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4m0 0h4M4 4l5 5m11-1V4m0 0h-4m4 0l-5 5M4 16v4m0 0h4m-4 0l5-5m11 5l-5-5m5 5v-4m0 4h-4" /></svg>
                  Theater Mode
                </>
              )}
            </button>
          </div>
        </div>

        {redirectNotice && (
          <div className={`mb-3 w-full rounded-lg overflow-hidden ${isTheaterMode ? 'max-w-6xl' : ''}`}>
            <PlayerShieldNotice message={redirectNotice} onEnableShield={toggleShield} onDismiss={dismissRedirectNotice} />
          </div>
        )}

        {/* Player Container */}
        <div className={`relative w-full aspect-video rounded-xl overflow-hidden shadow-[0_0_40px_rgba(231,200,138,0.1)] ring-1 ring-primary/20 bg-black ${isTheaterMode ? 'max-w-7xl' : ''}`}>
          <iframe
            ref={playerIframeRef}
            key={iframeKeySuffix}
            src={embedUrl}
            width="100%"
            height="100%"
            frameBorder="0"
            allowFullScreen
            allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
            {...playerIframeProps}
            className="w-full h-full border-0"
            title={`Watch ${title}`}
          />
            {/* VTT Subtitle Overlay mock implementation */}
            {selectedSubtitle && (
              <div className="absolute bottom-16 left-0 right-0 text-center pointer-events-none z-10">
                <span className="bg-black/60 text-white px-4 py-1 rounded text-lg lg:text-2xl font-medium drop-shadow-md">
                  [Subtitle track selected: {selectedSubtitle}]
                </span>
              </div>
            )}
        </div>
      </div>
    </>
  );
}
