'use client';

import Image from 'next/image';
import Link from 'next/link';
import { Search, LayoutGrid, Film, Tv, Cat } from 'lucide-react';
import styles from './MobileHome.module.css';

export function MobileHomeHeader() {
  return <div className={styles.top}>
    <Link href="/" aria-label="Vouxa home" className={styles.logo}><Image src="/logo.svg" width={134} height={36} alt="VOUXA" priority /></Link>
    <form action="/search" role="search" className={styles.search}>
      <input name="q" type="search" aria-label="Search movies and shows" placeholder="Search movies, shows…" required />
      <button type="submit" aria-label="Search"><Search size={19} /></button>
    </form>
    <nav className={styles.categories} aria-label="Browse by type">
      <Link href="/" aria-current="page"><LayoutGrid size={17} />All</Link>
      <Link href="/movies"><Film size={17} />Movies</Link>
      <Link href="/tv"><Tv size={17} />TV Shows</Link>
      <Link href="/anime"><Cat size={17} />Anime</Link>
    </nav>
  </div>;
}
