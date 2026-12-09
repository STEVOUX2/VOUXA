'use client';



import { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';

import Link from 'next/link';

import Image from 'next/image';

import { useSession } from 'next-auth/react';

import { useRouter } from 'next/navigation';

import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';

import { ArrowUpRight, Check, Pencil, Plus, Users, UserRoundCog } from 'lucide-react';

import styles from './ViewerGate.module.css';



import { writeClientViewerCookie, readClientViewerCookie, type Viewer } from '@/lib/viewers';

import { loadViewers, saveViewers } from '@/app/actions/viewers';
import { VouxaLoader } from './VouxaLoader';

const palettes = ['#7B1016', '#5E0C12', '#49413E', '#685A50', '#343439'];

const ViewerContext = createContext<{ viewer: Viewer | null; isPrimary: boolean; open: () => void } | null>(null);



export function useViewer() {
  return useContext(ViewerContext);
}

export function SwitchViewer() {

  const context = useContext(ViewerContext);

  if (!context?.viewer) return null;

  return <button className={styles.switcher} onClick={context.open} title={`Switch viewer: ${context.viewer.name}`} aria-label={`Switch viewer: ${context.viewer.name}`}><UserRoundCog size={19} strokeWidth={1.7} aria-hidden="true" /></button>;

}



function Avatar({ color, name }: { color: number; name: string }) {

  return <div className={styles.avatar} style={{ '--viewer-color': palettes[color] } as React.CSSProperties} aria-hidden="true"><span className={styles.monogram}>{name.trim().slice(0, 1).toUpperCase() || <Users size={34} strokeWidth={1.5} />}</span></div>;

}



function ProfileChoice({ profile, index, manage, active, departing, reduce, onChoose }: {

  profile: Viewer; index: number; manage: boolean; active: string | null;

  departing: string | null; reduce: boolean;

  onChoose: (profile: Viewer, button: HTMLButtonElement) => void;

}) {

  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [hovering, setHovering] = useState(false);

  const cancel = useCallback(() => {

    if (timer.current) clearTimeout(timer.current);

    timer.current = null;

    setHovering(false);

  }, []);

  useEffect(() => {

    const onKey = () => cancel();

    window.addEventListener('blur', cancel);

    document.addEventListener('visibilitychange', cancel);

    document.addEventListener('keydown', onKey);

    return () => {

      if (timer.current) clearTimeout(timer.current);

      window.removeEventListener('blur', cancel);

      document.removeEventListener('visibilitychange', cancel);

      document.removeEventListener('keydown', onKey);

    };

  }, [cancel, manage, departing, reduce]);

  return <motion.button className={styles.profile}

    initial={{ opacity: 0, y: reduce ? 0 : 22 }}

    animate={{ opacity: departing && departing !== profile.id ? .2 : 1, y: 0, scale: !reduce && departing === profile.id ? 1.08 : 1 }}

    transition={{ delay: reduce || departing ? 0 : index * .09, duration: reduce ? 0 : .32, ease: [0.22, 1, 0.36, 1] }}

    onPointerEnter={event => {

      if (event.pointerType !== 'mouse' || manage || departing || reduce) return;

      cancel();

      const button = event.currentTarget;

      setHovering(true);

      // 1.4 seconds to draw the ring, then a two-second confirmation pause.

      timer.current = setTimeout(() => {

        cancel();

        if (button.isConnected && button.matches(':hover') && !document.hidden) onChoose(profile, button);

      }, 3400);

    }}

    onPointerLeave={cancel} onPointerCancel={cancel}

    onClick={event => { cancel(); onChoose(profile, event.currentTarget); }}

    aria-label={`${manage ? 'Edit' : 'Watch as'} ${profile.name}`}>

    <div className={styles.tile} data-avatar>

      <Avatar color={profile.color} name={profile.name} />

      {hovering && !manage && !departing && !reduce && <svg className={styles.hoverRing} viewBox="0 0 132 132" aria-hidden="true"><circle cx="66" cy="66" r="63" pathLength="100" /></svg>}

      <span className={styles.indicator}>{manage ? <Pencil size={17} /> : <ArrowUpRight size={20} />}</span>

    </div>

    <strong>{profile.name}</strong>

    <small>{departing === profile.id ? 'Welcome back' : manage ? 'Edit profile' : active === profile.id ? 'Recently used' : 'Start watching'}</small>

  </motion.button>;

}



export function ViewerGate({ children }: { children: React.ReactNode }) {

  const { data: session, status } = useSession();

  if (status !== 'authenticated' || !session?.user?.id) return <>{children}</>;

  return <ViewerState key={session.user.id} identity={session.user.id}>{children}</ViewerState>;

}



function ViewerState({ children, identity }: { children: React.ReactNode; identity: string }) {

  const router = useRouter();

  const key = `vouxa:viewers:v1:${identity}`;

  const reduce = useReducedMotion();

  const [profiles, setProfiles] = useState<Viewer[]>([]);

  const [loaded, setLoaded] = useState(false);

  const [active, setActive] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      return sessionStorage.getItem(`${key}:active`) || readClientViewerCookie()?.id || null;
    } catch {
      return readClientViewerCookie()?.id || null;
    }
  });

  // Wait for the saved session selection before deciding to show the picker.

  const [open, setOpen] = useState(false);

  const [manage, setManage] = useState(false);

  const [editing, setEditing] = useState<Viewer | null>(null);

  const [warning, setWarning] = useState('');

  const [departing, setDeparting] = useState<string | null>(null);

  const [origin, setOrigin] = useState<{ x: number; y: number; size: number; dx: number; dy: number } | null>(null);

  const [revision, setRevision] = useState(0);

  const [saving, setSaving] = useState(false);

  const [retry, setRetry] = useState(0);

  useEffect(() => {

    let cancelled = false;

    async function load() {

      try {

        const result = await loadViewers();

        if (cancelled) return;

        if (!result.profiles) { setWarning(result.error || 'Could not load profiles.'); setOpen(true); return; }

        setProfiles(result.profiles);

        setRevision(result.revision);

        setWarning('');

        let selected: string | null = null;

        try {

          selected = sessionStorage.getItem(`${key}:active`) || readClientViewerCookie()?.id || null;

        } catch { /* Selection can remain in memory when storage is unavailable. */ }

        if (selected) {

          // If another device removed this profile, keep this session going

          // with the first remaining profile instead of prompting again.

          const restoredIdx = result.profiles.findIndex(p => p.id === selected);
          const idx = restoredIdx >= 0 ? restoredIdx : 0;
          const restored = result.profiles[idx];

          setActive(restored.id);

          setOpen(false);

          writeClientViewerCookie({
            id: restored.id,
            name: restored.name,
            color: restored.color,
            isPrimary: idx === 0,
          });
          window.dispatchEvent(new CustomEvent('vouxa:viewer-changed', { detail: restored }));

          try { sessionStorage.setItem(`${key}:active`, restored.id); } catch { /* Optional preference. */ }

        } else {

          setOpen(true);

        }

        setLoaded(true);

      } catch {

        if (!cancelled) { setWarning('Could not load your profiles. Please try again.'); setOpen(true); }

      }

    }

    void load();

    return () => { cancelled = true; };

  }, [key, retry]);

  const persist = async (next: Viewer[]) => {

    if (saving) return;

    setSaving(true);

    setWarning('');

    try {

      const result = await saveViewers(next, revision);

      if (!result.profiles) { setWarning(result.error || 'Could not save profiles.'); return; }

      setProfiles(result.profiles);

      setRevision(result.revision);

      if (!result.profiles.some(p => p.id === active)) {

        setActive(null);

        try { sessionStorage.removeItem(`${key}:active`); } catch { /* Optional preference. */ }

      } else {
        const idx = result.profiles.findIndex(p => p.id === active);
        if (idx >= 0) {
          const updated = result.profiles[idx];
          writeClientViewerCookie({
            id: updated.id,
            name: updated.name,
            color: updated.color,
            isPrimary: idx === 0,
          });
          window.dispatchEvent(new CustomEvent('vouxa:viewer-changed', { detail: updated }));
          router.refresh();
        }
      }

      setEditing(null);

    } catch {

      setWarning('Could not save your profiles. Please try again.');

    } finally { setSaving(false); }

  };

  const choose = (profile: Viewer, button: HTMLButtonElement) => {

    if (departing) return;

    if (manage) { setEditing({ ...profile }); return; }

    const bounds = button.querySelector('[data-avatar]')?.getBoundingClientRect();

    if (bounds) setOrigin({ x: bounds.left, y: bounds.top, size: bounds.width, dx: window.innerWidth / 2 - bounds.left - bounds.width / 2, dy: window.innerHeight / 2 - bounds.top - bounds.height / 2 });

    setActive(profile.id);

    const idx = profiles.findIndex(p => p.id === profile.id);
    writeClientViewerCookie({
      id: profile.id,
      name: profile.name,
      color: profile.color,
      isPrimary: idx === 0,
    });

    try { sessionStorage.setItem(`${key}:active`, profile.id); } catch { /* In-memory selection still works. */ }

    window.dispatchEvent(new CustomEvent('vouxa:viewer-changed', { detail: profile }));
    router.refresh();

    setDeparting(reduce ? null : profile.id);

    setOpen(false);

  };

  const activeIdx = profiles.findIndex(p => p.id === active);
  const viewer = activeIdx >= 0 ? profiles[activeIdx] : null;
  const isPrimary = activeIdx <= 0;

  return <ViewerContext.Provider value={{ viewer, isPrimary, open: () => { setDeparting(null); setOrigin(null); setManage(false); setEditing(null); setOpen(true); } }}>

    <motion.div

      hidden={open}

      inert={!!departing || open}

      className={departing ? styles.revealHome : undefined}

      initial={false}

      animate={{ clipPath: departing ? ['circle(0px at 50vw 50vh)', 'circle(75vmax at 50vw 50vh)'] : 'none' }}

      transition={{ delay: departing ? .62 : 0, duration: departing ? .72 : 0, ease: [0.4, 0, 0.2, 1] }}

      onAnimationComplete={() => { if (departing) { setDeparting(null); setOrigin(null); } }}

    >{children}</motion.div>

    {departing && viewer && <div className={styles.revealOverlay} role="status" aria-label={`Opening ${viewer.name}'s home screen`}>

      {origin && <motion.div

        className={styles.travelAvatar}

        style={{ left: origin.x, top: origin.y, width: origin.size, height: origin.size }}

        initial={{ x: 0, y: 0, opacity: 1 }}

        animate={{ x: origin.dx, y: origin.dy, opacity: [1, 1, 0] }}

        transition={{ x: { duration: .48, ease: [0.22, 1, 0.36, 1] }, y: { duration: .48, ease: [0.22, 1, 0.36, 1] }, opacity: { duration: .62, times: [0, .77, 1] } }}

      ><Avatar color={viewer.color} name={viewer.name} /></motion.div>}

    </div>}

    <AnimatePresence>

      {open && <motion.section key="selection" className={styles.screen} inert={!!departing || !open} aria-busy={!!departing} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: departing || reduce ? 0 : .25 } }} transition={{ duration: reduce ? 0 : .5, ease: [0.22, 1, 0.36, 1] }} aria-label="Viewer selection">

        <div className={styles.ambient} aria-hidden="true" />

        <header className={styles.top}><Link href="/" className={styles.logo}><Image src="/logo.svg" alt="VOUXA" width={128} height={36} priority style={{ width: 'auto', height: 36 }} /></Link><span className={styles.edition}>Your space. Your stories.</span></header>

        <div className={styles.content}>

          

          <h1>{editing ? 'Edit profile' : manage ? 'Manage profiles' : 'Who’s watching?'}</h1>

          <p className={styles.subtitle}>{editing ? 'Give your profile a personal touch.' : manage ? 'Select a profile to make changes.' : 'Choose a profile and settle into something good.'}</p>

          {!loaded ? <>{warning ? <><p role="status">Your profiles are unavailable.</p><button className={styles.manage} onClick={() => { setWarning(''); setRetry(n => n + 1); }}>Try again</button><Link href="/auth/signin">Back to sign in</Link></> : <VouxaLoader fullScreen={false} label="Preparing profiles" />}</> : editing ? <form className={styles.editor} onSubmit={e => { e.preventDefault(); if (!editing.name.trim()) return; persist(profiles.some(p => p.id === editing.id) ? profiles.map(p => p.id === editing.id ? { ...editing, name: editing.name.trim() } : p) : [...profiles, { ...editing, name: editing.name.trim() }]); }}>

            <fieldset disabled={saving} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>

            <div className={styles.preview}><Avatar color={editing.color} name={editing.name} /></div>

            <label htmlFor="viewer-name">Profile name</label><input id="viewer-name" autoFocus maxLength={24} required value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} placeholder="What should we call you?" />

            <div className={styles.colors} aria-label="Avatar color">{palettes.map((color, i) => <button type="button" key={color} aria-label={`Color ${i + 1}`} aria-pressed={editing.color === i} style={{ background: color }} onClick={() => setEditing({ ...editing, color: i })}>{editing.color === i && <Check size={18} />}</button>)}</div>

            <div className={styles.actions}><button type="button" onClick={() => setEditing(null)}>Cancel</button><button className={styles.primary} type="submit" disabled={!editing.name.trim()}>Save profile <Check size={15} /></button></div>

            {profiles.length > 1 && profiles.some(p => p.id === editing.id) && <button type="button" className={styles.delete} onClick={() => { void persist(profiles.filter(p => p.id !== editing.id)); }}>Remove profile</button>}

            </fieldset>

          </form> : <>

            <div className={styles.profiles}>{profiles.map((profile, i) => <ProfileChoice key={profile.id} profile={profile} index={i} manage={manage} active={active} departing={departing} reduce={!!reduce} onChoose={choose} />)}

            {profiles.length < 5 && <button className={`${styles.profile} ${styles.add}`} onClick={() => setEditing({ id: crypto.randomUUID(), name: '', color: profiles.length % 5 })}><div className={styles.addTile}><Plus size={30} strokeWidth={1} /></div><strong>Add profile</strong><small>Make it personal</small></button>}</div>

            <button className={styles.manage} onClick={() => setManage(!manage)}>{manage ? <Check size={15} /> : <Pencil size={14} />}{manage ? 'Done editing' : 'Manage profiles'}</button>

            {viewer && <button className={styles.back} onClick={() => setOpen(false)}>Back to watching</button>}

          </>}

          {warning && <p role="status" className={styles.notice}>{warning}</p>}

        </div>

        <footer className={styles.footer}><span>Profiles saved to your account</span><span>Each profile keeps its own lists, history, and watch party identity.</span></footer>

      </motion.section>}

    </AnimatePresence>

  </ViewerContext.Provider>;

}













