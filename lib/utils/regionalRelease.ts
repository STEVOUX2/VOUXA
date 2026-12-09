/**
 * Resolves the user's regional cinema release date, timezone display label,
 * and real-time countdown from TMDB `release_dates` + `Intl` browser timezone.
 */

export interface RegionOption {
  code: string;
  label: string;
  tzLabel: string;
  utcOffsetMinutes: number;
}

export const REGION_CATALOG: RegionOption[] = [
  { code: 'IN', label: 'India', tzLabel: 'IST (UTC+5:30)', utcOffsetMinutes: 330 },
  { code: 'US', label: 'United States', tzLabel: 'EST (UTC-5:00)', utcOffsetMinutes: -300 },
  { code: 'GB', label: 'United Kingdom', tzLabel: 'GMT (UTC+0:00)', utcOffsetMinutes: 0 },
  { code: 'AE', label: 'UAE', tzLabel: 'GST (UTC+4:00)', utcOffsetMinutes: 240 },
  { code: 'AU', label: 'Australia', tzLabel: 'AEDT (UTC+11:00)', utcOffsetMinutes: 660 },
  { code: 'JP', label: 'Japan', tzLabel: 'JST (UTC+9:00)', utcOffsetMinutes: 540 },
  { code: 'DE', label: 'Germany', tzLabel: 'CET (UTC+1:00)', utcOffsetMinutes: 60 },
  { code: 'FR', label: 'France', tzLabel: 'CET (UTC+1:00)', utcOffsetMinutes: 60 },
  { code: 'CA', label: 'Canada', tzLabel: 'EST (UTC-5:00)', utcOffsetMinutes: -300 },
];

const TZ_PREFIX_TO_COUNTRY: Array<[RegExp, string]> = [
  [/^Asia\/(Kolkata|Calcutta)/i, 'IN'],
  [/^Asia\/(Dubai|Muscat|Abu_Dhabi)/i, 'AE'],
  [/^Asia\/Tokyo/i, 'JP'],
  [/^Australia\//i, 'AU'],
  [/^Europe\/London/i, 'GB'],
  [/^Europe\/Paris/i, 'FR'],
  [/^Europe\/Berlin/i, 'DE'],
  [/^America\/(Toronto|Vancouver|Montreal|Edmonton|Winnipeg|Halifax)/i, 'CA'],
  [/^America\/(New_York|Chicago|Denver|Los_Angeles|Phoenix|Anchorage|Detroit|Indianapolis)/i, 'US'],
];

export interface ResolvedRegionalRelease {
  countryCode: string;
  countryLabel: string;
  tzLabel: string;
  releaseDateIso: string; // YYYY-MM-DD
  formattedDate: string; // e.g., "December 17, 2026"
  targetTimestampMs: number;
  isReleased: boolean;
}

export function detectUserCountryCode(): string {
  if (typeof window === 'undefined') return 'IN';
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    for (const [pattern, code] of TZ_PREFIX_TO_COUNTRY) {
      if (pattern.test(tz)) return code;
    }
    const lang = navigator.language || '';
    const parts = lang.split(/[-_]/);
    if (parts.length >= 2) {
      const region = parts[1].toUpperCase();
      if (REGION_CATALOG.some((r) => r.code === region)) return region;
    }
    const offset = -new Date().getTimezoneOffset();
    if (offset === 330) return 'IN';
    if (offset === 540) return 'JP';
    if (offset === 240) return 'AE';
  } catch {
    // Default cleanly
  }
  return 'US';
}

function getBrowserTimezoneDisplay(regionMeta: RegionOption): { tzLabel: string; utcOffsetMinutes: number } {
  if (typeof window === 'undefined') {
    return { tzLabel: regionMeta.tzLabel, utcOffsetMinutes: regionMeta.utcOffsetMinutes };
  }
  try {
    const detectedCountry = detectUserCountryCode();
    if (detectedCountry === regionMeta.code) {
      const localOffsetMinutes = -new Date().getTimezoneOffset();
      const sign = localOffsetMinutes >= 0 ? '+' : '-';
      const absM = Math.abs(localOffsetMinutes);
      const hrs = Math.floor(absM / 60);
      const mins = absM % 60;
      const offsetStr = `UTC${sign}${hrs}${mins > 0 ? `:${String(mins).padStart(2, '0')}` : ''}`;
      if (regionMeta.code === 'IN' || localOffsetMinutes === 330) {
        return { tzLabel: 'IST (UTC+5:30)', utcOffsetMinutes: 330 };
      }
      const shortTz = new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
        .formatToParts(new Date())
        .find((p) => p.type === 'timeZoneName')?.value;
      return {
        tzLabel: shortTz ? `${shortTz} (${offsetStr})` : offsetStr,
        utcOffsetMinutes: localOffsetMinutes,
      };
    }
  } catch {}
  return { tzLabel: regionMeta.tzLabel, utcOffsetMinutes: regionMeta.utcOffsetMinutes };
}

