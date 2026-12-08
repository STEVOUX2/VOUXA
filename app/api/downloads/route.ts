import { NextResponse } from 'next/server';

const DEFAULT_TRACKERS = [
  'udp://tracker.opentrackr.org:1337/announce',
  'udp://open.stealth.si:80/announce',
  'udp://open.demonii.com:1337/announce',
  'udp://exodus.desync.com:6969/announce',
  'udp://tracker.torrent.eu.org:451/announce',
  'udp://tracker.nyaa.vc:6969/announce',
  'udp://explodie.org:6969/announce',
];

function buildMagnet(infoHash: string, name: string, extraTrackers: string[] = []): string {
  const trackers = Array.from(
    new Set([
      ...extraTrackers
        .filter((s) => typeof s === 'string' && s.startsWith('tracker:'))
        .map((s) => s.slice('tracker:'.length)),
      ...DEFAULT_TRACKERS,
    ])
  ).slice(0, 12);

  const trParams = trackers.map((t) => `&tr=${encodeURIComponent(t)}`).join('');
  return `magnet:?xt=urn:btih:${infoHash}&dn=${encodeURIComponent(name)}${trParams}`;
}

function buildBrowserTorrentUrl(infoHash: string): string {
  return `https://webtor.io/${encodeURIComponent(infoHash)}`;
}

function detectQuality(text: string): string {
  const lower = text.toLowerCase();
  if (lower.includes('4320p') || lower.includes('8k')) return '8K';
  if (lower.includes('2160p') || lower.includes('4k') || lower.includes('uhd')) return '4K';
  if (lower.includes('1080p')) return '1080p';
  if (lower.includes('720p')) return '720p';
  if (lower.includes('480p')) return '480p';
  return 'HD';
}

function formatBytes(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return 'Unknown';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx++;
  }
  return `${val.toFixed(idx >= 3 ? 2 : 1)} ${units[idx]}`;
}

function detectDirectHost(url: string, description: string): { label: string; rank: number } {
  const lowerUrl = url.toLowerCase();
  const lowerDesc = description.toLowerCase();
  if (lowerUrl.includes('r2.cloudflarestorage.com')) {
    return { label: 'Cloudflare Direct', rank: 0 };
  }
  if (lowerUrl.includes('pixeldrain')) {
    return { label: 'PixelDrain Direct', rank: 1 };
  }
  if (lowerUrl.includes('hubcloud')) {
    return { label: 'HubCloud Mirror', rank: 2 };
  }
  if (lowerDesc.includes('fsl')) {
    return { label: 'FSL Direct', rank: 0 };
  }
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return { label: host, rank: 3 };
  } catch {
    return { label: 'Direct HTTP', rank: 3 };
  }
}

export type DownloadRelease = {
  id: string;
  kind: 'normal' | 'torrent';
  provider: 'direct' | 'yts' | 'torrentio';
  tracker: string;
  quality: string;
  title: string;
  size: string;
  seeds: number;
  downloadUrl?: string;
  magnetUrl?: string;
  infoHash?: string;
  browserTorrentUrl?: string;
  audioInfo?: string;
};

export type SubtitleDownload = {
  id: string;
  lang: string;
  label: string;
  url: string;
  format: string;
};

