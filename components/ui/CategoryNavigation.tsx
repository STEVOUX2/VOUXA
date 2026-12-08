'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { LayoutGrid, Film, Tv, Cat, Users, Zap, Smile, ChevronDown } from 'lucide-react';
import { CategoryRow } from './CategoryRow';
import { VouxaLoader } from './VouxaLoader';
import type { Movie } from './MovieCard';
import styles from './CategoryNavigation.module.css';

const genres = [{ id: 10751, label: 'Family', icon: Users }, { id: 28, label: 'Action', icon: Zap }, { id: 35, label: 'Comedy', icon: Smile }];
const more = [{ id: 12, label: 'Adventure' }, { id: 18, label: 'Drama' }, { id: 14, label: 'Fantasy' }, { id: 27, label: 'Horror' }, { id: 878, label: 'Science fiction' }, { id: 10749, label: 'Romance' }];

export function CategoryNavigation() {
  const [selected, setSelected] = useState<{ id: number; label: string } | null>(null);
  const [movies, setMovies] = useState<Movie[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('ready');
  const [retry, setRetry] = useState(0);
  const [moreOpen, setMoreOpen] = useState(false);
  useEffect(() => {
    if (!selected) return;
    const controller = new AbortController();
    async function load() {
      setStatus('loading');
      try {
        const response = await fetch(`/api/tmdb-discover?genre=${selected!.id}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Failed to load');
        const data = await response.json();
        if (controller.signal.aborted) return;
        setMovies((data.results || []).map((movie: Movie) => ({ ...movie, media_type: 'movie' })));
        setStatus('ready');
      } catch { if (!controller.signal.aborted) setStatus('error'); }
    }
    void load();
    return () => controller.abort();
  }, [selected, retry]);
  return <section className={styles.section} aria-label="Browse categories">
    <nav className={styles.categories} aria-label="Categories">
      <button className={!selected ? styles.active : ''} aria-pressed={!selected} onClick={() => setSelected(null)}><LayoutGrid size={21} />All</button>
      <Link href="/movies"><Film size={21} />Movies</Link>
      <Link href="/tv"><Tv size={21} />TV Shows</Link>
      <Link href="/anime"><Cat size={21} />Anime</Link>
      {genres.map(({ id, label, icon: Icon }) => <button key={id} className={selected?.id === id ? styles.active : ''} aria-pressed={selected?.id === id} onClick={() => setSelected({ id, label })}><Icon size={21} />{label}</button>)}
      <button aria-expanded={moreOpen} aria-controls="more-categories" onClick={() => setMoreOpen(!moreOpen)} className={moreOpen ? styles.active : ''}>More<ChevronDown size={16} /></button>
    </nav>
    {moreOpen && <div id="more-categories" className={styles.extra}>{more.map(genre => <button key={genre.id} aria-pressed={selected?.id === genre.id} onClick={() => { setSelected(genre); setMoreOpen(false); }}>{genre.label}</button>)}</div>}
    {selected && <div className={styles.results} aria-live="polite" aria-busy={status === 'loading'}>
      {status === 'loading' ? <VouxaLoader fullScreen={false} size={32} label="" /> : status === 'error' ? <p>Could not load titles. <button onClick={() => setRetry(n => n + 1)}>Try again</button></p> : movies.length ? <CategoryRow title={selected.label} movies={movies} variant="portrait" /> : <p>No titles found in this category.</p>}
    </div>}
  </section>;
}
