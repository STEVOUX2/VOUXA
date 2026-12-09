import { getServerCapabilities, detectPlayerProvider } from './serverCapabilities';

/**
 * Shared helpers to enforce Watch-Party-compatible two-way sync playback servers
 * (CineSrc, VidFast, VidCore/VidZen, Videasy/VidNext, VidSrc/VidPrime).
 */
export type WatchPartyServerOption = {
  name: string;
  url: string;
};

type ServerLike = {
  name?: string | null;
  url_template?: string | null;
  embed_url?: string | null;
};

const VIDFAST_HOST_SUFFIXES = [
  'vidfast.vc',
  'vidfast.pro',
  'vidfast.in',
  'vidfast.io',
  'vidfast.me',
  'vidfast.net',
  'vidfast.pm',
  'vidfast.xyz',
  'vidfast.bz',
];

function hasHostname(url: string | null | undefined, suffixes: string[]): boolean {
  if (!url) return false;
  try {
    const { hostname } = new URL(url);
    return suffixes.some((suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`));
  } catch {
    return false;
  }
}

export function isCineSrcServer(server: ServerLike | null | undefined): boolean {
  if (!server) return false;
  return detectPlayerProvider(server) === 'cinesrc';
}

export function isVidFastServer(server: ServerLike | null | undefined): boolean {
  if (!server) return false;
  return detectPlayerProvider(server) === 'vidfast';
}

export function isWatchPartyServer(server: ServerLike | null | undefined): boolean {
  return getServerCapabilities(server).supportsWatchParty;
}

export function isCineSrcUrl(url: string | null | undefined): boolean {
  return hasHostname(url, ['cinesrc.st', 'cinesrc.com']);
}

export function isVidFastUrl(url: string | null | undefined): boolean {
  return hasHostname(url, VIDFAST_HOST_SUFFIXES);
}

export function isWatchPartyUrl(url: string | null | undefined): boolean {
  return getServerCapabilities(url).supportsWatchParty;
}

export function normalizeCineSrcUrl(url: string): string {
  return url.replace('cinesrc.com', 'cinesrc.st');
}

export function normalizeVidFastUrl(url: string): string {
  return url.replace('vidfast.pro', 'vidfast.vc');
}

function normalizeLegacyHost(url: string): string {
  return normalizeVidFastUrl(normalizeCineSrcUrl(url))
    .replace('vidcore.org/embed/', 'vidzen.fun/')
    .replace('videasy.xyz/embed/', 'vidnest.pro/')
    .replace('vidsrc.pm/embed/', 'vidprime.top/');
}

function fillWatchPartyTemplate(rawTemplate: string, mediaType: string, idStr: string): string {
  let url = normalizeLegacyHost(rawTemplate);
  if (mediaType === 'tv') {
    if (url.includes('/embed/movie/')) {
      url = url.replace('/embed/movie/', '/embed/tv/');
    } else if (/\/movie\/(\{tmdb_id\}|\{id\})/i.test(url)) {
      url = url.replace(/\/movie\//i, '/tv/');
    }
    url = url
      .replace('/{s}/{e}', '?s={s}&e={e}')
      .replace('?tmdb={id}&season={s}&episode={e}', '/{id}?s={s}&e={e}')
      .replace('{season}', '1')
      .replace('{episode}', '1')
      .replace('{s}', '1')
      .replace('{e}', '1');
  }
  url = url.replace('{tmdb_id}', idStr).replace('{id}', idStr);
  if (mediaType === 'tv' && url.includes('cinesrc') && !/[?&]s=/.test(url) && !url.includes('/1/1')) {
    url += url.includes('?') ? '&s=1&e=1' : '?s=1&e=1';
  }
  if (mediaType === 'tv' && !url.includes('cinesrc') && !url.includes('/1/1') && !/[?&](s|season)=/i.test(url)) {
    url = url.replace(/(\/(?:tv)\/\d+)(\?|$)/i, '$1/1/1$2');
  }
  return url;
}

export function buildCineSrcWatchPartyUrl(
  mediaType: string,
  mediaId: string | number,
  servers: ServerLike[] = [],
  existingServerUrl?: string | null
): string {
  if (existingServerUrl && isCineSrcUrl(existingServerUrl)) {
    return normalizeCineSrcUrl(existingServerUrl);
  }

  const idStr = String(mediaId);
  const cinesrcServer = servers.find(isCineSrcServer);
  const rawTemplate = cinesrcServer?.url_template || cinesrcServer?.embed_url || '';

  if (rawTemplate && rawTemplate.toLowerCase().includes('cinesrc')) {
    return fillWatchPartyTemplate(rawTemplate, mediaType, idStr);
  }

  const normalizedType = mediaType === 'tv' ? 'tv' : 'movie';
  return normalizedType === 'tv'
    ? `https://cinesrc.st/embed/tv/${idStr}?s=1&e=1&color=%237B1016&autoplay=true&autoskip=true&continueprompt=false`
    : `https://cinesrc.st/embed/movie/${idStr}?color=%237B1016&autoplay=true&continueprompt=false`;
}

export function buildVidFastWatchPartyUrl(
  mediaType: string,
  mediaId: string | number,
  servers: ServerLike[] = [],
  existingServerUrl?: string | null
): string {
  if (existingServerUrl && isVidFastUrl(existingServerUrl)) {
    return normalizeVidFastUrl(existingServerUrl);
  }

  const idStr = String(mediaId);
  const vidfastServer = servers.find(isVidFastServer);
  const rawTemplate = vidfastServer?.url_template || vidfastServer?.embed_url || '';

  if (rawTemplate && rawTemplate.toLowerCase().includes('vidfast')) {
    return normalizeVidFastUrl(rawTemplate)
      .replace('{tmdb_id}', idStr)
      .replace('{id}', idStr)
      .replace('{season}', '1')
      .replace('{episode}', '1')
      .replace('{s}', '1')
      .replace('{e}', '1');
  }

  const normalizedType = mediaType === 'tv' ? 'tv' : 'movie';
  return normalizedType === 'tv'
    ? `https://vidfast.vc/tv/${idStr}/1/1?autoPlay=true&theme=7B1016&nextButton=true&autoNext=true`
    : `https://vidfast.vc/movie/${idStr}?autoPlay=true&theme=7B1016`;
}

export function resolveWatchPartyUrl(
  mediaType: string,
  mediaId: string | number,
  servers: ServerLike[] = [],
  existingServerUrl?: string | null
): string {
  if (existingServerUrl && isWatchPartyUrl(existingServerUrl)) {
    return normalizeLegacyHost(existingServerUrl);
  }
  return buildCineSrcWatchPartyUrl(mediaType, mediaId, servers, existingServerUrl);
}

export function getWatchPartyServers(
  mediaType: string,
  mediaId: string | number,
  servers: ServerLike[] = []
): WatchPartyServerOption[] {
  const idStr = String(mediaId);
  const normalizedType = mediaType === 'tv' ? 'tv' : 'movie';

  const defaults: WatchPartyServerOption[] = [
    { name: 'CineSrc', url: buildCineSrcWatchPartyUrl(mediaType, mediaId, servers) },
    { name: 'VidFast', url: buildVidFastWatchPartyUrl(mediaType, mediaId, servers) },
    {
      name: 'VidCore',
      url:
        normalizedType === 'tv'
          ? `https://vidzen.fun/tv/${idStr}/1/1?autoPlay=true&theme=7B1016&sub=en`
          : `https://vidzen.fun/movie/${idStr}?autoPlay=true&theme=7B1016&sub=en`,
    },
    {
      name: 'Videasy',
      url:
        normalizedType === 'tv'
          ? `https://vidnest.pro/tv/${idStr}/1/1?autoplay=1&theme=7B1016&episodes=1&autonext=1`
          : `https://vidnest.pro/movie/${idStr}?autoplay=1&theme=7B1016`,
    },
    {
      name: 'VidSrc',
      url:
        normalizedType === 'tv'
          ? `https://vidprime.top/tv/${idStr}/1/1?autoplay=1&theme=7B1016`
          : `https://vidprime.top/movie/${idStr}?autoplay=1&theme=7B1016`,
    },
  ];

  // Prefer DB template URLs when available for matching server names.
  return defaults.map((fallback) => {
    const dbMatch = servers.find((s) => detectPlayerProvider(s) === detectPlayerProvider(fallback.url));
    const raw = dbMatch?.url_template || dbMatch?.embed_url;
    if (!raw) return fallback;
    return {
      name: dbMatch?.name || fallback.name,
      url: fillWatchPartyTemplate(raw, normalizedType, idStr),
    };
  });
}

export function appendWatchPartyStartTime(embedUrl: string, startSeconds: number): string {
  if (!embedUrl || !Number.isFinite(startSeconds) || startSeconds <= 2) return embedUrl;
  const sec = Math.floor(startSeconds);
  const provider = detectPlayerProvider(embedUrl);
  try {
    const url = new URL(embedUrl);
    if (provider === 'cinesrc') {
      url.searchParams.set('t', String(sec));
    } else if (provider === 'vidfast' || provider === 'vidzen') {
      url.searchParams.set('startAt', String(sec));
    } else if (provider === 'vidnext' || provider === 'vidprime') {
      url.searchParams.set('progress', String(sec));
    }
    return url.toString();
  } catch {
    return embedUrl;
  }
}

export function sendWatchPartySyncCommand(
  iframeWindow: Window,
  activeUrl: string,
  playerEvent: string,
  currentTime: number,
  playbackRate?: number
) {
  const provider = detectPlayerProvider(activeUrl);
  if (provider === 'cinesrc') {
    if (playerEvent === 'play' || playerEvent === 'pause') {
      iframeWindow.postMessage({ type: 'cinesrc:command', command: playerEvent, args: [] }, '*');
    } else if (playerEvent === 'seeked' || playerEvent === 'seek') {
      iframeWindow.postMessage({ type: 'cinesrc:command', command: 'seek', args: [Math.floor(currentTime)] }, '*');
    } else if (playerEvent === 'ratechange' && playbackRate) {
      iframeWindow.postMessage({ type: 'cinesrc:command', command: 'setPlaybackRate', args: [playbackRate] }, '*');
    }
  } else if (provider === 'vidfast' || provider === 'vidzen') {
    if (playerEvent === 'play' || playerEvent === 'pause') {
      iframeWindow.postMessage({ command: playerEvent }, '*');
    } else if (playerEvent === 'seeked' || playerEvent === 'seek') {
      iframeWindow.postMessage({ command: 'seek', time: Math.floor(currentTime) }, '*');
    }
  } else if (provider === 'vidnext' || provider === 'vidprime') {
    if (playerEvent === 'play' || playerEvent === 'pause') {
      iframeWindow.postMessage({ action: playerEvent }, '*');
    } else if (playerEvent === 'seeked' || playerEvent === 'seek') {
      iframeWindow.postMessage({ action: 'seek', time: Math.floor(currentTime) }, '*');
    } else if (playerEvent === 'ratechange' && playbackRate) {
      iframeWindow.postMessage({ action: 'setPlaybackRate', rate: playbackRate }, '*');
    }
  }
}