async function resolveImdbId(tmdbId: string, mediaType: 'movie' | 'tv'): Promise<string | null> {
  const key = process.env.NEXT_PUBLIC_TMDB_API_KEY;
  if (!key) return null;
  const urls = [
    `https://api.tmdb.org/3/${mediaType}/${encodeURIComponent(tmdbId)}/external_ids?api_key=${key}`,
    `https://api.themoviedb.org/3/${mediaType}/${encodeURIComponent(tmdbId)}/external_ids?api_key=${key}`,
  ];
  try {
    return await Promise.any(
      urls.map(async (u) => {
        const res = await fetch(u, {
          next: { revalidate: 3600 },
          signal: AbortSignal.timeout(5500),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (typeof data?.imdb_id === 'string' && data.imdb_id.startsWith('tt')) {
          return data.imdb_id;
        }
        throw new Error('No imdb_id');
      })
    );
  } catch {
    return null;
  }
}

async function fetchDirectReleases(
  imdbId: string | null,
  tmdbId: string,
  mediaType: 'movie' | 'tv',
  season: number,
  episode: number
): Promise<DownloadRelease[]> {
  const targetId = imdbId || (tmdbId ? `tmdb:${tmdbId}` : '');
  if (!targetId) return [];

  const path =
    mediaType === 'tv'
      ? `series/${encodeURIComponent(targetId)}:${season}:${episode}.json`
      : `movie/${encodeURIComponent(targetId)}.json`;

  try {
    const res = await fetch(`https://hdhub.thevolecitor.qzz.io/stream/${path}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(12000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const streams = Array.isArray(data?.streams) ? data.streams : [];

    type RankedRelease = DownloadRelease & { _rank: number };
    const parsed: RankedRelease[] = [];
    const seenUrls = new Set<string>();

    for (let i = 0; i < streams.length; i++) {
      const s = streams[i];
      if (typeof s?.url !== 'string' || !s.url.startsWith('http')) continue;
      if (seenUrls.has(s.url)) continue;
      seenUrls.add(s.url);

      const rawName = String(s.name || 'Direct');
      const rawDesc = String(s.description || '');
      const lines = rawDesc
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
      const firstLine = lines[0] || rawName;
      const cleanTitle = firstLine
        .replace(/^\[[^\]]+\]\s*/g, '')
        .replace(/^\[💾[^\]]+\]\s*/g, '')
        .trim() || firstLine;

      const sizeMatch = rawDesc.match(/💾\s*([0-9.]+\s*[GMK]B)/i);
      const size = sizeMatch
        ? sizeMatch[1].trim()
        : formatBytes(s.behaviorHints?.videoSize);

      const audioLine = lines.length > 1 && !lines[1].includes('|') ? lines[1] : '';
      const host = detectDirectHost(s.url, rawDesc);
      const quality = detectQuality(`${rawName} ${cleanTitle}`);

      parsed.push({
        id: `direct-${i}-${Buffer.from(s.url).toString('base64').slice(0, 12)}`,
        kind: 'normal',
        provider: 'direct',
        tracker: host.label,
        quality,
        title: cleanTitle,
        size,
        seeds: 0,
        downloadUrl: s.url,
        audioInfo: audioLine || undefined,
        _rank: host.rank,
      });
    }

    return parsed
      .sort((a, b) => a._rank - b._rank)
      .slice(0, 24)
      .map(({ _rank: _unused, ...rest }) => rest);
  } catch {
    return [];
  }
}

async function fetchTorrentioReleases(
  imdbId: string | null,
  mediaType: 'movie' | 'tv',
  season: number,
  episode: number
): Promise<DownloadRelease[]> {
  if (!imdbId) return [];
  const path =
    mediaType === 'tv'
      ? `series/${encodeURIComponent(imdbId)}:${season}:${episode}.json`
      : `movie/${encodeURIComponent(imdbId)}.json`;

  try {
    const res = await fetch(`https://torrentio.strem.fun/stream/${path}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(6500),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const streams = Array.isArray(data?.streams) ? data.streams : [];

    const parsed: DownloadRelease[] = [];
    const seenHashes = new Set<string>();

    for (const s of streams) {
      if (typeof s?.infoHash !== 'string' || !s.infoHash) continue;
      const hash = s.infoHash.toLowerCase();
      if (seenHashes.has(hash)) continue;
      seenHashes.add(hash);

      const rawTitle = String(s.title || s.behaviorHints?.filename || 'Release');
      const nameStr = String(s.name || '');
      const seedsMatch = rawTitle.match(/👤\s*(\d+)/);
      const sizeMatch = rawTitle.match(/💾\s*([0-9.]+\s*[GMK]B)/i);
      const trackerMatch = rawTitle.match(/⚙️\s*([^\n]+)/);

      const seeds = seedsMatch ? parseInt(seedsMatch[1], 10) : 0;
      const size = sizeMatch ? sizeMatch[1].trim() : 'Unknown';
      const tracker = trackerMatch ? trackerMatch[1].trim() : 'Public';
      const firstLine = rawTitle.split('\n')[0]?.trim() || rawTitle;
      const quality = detectQuality(`${nameStr} ${firstLine}`);

      parsed.push({
        id: `torrentio-${hash}`,
        kind: 'torrent',
        provider: 'torrentio',
        tracker,
        quality,
        title: firstLine,
        size,
        seeds,
        infoHash: hash,
        magnetUrl: buildMagnet(hash, s.behaviorHints?.filename || firstLine, Array.isArray(s.sources) ? s.sources : []),
        browserTorrentUrl: buildBrowserTorrentUrl(hash),
      });
    }

    return parsed
      .sort((a, b) => b.seeds - a.seeds)
      .slice(0, 24);
  } catch {
    return [];
  }
}

async function fetchYtsReleases(
  title: string,
  imdbId: string | null,
  mediaType: 'movie' | 'tv',
  year?: number | null
): Promise<DownloadRelease[]> {
  if (mediaType !== 'movie' || !title) return [];
  try {
    const cleanTitle = title.replace(/[:\-–—]/g, ' ').trim();
    const res = await fetch(
      `https://yts.rs/api/v2/list_movies.json?query_term=${encodeURIComponent(cleanTitle)}&limit=15`,
      { headers: { Accept: 'application/json' }, next: { revalidate: 300 }, signal: AbortSignal.timeout(6500) }
    );
    if (!res.ok) return [];
    const json = await res.json();
    const movies = Array.isArray(json?.data?.movies) ? json.data.movies : [];

    const match =
      (imdbId ? movies.find((m: any) => m.imdb_code === imdbId) : null) ||
      (year ? movies.find((m: any) => String(m.title || '').toLowerCase() === cleanTitle.toLowerCase() && Number(m.year) === year) : null) ||
      movies.find((m: any) => String(m.title || '').toLowerCase() === cleanTitle.toLowerCase());

    if (!match || !Array.isArray(match.torrents)) return [];

    return match.torrents
      .filter((t: any) => typeof t?.hash === 'string' && t.hash.length >= 32)
      .map((t: any, idx: number) => {
        const hash = String(t.hash).toLowerCase();
        const quality = String(t.quality || 'HD').toUpperCase() === '2160P' ? '4K' : String(t.quality || 'HD');
        const typeLabel = t.type ? ` ${String(t.type).toUpperCase()}` : '';
        const label = `${match.title || title} (${match.year || ''}) [${quality}${typeLabel}]`;
        return {
          id: `yts-${hash}-${idx}`,
          kind: 'torrent' as const,
          provider: 'yts' as const,
          tracker: 'YTS',
          quality,
          title: label,
          size: String(t.size || 'Unknown'),
          seeds: Number(t.seeds) || 0,
          infoHash: hash,
          magnetUrl: buildMagnet(hash, label),
          browserTorrentUrl: buildBrowserTorrentUrl(hash),
        };
      });
  } catch {
    return [];
  }
}

async function fetchOpenSubtitles(
  imdbId: string | null,
  mediaType: 'movie' | 'tv',
  season: number,
  episode: number
): Promise<SubtitleDownload[]> {
  if (!imdbId) return [];
  const path =
    mediaType === 'tv'
      ? `series/${encodeURIComponent(imdbId)}:${season}:${episode}.json`
      : `movie/${encodeURIComponent(imdbId)}.json`;

  try {
    const res = await fetch(`https://opensubtitles-v3.strem.io/subtitles/${path}`, {
      headers: { Accept: 'application/json' },
      next: { revalidate: 300 },
      signal: AbortSignal.timeout(5000),
    });
    if (!res.ok) return [];
    const data = await res.json();
    const subs = Array.isArray(data?.subtitles) ? data.subtitles : [];

    const perLangCount = new Map<string, number>();
    const results: SubtitleDownload[] = [];
    const sorted = [...subs].sort((a: any, b: any) => {
      const aEng = a.lang === 'eng' ? 0 : 1;
      const bEng = b.lang === 'eng' ? 0 : 1;
      return aEng - bEng;
    });

    for (const s of sorted) {
      if (!s?.url) continue;
      const lang = String(s.lang || 'unk').toUpperCase();
      const count = perLangCount.get(lang) || 0;
      if (count >= 3) continue;
      perLangCount.set(lang, count + 1);
      results.push({
        id: String(s.id || `${lang}-${count}`),
        lang,
        label: s.subtitleFileName || s.movieReleaseName || `${lang} Subtitle`,
        url: String(s.url),
        format: 'SRT',
      });
      if (results.length >= 24) break;
    }
    return results;
  } catch {
    return [];
  }
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tmdbId = searchParams.get('tmdbId')?.trim() || '';
  const mediaType = searchParams.get('mediaType') === 'tv' ? 'tv' : 'movie';
  const title = searchParams.get('title')?.trim() || '';
  const yearParam = parseInt(searchParams.get('year') || '', 10);
  const year = Number.isInteger(yearParam) ? yearParam : null;
  const season = Math.max(1, parseInt(searchParams.get('season') || '1', 10) || 1);
  const episode = Math.max(1, parseInt(searchParams.get('episode') || '1', 10) || 1);

  if (!tmdbId) {
    return NextResponse.json({ error: 'tmdbId is required' }, { status: 400 });
  }

  const imdbId = await resolveImdbId(tmdbId, mediaType);

  const [direct, yts, torrentio, subtitles] = await Promise.all([
    fetchDirectReleases(imdbId, tmdbId, mediaType, season, episode),
    fetchYtsReleases(title, imdbId, mediaType, year),
    fetchTorrentioReleases(imdbId, mediaType, season, episode),
    fetchOpenSubtitles(imdbId, mediaType, season, episode),
  ]);

  return NextResponse.json({
    tmdbId,
    imdbId,
    mediaType,
    season,
    episode,
    releases: [...direct, ...yts, ...torrentio],
    subtitles,
  });
}