/**
 * Picks best public release date (theatrical wide `type: 3` -> limited `type: 2` -> global fallback).
 */
export function resolveRegionalRelease(
  movie: any,
  overrideCountryCode?: string | null,
  fallbackDatesByCountry?: Record<string, string>
): ResolvedRegionalRelease {
  const countryCode = (overrideCountryCode || detectUserCountryCode()).toUpperCase();
  const regionMeta = REGION_CATALOG.find((r) => r.code === countryCode) || {
    code: countryCode,
    label: countryCode,
    tzLabel: 'Local Time',
    utcOffsetMinutes: -new Date().getTimezoneOffset(),
  };

  let pickedIso = '';
  const countryResults: any[] = movie?.release_dates?.results || [];
  const countryMatch = countryResults.find(
    (entry: any) => String(entry?.iso_3166_1 || '').toUpperCase() === countryCode
  );

  if (countryMatch && Array.isArray(countryMatch.release_dates)) {
    const sorted = [...countryMatch.release_dates].sort((a, b) => {
      // Prefer type 3 (Theatrical wide) -> type 2 (Theatrical limited) -> type 4 (Digital) -> others
      const priority = (t: number) => (t === 3 ? 0 : t === 2 ? 1 : t === 4 ? 2 : t === 1 ? 4 : 3);
      return priority(Number(a.type)) - priority(Number(b.type));
    });
    const raw = sorted[0]?.release_date;
    if (raw) pickedIso = String(raw).slice(0, 10);
  }

  if (!pickedIso && fallbackDatesByCountry?.[countryCode]) {
    pickedIso = fallbackDatesByCountry[countryCode];
  }
  if (!pickedIso && movie?.release_date) {
    pickedIso = String(movie.release_date).slice(0, 10);
  }
  if (!pickedIso) {
    pickedIso = '2026-12-18';
  }

  const [y, m, d] = pickedIso.split('-').map((n) => parseInt(n, 10));
  const { tzLabel, utcOffsetMinutes } = getBrowserTimezoneDisplay(regionMeta);

  // Midnight 00:00:00 in the target region's local time converted to UTC epoch ms
  const utcMidnightMs = Date.UTC(y, (m || 1) - 1, d || 1, 0, 0, 0);
  const targetTimestampMs = utcMidnightMs - utcOffsetMinutes * 60_000;

  const formattedDate = new Intl.DateTimeFormat('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(utcMidnightMs));

  return {
    countryCode: regionMeta.code,
    countryLabel: regionMeta.label,
    tzLabel,
    releaseDateIso: pickedIso,
    formattedDate,
    targetTimestampMs,
    isReleased: Date.now() >= targetTimestampMs,
  };
}

export function getCountdownParts(targetTimestampMs: number, nowMs: number = Date.now()) {
  const diff = Math.max(0, targetTimestampMs - nowMs);
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const minutes = Math.floor((diff % 3_600_000) / 60_000);
  const seconds = Math.floor((diff % 60_000) / 1_000);
  return { diff, days, hours, minutes, seconds };
}

export function getCalendarCountdownParts(targetTimestampMs: number, nowMs: number = Date.now()) {
  const diff = Math.max(0, targetTimestampMs - nowMs);
  if (diff <= 0) {
    return { diff: 0, months: 0, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  const start = new Date(nowMs);
  const target = new Date(targetTimestampMs);
  let months = (target.getFullYear() - start.getFullYear()) * 12 + (target.getMonth() - start.getMonth());
  let cursor = new Date(start.getTime());
  cursor.setMonth(cursor.getMonth() + months);

  if (cursor.getTime() > targetTimestampMs) {
    months = Math.max(0, months - 1);
    cursor = new Date(start.getTime());
    cursor.setMonth(cursor.getMonth() + months);
  }

  const remMs = Math.max(0, targetTimestampMs - cursor.getTime());
  const days = Math.floor(remMs / 86_400_000);
  const hours = Math.floor((remMs % 86_400_000) / 3_600_000);
  const minutes = Math.floor((remMs % 3_600_000) / 60_000);
  const seconds = Math.floor((remMs % 60_000) / 1_000);
  return { diff, months, days, hours, minutes, seconds };
}
