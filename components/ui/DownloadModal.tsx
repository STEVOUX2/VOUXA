'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Film,
  Globe,
  HardDriveDownload,
  Magnet,
  Play,
  RefreshCw,
  Server,
  Subtitles,
  X,
} from 'lucide-react';
import type { DownloadRelease, SubtitleDownload } from '@/app/api/downloads/route';
import { getServerCapabilities } from '@/lib/utils/serverCapabilities';

type ServerItem = {
  name: string;
  url_template?: string | null;
  embed_url?: string | null;
  media_type?: string | null;
};

type SeasonOption = {
  season_number: number;
  name?: string;
  episode_count?: number;
};

type Props = {
  open: boolean;
  onClose: () => void;
  tmdbId: string | number;
  mediaType: 'movie' | 'tv';
  title: string;
  year?: string | number;
  servers: ServerItem[];
  onPlayOnServer?: (serverIndex: number, season?: number, episode?: number) => void;
  seasons?: SeasonOption[];
  initialSeason?: number;
  initialEpisode?: number;
  extraSubtitles?: { id?: string | number; language: string; url?: string; file_url?: string }[];
  defaultQuality?: 'auto' | '1080p' | '720p';
};

const SERVER_DOCS_NOTES: Record<string, { downloadSupport: string; highlights: string[] }> = {
  cinesrc: {
    downloadSupport: 'HLS stream + FebBox MP4 token support (?febbox=)',
    highlights: ['Auto-Skip Intro/Outro', 'Auto-Next Episode', 'Play/Pause/Seek/Mute/Speed API', 'Watch Party Sync'],
  },
  vidfast: {
    downloadSupport: 'Stream-only embed (no public direct download API)',
    highlights: ['Default Subtitles (?sub=en)', 'Next Button & Auto-Next', 'Play/Pause/Seek/Mute API', 'Watch Party Sync'],
  },
  vidlink: {
    downloadSupport: 'In-player Vidstack controls + External VTT Subs (?sub_file=)',
    highlights: ['MAL Anime Sub/Dub Endpoint', 'Custom VTT Subtitle Injection', 'JW / Default Player Toggle'],
  },
  vidmario: {
    downloadSupport: 'Stream-only embed (111Movies / VidMario)',
    highlights: ['Seek via SET_TIME API', 'Auto-Next Episode', 'Chromecast & PiP', 'HTTPS Logo Watermark'],
  },
  vidzee: {
    downloadSupport: 'Stream-only embed (no public direct download API)',
    highlights: ['Resume Progress (?startAt=)', 'MEDIA_DATA & PLAYER_EVENT Telemetry'],
  },
  vidzen: {
    downloadSupport: 'In-player Vidstack controls + 14 Planetary Nodes (VidCore direct)',
    highlights: ['Direct vidzen.fun (Ad Wrapper Removed)', 'Play/Pause/Seek/Mute API', 'Watch Party Sync'],
  },
  vidnext: {
    downloadSupport: 'Stream-only embed (Videasy / VidNext direct)',
    highlights: ['Direct vidnest.pro (Ad Wrapper Removed)', 'Built-in Episode List & Auto-Next', 'Speed + Live Theme API', 'Watch Party Sync'],
  },
  vidprime: {
    downloadSupport: 'In-player Vidstack controls (VidSrc / VidPrime direct)',
    highlights: ['Direct vidprime.top', 'MAL Anime Sub/Dub Endpoint', 'Play/Pause/Seek/Mute/Speed API', 'Watch Party Sync'],
  },
};

