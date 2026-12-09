'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Search } from 'lucide-react';
import styles from './MobileHome.module.css';

export function MobileHomeHeader() {
  const pathname = usePathname() || '/';

  const tabs = [
    { href: '/', label: 'Home', active: pathname === '/' },
    { href: '/movies', label: 'Movies', active: pathname.startsWith('/movies') },
    { href: '/tv', label: 'TV Shows', active: pathname.startsWith('/tv') },
    { href: '/anime', label: 'Anime', active: pathname.startsWith('/anime') },
  ];

  return (
    <header className={styles.top}>
      <div className={styles.topRow}>
        <Link href="/" aria-label="Vouxa home" className={styles.logo}>
          <Image src="/logo.svg" width={104} height={28} alt="VOUXA" priority />
        </Link>
        <button
          type="button"
          data-compact="true"
          onClick={() => window.dispatchEvent(new CustomEvent('vouxa:open-search'))}
          aria-label="Open search"
          className={styles.searchTrigger}
          style={{ border: 0, cursor: 'pointer' }}
        >
          <Search size={19} strokeWidth={2} />
        </button>
      </div>
      <nav className={styles.categories} aria-label="Browse by type">
        {tabs.map((tab) => (
          <Link key={tab.href} href={tab.href} aria-current={tab.active ? 'page' : undefined}>
            {tab.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}
