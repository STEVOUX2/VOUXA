'use client';

import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from 'framer-motion';
import { usePathname } from 'next/navigation';
import { useSession, signOut } from 'next-auth/react';
import Image from 'next/image';
import { Tv, Cat, Home, Search, ChevronDown, Menu, X, UserRound, Users, Settings, Bookmark, Heart, History, ListVideo, Film, LogOut, Shield } from 'lucide-react';
import { SearchModal } from './SearchModal';
import { useViewer } from './ViewerGate';
import styles from './Header.module.css';

const navigation = [{ href: '/', label: 'Home' }, { href: '/movies', label: 'Movies' }, { href: '/tv', label: 'TV Shows' }, { href: '/anime', label: 'Anime' }, { href: '/watchlist', label: 'My List' }];
const accountLinks = [
  { href: '/profile', label: 'My profile', icon: UserRound },
  { href: '/profile?tab=settings', label: 'Settings', icon: Settings },
  { href: '/watchlist', label: 'My List', icon: Bookmark },
  { href: '/favorites', label: 'Favorites', icon: Heart },
  { href: '/history', label: 'Watch history', icon: History },
  { href: '/playlists', label: 'Playlists', icon: ListVideo },
  { href: '/watch-party', label: 'Watch Party', icon: Film },
];