function ReleaseSkeletonRow({ delayMs }: { delayMs: number }) {
  return (
    <div
      className="dl-card dl-skeleton-card"
      style={{ animationDelay: `${delayMs}ms` }}
      aria-hidden="true"
    >
      <div className="dl-card-main">
        <div className="dl-badges-row">
          <span className="dl-skel dl-skel-pill" style={{ width: '64px' }} />
          <span className="dl-skel dl-skel-pill" style={{ width: '48px' }} />
          <span className="dl-skel dl-skel-pill" style={{ width: '92px' }} />
          <span className="dl-skel dl-skel-pill" style={{ width: '54px' }} />
        </div>
        <div className="dl-skel dl-skel-line" style={{ width: '82%' }} />
        <div className="dl-skel dl-skel-line" style={{ width: '46%', height: '10px' }} />
      </div>
      <div className="dl-actions">
        <span className="dl-skel dl-skel-btn" style={{ width: '132px' }} />
        <span className="dl-skel dl-skel-btn" style={{ width: '74px' }} />
      </div>
    </div>
  );
}

export function DownloadModal({
  open,
  onClose,
  tmdbId,
  mediaType,
  title,
  year,
  servers,
  onPlayOnServer,
  seasons = [],
  initialSeason = 1,
  initialEpisode = 1,
  extraSubtitles = [],
  defaultQuality = 'auto',
}: Props) {
  const [season, setSeason] = useState(initialSeason);
  const [episode, setEpisode] = useState(initialEpisode);
  const [activeTab, setActiveTab] = useState<'downloads' | 'subtitles' | 'servers'>('downloads');
  const [typeFilter, setTypeFilter] = useState<'all' | 'normal' | 'torrent'>('all');
  const [qualityFilter, setQualityFilter] = useState<'all' | '4K' | '1080p' | '720p'>(
    defaultQuality === '1080p' || defaultQuality === '720p' ? defaultQuality : 'all'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [releases, setReleases] = useState<DownloadRelease[]>([]);
  const [subtitles, setSubtitles] = useState<SubtitleDownload[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    setSeason(initialSeason);
  }, [initialSeason]);

  useEffect(() => {
    setEpisode(initialEpisode);
  }, [initialEpisode]);

  useEffect(() => {
    if (open) {
      setQualityFilter(defaultQuality === '1080p' || defaultQuality === '720p' ? defaultQuality : 'all');
    }
  }, [open, defaultQuality]);

  // Lock background page scroll cleanly while modal is open so mobile scroll stays inside modal.
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  const fetchSources = useCallback(
    (signal: AbortSignal) => {
      setLoading(true);
      setError(null);
      setReleases([]);
      setSubtitles([]);

      const params = new URLSearchParams({
        tmdbId: String(tmdbId),
        mediaType,
        title,
        season: String(season),
        episode: String(episode),
      });
      if (year) params.set('year', String(year));

      fetch(`/api/downloads?${params.toString()}`, { signal })
        .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))))
        .then((data) => {
          if (signal.aborted) return;
          setReleases(Array.isArray(data.releases) ? data.releases : []);
          setSubtitles(Array.isArray(data.subtitles) ? data.subtitles : []);
        })
        .catch((err) => {
          if (signal.aborted || err?.name === 'AbortError') return;
          setError(err?.message || 'Failed to load download sources');
        })
        .finally(() => {
          if (!signal.aborted) setLoading(false);
        });
    },
    [tmdbId, mediaType, title, year, season, episode]
  );

  useEffect(() => {
    if (!open || !tmdbId) return;
    const controller = new AbortController();
    fetchSources(controller.signal);
    return () => controller.abort();
  }, [open, tmdbId, fetchSources, reloadNonce]);

  const normalCount = useMemo(() => releases.filter((r) => r.kind === 'normal').length, [releases]);
  const torrentCount = useMemo(() => releases.filter((r) => r.kind === 'torrent').length, [releases]);

  const filteredReleases = useMemo(() => {
    return releases.filter((r) => {
      if (typeFilter !== 'all' && r.kind !== typeFilter) return false;
      if (qualityFilter !== 'all' && r.quality !== qualityFilter) return false;
      return true;
    });
  }, [releases, typeFilter, qualityFilter]);

  const combinedSubtitles = useMemo(() => {
    const dbSubs: SubtitleDownload[] = (extraSubtitles || [])
      .map((s) => ({ ...s, resolvedUrl: s?.file_url || s?.url || '' }))
      .filter((s) => Boolean(s.resolvedUrl))
      .map((s, i) => ({
        id: `vouxa-db-${s.id ?? i}`,
        lang: 'VOUXA',
        label: s.language || 'Subtitle Track',
        url: s.resolvedUrl,
        format: s.resolvedUrl.toLowerCase().includes('.vtt') ? 'VTT' : 'SUB',
      }));
    return [...dbSubs, ...subtitles];
  }, [extraSubtitles, subtitles]);

  const currentSeasonMeta = seasons.find((s) => s.season_number === season);
  const episodeCount = Math.max(1, currentSeasonMeta?.episode_count || 24);

  const copyLink = async (id: string, value?: string) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {}
  };

  if (!open) return null;

  return (
    <>
      <style>{`
        @keyframes vouxaDlFadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes vouxaDlDialogIn {
          from { opacity: 0; transform: translateY(14px) scale(0.985); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
        @keyframes vouxaDlSheetUp {
          from { opacity: 0; transform: translateY(36px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes vouxaDlTabIn {
          from { opacity: 0; transform: translateY(6px); }
          to { opacity: 1; transform: translateY(0); }
        }
        @keyframes vouxaDlShimmer {
          0% { background-position: -220% 0; }
          100% { background-position: 220% 0; }
        }
        .dl-overlay {
          position: fixed;
          inset: 0;
          z-index: 10000;
          background: rgba(4, 4, 6, 0.8);
          backdrop-filter: blur(12px);
          -webkit-backdrop-filter: blur(12px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          animation: vouxaDlFadeIn 0.18s ease-out;
        }
        .dl-dialog {
          width: 100%;
          max-width: 760px;
          max-height: 86vh;
          min-height: 0;
          background: linear-gradient(180deg, #131316 0%, #0d0d10 100%);
          border: 1px solid rgba(255, 255, 255, 0.11);
          border-radius: 18px;
          box-shadow: 0 28px 80px rgba(0, 0, 0, 0.82), 0 0 0 1px rgba(255, 255, 255, 0.03) inset;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          color: #F2F2F0;
          font-family: Inter, system-ui, sans-serif;
          animation: vouxaDlDialogIn 0.24s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .dl-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 16px 20px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          flex-shrink: 0;
        }
        .dl-tabs {
          display: flex;
          gap: 8px;
          padding: 10px 20px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.07);
          overflow-x: auto;
          scrollbar-width: none;
          flex-shrink: 0;
        }
        .dl-tabs::-webkit-scrollbar { display: none; }
        .dl-scroll {
          flex: 1 1 auto;
          min-height: 0;
          overflow-y: auto;
          overscroll-behavior: contain;
          -webkit-overflow-scrolling: touch;
          padding: 16px 20px 24px;
          display: flex;
          flex-direction: column;
          gap: 12px;
          scrollbar-width: thin;
          scrollbar-color: rgba(255, 255, 255, 0.2) transparent;
        }
        .dl-scroll::-webkit-scrollbar { width: 6px; }
        .dl-scroll::-webkit-scrollbar-track { background: transparent; }
        .dl-scroll::-webkit-scrollbar-thumb {
          background: rgba(255, 255, 255, 0.16);
          border-radius: 999px;
        }
        .dl-scroll::-webkit-scrollbar-thumb:hover {
          background: rgba(255, 255, 255, 0.28);
        }
        .dl-tab-panel {
          display: flex;
          flex-direction: column;
          gap: 10px;
          animation: vouxaDlTabIn 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        }
        .dl-filters {
          display: flex;
          justify-content: space-between;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .dl-filter-row {
          display: flex;
          gap: 6px;
          flex-wrap: wrap;
          align-items: center;
        }
        .dl-card {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 12px 14px;
          background: rgba(255, 255, 255, 0.03);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 12px;
          flex-wrap: wrap;
          transition: background 0.18s ease, border-color 0.18s ease, transform 0.18s ease;
        }
        .dl-card:hover {
          background: rgba(255, 255, 255, 0.05);
          border-color: rgba(255, 255, 255, 0.16);
        }
        .dl-card-normal {
          border-color: rgba(34, 197, 94, 0.24);
          background: linear-gradient(135deg, rgba(34, 197, 94, 0.055), rgba(255, 255, 255, 0.025));
        }
        .dl-card-normal:hover {
          border-color: rgba(34, 197, 94, 0.44);
          background: linear-gradient(135deg, rgba(34, 197, 94, 0.09), rgba(255, 255, 255, 0.04));
        }
        .dl-card-main {
          min-width: 0;
          flex: 1 1 260px;
        }
        .dl-badges-row {
          display: flex;
          align-items: center;
          gap: 6px;
          margin-bottom: 6px;
          flex-wrap: wrap;
        }
        .dl-actions {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-shrink: 0;
          flex-wrap: wrap;
        }
        .dl-skel {
          display: inline-block;
          border-radius: 7px;
          background: linear-gradient(90deg, rgba(255,255,255,0.05) 25%, rgba(255,255,255,0.13) 50%, rgba(255,255,255,0.05) 75%);
          background-size: 200% 100%;
          animation: vouxaDlShimmer 1.4s ease-in-out infinite;
        }
        .dl-skel-pill { height: 20px; border-radius: 6px; }
        .dl-skel-line { display: block; height: 14px; margin-top: 6px; }
        .dl-skel-btn { height: 32px; border-radius: 8px; }
        @media (max-width: 640px) {
          .dl-overlay {
            padding: 0;
            align-items: flex-end;
          }
          .dl-dialog {
            max-width: 100%;
            max-height: 92dvh;
            border-radius: 20px 20px 0 0;
            border-bottom: none;
            animation: vouxaDlSheetUp 0.26s cubic-bezier(0.16, 1, 0.3, 1);
          }
          .dl-header {
            padding: 14px 16px;
          }
          .dl-tabs {
            padding: 10px 16px;
            gap: 6px;
          }
          .dl-scroll {
            padding: 14px 16px max(22px, env(safe-area-inset-bottom));
          }
          .dl-card {
            padding: 12px;
            gap: 10px;
          }
          .dl-card-main {
            flex: 1 1 100%;
          }
          .dl-actions {
            width: 100%;
          }
          .dl-actions a, .dl-actions button {
            flex: 1 1 auto;
            justify-content: center;
          }
        }
      `}</style>

      <div className="dl-overlay" onClick={onClose}>
        <div
          className="dl-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={`Download ${title}`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="dl-header">
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '15.5px', fontWeight: 700 }}>
                <Download size={17} color="#ff6b6b" style={{ flexShrink: 0 }} />
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  Download · {title}
                </span>
              </div>
              <p style={{ margin: '3px 0 0', fontSize: '12px', color: '#9c9894' }}>
                {mediaType === 'tv'
                  ? `Season ${season} Episode ${episode} · Normal Direct, Browser WebTorrent & Subtitles`
                  : 'Normal Direct Downloads, Browser WebTorrent, Magnets & Subtitles'}
              </p>
            </div>
            <button
              onClick={onClose}
              aria-label="Close download modal"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
                color: '#d4d0cc',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            >
              <X size={18} />
            </button>
          </div>

          {/* TV Season & Episode Selector */}
          {mediaType === 'tv' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                padding: '10px 20px',
                background: 'rgba(255,255,255,0.025)',
                borderBottom: '1px solid rgba(255,255,255,0.06)',
                flexWrap: 'wrap',
                flexShrink: 0,
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#b8b4b0' }}>
                Season
                <select
                  value={season}
                  onChange={(e) => {
                    setSeason(Number(e.target.value));
                    setEpisode(1);
                  }}
                  style={{
                    background: '#1a1a1d',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '7px',
                    color: '#F2F2F0',
                    padding: '5px 8px',
                    fontSize: '12px',
                  }}
                >
                  {(seasons.length > 0 ? seasons : [{ season_number: 1, name: 'Season 1' }]).map((s) => (
                    <option key={s.season_number} value={s.season_number}>
                      {s.name || `Season ${s.season_number}`}
                    </option>
                  ))}
                </select>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: '#b8b4b0' }}>
                Episode
                <select
                  value={episode}
                  onChange={(e) => setEpisode(Number(e.target.value))}
                  style={{
                    background: '#1a1a1d',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '7px',
                    color: '#F2F2F0',
                    padding: '5px 8px',
                    fontSize: '12px',
                  }}
                >
                  {Array.from({ length: episodeCount }, (_, i) => i + 1).map((epNum) => (
                    <option key={epNum} value={epNum}>
                      Episode {epNum}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )}

          {/* Section Tabs */}
          <div className="dl-tabs">
            <button
              onClick={() => setActiveTab('downloads')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 12px',
                borderRadius: '9px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                background: activeTab === 'downloads' ? '#7B1016' : 'rgba(255,255,255,0.05)',
                border: `1px solid ${activeTab === 'downloads' ? '#7B1016' : 'rgba(255,255,255,0.1)'}`,
                color: '#F2F2F0',
              }}
            >
              <HardDriveDownload size={14} />
              Downloads ({releases.length})
            </button>
            <button
              onClick={() => setActiveTab('subtitles')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 12px',
                borderRadius: '9px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                background: activeTab === 'subtitles' ? '#7B1016' : 'rgba(255,255,255,0.05)',
                border: `1px solid ${activeTab === 'subtitles' ? '#7B1016' : 'rgba(255,255,255,0.1)'}`,
                color: '#F2F2F0',
              }}
            >
              <Subtitles size={14} />
              Subtitles ({combinedSubtitles.length})
            </button>
            <button
              onClick={() => setActiveTab('servers')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '7px 12px',
                borderRadius: '9px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                whiteSpace: 'nowrap',
                flexShrink: 0,
                background: activeTab === 'servers' ? '#7B1016' : 'rgba(255,255,255,0.05)',
                border: `1px solid ${activeTab === 'servers' ? '#7B1016' : 'rgba(255,255,255,0.1)'}`,
                color: '#F2F2F0',
              }}
            >
              <Server size={14} />
              Stream Servers ({servers.length})
            </button>
          </div>

          {/* Scrollable Body */}
          <div className="dl-scroll">
            {activeTab === 'downloads' && (
              <div className="dl-tab-panel" key="tab-downloads">
                {/* Method Type & Quality Filters */}
                <div className="dl-filters">
                  <div className="dl-filter-row">
                    {[
                      { id: 'all', label: `All (${releases.length})` },
                      { id: 'normal', label: `Normal (${normalCount})`, dot: '#4ade80' },
                      { id: 'torrent', label: `Torrent (${torrentCount})`, dot: '#fbbf24' },
                    ].map((item) => (
                      <button
                        key={item.id}
                        onClick={() => setTypeFilter(item.id as typeof typeFilter)}
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '5px',
                          padding: '6px 11px',
                          borderRadius: '999px',
                          fontSize: '11.5px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          background:
                            typeFilter === item.id
                              ? item.id === 'normal'
                                ? 'rgba(34,197,94,0.2)'
                                : 'rgba(123,16,22,0.35)'
                              : 'rgba(255,255,255,0.05)',
                          border: `1px solid ${
                            typeFilter === item.id
                              ? item.id === 'normal'
                                ? 'rgba(74,222,128,0.55)'
                                : '#7B1016'
                              : 'rgba(255,255,255,0.1)'
                          }`,
                          color:
                            typeFilter === item.id
                              ? item.id === 'normal'
                                ? '#bbf7d0'
                                : '#ffd2d4'
                              : '#c5c1bd',
                        }}
                      >
                        {item.dot && (
                          <span
                            style={{
                              width: '6px',
                              height: '6px',
                              borderRadius: '50%',
                              background: item.dot,
                            }}
                          />
                        )}
                        {item.label}
                      </button>
                    ))}
                  </div>

                  <div className="dl-filter-row">
                    {(['all', '4K', '1080p', '720p'] as const).map((q) => (
                      <button
                        key={q}
                        onClick={() => setQualityFilter(q)}
                        style={{
                          padding: '5px 10px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          background: qualityFilter === q ? 'rgba(255,255,255,0.16)' : 'rgba(255,255,255,0.04)',
                          border: `1px solid ${qualityFilter === q ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.08)'}`,
                          color: qualityFilter === q ? '#fff' : '#9c9894',
                        }}
                      >
                        {q === 'all' ? 'All Quality' : q}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Tip Banner */}
                {!loading && releases.length > 0 && (
                  <div
                    style={{
                      fontSize: '11.5px',
                      color: '#b8b4b0',
                      lineHeight: 1.5,
                      padding: '9px 12px',
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.07)',
                      borderRadius: '10px',
                    }}
                  >
                    <strong style={{ color: '#86efac' }}>NORMAL</strong> downloads save directly to your device with zero extra apps. For{' '}
                    <strong style={{ color: '#fcd34d' }}>TORRENT</strong> links, click{' '}
                    <strong style={{ color: '#F2F2F0' }}>Download in Browser</strong> to convert &amp; download directly inside your browser via Webtor.
                  </div>
                )}

                {loading ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }} aria-label="Loading downloads">
                    {[0, 70, 140, 210, 280].map((delay, i) => (
                      <ReleaseSkeletonRow key={i} delayMs={delay} />
                    ))}
                  </div>
                ) : error ? (
                  <div
                    style={{
                      padding: '28px 18px',
                      textAlign: 'center',
                      color: '#fca5a5',
                      fontSize: '13px',
                      background: 'rgba(123,16,22,0.12)',
                      border: '1px solid rgba(239,68,68,0.25)',
                      borderRadius: '12px',
                    }}
                  >
                    <p style={{ margin: '0 0 12px' }}>{error}</p>
                    <button
                      onClick={() => setReloadNonce((n) => n + 1)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        padding: '8px 14px',
                        borderRadius: '8px',
                        background: '#7B1016',
                        border: 'none',
                        color: '#fff',
                        fontSize: '12px',
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      <RefreshCw size={13} />
                      Retry
                    </button>
                  </div>
                ) : filteredReleases.length === 0 ? (
                  <div
                    style={{
                      padding: '32px 16px',
                      textAlign: 'center',
                      color: '#9c9894',
                      fontSize: '13px',
                      background: 'rgba(255,255,255,0.025)',
                      border: '1px solid rgba(255,255,255,0.06)',
                      borderRadius: '12px',
                    }}
                  >
                    No {typeFilter !== 'all' ? `${typeFilter} ` : ''}releases matched this quality filter. Try switching filter pills or check the Stream Servers tab.
                  </div>
                ) : (
                  filteredReleases.map((rel) => {
                    const isNormal = rel.kind === 'normal';
                    return (
                      <div
                        key={rel.id}
                        className={`dl-card ${isNormal ? 'dl-card-normal' : ''}`}
                      >
                        <div className="dl-card-main">
                          <div className="dl-badges-row">
                            <span
                              style={{
                                fontSize: '10.5px',
                                fontWeight: 800,
                                letterSpacing: '0.04em',
                                padding: '2px 8px',
                                borderRadius: '6px',
                                background: isNormal ? 'rgba(34,197,94,0.18)' : 'rgba(245,158,11,0.16)',
                                border: `1px solid ${isNormal ? 'rgba(34,197,94,0.42)' : 'rgba(245,158,11,0.38)'}`,
                                color: isNormal ? '#86efac' : '#fcd34d',
                              }}
                            >
                              {isNormal ? 'NORMAL' : 'TORRENT'}
                            </span>
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 700,
                                padding: '2px 7px',
                                borderRadius: '5px',
                                background: 'rgba(123,16,22,0.34)',
                                color: '#ffb8bc',
                              }}
                            >
                              {rel.quality}
                            </span>
                            <span
                              style={{
                                fontSize: '11px',
                                fontWeight: 600,
                                padding: '2px 7px',
                                borderRadius: '5px',
                                background: 'rgba(255,255,255,0.08)',
                                color: '#d4d0cc',
                              }}
                            >
                              {rel.tracker}
                            </span>
                            <span style={{ fontSize: '11px', color: '#9c9894' }}>{rel.size}</span>
                            {!isNormal && (
                              <span style={{ fontSize: '11px', color: '#86efac' }}>{rel.seeds} seeds</span>
                            )}
                          </div>
                          <div style={{ fontSize: '12.5px', fontWeight: 500, color: '#e8e4e0', wordBreak: 'break-word', lineHeight: 1.4 }}>
                            {rel.title}
                          </div>
                          {rel.audioInfo && (
                            <div style={{ fontSize: '11px', color: '#9c9894', marginTop: '3px' }}>
                              Audio: {rel.audioInfo}
                            </div>
                          )}
                        </div>

                        <div className="dl-actions">
                          {isNormal && rel.downloadUrl ? (
                            <>
                              <a
                                href={rel.downloadUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                download
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '5px',
                                  padding: '8px 13px',
                                  borderRadius: '9px',
                                  background: '#22c55e',
                                  color: '#06130b',
                                  fontSize: '12px',
                                  fontWeight: 700,
                                  textDecoration: 'none',
                                }}
                              >
                                <Download size={13} />
                                Direct Download
                              </a>
                              <button
                                onClick={() => copyLink(rel.id, rel.downloadUrl)}
                                title="Copy direct link"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '8px 10px',
                                  borderRadius: '9px',
                                  background: 'rgba(255,255,255,0.06)',
                                  border: '1px solid rgba(255,255,255,0.12)',
                                  color: copiedId === rel.id ? '#86efac' : '#d4d0cc',
                                  fontSize: '12px',
                                  cursor: 'pointer',
                                }}
                              >
                                {copiedId === rel.id ? <Check size={13} /> : <Copy size={13} />}
                                {copiedId === rel.id ? 'Copied' : 'Copy'}
                              </button>
                            </>
                          ) : (
                            <>
                              {rel.browserTorrentUrl && (
                                <a
                                  href={rel.browserTorrentUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    padding: '8px 12px',
                                    borderRadius: '9px',
                                    background: '#F2F2F0',
                                    color: '#080808',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    textDecoration: 'none',
                                  }}
                                >
                                  <Globe size={13} />
                                  Download in Browser
                                </a>
                              )}
                              {rel.magnetUrl && (
                                <a
                                  href={rel.magnetUrl}
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    padding: '8px 10px',
                                    borderRadius: '9px',
                                    background: 'rgba(255,255,255,0.07)',
                                    border: '1px solid rgba(255,255,255,0.12)',
                                    color: '#F2F2F0',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    textDecoration: 'none',
                                  }}
                                >
                                  <Magnet size={13} />
                                  Magnet
                                </a>
                              )}
                              <button
                                onClick={() => copyLink(rel.id, rel.magnetUrl)}
                                title="Copy magnet link"
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '4px',
                                  padding: '8px 10px',
                                  borderRadius: '9px',
                                  background: 'rgba(255,255,255,0.06)',
                                  border: '1px solid rgba(255,255,255,0.12)',
                                  color: copiedId === rel.id ? '#86efac' : '#d4d0cc',
                                  fontSize: '12px',
                                  cursor: 'pointer',
                                }}
                              >
                                {copiedId === rel.id ? <Check size={13} /> : <Copy size={13} />}
                                {copiedId === rel.id ? 'Copied' : 'Copy'}
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {activeTab === 'subtitles' && (
              <div className="dl-tab-panel" key="tab-subtitles">
                {loading ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }} aria-label="Loading subtitles">
                    {[0, 70, 140, 210].map((delay, i) => (
                      <ReleaseSkeletonRow key={i} delayMs={delay} />
                    ))}
                  </div>
                ) : combinedSubtitles.length === 0 ? (
                  <div
                    style={{
                      padding: '32px 16px',
                      textAlign: 'center',
                      color: '#9c9894',
                      fontSize: '13px',
                      background: 'rgba(255,255,255,0.025)',
                      borderRadius: '12px',
                    }}
                  >
                    No subtitle files available for this title.
                  </div>
                ) : (
                  combinedSubtitles.map((sub) => (
                    <div key={sub.id} className="dl-card">
                      <div className="dl-card-main">
                        <div className="dl-badges-row">
                          <span style={{ fontSize: '10.5px', fontWeight: 700, padding: '2px 6px', borderRadius: '4px', background: 'rgba(255,255,255,0.1)', color: '#fff' }}>
                            {sub.lang}
                          </span>
                          <span style={{ fontSize: '10.5px', color: '#9c9894' }}>{sub.format}</span>
                        </div>
                        <div style={{ fontSize: '12.5px', color: '#e8e4e0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sub.label}
                        </div>
                      </div>
                      <div className="dl-actions">
                        <a
                          href={sub.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '5px',
                            padding: '7px 12px',
                            borderRadius: '9px',
                            background: 'rgba(255,255,255,0.08)',
                            border: '1px solid rgba(255,255,255,0.14)',
                            color: '#F2F2F0',
                            fontSize: '12px',
                            fontWeight: 600,
                            textDecoration: 'none',
                            flexShrink: 0,
                          }}
                        >
                          <ExternalLink size={13} />
                          Save {sub.format}
                        </a>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}

            {activeTab === 'servers' && (
              <div className="dl-tab-panel" key="tab-servers">
                <div style={{ fontSize: '12px', color: '#a8a4a0', lineHeight: 1.5, padding: '10px 12px', background: 'rgba(255,255,255,0.03)', borderRadius: '10px' }}>
                  Our 8 embed streamers deliver adaptive HLS streams inside the player. Use the Downloads tab for direct HTTP files or browser WebTorrent downloads.
                </div>
                {servers.map((srv, idx) => {
                  const caps = getServerCapabilities(srv);
                  const info = SERVER_DOCS_NOTES[caps.provider] || {
                    downloadSupport: 'HLS stream-only embed',
                    highlights: ['Ad & Redirect Shield compatible'],
                  };
                  return (
                    <div key={`${srv.name}-${idx}`} className="dl-card">
                      <div className="dl-card-main">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px', flexWrap: 'wrap' }}>
                          <Film size={14} color="#ff6b6b" />
                          <strong style={{ fontSize: '13.5px' }}>{srv.name}</strong>
                          <span style={{ fontSize: '11px', color: '#9c9894' }}>· {info.downloadSupport}</span>
                        </div>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', marginTop: '6px' }}>
                          {info.highlights.map((tag) => (
                            <span
                              key={tag}
                              style={{
                                fontSize: '10.5px',
                                padding: '2px 7px',
                                borderRadius: '999px',
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,255,255,0.08)',
                                color: '#c5c1bd',
                              }}
                            >
                              {tag}
                            </span>
                          ))}
                        </div>
                      </div>
                      {onPlayOnServer && (
                        <div className="dl-actions">
                          <button
                            onClick={() => {
                              onClose();
                              onPlayOnServer(idx, season, episode);
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '5px',
                              padding: '8px 13px',
                              borderRadius: '9px',
                              background: '#7B1016',
                              border: 'none',
                              color: '#fff',
                              fontSize: '12px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <Play size={13} />
                            Watch
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
