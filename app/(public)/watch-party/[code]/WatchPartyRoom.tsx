'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { createClient } from '@/utils/supabase/client';
import { sendPartyMessage, updatePartyStatus } from '@/app/actions/user';
import { getWatchPartyServers, resolveWatchPartyUrl, sendWatchPartySyncCommand } from '@/lib/utils/cinesrc';
import { usePlayerShield } from '@/lib/hooks/usePlayerShield';
import { PlayerShieldNotice } from '@/components/ui/PlayerShieldNotice';
import { Pause, Play, RotateCcw, RotateCw, ShieldAlert, ShieldCheck, Volume2, VolumeX } from 'lucide-react';

const REACTION_EMOJIS = ['🔥', '😂', '😍', '👏', '😱', '🎉', '💀', '🤯', '❤️', '🍿'];

interface FloatingReaction {
  id: string;
  emoji: string;
  x: number;
}

interface Message {
  id: string;
  user_id: string;
  display_name: string;
  content: string;
  message_type: string;
  created_at: string;
}

interface Member {
  user_id: string;
  display_name: string;
  avatar_url?: string;
}

interface Props {
  party: any;
  initialMessages: Message[];
  initialMembers: Member[];
  currentUserId: string;
  currentUserName: string;
  currentUserAvatar: string | null;
  initialServers: any[];
}

