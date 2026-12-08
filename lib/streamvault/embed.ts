import { STRICT_SANDBOX } from '@/lib/hooks/usePlayerShield';

const STREAMVAULT_BASE = process.env.NEXT_PUBLIC_STREAMVAULT_BASE_URL || 'https://cinesrc.st';

export function getEmbedUrl(tmdbId: number): string {
  return `${STREAMVAULT_BASE}/embed/movie/${tmdbId}`;
}

export function getEmbedConfig(shieldEnabled = true) {
  return {
    allowFullscreen: true,
    allow: 'autoplay; encrypted-media; picture-in-picture; fullscreen',
    referrerPolicy: 'no-referrer' as const,
    ...(shieldEnabled ? { sandbox: STRICT_SANDBOX } : {}),
  };
}
