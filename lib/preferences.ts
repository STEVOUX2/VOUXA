export interface UserPreferences {
  language: 'en' | 'es' | 'fr';
  default_quality: 'auto' | '1080p' | '720p';
  autoplay_next: boolean;
  email_notifications: boolean;
}

export const PREFS_COOKIE_NAME = 'vouxa_prefs';

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  language: 'en',
  default_quality: 'auto',
  autoplay_next: true,
  email_notifications: true,
};

export function normalizePreferences(raw?: any): UserPreferences {
  const lang = raw?.language === 'es' || raw?.language === 'fr' ? raw.language : 'en';
  const qual = raw?.default_quality === '1080p' || raw?.default_quality === '720p' ? raw.default_quality : 'auto';
  return {
    language: lang,
    default_quality: qual,
    autoplay_next: raw?.autoplay_next !== false && raw?.autoplay_next !== 'false',
    email_notifications: raw?.email_notifications !== false && raw?.email_notifications !== 'false',
  };
}

export function parsePreferencesCookie(cookieValue?: string | null): UserPreferences {
  if (!cookieValue) return { ...DEFAULT_USER_PREFERENCES };
  try {
    return normalizePreferences(JSON.parse(cookieValue));
  } catch {
    return { ...DEFAULT_USER_PREFERENCES };
  }
}

export function getTmdbLanguage(lang?: string): string {
  if (lang === 'es') return 'es-ES';
  if (lang === 'fr') return 'fr-FR';
  return 'en-US';
}
