'use client';

import { Film } from 'lucide-react';

export type PlaylistCoverTheme = {
  id: string;
  label: string;
  gradient: string;
  accent: string;
};

export const PLAYLIST_COVER_THEMES: PlaylistCoverTheme[] = [
  {
    id: 'auto',
    label: 'Poster Collage',
    gradient: 'linear-gradient(135deg, #1D1214 0%, #0C0C0F 100%)',
    accent: '#B1222E',
  },
  {
    id: 'gradient-1',
    label: 'Obsidian Crimson',
    gradient: 'linear-gradient(135deg, #7B1016 0%, #1F0609 100%)',
    accent: '#ff6b6b',
  },
  {
    id: 'gradient-2',
    label: 'Burgundy Noir',
    gradient: 'linear-gradient(135deg, #54101B 0%, #11070A 100%)',
    accent: '#f472b6',
  },
  {
    id: 'gradient-3',
    label: 'Midnight Slate',
    gradient: 'linear-gradient(135deg, #1E293B 0%, #090D16 100%)',
    accent: '#60a5fa',
  },
  {
    id: 'gradient-4',
    label: 'Emerald Vault',
    gradient: 'linear-gradient(135deg, #064E3B 0%, #051B16 100%)',
    accent: '#34d399',
  },
  {
    id: 'gradient-5',
    label: 'Amber Cinema',
    gradient: 'linear-gradient(135deg, #78350F 0%, #1C0D05 100%)',
    accent: '#fbbf24',
  },
];

export function slugifyPlaylist(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\w\-]+/g, '')
    .replace(/\-\-+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

export function getPlaylistHref(
  playlist: { id: string; name: string },
  username?: string | null,
  useUsernameSlug: boolean = true
): string {
  const cleanUser = (username || '').trim();
  const slugName = slugifyPlaylist(playlist.name);
  if (useUsernameSlug && cleanUser && slugName) {
    return `/playlists/${slugName}-${cleanUser}`;
  }
  return `/playlists/${playlist.id}`;
}

export function getPlaylistCoverGradient(coverStyle?: string | null): string {
  if (!coverStyle || coverStyle === 'auto') {
    return PLAYLIST_COVER_THEMES[0].gradient;
  }
  const match = PLAYLIST_COVER_THEMES.find((t) => t.id === coverStyle);
  return match ? match.gradient : PLAYLIST_COVER_THEMES[1].gradient;
}

export function PlaylistCoverArtwork({
  coverStyle,
  posters,
  title,
  size = 'card',
}: {
  coverStyle?: string | null;
  posters: Array<string | null | undefined>;
  title: string;
  size?: 'card' | 'hero' | 'thumb';
}) {
  const cleanPosters = posters.filter((p): p is string => Boolean(p && p.trim())).slice(0, 4);
  const customImageUrl =
    coverStyle && /^https?:\/\//i.test(coverStyle) ? coverStyle.trim() : null;
  const gradientBg = getPlaylistCoverGradient(coverStyle);

  const shouldShowMosaic =
    !customImageUrl &&
    (!coverStyle || coverStyle === 'auto' || coverStyle.startsWith('gradient-')) &&
    cleanPosters.length > 0;

  if (customImageUrl) {
    return (
      <img
        src={customImageUrl}
        alt={title}
        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
      />
    );
  }

  if (shouldShowMosaic) {
    if (cleanPosters.length === 1) {
      return (
        <div style={{ position: 'relative', width: '100%', height: '100%', background: gradientBg }}>
          <img
            src={`https://image.tmdb.org/t/p/w500${cleanPosters[0]}`}
            alt={title}
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              background: 'linear-gradient(to top, rgba(8,8,10,0.45), transparent 55%)',
            }}
          />
        </div>
      );
    }

    // 2 to 4 posters -> sleek split / 2x2 cinema mosaic
    const tiles = cleanPosters.length >= 4 ? cleanPosters.slice(0, 4) : cleanPosters.slice(0, 2);
    return (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'grid',
          gridTemplateColumns: tiles.length === 2 ? '1fr 1fr' : '1fr 1fr',
          gridTemplateRows: tiles.length === 4 ? '1fr 1fr' : '1fr',
          gap: '2px',
          background: '#0A0A0D',
        }}
      >
        {tiles.map((poster, idx) => (
          <div key={`${poster}-${idx}`} style={{ overflow: 'hidden', position: 'relative' }}>
            <img
              src={`https://image.tmdb.org/t/p/w342${poster}`}
              alt=""
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </div>
        ))}
      </div>
    );
  }

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: gradientBg,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: 'rgba(255,255,255,0.34)',
      }}
    >
      <Film size={size === 'hero' ? 38 : size === 'thumb' ? 18 : 28} strokeWidth={1.6} />
    </div>
  );
}