export function Header({ isAdmin = false }: { isAdmin?: boolean }) {
  const reduceMotion = useReducedMotion();
  const [scrolled, setScrolled] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobileProfile, setMobileProfile] = useState(false);
  const signoutDialog = useRef<HTMLDialogElement>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signoutError, setSignoutError] = useState('');
  const requestSignout = () => { setSignoutError(''); signoutDialog.current?.showModal(); };
  const confirmSignout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try { await signOut({ callbackUrl: '/' }); }
    catch { setSignoutError('Could not sign out. Please try again.'); setSigningOut(false); }
  };
  const account = useRef<HTMLDetailsElement>(null);
  const { data: session } = useSession();
  const viewer = useViewer();
  const pathname = usePathname();
  const user = session?.user;
  const close = () => { if (account.current) account.current.open = false; setMobileOpen(false); setMobileProfile(false); };
  useEffect(() => {
    const scroll = () => setScrolled(window.scrollY > 20);
    const outside = (event: PointerEvent) => { if (account.current && !account.current.contains(event.target as Node)) account.current.open = false; };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || signoutDialog.current?.open) return;
      if (account.current?.open) { account.current.open = false; account.current.querySelector('summary')?.focus(); }
      setMobileOpen(false);
      setMobileProfile(false);
    };
    scroll();
    const openSearch = () => {
      if (account.current) account.current.open = false;
      setMobileOpen(false);
      setMobileProfile(false);
      setSearchOpen(true);
    };
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('vouxa:open-search', openSearch);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => { window.removeEventListener('scroll', scroll); window.removeEventListener('vouxa:open-search', openSearch); document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape); };
  }, []);
  if (pathname.startsWith('/watch-party/')) return null;
  const active = (href: string) => href === '/' ? pathname === '/' : pathname.startsWith(href);
  const letter = (viewer?.viewer?.name || user?.name || user?.email || 'U')[0].toUpperCase();
  const viewerPalettes = ['#7B1016', '#5E0C12', '#49413E', '#685A50', '#343439'];
  const activeViewer = viewer?.viewer;
  const showViewerMonogram = Boolean(activeViewer && !viewer?.isPrimary);
  const monogramBg = activeViewer && !viewer?.isPrimary ? viewerPalettes[activeViewer.color % viewerPalettes.length] : undefined;

  const selectedNav = searchOpen ? 1 : mobileProfile ? 4 : pathname === '/watch-party' ? 3 : pathname === '/favorites' ? 2 : pathname === '/' ? 0 : pathname.startsWith('/profile') ? 4 : -1;

  return <>
    <header className={`${styles.header} ${!isAdmin ? styles.publicHeader : ''} ${scrolled || mobileOpen ? styles.scrolled : ''}`}>
      <Link href="/" className={styles.brand} onClick={close} aria-label="Vouxa home"><Image src="/logo.svg" alt="VOUXA" width={136} height={36} priority /></Link>
      {!isAdmin && <LayoutGroup id="desktop-navigation"><nav className={styles.navigation} aria-label="Main navigation">{navigation.map(item => <Link key={item.href} href={item.href} onClick={close} className={active(item.href) ? styles.active : ''} aria-current={active(item.href) ? 'page' : undefined}>
        {active(item.href) && <motion.span layoutId="active-page" className={styles.desktopHighlight} transition={{ duration: reduceMotion ? 0 : .34, ease: [.22, 1, .36, 1] }} aria-hidden="true" />}
        <span className={styles.navText}>{item.label}</span>
      </Link>)}</nav></LayoutGroup>}
      <div className={styles.utilities}>
        <button className={styles.icon} aria-label="Search titles" onClick={() => { close(); setSearchOpen(true); }}><Search size={23} strokeWidth={1.7} /></button>
        {user ? <details ref={account} className={styles.account} onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.open = false; }}>
          <summary aria-label="Account menu" className={styles.accountTrigger} onClick={() => setMobileOpen(false)}>
            <span className={styles.avatar} style={monogramBg ? { background: monogramBg } : undefined}>{!showViewerMonogram && user.image ? <Image src={user.image} alt="" width={40} height={40} /> : letter}</span><ChevronDown size={16} />
          </summary>
          <div className={styles.dropdown}>
            <div className={styles.identity}><strong>{viewer?.viewer?.name || user.name || 'Your account'}</strong><span>{user.email}</span></div>
            <nav aria-label="Account">
              {!isAdmin && viewer?.viewer && <button onClick={() => { close(); viewer.open(); }}><Users size={18} />Switch profile</button>}
              {accountLinks.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={close}><Icon size={18} />{label}</Link>)}
              {isAdmin && <Link href="/admin" onClick={close}><Shield size={18} />Admin dashboard</Link>}
            </nav>
            <button className={styles.signout} onClick={requestSignout}><LogOut size={18} />Sign out</button>
          </div>
        </details> : <Link className={styles.signin} href="/auth/signin">Sign in</Link>}
        {!isAdmin && <button className={`${styles.icon} ${styles.mobileToggle}`} aria-label={mobileOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={mobileOpen} aria-controls="mobile-navigation" onClick={() => { if (account.current) account.current.open = false; setMobileOpen(!mobileOpen); }}>{mobileOpen ? <X size={23} /> : <Menu size={23} />}</button>}
      </div>
      {mobileOpen && <nav id="mobile-navigation" className={styles.mobileNav} aria-label="Mobile navigation">{[...navigation, { href: '/watch-party', label: 'Watch Party' }].map(item => <Link key={item.href} href={item.href} onClick={close} className={active(item.href) ? styles.active : ''}>{item.label}</Link>)}</nav>}
    </header>
    {!isAdmin && <>
      <AnimatePresence>
      {mobileProfile && <motion.div key="mobile-profile" className={styles.sheetLayer}>
        <motion.button initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: reduceMotion ? 0 : .2 }} className={styles.sheetBackdrop} aria-label="Close profile menu" onClick={() => setMobileProfile(false)} />
        <motion.nav initial={{ opacity: 0, x: '-50%', y: reduceMotion ? 0 : 24, scale: reduceMotion ? 1 : .97 }} animate={{ opacity: 1, x: '-50%', y: 0, scale: 1 }} exit={{ opacity: 0, x: '-50%', y: reduceMotion ? 0 : 16, scale: reduceMotion ? 1 : .98 }} transition={{ duration: reduceMotion ? 0 : .28, ease: [.22, 1, .36, 1] }} className={styles.profileSheet} aria-label="Profile and navigation">
          <div className={styles.sheetHandle} aria-hidden="true" />
          <div className={styles.sheetTitle}>
            <span className={styles.avatar} style={monogramBg ? { background: monogramBg } : undefined}>{!showViewerMonogram && user?.image ? <Image src={user.image} alt="" width={48} height={48} /> : letter}</span>
            <div className={styles.sheetAccount}><strong>{viewer?.viewer?.name || user?.name || 'Welcome to Vouxa'}</strong><span>{user?.email || 'Sign in to make it yours'}</span></div>
            <button onClick={() => setMobileProfile(false)} aria-label="Close profile menu"><X size={18} /></button>
          </div>
          {user && viewer?.viewer && <button className={styles.switchProfile} onClick={() => { close(); viewer.open(); }}><Users size={23} /><span className={styles.switchCopy}><strong>Switch Profile</strong><small>Manage multiple profiles</small></span><span className={styles.profilePreview} aria-hidden="true">{letter}</span><ChevronDown size={16} /></button>}
          <div className={styles.accountGrid}>
            {(user ? accountLinks : [{ href: '/auth/signin', label: 'Sign in', icon: UserRound }]).map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={close} className={href === '/watch-party' ? styles.partyTile : undefined}><Icon size={21} /><span>{label}</span>{href === '/watch-party' && <span className={styles.newBadge}>New</span>}</Link>)}
          </div>
          <p className={styles.browseLabel}>Browse</p>
          <div className={styles.browseLinks}>{navigation.slice(1, 4).map(item => <Link href={item.href} key={item.href} onClick={close}>{item.href === '/movies' ? <Film size={19} /> : item.href === '/tv' ? <Tv size={19} /> : <Cat size={19} />}{item.label}</Link>)}</div>
          {user && <button className={styles.sheetSignout} onClick={requestSignout}><LogOut size={17} />Sign out</button>}
        </motion.nav>
      </motion.div>}
      </AnimatePresence>
      <nav className={styles.bottomNav} aria-label="Mobile navigation" data-selected={selectedNav}>
        <span
          aria-hidden="true"
          className={styles.navHighlight}
          style={{
            transform: `translate3d(${Math.max(selectedNav, 0) * 100}%, 0, 0)`,
            opacity: selectedNav < 0 ? 0 : 1,
          }}
        />
        <Link href="/" onClick={close} aria-current={pathname === '/' ? 'page' : undefined}><Home size={20} /><span>Home</span></Link>
        <button onClick={() => { close(); setSearchOpen(true); }} aria-expanded={searchOpen} aria-label="Search titles"><Search size={20} /><span>Search</span></button>
        <Link href="/favorites" onClick={close} aria-current={pathname === '/favorites' ? 'page' : undefined}><Heart size={20} /><span>Favorites</span></Link>
        <Link href="/watch-party" onClick={close} aria-current={pathname === '/watch-party' ? 'page' : undefined}><Film size={20} /><span>Party</span></Link>
        <button onClick={() => { setSearchOpen(false); setMobileProfile(!mobileProfile); }} aria-expanded={mobileProfile} aria-label="Open profile menu"><UserRound size={20} /><span>Profile</span></button>
      </nav>
    </>}
    <dialog ref={signoutDialog} className={styles.signoutDialog} aria-labelledby="signout-title" aria-describedby="signout-description" onCancel={event => { if (signingOut) event.preventDefault(); }}>
      <span className={styles.signoutSymbol}><LogOut size={24} /></span>
      <h2 id="signout-title">Sign out of Vouxa?</h2>
      <p id="signout-description">You’ll need to sign in again to access your profiles and watchlist.</p>
      {signoutError && <p role="alert">{signoutError}</p>}
      <div className={styles.confirmActions}>
        <button autoFocus disabled={signingOut} onClick={() => signoutDialog.current?.close()}>Stay signed in</button>
        <button className={styles.confirmSignout} disabled={signingOut} onClick={() => void confirmSignout()}>{signingOut ? 'Signing out…' : 'Sign out'}</button>
      </div>
    </dialog>
    <SearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
  </>;
}
