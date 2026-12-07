'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowLeft, Check, ChevronDown, CircleHelp, Maximize, Minimize } from 'lucide-react';
import styles from './PlayerToolbar.module.css';

type Props = {
  title: string;
  episode?: string;
  servers: { name: string }[];
  selectedServer: number;
  onServerChange: (index: number) => void;
  onClose: () => void;
  onFullscreen: () => void;
  warningText?: string;
};

export function PlayerToolbar({ title, episode, servers, selectedServer, onServerChange, onClose, onFullscreen, warningText }: Props) {
  const selectId = useId();
  const help = useRef<HTMLDetailsElement>(null);
  const serverMenu = useRef<HTMLDivElement>(null);
  const serverTrigger = useRef<HTMLButtonElement>(null);
  const [serverOpen, setServerOpen] = useState(false);
  useEffect(() => {
    if (serverOpen) serverMenu.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus();
  }, [serverOpen]);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (help.current && !help.current.contains(event.target as Node)) help.current.open = false;
      if (!serverMenu.current?.contains(event.target as Node)) setServerOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && help.current?.open) {
        help.current.open = false;
        help.current.querySelector('summary')?.focus();
      }
    };
    const blur = () => { if (help.current) help.current.open = false; setServerOpen(false); };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    window.addEventListener('blur', blur);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
      window.removeEventListener('blur', blur);
    };
  }, []);

  return <header className={styles.toolbar} aria-label="Player controls">
    <button className={styles.iconButton} onClick={onClose} aria-label="Close player and return to details" title="Back to details"><ArrowLeft size={19} /></button>
    <div className={styles.heading}>
      <h2 title={title}>{title}</h2>
      {episode && <p title={episode}>{episode}</p>}
    </div>
    <div className={styles.controls}>
      <div ref={serverMenu} className={styles.server} onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setServerOpen(false);
      }} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation(); setServerOpen(false); serverTrigger.current?.focus();
        }
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
          event.preventDefault();
          if (!serverOpen) { setServerOpen(true); return; }
          const items = Array.from(serverMenu.current?.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]') || []);
          const current = items.indexOf(document.activeElement as HTMLButtonElement);
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1 : (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
          items[next]?.focus();
        }
      }}>
        <button ref={serverTrigger} className={styles.serverTrigger} aria-haspopup="menu" aria-expanded={serverOpen} aria-controls={selectId} aria-label={`Server: ${servers[selectedServer]?.name || 'Unavailable'}`} disabled={!servers.length} onClick={() => { setServerOpen(!serverOpen); if (help.current) help.current.open = false; }}>
          <span className={styles.serverLabel}>Server</span>
          <span className={styles.serverName}>{servers[selectedServer]?.name || 'Unavailable'}</span>
          <ChevronDown size={13} aria-hidden="true" />
        </button>
        {serverOpen && <div id={selectId} role="menu" aria-label="Playback server" className={styles.serverMenu}>
          {servers.map((server, index) => <button key={`${server.name}-${index}`} role="menuitemradio" aria-checked={selectedServer === index} tabIndex={-1} onClick={() => { onServerChange(index); setServerOpen(false); serverTrigger.current?.focus(); }}>
            <span>{server.name}</span>{selectedServer === index && <Check size={15} aria-hidden="true" />}
          </button>)}
        </div>}
      </div>
      <details ref={help} className={styles.help}>
        <summary className={styles.iconButton} aria-label="Playback help" title="Playback help"><CircleHelp size={18} /></summary>
        <div className={styles.popover}>
          <strong>Trouble playing?</strong>
          <p>{warningText || 'Give the video a moment to load. If playback stalls, try another server.'}</p>
          <span>Switching servers reloads the player.</span>
        </div>
      </details>
      <button className={styles.iconButton} onClick={onFullscreen} aria-label="Enter fullscreen" title="Fullscreen"><Maximize size={18} /></button>
    </div>
  </header>;
}

export function ExitPlayerFullscreen({ onExit }: { onExit: () => void }) {
  return <button className={styles.exit} onClick={onExit} aria-label="Exit fullscreen" title="Exit fullscreen"><Minimize size={17} /><span>Exit fullscreen</span></button>;
}