export function WatchPartyRoom({ party, initialMessages, initialMembers, currentUserId, currentUserName, currentUserAvatar, initialServers }: Props) {
  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [members, setMembers] = useState<Member[]>(initialMembers);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [partyStatus, setPartyStatus] = useState(party.status);
  const [copied, setCopied] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [chatWidth] = useState(340);
  const [isVirtualFullscreen, setIsVirtualFullscreen] = useState(false);
  const [isMobileChatOpen, setIsMobileChatOpen] = useState(false);
  
  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsVirtualFullscreen(!!document.fullscreenElement);
      // Auto lock/unlock landscape on mobile
      const orientation: any = screen.orientation;
      if (document.fullscreenElement) {
        if (orientation && orientation.lock) orientation.lock('landscape').catch(() => {});
      } else {
        if (orientation && orientation.unlock) orientation.unlock();
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);
  
  const watchPartyServers = useMemo(
    () => getWatchPartyServers(party.media_type, party.movie_id, initialServers),
    [party.media_type, party.movie_id, initialServers]
  );
  const [selectedServer, setSelectedServer] = useState(() =>
    resolveWatchPartyUrl(party.media_type, party.movie_id, initialServers, party.server_url)
  );
  const [serverDropdownOpen, setServerDropdownOpen] = useState(false);
  const selectedServerRef = useRef(selectedServer);
  useEffect(() => {
    selectedServerRef.current = selectedServer;
  }, [selectedServer]);
  
  const [isIdle, setIsIdle] = useState(false);
  const idleTimeout = useRef<NodeJS.Timeout | null>(null);

  const [videoProgress, setVideoProgress] = useState({ currentTime: 0, duration: 0, event: '' });
  const [hostProgress, setHostProgress] = useState({ currentTime: 0, duration: 0, event: '' });

  const playerRef = useRef<HTMLDivElement>(null);
  const playerIframeRef = useRef<HTMLIFrameElement>(null);
  const chatBottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const isHost = party.host_id === currentUserId;
  const supabase = createClient();

  const {
    shieldEnabled,
    toggleShield,
    iframeProps: playerIframeProps,
    iframeKeySuffix,
    capabilities: wpCapabilities,
    canRemoteControl,
    isPlaying,
    isMuted,
    playbackRate,
    togglePlayPause,
    seekBy,
    toggleMute,
    changeSpeed,
    redirectNotice,
    dismissRedirectNotice,
  } = usePlayerShield({
    active: partyStatus !== 'waiting',
    embedUrl: selectedServer,
    iframeRef: playerIframeRef,
    enableRemoteControl: isHost,
  });

  // ── Supabase Realtime subscription ──────────────────────────────────────
  useEffect(() => {
    const channel = supabase
      .channel(`party-${party.id}`, {
        config: { presence: { key: currentUserId } }
      })
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'party_messages',
        filter: `party_id=eq.${party.id}`,
      }, (payload) => {
        const msg = payload.new as Message;
        setMessages(prev => [...prev, msg]);

        // If it's a reaction, trigger floating animation
        if (msg.message_type === 'reaction') {
          spawnFloatingReaction(msg.content);
        }
      })
      .on('postgres_changes', {
        event: 'UPDATE',
        schema: 'public',
        table: 'watch_parties',
        filter: `id=eq.${party.id}`,
      }, (payload) => {
        const updated = payload.new as any;
        if (updated.status === 'playing' && partyStatus !== 'playing') {
          setPartyStatus('playing');
          startCountdown();
        } else {
          setPartyStatus(updated.status);
        }
      })
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const active = Object.values(state).flat() as any[];
        const unique = Array.from(new Map(active.map(item => [item.user_id, item])).values());
        setMembers(unique);
      })
      .on('broadcast', { event: 'player_sync' }, (payload) => {
        if (!isHost) {
          const hostData = payload.payload;
          setHostProgress(hostData);

          // Attempt to auto-sync the local player across all supported Watch Party APIs.
          const iframeWindow = playerIframeRef.current?.contentWindow;
          const activeUrl = selectedServerRef.current;
          if (iframeWindow && hostData?.event) {
            sendWatchPartySyncCommand(iframeWindow, activeUrl, hostData.event, hostData.currentTime || 0);
          }
        }
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: currentUserId,
            display_name: currentUserName,
            avatar_url: currentUserAvatar
          });
        }
      });

    return () => { supabase.removeChannel(channel); };
  }, [party.id, isHost]);

  // ── Iframe Progress Listener ──────────────────────────────────────────────
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const processEvent = (playerEvent: string, currentTime: number, duration: number) => {
        const progressData = { currentTime, duration, event: playerEvent };
        setVideoProgress(progressData);

        if (isHost) {
          setHostProgress(progressData);
          // Broadcast to guests (throttle timeupdates, but send immediate on play/pause/seeked)
          if (['play', 'pause', 'seeked'].includes(playerEvent) || Math.floor(currentTime) % 5 === 0) {
            const channel = supabase.channel(`party-${party.id}`);
            channel.send({
              type: 'broadcast',
              event: 'player_sync',
              payload: progressData
            });
          }
        }
      };

      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;

        // CineSrc Support
        if (data && data.type && typeof data.type === 'string' && data.type.startsWith('cinesrc:')) {
          const eventName = data.type.split(':')[1];
          if (['play', 'pause', 'timeupdate', 'seeked'].includes(eventName)) {
            processEvent(eventName, data.currentTime || 0, data.duration || 0);
          }
        }

        // VidFast & VidZen Support (PLAYER_EVENT)
        if (data && data.type === 'PLAYER_EVENT' && data.data) {
          const evt = data.data.event;
          if (['play', 'pause', 'timeupdate', 'seeked'].includes(evt)) {
            processEvent(evt, data.data.currentTime || 0, data.data.duration || 0);
          }
        }

        // VidNext & VidPrime Support
        if (data && (data.source === 'vidnext-player' || data.source === 'vidprime-player')) {
          const evt = data.event;
          if (['play', 'pause', 'timeupdate', 'seeked'].includes(evt)) {
            processEvent(evt, data.currentTime || 0, data.duration || 0);
          }
        }
      } catch (e) {
        // Ignore non-JSON messages
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isHost, party.id]);

  // ── Auto-scroll chat ────────────────────────────────────────────────────
  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // ── Floating reaction spawner ────────────────────────────────────────────
  const spawnFloatingReaction = useCallback((emoji: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    const x = 20 + Math.random() * 60; // % from left of chat panel
    setFloatingReactions(prev => [...prev, { id, emoji, x }]);
    setTimeout(() => {
      setFloatingReactions(prev => prev.filter(r => r.id !== id));
    }, 2500);
  }, []);

  // ── Countdown ──────────────────────────────────────────────────────────
  const startCountdown = useCallback(() => {
    let count = 5;
    setCountdown(count);
    const interval = setInterval(() => {
      count--;
      if (count <= 0) {
        clearInterval(interval);
        setCountdown(null);
      } else {
        setCountdown(count);
      }
    }, 1000);
  }, []);

  // ── Host: Start party ──────────────────────────────────────────────────
  const handleStartParty = async () => {
    await updatePartyStatus(party.id, 'playing');
    await sendPartyMessage(party.id, `🎬 Party started! Everyone press PLAY in 5 seconds!`, 'system');
    startCountdown();
  };

  // ── Send chat message ──────────────────────────────────────────────────
  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setSending(true);
    setInput('');
    await sendPartyMessage(party.id, trimmed, 'text');
    setSending(false);
    inputRef.current?.focus();
  };

  // ── Send reaction ──────────────────────────────────────────────────────
  const handleReaction = async (emoji: string) => {
    spawnFloatingReaction(emoji); // Instant local feedback
    setShowEmojiPicker(false);
    await sendPartyMessage(party.id, emoji, 'reaction');
  };

  // ── Copy room code ──────────────────────────────────────────────────────
  const copyCode = () => {
    navigator.clipboard.writeText(party.room_code);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const copyLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/watch-party/${party.room_code}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      playerRef.current?.requestFullscreen().catch(err => {
        alert(`Error attempting to enable fullscreen mode: ${err.message}`);
      });
    } else {
      document.exitFullscreen();
    }
  };

  return (
    <div className="watch-party-layout" style={{ background: '#050505', height: '100dvh', display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: 'Inter, system-ui, sans-serif' }}>
      <style>{`
        .wp-chat-sidebar { width: 340px; position: relative; }
        @media (max-width: 768px) {
          .wp-top-bar { height: auto !important; padding: 12px !important; flex-wrap: wrap !important; gap: 12px !important; }
          .wp-top-bar-center { width: 100% !important; justify-content: space-between !important; order: 3; }
          .wp-chat-sidebar { position: fixed !important; top: 0; bottom: 0; right: 0; left: 0; width: 100vw !important; max-width: 100vw !important; z-index: 9999 !important; transform: translateX(100%); transition: transform 0.3s cubic-bezier(0.4, 0, 0.2, 1); }
          .wp-chat-sidebar.open { transform: translateX(0); }
          .wp-mobile-chat-toggle { display: flex !important; }
          .wp-mobile-chat-close { display: flex !important; }
        }
        .wp-mobile-chat-toggle { display: none; align-items: center; justify-content: center; background: rgba(8,8,8,0.5); backdrop-filter: blur(12px); -webkit-backdrop-filter: blur(12px); border: 1px solid rgba(123,16,22,0.8); border-radius: 50%; width: 42px; height: 42px; color: #F2F2F0; cursor: pointer; flex-shrink: 0; box-shadow: 0 4px 12px rgba(123,16,22,0.2); }
        .wp-mobile-chat-close { display: none; align-items: center; justify-content: center; background: transparent; border: none; color: #7E7E7E; cursor: pointer; padding: 4px; border-radius: 4px; }
      `}</style>
      
      {/* ── Top Bar ── */}
      <div className="wp-top-bar" style={{ height: '52px', background: 'rgba(8,8,8,0.95)', borderBottom: '1px solid rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 20px', flexShrink: 0, zIndex: 10 }}>
        
        {/* Left: Movie info */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
          {party.movie_poster && (
            <img src={`https://image.tmdb.org/t/p/w92${party.movie_poster}`} alt={party.movie_title || 'Movie poster'} style={{ width: '28px', height: '42px', objectFit: 'cover', borderRadius: '4px', flexShrink: 0 }} />
          )}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#F2F2F0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{party.movie_title || 'Watch Party'}</div>
            <div style={{ fontSize: '11px', color: '#7E7E7E' }}>{members.length} watching</div>
          </div>
        </div>

        {/* Center: Room code + shield + share */}
        <div className="wp-top-bar-center" style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative' }}>
            <button
              onClick={() => setServerDropdownOpen(!serverDropdownOpen)}
              style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', padding: '6px 12px', color: '#F2F2F0', fontSize: '12px', outline: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <span>{watchPartyServers.find(s => s.url === selectedServer)?.name || 'CineSrc'}</span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ transform: serverDropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }}>
                <polyline points="6 9 12 15 18 9"></polyline>
              </svg>
            </button>
            {serverDropdownOpen && (
              <div style={{ position: 'absolute', top: '100%', right: 0, marginTop: '4px', background: '#080808', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', padding: '4px', display: 'flex', flexDirection: 'column', gap: '2px', zIndex: 100, minWidth: '140px', boxShadow: '0 4px 20px rgba(0,0,0,0.5)' }}>
                {watchPartyServers.map(s => (
                  <button
                    key={s.name}
                    onClick={() => { setSelectedServer(s.url); setServerDropdownOpen(false); }}
                    style={{ background: selectedServer === s.url ? 'rgba(123,16,22,0.3)' : 'transparent', border: 'none', color: '#F2F2F0', fontSize: '12px', padding: '8px 12px', borderRadius: '4px', textAlign: 'left', cursor: 'pointer', transition: 'background 0.2s' }}
                    onMouseEnter={e => { if (selectedServer !== s.url) e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
                    onMouseLeave={e => { if (selectedServer !== s.url) e.currentTarget.style.background = 'transparent'; }}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            )}
          </div>
          {partyStatus !== 'waiting' && canRemoteControl && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
              <button
                onClick={() => seekBy(-10)}
                title="Rewind 10s (← / J)"
                aria-label="Rewind 10 seconds"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', padding: '6px 8px', color: '#F2F2F0', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              >
                <RotateCcw size={13} />
              </button>
              <button
                onClick={togglePlayPause}
                title={isPlaying ? 'Pause party (Space)' : 'Play party (Space)'}
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', padding: '6px 12px', color: '#F2F2F0', fontSize: '12px', fontWeight: 600, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
              >
                {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                onClick={() => seekBy(10)}
                title="Forward 10s (→ / L)"
                aria-label="Forward 10 seconds"
                style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', padding: '6px 8px', color: '#F2F2F0', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
              >
                <RotateCw size={13} />
              </button>
              {wpCapabilities.canVolume && (
                <button
                  onClick={toggleMute}
                  title={isMuted ? 'Unmute (M)' : 'Mute (M)'}
                  aria-label={isMuted ? 'Unmute party' : 'Mute party'}
                  style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', padding: '6px 8px', color: '#F2F2F0', cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                >
                  {isMuted ? <VolumeX size={13} /> : <Volume2 size={13} />}
                </button>
              )}
              {wpCapabilities.canSpeed && (
                <button
                  onClick={() => {
                    const speeds = [0.75, 1, 1.25, 1.5, 2];
                    changeSpeed(speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length]);
                  }}
                  title="Playback speed (supported on this server)"
                  style={{ background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: '8px', padding: '6px 9px', color: '#F2F2F0', fontSize: '11px', fontWeight: 700, cursor: 'pointer' }}
                >
                  {playbackRate}×
                </button>
              )}
            </div>
          )}
          <button
            onClick={toggleShield}
            aria-pressed={shieldEnabled}
            title={shieldEnabled ? 'Ad Shield ON — blocks popups & redirects. Click if video refuses to load.' : 'Compatibility Mode — Shield OFF. Click to re-enable popup & redirect blocking.'}
            style={{
              background: shieldEnabled ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.12)',
              border: `1px solid ${shieldEnabled ? 'rgba(34,197,94,0.35)' : 'rgba(245,158,11,0.35)'}`,
              borderRadius: '8px',
              padding: '6px 11px',
              color: shieldEnabled ? '#86efac' : '#fcd34d',
              fontSize: '12px',
              fontWeight: 600,
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
            }}
          >
            {shieldEnabled ? <ShieldCheck size={14} /> : <ShieldAlert size={14} />}
            <span>{shieldEnabled ? 'Shield ON' : 'Compat'}</span>
          </button>
          <div style={{ background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', padding: '6px 14px', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span style={{ fontSize: '10px', color: '#7E7E7E', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.08em' }}>Room</span>
            <span style={{ fontSize: '15px', fontWeight: 900, color: '#F2F2F0', letterSpacing: '0.15em' }}>{party.room_code}</span>
            <button onClick={copyCode} style={{ background: 'none', border: 'none', cursor: 'pointer', color: copied ? '#4ade80' : '#7E7E7E', fontSize: '12px', padding: 0, fontFamily: 'Inter, sans-serif', fontWeight: 600 }}>
              {copied ? '✓ Copied' : 'Copy'}
            </button>
          </div>
          <button onClick={copyLink} style={{ background: 'rgba(123,16,22,0.15)', border: '1px solid rgba(123,16,22,0.3)', borderRadius: '8px', padding: '6px 14px', color: '#ff6b6b', fontSize: '12px', fontWeight: 700, cursor: 'pointer', fontFamily: 'Inter, sans-serif' }}>
            🔗 Share Link
          </button>
        </div>

        {/* Right: Members avatars */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <button className="wp-mobile-chat-toggle" onClick={() => setIsMobileChatOpen(!isMobileChatOpen)} title="Toggle Chat">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
          </button>
          
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
            {members.slice(0, 6).map((m, i) => (
              <div key={m.user_id} title={m.display_name} style={{ width: '28px', height: '28px', borderRadius: '50%', background: 'linear-gradient(135deg, #7B1016, #5D0F14)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '11px', fontWeight: 700, color: '#F2F2F0', border: '2px solid #050505', marginLeft: i > 0 ? '-6px' : 0, overflow: 'hidden', zIndex: members.length - i }}>
                {m.avatar_url ? <img src={m.avatar_url} alt={m.display_name || 'User avatar'} style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : m.display_name[0]?.toUpperCase()}
              </div>
            ))}
            {members.length > 6 && <div style={{ fontSize: '11px', color: '#7E7E7E', marginLeft: '8px' }}>+{members.length - 6}</div>}
          </div>
        </div>
      </div>

      {/* ── Main Area ── */}
      <div style={{ flex: 1, display: 'flex', overflow: 'hidden' }}>

        {/* ── Movie Player (left) ── */}
        <div 
          ref={playerRef} 
          style={{ flex: 1, display: 'flex', flexDirection: 'column', position: 'relative', background: '#000', cursor: isIdle ? 'none' : 'default' }}
          onMouseMove={() => {
            setIsIdle(false);
            if (idleTimeout.current) clearTimeout(idleTimeout.current);
            idleTimeout.current = setTimeout(() => setIsIdle(true), 3000);
          }}
          onMouseLeave={() => setIsIdle(false)}
        >
          
          {/* Player iframe */}
          <div style={{ flex: 1, position: 'relative' }}>
            
            {/* Watch Progress Display */}
            {(videoProgress.duration > 0 || hostProgress.duration > 0) && (
              <div style={{ position: 'absolute', top: 0, left: 0, right: 0, height: '4px', background: 'rgba(255,255,255,0.1)', zIndex: 50 }}>
                {/* Host progress (red) */}
                <div style={{ position: 'absolute', top: 0, left: 0, height: '100%', background: 'rgba(123,16,22,0.8)', width: `${(hostProgress.currentTime / hostProgress.duration) * 100}%`, transition: 'width 1s linear' }} />
                
                {/* My progress (white indicator) */}
                {!isHost && videoProgress.duration > 0 && (
                  <div style={{ position: 'absolute', top: '-2px', left: `calc(${(videoProgress.currentTime / videoProgress.duration) * 100}% - 4px)`, width: '8px', height: '8px', background: '#F2F2F0', borderRadius: '50%', boxShadow: '0 0 4px rgba(0,0,0,0.5)', zIndex: 51, transition: 'left 1s linear' }} title="Your position" />
                )}
              </div>
            )}

            {/* Status Tooltip */}
            {!isHost && hostProgress.event === 'pause' && (
              <div style={{ position: 'absolute', top: '16px', left: '50%', transform: 'translateX(-50%)', background: 'rgba(0,0,0,0.7)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', padding: '6px 12px', color: '#ECE8DD', fontSize: '12px', fontWeight: 600, zIndex: 60, backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span style={{ color: '#ff6b6b' }}>⏸️ Host Paused</span> 
                at {new Date(hostProgress.currentTime * 1000).toISOString().substr(14, 5)}
              </div>
            )}

            <PlayerShieldNotice floating message={redirectNotice} onEnableShield={toggleShield} onDismiss={dismissRedirectNotice} />

            {partyStatus !== 'waiting' ? (
              <div style={{ width: '100%', height: '100%', pointerEvents: isHost ? 'auto' : 'none' }}>
                <iframe
                  ref={playerIframeRef}
                  key={`${selectedServer}-${iframeKeySuffix}`}
                  src={selectedServer}
                  style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
                  allowFullScreen
                  allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                  {...playerIframeProps}
                  title={party.movie_title}
                />
              </div>
            ) : (
              <div style={{ width: '100%', height: '100%', background: '#050505' }} />
            )}

            {/* Wake-up Overlay: Captures the first mouse move when idle over the iframe */}
            {isIdle && (
              <div 
                style={{ position: 'absolute', inset: 0, zIndex: 40, background: 'transparent' }} 
                onMouseMove={() => {
                  setIsIdle(false);
                  if (idleTimeout.current) clearTimeout(idleTimeout.current);
                  idleTimeout.current = setTimeout(() => setIsIdle(true), 3000);
                }}
              />
            )}

            {/* Fullscreen button */}
            <button 
              onClick={toggleFullscreen}
              onMouseEnter={() => setIsIdle(false)}
              style={{ position: 'absolute', top: '20px', right: '20px', background: 'rgba(0,0,0,0.5)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '8px', padding: '10px 10px', color: '#F2F2F0', cursor: 'pointer', zIndex: 60, backdropFilter: 'blur(4px)', opacity: isIdle ? 0 : 1, transition: 'opacity 0.3s', pointerEvents: isIdle ? 'none' : 'auto', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
              title="Toggle Fullscreen"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                {isVirtualFullscreen ? (
                  <>
                    <path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/>
                  </>
                ) : (
                  <>
                    <path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/>
                  </>
                )}
              </svg>
            </button>

            {/* Countdown overlay */}
            {countdown !== null && (
              <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.75)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, backdropFilter: 'blur(4px)' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '120px', fontWeight: 900, color: '#F2F2F0', lineHeight: 1, animation: 'countPulse 1s ease-in-out', fontVariantNumeric: 'tabular-nums' }}>{countdown}</div>
                  <div style={{ fontSize: '18px', color: '#B9B9B9', marginTop: '16px', fontWeight: 600 }}>Press PLAY now! 🍿</div>
                  <style>{`@keyframes countPulse { 0% { transform: scale(1.3); opacity: 0; } 100% { transform: scale(1); opacity: 1; } }`}</style>
                </div>
              </div>
            )}

            {/* Waiting overlay (before party starts) */}
            {partyStatus === 'waiting' && (
              <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 40, backdropFilter: 'blur(2px)' }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ fontSize: '48px', marginBottom: '16px' }}>⏳</div>
                  <div style={{ fontSize: '20px', fontWeight: 700, color: '#F2F2F0', marginBottom: '8px' }}>Waiting for host to start...</div>
                  <div style={{ fontSize: '14px', color: '#7E7E7E' }}>The movie will begin with a synchronized countdown</div>
                  {isHost && (
                    <button onClick={handleStartParty} style={{ marginTop: '24px', background: '#7B1016', border: 'none', color: '#fff', padding: '14px 36px', borderRadius: '12px', fontSize: '16px', fontWeight: 700, cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 8px 24px rgba(123,16,22,0.4)' }}>
                      🎬 Start Party
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Host start button (when waiting) - compact version always visible */}
            {isHost && partyStatus === 'waiting' && (
              <div style={{ position: 'absolute', bottom: '20px', left: '50%', transform: 'translateX(-50%)', zIndex: 50 }}>
                <button onClick={handleStartParty} style={{ background: '#7B1016', border: 'none', color: '#fff', padding: '12px 28px', borderRadius: '999px', fontSize: '14px', fontWeight: 700, cursor: 'pointer', fontFamily: 'Inter, sans-serif', boxShadow: '0 8px 24px rgba(0,0,0,0.5)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🎬</span> Start Party for Everyone
                </button>
              </div>
            )}
          </div>
        </div>

        {/* ── Chat Sidebar (right) ── */}
        <div className={`wp-chat-sidebar ${isMobileChatOpen ? 'open' : ''}`} style={{ flexShrink: 0, display: 'flex', flexDirection: 'column', background: 'rgba(8,8,8,0.98)', borderLeft: '1px solid rgba(255,255,255,0.06)' }}>
          
          {/* Floating emoji reactions */}
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'hidden', zIndex: 20 }}>
            {floatingReactions.map(r => (
              <div key={r.id} style={{
                position: 'absolute', bottom: '80px', left: `${r.x}%`,
                fontSize: '32px', animation: 'floatUp 2.5s ease-out forwards',
                pointerEvents: 'none',
              }}>
                {r.emoji}
              </div>
            ))}
            <style>{`
              @keyframes floatUp {
                0% { transform: translateY(0) scale(1); opacity: 1; }
                70% { opacity: 1; }
                100% { transform: translateY(-280px) scale(1.4); opacity: 0; }
              }
            `}</style>
          </div>

          {/* Chat header */}
          <div style={{ padding: '14px 16px', borderBottom: '1px solid rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button className="wp-mobile-chat-close" onClick={() => setIsMobileChatOpen(false)} title="Close Chat">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
              <span style={{ fontSize: '13px', fontWeight: 700, color: '#F2F2F0' }}>💬 Party Chat</span>
            </div>
            <span style={{ fontSize: '11px', color: '#7E7E7E', background: 'rgba(255,255,255,0.04)', padding: '3px 10px', borderRadius: '20px' }}>{members.length} online</span>
          </div>

          {/* Messages list */}
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
            
            {/* ── System Guide ── */}
            <div style={{ background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px', padding: '16px', marginBottom: '16px' }}>
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#ff6b6b', marginBottom: '12px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <span>Welcome to the Watch Party!</span> 🍿
              </div>
              <div style={{ fontSize: '11px', color: '#7E7E7E', lineHeight: 1.6 }}>
                <div style={{ marginBottom: '8px', background: 'rgba(255,255,255,0.02)', padding: '8px', borderRadius: '6px', borderLeft: '2px solid #4ade80' }}>
                  <strong style={{ color: '#F2F2F0' }}>🎬 CineSrc &amp; VidFast - Full Auto-Sync</strong><br/>
                  Watch Parties support CineSrc and VidFast. When the Host plays, pauses, or skips, VOUXA automatically syncs everyone else&apos;s video to match!
                </div>

                <div style={{ marginTop: '12px', padding: '8px', background: 'rgba(123,16,22,0.1)', borderRadius: '6px', color: '#ff6b6b' }}>
                  <strong>Best Experience:</strong> Use the 🔲 Fullscreen button at the top right to hide the chat and immerse yourself in the movie!
                </div>
              </div>
            </div>
            {messages.map(msg => {
              if (msg.message_type === 'system') {
                return (
                  <div key={msg.id} style={{ textAlign: 'center', padding: '6px 0' }}>
                    <span style={{ fontSize: '11px', color: '#4E4E4E', background: 'rgba(255,255,255,0.03)', padding: '4px 12px', borderRadius: '20px' }}>{msg.content}</span>
                  </div>
                );
              }
              if (msg.message_type === 'reaction') {
                return (
                  <div key={msg.id} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '2px 0' }}>
                    <span style={{ fontSize: '10px', color: '#4E4E4E', fontWeight: 600 }}>{msg.display_name}</span>
                    <span style={{ fontSize: '20px' }}>{msg.content}</span>
                  </div>
                );
              }
              const isMe = msg.user_id === currentUserId;
              return (
                <div key={msg.id} style={{ display: 'flex', gap: '8px', alignItems: 'flex-start', padding: '3px 0', flexDirection: isMe ? 'row-reverse' : 'row' }}>
                  <div style={{ width: '26px', height: '26px', borderRadius: '50%', background: 'linear-gradient(135deg, #7B1016, #5D0F14)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '10px', fontWeight: 700, color: '#F2F2F0', flexShrink: 0 }}>
                    {msg.display_name?.[0]?.toUpperCase()}
                  </div>
                  <div style={{ maxWidth: '80%' }}>
                    {!isMe && <div style={{ fontSize: '10px', color: '#4E4E4E', fontWeight: 700, marginBottom: '2px' }}>{msg.display_name}</div>}
                    <div style={{ background: isMe ? 'rgba(123,16,22,0.3)' : 'rgba(255,255,255,0.05)', border: `1px solid ${isMe ? 'rgba(123,16,22,0.4)' : 'rgba(255,255,255,0.06)'}`, borderRadius: isMe ? '14px 4px 14px 14px' : '4px 14px 14px 14px', padding: '7px 12px', fontSize: '13px', color: '#ECE8DD', lineHeight: 1.4, wordBreak: 'break-word' }}>
                      {msg.content}
                    </div>
                    <div suppressHydrationWarning style={{ fontSize: '9px', color: '#4E4E4E', marginTop: '2px', textAlign: isMe ? 'right' : 'left' }}>
                      {new Date(msg.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={chatBottomRef} />
          </div>

          {/* Reaction bar */}
          <div style={{ padding: '8px 12px', borderTop: '1px solid rgba(255,255,255,0.05)', display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '6px' }}>
              {REACTION_EMOJIS.map(emoji => (
                <button key={emoji} onClick={() => handleReaction(emoji)} style={{ background: 'none', border: 'none', fontSize: '20px', cursor: 'pointer', padding: '4px 6px', borderRadius: '8px', transition: 'background 0.15s, transform 0.15s' }}
                  onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = 'rgba(255,255,255,0.08)'; (e.currentTarget as HTMLElement).style.transform = 'scale(1.3)'; }}
                  onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = 'none'; (e.currentTarget as HTMLElement).style.transform = 'scale(1)'; }}
                >{emoji}</button>
              ))}
            </div>
          </div>

          {/* Chat input */}
          <div style={{ padding: '12px', borderTop: '1px solid rgba(255,255,255,0.06)', flexShrink: 0 }}>
            <form onSubmit={handleSend} style={{ display: 'flex', gap: '8px' }}>
              <input
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                placeholder="Say something..."
                maxLength={300}
                style={{ flex: 1, background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: '#ECE8DD', padding: '10px 14px', borderRadius: '10px', fontSize: '13px', fontFamily: 'Inter, sans-serif', outline: 'none' }}
                onFocus={e => e.currentTarget.style.borderColor = 'rgba(123,16,22,0.5)'}
                onBlur={e => e.currentTarget.style.borderColor = 'rgba(255,255,255,0.1)'}
              />
              <button type="submit" disabled={!input.trim() || sending} style={{ background: '#7B1016', border: 'none', color: '#fff', width: '40px', height: '40px', borderRadius: '10px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', opacity: (!input.trim() || sending) ? 0.5 : 1, flexShrink: 0 }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z"/></svg>
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
