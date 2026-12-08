import { isCineSrcUrl } from './cinesrc';
import { type AnimeMalMapping, resolveAnimeEpisodeTarget } from './animeMal';
import { detectPlayerProvider } from './serverCapabilities';

type ServerLike = {
  url_template?: string | null;
  embed_url?: string | null;
  media_type?: string | null;
};

const START_AT_HOSTS = [
  'vidfast.',
  'vidlink.',
  'vidcore.',
  'videasy.',
  'vidzee.',
  'vidzen.',
  'vidnest.',
  'vidnext.',
  'vidprime.',
  'vidmario.',
  '111movies.',
];

function usesStartAtParam(url: string): boolean {
  try {
    const { hostname } = new URL(url);
    return START_AT_HOSTS.some((prefix) => hostname === prefix.slice(0, -1) || hostname.includes(prefix));
  } catch {
    return false;
  }
}

export function buildServerEmbedUrl(
  server: ServerLike | undefined,
  options: {
    id: string | number;
    mediaType: 'movie' | 'tv';
    season?: number;
    episode?: number;
    startSeconds?: number;
    animeMapping?: AnimeMalMapping | null;
    animeVoice?: 'sub' | 'dub';
    cinesrcAutoSkip?: boolean;
    externalSub?: { url: string; label?: string } | null;
    logoUrl?: string | null;
    defaultQuality?: 'auto' | '1080p' | '720p';
    preferredLang?: string;
    autoplayNext?: boolean;
  }
): string {
  const raw = server?.url_template || server?.embed_url || '';
  if (!raw) return '';

  const idStr = String(options.id);
  let template = raw
    .replace('cinesrc.com', 'cinesrc.st')
    .replace('vidfast.pro', 'vidfast.vc')
    .replace('vidcore.org/embed/', 'vidzen.fun/')
    .replace('videasy.xyz/embed/', 'vidnest.pro/')
    .replace('111movies.net/', 'player.vidmario.net/embed/')
    .replace('vidsrc.pm/embed/', 'vidprime.top/');

  if (template.includes('cinesrc')) {
    template = template
      .replace('/{s}/{e}', '?s={s}&e={e}')
      .replace('?tmdb={id}&season={s}&episode={e}', '/{id}?s={s}&e={e}');
  }

  if (options.mediaType === 'tv' && server?.media_type === 'general') {
    template = template
      .replace('/movie/', '/tv/')
      .replace('type=movie', 'type=tv')
      .replace('movie?tmdb=', 'tv?tmdb=');

    if (
      !template.includes('{s}') &&
      !template.includes('{e}') &&
      !template.includes('{season}') &&
      !template.includes('{episode}')
    ) {
      if (template.includes('cinesrc')) {
        template += template.includes('?') ? '&s={s}&e={e}' : '?s={s}&e={e}';
      } else if (template.includes('?')) {
        template += '&season={s}&episode={e}';
      } else {
        template += '/{s}/{e}';
      }
    }
  }

  const seasonNum = options.season ?? 1;
  const episodeNum = options.episode ?? 1;
  const s = String(seasonNum);
  const e = String(episodeNum);

  let finalUrl = template
    .replace('{tmdb_id}', idStr)
    .replace('{id}', idStr)
    .replace('{season}', s)
    .replace('{episode}', e)
    .replace('{s}', s)
    .replace('{e}', e);

  const provider = detectPlayerProvider(finalUrl);
  const voice = options.animeVoice === 'dub' ? 'dub' : 'sub';

  // Use dedicated MAL-based anime endpoints on VidLink and VidPrime when unambiguously mapped.
  if (options.mediaType === 'tv' && options.animeMapping && (provider === 'vidlink' || provider === 'vidprime')) {
    const animeTarget = resolveAnimeEpisodeTarget(options.animeMapping, seasonNum, episodeNum);
    if (animeTarget) {
      try {
        const parsed = new URL(finalUrl);
        parsed.pathname = `/anime/${animeTarget.malId}/${animeTarget.episodeNumber}/${voice}`;
        if (provider === 'vidlink' && !parsed.searchParams.has('fallback')) {
          parsed.searchParams.set('fallback', 'true');
        }
        finalUrl = parsed.toString();
      } catch {
        // Keep TMDB URL fallback if URL parsing fails.
      }
    }
  }

  // Apply provider-specific optional parameters only to the server that supports them.
  try {
    const parsed = new URL(finalUrl);

    if (provider === 'cinesrc' && options.mediaType === 'tv' && typeof options.cinesrcAutoSkip === 'boolean') {
      parsed.searchParams.set('autoskip', String(options.cinesrcAutoSkip));
    }

    if (provider === 'cinesrc') {
      if (options.defaultQuality === '1080p') parsed.searchParams.set('quality', '1080');
      else if (options.defaultQuality === '720p') parsed.searchParams.set('quality', '720');
      if (options.mediaType === 'tv' && typeof options.autoplayNext === 'boolean') {
        parsed.searchParams.set('autonext', String(options.autoplayNext));
      }
      if (options.preferredLang && options.preferredLang !== 'en') {
        parsed.searchParams.set('sub', options.preferredLang);
      }
    }

    if (provider === 'vidfast') {
      if (options.preferredLang && options.preferredLang !== 'en') {
        parsed.searchParams.set('sub', options.preferredLang);
      }
      if (options.mediaType === 'tv' && typeof options.autoplayNext === 'boolean') {
        parsed.searchParams.set('autoNext', String(options.autoplayNext));
      }
    }

    if (provider === 'vidnext' && options.mediaType === 'tv' && typeof options.autoplayNext === 'boolean') {
      parsed.searchParams.set('nextEpisode', String(options.autoplayNext));
    }

    if (provider === 'vidlink' && options.externalSub?.url) {
      parsed.searchParams.set('sub_file', options.externalSub.url);
      if (options.externalSub.label) {
        parsed.searchParams.set('sub_label', options.externalSub.label);
      }
    }

    if (provider === 'vidmario' && options.logoUrl && options.logoUrl.startsWith('https://')) {
      if (!parsed.searchParams.has('logourl')) {
        parsed.searchParams.set('logourl', options.logoUrl);
      }
    }

    finalUrl = parsed.toString();
  } catch {
    // Keep base finalUrl if URL parsing fails.
  }

  const start = Math.floor(options.startSeconds || 0);
  if (start > 0) {
    const sep = finalUrl.includes('?') ? '&' : '?';
    if (isCineSrcUrl(finalUrl)) {
      if (!/[?&]t=/.test(finalUrl)) finalUrl += `${sep}t=${start}`;
      if (!/[?&]continueprompt=/.test(finalUrl)) finalUrl += '&continueprompt=false';
    } else if (usesStartAtParam(finalUrl)) {
      if (!/[?&]startAt=/.test(finalUrl)) finalUrl += `${sep}startAt=${start}`;
    } else {
      finalUrl += `${sep}t=${start}&start=${start}`;
    }
  }

  return finalUrl;
}
