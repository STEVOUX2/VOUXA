import https from 'https';

const TMDB_PRIMARY = 'https://api.tmdb.org/3';
const TMDB_FALLBACK = 'https://api.themoviedb.org/3';

export function getTmdbApiKey(): string {
  const key = process.env.TMDB_API_KEY || process.env.NEXT_PUBLIC_TMDB_API_KEY;
  if (!key) throw new Error('TMDB API key not configured');
  return key;
}

function httpsJsonRequest<T>(url: string, family: 4 | 6, timeoutMs: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const req = https.get(
      url,
      {
        family,
        timeout: timeoutMs,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'VOUXA/1.0',
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (status < 200 || status >= 300) {
            reject(new Error(`TMDB HTTP ${status}`));
            return;
          }
          try {
            resolve(JSON.parse(body) as T);
          } catch (err) {
            reject(err);
          }
        });
      }
    );
    req.on('timeout', () => {
      req.destroy(new Error('TMDB socket timeout'));
    });
    req.on('error', reject);
  });
}

/**
 * Fetches JSON from TMDB using parallel transport racing on api.tmdb.org
 * (Next.js cached fetch + direct IPv6/IPv4 HTTPS) so one stalled stack never
 * blocks SSR or API routes, falling back to api.themoviedb.org if needed.
 */
export async function fetchTmdbJson<T = any>(
  pathWithLeadingSlash: string,
  options?: { revalidate?: number; timeoutMs?: number }
): Promise<T> {
  const key = getTmdbApiKey();
  const sep = pathWithLeadingSlash.includes('?') ? '&' : '?';
  const revalidate = options?.revalidate ?? 300;
  const timeoutMs = options?.timeoutMs ?? 6000;
  const primaryUrl = `${TMDB_PRIMARY}${pathWithLeadingSlash}${sep}api_key=${key}`;

  try {
    return await Promise.any([
      fetch(primaryUrl, {
        next: { revalidate },
        signal: AbortSignal.timeout(timeoutMs),
      }).then(async (res) => {
        if (!res.ok) throw new Error(`TMDB HTTP ${res.status}`);
        return (await res.json()) as T;
      }),
      httpsJsonRequest<T>(primaryUrl, 6, timeoutMs),
      httpsJsonRequest<T>(primaryUrl, 4, timeoutMs),
    ]);
  } catch (primaryErr) {
    // Only try api.themoviedb.org if api.tmdb.org completely failed across all transports.
    try {
      const fallbackUrl = `${TMDB_FALLBACK}${pathWithLeadingSlash}${sep}api_key=${key}`;
      const res = await fetch(fallbackUrl, {
        next: { revalidate },
        signal: AbortSignal.timeout(3500),
      });
      if (!res.ok) throw new Error(`TMDB fallback HTTP ${res.status}`);
      return (await res.json()) as T;
    } catch {
      throw primaryErr instanceof Error ? primaryErr : new Error('Failed to fetch from TMDB');
    }
  }
}
