export type Viewer = { id: string; name: string; color: number };

export const VIEWER_COOKIE_NAME = 'vouxa_active_viewer';

export type ActiveViewerCookie = {
  id: string;
  name: string;
  color: number;
  isPrimary: boolean;
};

export function validViewers(value: unknown): value is Viewer[] {
  return (
    Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= 5 &&
    value.every(
      (p) =>
        p &&
        typeof p.id === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(p.id) &&
        typeof p.name === 'string' &&
        p.name.trim().length > 0 &&
        p.name.length <= 24 &&
        Number.isInteger(p.color) &&
        p.color >= 0 &&
        p.color < 5
    ) &&
    new Set(value.map((p) => p.id)).size === value.length
  );
}

export function serializeViewerCookie(payload: ActiveViewerCookie): string {
  return encodeURIComponent(JSON.stringify(payload));
}

export function parseViewerCookie(raw: string | undefined | null): ActiveViewerCookie | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decodeURIComponent(raw));
    if (
      parsed &&
      typeof parsed.id === 'string' &&
      typeof parsed.name === 'string' &&
      Number.isInteger(parsed.color)
    ) {
      return {
        id: parsed.id,
        name: parsed.name.trim().slice(0, 24),
        color: parsed.color,
        isPrimary: Boolean(parsed.isPrimary),
      };
    }
  } catch {
    // Ignore malformed cookie
  }
  return null;
}

export function writeClientViewerCookie(payload: ActiveViewerCookie): void {
  if (typeof document === 'undefined') return;
  document.cookie = `${VIEWER_COOKIE_NAME}=${serializeViewerCookie(payload)}; path=/; max-age=2592000; samesite=lax`;
}

export function readClientViewerCookie(): ActiveViewerCookie | null {
  if (typeof document === 'undefined') return null;
  const parts = document.cookie.split(';');
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${VIEWER_COOKIE_NAME}=`)) {
      return parseViewerCookie(trimmed.slice(VIEWER_COOKIE_NAME.length + 1));
    }
  }
  return null;
}
