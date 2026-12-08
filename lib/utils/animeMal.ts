export type AnimeMalMapping = {
  /** Unambiguous single-cour MAL ID per TMDB season number (e.g. season 1 -> 38000). */
  seasonToMalId: Record<number, number>;
  /** Single MAL ID covering all TMDB seasons continuously (e.g. One Piece -> 21). */
  singleShowMalId: number | null;
  /** TMDB season_number -> episode_count, used to compute absolute episode numbers for continuous shows. */
  seasonEpisodeCounts: Record<number, number>;
};

type ArmEntry = {
  myanimelist?: number | null;
  media?: string | null;
  'themoviedb-season'?: number | null;
};

type TmdbSeasonLike = {
  season_number?: number;
  episode_count?: number;
};

/**
 * Resolves TMDB TV series -> MyAnimeList IDs using ARM (cached 24h, bounded by 1.5s timeout).
 * Returns null or partial mappings safely so callers always fall back to TMDB `/tv/` when ambiguous.
 */
export async function resolveAnimeMalMapping(
  tmdbId: string | number,
  seasons: TmdbSeasonLike[] = []
): Promise<AnimeMalMapping | null> {
  try {
    const res = await fetch(`https://arm.haglund.dev/api/v2/themoviedb?id=${encodeURIComponent(String(tmdbId))}`, {
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(1000),
    });
    if (!res.ok) return null;

    const entries = (await res.json()) as ArmEntry[];
    if (!Array.isArray(entries) || entries.length === 0) return null;

    const tvEntries = entries.filter(
      (e) => typeof e.myanimelist === 'number' && e.myanimelist > 0 && (e.media === 'TV' || e.media === 'ONA')
    );
    if (tvEntries.length === 0) return null;

    const bySeason = new Map<number, number[]>();
    const unseasonedIds: number[] = [];

    for (const entry of tvEntries) {
      const malId = entry.myanimelist as number;
      const tmdbSeason = entry['themoviedb-season'];
      if (typeof tmdbSeason === 'number' && tmdbSeason > 0) {
        const list = bySeason.get(tmdbSeason) || [];
        if (!list.includes(malId)) list.push(malId);
        bySeason.set(tmdbSeason, list);
      } else if (tmdbSeason === null || tmdbSeason === undefined) {
        if (!unseasonedIds.includes(malId)) unseasonedIds.push(malId);
      }
    }

    const seasonToMalId: Record<number, number> = {};
    for (const [seasonNum, ids] of bySeason.entries()) {
      // Only map seasons with an unambiguous 1-to-1 MAL ID (split cours safely fall back to TMDB).
      if (ids.length === 1) {
        seasonToMalId[seasonNum] = ids[0];
      }
    }

    const singleShowMalId =
      Object.keys(seasonToMalId).length === 0 && unseasonedIds.length === 1 ? unseasonedIds[0] : null;

    const seasonEpisodeCounts: Record<number, number> = {};
    for (const s of seasons) {
      if (typeof s.season_number === 'number' && s.season_number > 0 && typeof s.episode_count === 'number') {
        seasonEpisodeCounts[s.season_number] = s.episode_count;
      }
    }

    if (Object.keys(seasonToMalId).length === 0 && !singleShowMalId) {
      return null;
    }

    return { seasonToMalId, singleShowMalId, seasonEpisodeCounts };
  } catch {
    return null;
  }
}

export function resolveAnimeEpisodeTarget(
  mapping: AnimeMalMapping | null | undefined,
  season: number,
  episode: number
): { malId: number; episodeNumber: number } | null {
  if (!mapping) return null;

  const perSeasonMal = mapping.seasonToMalId[season];
  if (perSeasonMal) {
    return { malId: perSeasonMal, episodeNumber: episode };
  }

  if (mapping.singleShowMalId) {
    let offset = 0;
    for (let s = 1; s < season; s += 1) {
      const count = mapping.seasonEpisodeCounts[s];
      if (typeof count !== 'number') {
        // Cannot safely compute absolute episode if prior season count is missing.
        return null;
      }
      offset += count;
    }
    return { malId: mapping.singleShowMalId, episodeNumber: offset + episode };
  }

  return null;
}
