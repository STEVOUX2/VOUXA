export type PlayerProviderId =
  | 'cinesrc'
  | 'vidfast'
  | 'vidlink'
  | 'vidmario'
  | 'vidzee'
  | 'vidzen'
  | 'vidnext'
  | 'vidprime'
  | 'other';

export type ServerCapabilities = {
  provider: PlayerProviderId;
  /** Play & Pause postMessage commands supported */
  canPlayPause: boolean;
  /** Seek postMessage command supported */
  canSeek: boolean;
  /** Mute / unmute / volume postMessage commands supported */
  canVolume: boolean;
  /** Playback rate (speed) postMessage command supported (CineSrc, VidNext, VidPrime) */
  canSpeed: boolean;
  /** Dedicated /anime/{malId}/{ep}/{sub|dub} selector supported (VidLink & VidPrime) */
  supportsAnimeSubDub: boolean;
  /** ?autoskip=true|false supported (CineSrc TV & Anime) */
  supportsAutoSkip: boolean;
  /** ?sub_file=...&sub_label=... external VTT subtitle URL injection supported (VidLink) */
  supportsExternalSubs: boolean;
  /** Safe full two-way Watch Party sync supported */
  supportsWatchParty: boolean;
};

const CAPABILITIES_BY_PROVIDER: Record<PlayerProviderId, Omit<ServerCapabilities, 'provider'>> = {
  cinesrc: {
    canPlayPause: true,
    canSeek: true,
    canVolume: true,
    canSpeed: true,
    supportsAnimeSubDub: false,
    supportsAutoSkip: true,
    supportsExternalSubs: false,
    supportsWatchParty: true,
  },
  vidfast: {
    canPlayPause: true,
    canSeek: true,
    canVolume: true,
    canSpeed: false,
    supportsAnimeSubDub: false,
    supportsAutoSkip: false,
    supportsExternalSubs: false,
    supportsWatchParty: true,
  },
  vidlink: {
    canPlayPause: false,
    canSeek: false,
    canVolume: false,
    canSpeed: false,
    supportsAnimeSubDub: true,
    supportsAutoSkip: false,
    supportsExternalSubs: true,
    supportsWatchParty: false,
  },
  vidmario: {
    canPlayPause: false,
    canSeek: true,
    canVolume: false,
    canSpeed: false,
    supportsAnimeSubDub: false,
    supportsAutoSkip: false,
    supportsExternalSubs: false,
    supportsWatchParty: false,
  },
  vidzee: {
    canPlayPause: false,
    canSeek: false,
    canVolume: false,
    canSpeed: false,
    supportsAnimeSubDub: false,
    supportsAutoSkip: false,
    supportsExternalSubs: false,
    supportsWatchParty: false,
  },
  vidzen: {
    canPlayPause: true,
    canSeek: true,
    canVolume: true,
    canSpeed: false,
    supportsAnimeSubDub: false,
    supportsAutoSkip: false,
    supportsExternalSubs: false,
    supportsWatchParty: true,
  },
  vidnext: {
    canPlayPause: true,
    canSeek: true,
    canVolume: true,
    canSpeed: true,
    supportsAnimeSubDub: false,
    supportsAutoSkip: false,
    supportsExternalSubs: false,
    supportsWatchParty: true,
  },
  vidprime: {
    canPlayPause: true,
    canSeek: true,
    canVolume: true,
    canSpeed: true,
    supportsAnimeSubDub: true,
    supportsAutoSkip: false,
    supportsExternalSubs: false,
    supportsWatchParty: true,
  },
  other: {
    canPlayPause: false,
    canSeek: false,
    canVolume: false,
    canSpeed: false,
    supportsAnimeSubDub: false,
    supportsAutoSkip: false,
    supportsExternalSubs: false,
    supportsWatchParty: false,
  },
};

export function detectPlayerProvider(urlOrServer: string | { name?: string | null; url_template?: string | null; embed_url?: string | null } | null | undefined): PlayerProviderId {
  if (!urlOrServer) return 'other';
  const raw =
    typeof urlOrServer === 'string'
      ? urlOrServer
      : [urlOrServer.url_template, urlOrServer.embed_url, urlOrServer.name].filter(Boolean).join(' ');

  const lower = raw.toLowerCase();
  let host = '';
  if (typeof urlOrServer === 'string') {
    try {
      host = new URL(urlOrServer).hostname.toLowerCase();
    } catch {
      host = '';
    }
  }

  const check = host || lower;
  if (check.includes('cinesrc')) return 'cinesrc';
  if (check.includes('vidfast')) return 'vidfast';
  if (check.includes('vidlink')) return 'vidlink';
  if (check.includes('vidmario') || check.includes('111movies')) return 'vidmario';
  if (check.includes('vidzee')) return 'vidzee';
  if (check.includes('vidzen') || check.includes('vidcore')) return 'vidzen';
  if (check.includes('vidnest') || check.includes('vidnext') || check.includes('videasy')) return 'vidnext';
  if (check.includes('vidprime') || check.includes('vidsrc')) return 'vidprime';
  return 'other';
}

export function getServerCapabilities(
  urlOrServer: string | { name?: string | null; url_template?: string | null; embed_url?: string | null } | null | undefined
): ServerCapabilities {
  const provider = detectPlayerProvider(urlOrServer);
  return { provider, ...CAPABILITIES_BY_PROVIDER[provider] };
}
