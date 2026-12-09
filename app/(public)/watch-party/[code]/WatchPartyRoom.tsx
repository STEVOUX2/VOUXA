'use client';

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import Link from 'next/link';
import { createClient } from '@/utils/supabase/client';
import { sendPartyMessage, syncPartyState } from '@/app/actions/user';
import {
  appendWatchPartyStartTime,
  getWatchPartyServers,
  resolveWatchPartyUrl,
  sendWatchPartySyncCommand,
} from '@/lib/utils/cinesrc';
import {
  computeLiveSyncTime,
  formatPlaybackTime,
  parseWatchPartySyncState,
  type WatchPartySyncState,
} from '@/lib/watch-party';
import { usePlayerShield } from '@/lib/hooks/usePlayerShield';
import { PlayerShieldNotice } from '@/components/ui/PlayerShieldNotice';
import { getVideoFitTransform, useFullscreenHudVisibility, type VideoFitMode } from '@/components/ui/PlayerToolbar';
import {
  ArrowLeft,
  Check,
  Clapperboard,
  Copy,
  Crown,
  Expand,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Send,
  Share2,
  ShieldAlert,
  ShieldCheck,
  SmilePlus,
  Users,
  X,
} from 'lucide-react';

const QUICK_REACTIONS = ['🔥', '❤️', '😂', '👏', '🤯', '😱'];
const VIEWER_PALETTES = ['#7B1016', '#5E0C12', '#49413E', '#685A50', '#343439'];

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
  viewer_id?: string;
  display_name: string;
  avatar_url?: string | null;
  color?: number;
  is_host?: boolean;
}

interface ChatToast {
  id: string;
  sender: string;
  content: string;
}

interface FloatingReaction {
  id: string;
  emoji: string;
  x: number;
}

interface Props {
  party: any;
  initialMessages: Message[];
  initialMembers: Member[];
  initialServers: any[];
  initialSyncState: WatchPartySyncState | null;
  isHost: boolean;
  currentAccountId: string;
  currentUserId: string;
  currentUserName: string;
  currentUserColor: number;
  currentUserAvatar: string | null;
}

export function WatchPartyRoom({
  party,
  initialMessages,
  initialMembers,
  initialServers,
  initialSyncState,
  isHost,
  currentAccountId,
  currentUserId,
  currentUserName,
  currentUserColor,
  currentUserAvatar,
}: Props) {
  const supabase = useMemo(() => createClient(), []);

  const watchPartyServers = useMemo(
    () => getWatchPartyServers(party.media_type, party.movie_id, initialServers),
    [party.media_type, party.movie_id, initialServers]
  );

  const initialBaseServer = useMemo(
    () =>
      resolveWatchPartyUrl(
        party.media_type,
        party.movie_id,
        initialServers,
        initialSyncState?.serverUrl || party.server_url
      ),
    [party.media_type, party.movie_id, initialServers, initialSyncState?.serverUrl, party.server_url]
  );

  const initialLiveOffset = useMemo(() => {
    if (!initialSyncState) {
      if (party.status === 'playing' && party.started_at) {
        return Math.max(0, Math.floor((Date.now() - new Date(party.started_at).getTime()) / 1000));
      }
      return 0;
    }
    return computeLiveSyncTime(initialSyncState);
  }, [initialSyncState, party.status, party.started_at]);

  const [messages, setMessages] = useState<Message[]>(initialMessages);
  const [members, setMembers] = useState<Member[]>(() =>
    initialMembers.map((m) => ({
      ...m,
      is_host: m.user_id === party.host_id,
    }))
  );
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);

  const [partyStatus, setPartyStatus] = useState<'waiting' | 'playing'>(
    (initialSyncState?.status || party.status) === 'playing' ? 'playing' : 'waiting'
  );
  const [baseServerUrl, setBaseServerUrl] = useState<string>(initialBaseServer);
  const [startOffsetSec, setStartOffsetSec] = useState<number>(initialLiveOffset);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [serverDropdownOpen, setServerDropdownOpen] = useState(false);
  const [serverMenuPos, setServerMenuPos] = useState<{ top: number; left: number } | null>(null);
  const serverBtnRef = useRef<HTMLButtonElement>(null);

  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showReactions, setShowReactions] = useState(false);
  const [floatingReactions, setFloatingReactions] = useState<FloatingReaction[]>([]);
  const [chatToasts, setChatToasts] = useState<ChatToast[]>([]);

  const [sidebarTab, setSidebarTab] = useState<'chat' | 'viewers'>('chat');
  const [desktopChatOpen, setDesktopChatOpen] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { hudVisible: stageHudVisible, revealHud: revealStageHud } = useFullscreenHudVisibility(isFullscreen);
  const [videoFitMode, setVideoFitMode] = useState<VideoFitMode>(() => {
    if (typeof window === 'undefined') return 'fit';
    const saved = localStorage.getItem('vouxa_player_fit_mode');
    return saved === 'fill' || saved === 'zoom' ? saved : 'fit';
  });
  const cycleVideoFit = useCallback(() => {
    setVideoFitMode((prev) => {
      const next: VideoFitMode = prev === 'fit' ? 'fill' : prev === 'fill' ? 'zoom' : 'fit';
      try { localStorage.setItem('vouxa_player_fit_mode', next); } catch {}
      return next;
    });
  }, []);

  const [syncState, setSyncState] = useState<WatchPartySyncState>(() => ({
    hostViewerId: initialSyncState?.hostViewerId || '',
    hostName: initialSyncState?.hostName || (isHost ? currentUserName : 'Host'),
    hostColor: initialSyncState?.hostColor ?? 0,
    status: (initialSyncState?.status || party.status) === 'playing' ? 'playing' : 'waiting',
    isPlaying: initialSyncState?.isPlaying ?? party.status === 'playing',
    currentTime: initialLiveOffset,
    playbackRate: initialSyncState?.playbackRate || 1,
    serverUrl: initialBaseServer,
    updatedAtMs: initialSyncState?.updatedAtMs || Date.now(),
  }));

  const [liveHostClockSec, setLiveHostClockSec] = useState<number>(initialLiveOffset);
  const [guestNotice, setGuestNotice] = useState<string | null>(null);

  const [localTime, setLocalTime] = useState(initialLiveOffset);
  const [localDuration, setLocalDuration] = useState(0);

  const stageRef = useRef<HTMLDivElement>(null);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const syncStateRef = useRef(syncState);
  syncStateRef.current = syncState;
  const baseServerRef = useRef(baseServerUrl);
  baseServerRef.current = baseServerUrl;
  const localTimeRef = useRef(localTime);
  localTimeRef.current = localTime;
  const partyStatusRef = useRef(partyStatus);
  partyStatusRef.current = partyStatus;
  const chatUiStateRef = useRef({ isFullscreen, sidebarTab, desktopChatOpen });
  chatUiStateRef.current = { isFullscreen, sidebarTab, desktopChatOpen };

  const lastHeartbeatPersistRef = useRef<number>(0);
  const lastGuestCorrectionRef = useRef<number>(0);
  const ignoreGuestSyncUntilRef = useRef<number>(0);
  const pendingLateSeekRef = useRef<{ time: number; isPlaying: boolean; playbackRate: number } | null>(
    (initialSyncState?.status || party.status) === 'playing'
      ? {
          time: initialLiveOffset,
          isPlaying: initialSyncState?.isPlaying ?? true,
          playbackRate: initialSyncState?.playbackRate || 1,
        }
      : null
  );

  const iframeSrc = useMemo(
    () => appendWatchPartyStartTime(baseServerUrl, startOffsetSec),
    [baseServerUrl, startOffsetSec]
  );

  const {
    shieldEnabled,
    toggleShield,
    iframeProps: playerIframeProps,
    iframeKeySuffix,
    capabilities: wpCapabilities,
    canRemoteControl,
    isPlaying,
    playbackRate,
    togglePlayPause,
    seekBy,
    changeSpeed,
    redirectNotice,
    dismissRedirectNotice,
  } = usePlayerShield({
    active: partyStatus !== 'waiting',
    embedUrl: iframeSrc,
    iframeRef,
    enableRemoteControl: isHost,
  });

  const activeServerName =
    watchPartyServers.find((s) => s.url === baseServerUrl)?.name || 'CineSrc';

  const showTemporaryNotice = useCallback((text: string) => {
    setGuestNotice(text);
    setTimeout(() => {
      setGuestNotice((curr) => (curr === text ? null : curr));
    }, 2800);
  }, []);

  const spawnFloatingReaction = useCallback((emoji: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    const x = 14 + Math.random() * 72;
    setFloatingReactions((prev) => [...prev, { id, emoji, x }]);
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id));
    }, 2200);
  }, []);

  const pushChatToast = useCallback((sender: string, content: string) => {
    const id = `${Date.now()}-${Math.random()}`;
    setChatToasts((prev) => [...prev.slice(-1), { id, sender, content }]);
    setTimeout(() => {
      setChatToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  const startCountdown = useCallback(() => {
    let count = 3;
    setCountdown(count);
    const timer = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        clearInterval(timer);
        setCountdown(null);
      } else {
        setCountdown(count);
      }
    }, 1000);
  }, []);

  // Broadcast current host playback snapshot to everyone in the room
  const broadcastHostSync = useCallback(
    (
      eventType: string,
      snapshot: {
        currentTime: number;
        isPlaying: boolean;
        playbackRate: number;
        serverUrl: string;
      }
    ) => {
      const ch = channelRef.current;
      if (!ch) return;
      ch.send({
        type: 'broadcast',
        event: 'player_sync',
        payload: {
          event: eventType,
          currentTime: snapshot.currentTime,
          isPlaying: snapshot.isPlaying,
          playbackRate: snapshot.playbackRate,
          serverUrl: snapshot.serverUrl,
          updatedAtMs: Date.now(),
        },
      });
    },
    []
  );

  // Apply authoritative host state onto guest player
  const applyHostStateToGuest = useCallback(
    (incoming: Partial<WatchPartySyncState> & { event?: string }, forceSeek: boolean = false) => {
      if (isHost) return;

      const merged: WatchPartySyncState = {
        ...syncStateRef.current,
        ...incoming,
        status: incoming.status || partyStatusRef.current,
        updatedAtMs: incoming.updatedAtMs || Date.now(),
      };
      setSyncState(merged);
      syncStateRef.current = merged;

      const targetSec = computeLiveSyncTime(merged);
      setLiveHostClockSec(targetSec);

      // Server switch by host -> reload guest iframe onto matching server at live timestamp
      if (merged.serverUrl && merged.serverUrl !== baseServerRef.current) {
        setStartOffsetSec(Math.floor(targetSec));
        setBaseServerUrl(merged.serverUrl);
        pendingLateSeekRef.current = {
          time: targetSec,
          isPlaying: merged.isPlaying,
          playbackRate: merged.playbackRate || 1,
        };
        showTemporaryNotice('Host switched server');
        return;
      }

      const win = iframeRef.current?.contentWindow;
      if (!win) {
        pendingLateSeekRef.current = {
          time: targetSec,
          isPlaying: merged.isPlaying,
          playbackRate: merged.playbackRate || 1,
        };
        return;
      }

      ignoreGuestSyncUntilRef.current = Date.now() + 2600;
      const ev = incoming.event || (merged.isPlaying ? 'play' : 'pause');

      if (ev === 'play' || ev === 'pause') {
        sendWatchPartySyncCommand(win, baseServerRef.current, ev, targetSec);
      }

      const drift = Math.abs(localTimeRef.current - targetSec);
      if (forceSeek || ev === 'seeked' || ev === 'seek' || drift > 2.5) {
        sendWatchPartySyncCommand(win, baseServerRef.current, 'seeked', targetSec);
        if (merged.isPlaying) {
          setTimeout(() => {
            if (iframeRef.current?.contentWindow) {
              sendWatchPartySyncCommand(
                iframeRef.current.contentWindow,
                baseServerRef.current,
                'play',
                targetSec
              );
            }
          }, 180);
        }
      }

      if (merged.playbackRate && merged.playbackRate !== 1) {
        sendWatchPartySyncCommand(
          win,
          baseServerRef.current,
          'ratechange',
          targetSec,
          merged.playbackRate
        );
      }
    },
    [isHost, showTemporaryNotice]
  );

  // Fullscreen listener (supports mobile rotation lock cleanly)
  useEffect(() => {
    const onFsChange = () => {
      const fs = !!document.fullscreenElement;
      setIsFullscreen(fs);
      const orientation: any = screen.orientation;
      if (fs) {
        orientation?.lock?.('landscape')?.catch?.(() => {});
      } else {
        orientation?.unlock?.();
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  // Keep visible host clock ticking every second while playing
  useEffect(() => {
    if (partyStatus !== 'playing') return;
    const id = setInterval(() => {
      const next = computeLiveSyncTime(syncStateRef.current);
      setLiveHostClockSec(next);
    }, 1000);
    return () => clearInterval(id);
  }, [partyStatus]);

  // Host periodic state persistence (so late joiners always land near exact host timestamp)
  useEffect(() => {
    if (!isHost || partyStatus !== 'playing') return;
    const id = setInterval(() => {
      const liveTime = Math.max(localTimeRef.current, computeLiveSyncTime(syncStateRef.current));
      const payload = {
        status: 'playing' as const,
        isPlaying: syncStateRef.current.isPlaying,
        currentTime: liveTime,
        playbackRate: syncStateRef.current.playbackRate || 1,
        serverUrl: baseServerRef.current,
      };
      broadcastHostSync('heartbeat', payload);
      void syncPartyState(party.id, payload);
    }, 6000);
    return () => clearInterval(id);
  }, [isHost, partyStatus, party.id, broadcastHostSync]);

  // Flush pending late-join seek shortly after iframe mounts
  const flushPendingGuestSeek = useCallback(() => {
    if (isHost || !pendingLateSeekRef.current || partyStatusRef.current !== 'playing') return;
    const pending = pendingLateSeekRef.current;
    const win = iframeRef.current?.contentWindow;
    if (!win) return;

    const liveTarget = computeLiveSyncTime(syncStateRef.current) || pending.time;
    ignoreGuestSyncUntilRef.current = Date.now() + 3000;
    sendWatchPartySyncCommand(win, baseServerRef.current, 'seeked', liveTarget);
    sendWatchPartySyncCommand(
      win,
      baseServerRef.current,
      pending.isPlaying ? 'play' : 'pause',
      liveTarget
    );
    if (pending.playbackRate !== 1) {
      sendWatchPartySyncCommand(
        win,
        baseServerRef.current,
        'ratechange',
        liveTarget,
        pending.playbackRate
      );
    }
  }, [isHost]);

  // Supabase Realtime channel: chat, sync_state updates, presence, and fast broadcast sync
  useEffect(() => {
    const channel = supabase
      .channel(`party-${party.id}`, {
        config: { presence: { key: currentUserId } },
      })
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'party_messages',
          filter: `party_id=eq.${party.id}`,
        },
        (payload) => {
          const msg = payload.new as Message;
          if (!msg || msg.message_type === 'sync_state') return;

          setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));

          if (msg.message_type === 'reaction') {
            spawnFloatingReaction(msg.content);
            return;
          }

          const isOwnMsg =
            msg.user_id === currentAccountId && msg.display_name === currentUserName;

          if (msg.message_type === 'text' && !isOwnMsg) {
            const ui = chatUiStateRef.current;
            const chatVisible =
              !ui.isFullscreen &&
              ui.sidebarTab === 'chat' &&
              (typeof window === 'undefined' || window.innerWidth <= 900 || ui.desktopChatOpen);

            if (!chatVisible) {
              setUnreadCount((c) => c + 1);
              pushChatToast(msg.display_name, msg.content);
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'party_messages',
          filter: `party_id=eq.${party.id}`,
        },
        (payload) => {
          const row = payload.new as Message;
          if (row?.message_type !== 'sync_state') return;
          const parsed = parseWatchPartySyncState(row.content);
          if (!parsed) return;
          if (!isHost) {
            applyHostStateToGuest(parsed);
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'watch_parties',
          filter: `id=eq.${party.id}`,
        },
        (payload) => {
          const updated = payload.new as any;
          if (updated.status === 'playing' && partyStatusRef.current !== 'playing') {
            setPartyStatus('playing');
            if (!isHost) {
              startCountdown();
            }
          } else if (updated.status === 'waiting') {
            setPartyStatus('waiting');
          }
          if (!isHost && updated.server_url && updated.server_url !== baseServerRef.current) {
            applyHostStateToGuest({ serverUrl: updated.server_url }, true);
          }
        }
      )
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const active = Object.values(state).flat() as any[];
        const uniqueMap = new Map<string, Member>();
        for (const item of active) {
          const key = item.viewer_id || item.user_id;
          if (!key) continue;
          uniqueMap.set(key, {
            user_id: item.user_id,
            viewer_id: item.viewer_id,
            display_name: item.display_name || 'Viewer',
            avatar_url: item.avatar_url || null,
            color: Number.isInteger(item.color) ? item.color : 0,
            is_host: Boolean(item.is_host),
          });
        }
        setMembers(Array.from(uniqueMap.values()));
      })
      .on('presence', { event: 'join' }, () => {
        if (isHost && partyStatusRef.current === 'playing') {
          const cur = syncStateRef.current;
          const liveTime = Math.max(localTimeRef.current, computeLiveSyncTime(cur));
          broadcastHostSync('seeked', {
            currentTime: liveTime,
            isPlaying: cur.isPlaying,
            playbackRate: cur.playbackRate,
            serverUrl: baseServerRef.current,
          });
        }
      })
      .on('broadcast', { event: 'sync_request' }, () => {
        if (isHost && partyStatusRef.current === 'playing') {
          const cur = syncStateRef.current;
          const liveTime = Math.max(localTimeRef.current, computeLiveSyncTime(cur));
          broadcastHostSync('seeked', {
            currentTime: liveTime,
            isPlaying: cur.isPlaying,
            playbackRate: cur.playbackRate,
            serverUrl: baseServerRef.current,
          });
        }
      })
      .on('broadcast', { event: 'player_sync' }, ({ payload }) => {
        if (isHost || !payload) return;
        applyHostStateToGuest(payload);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            viewer_id: currentUserId,
            user_id: currentAccountId,
            display_name: currentUserName,
            color: currentUserColor,
            avatar_url: currentUserAvatar,
            is_host: isHost,
          });
          if (!isHost) {
            channel.send({
              type: 'broadcast',
              event: 'sync_request',
              payload: { requesterId: currentUserId },
            });
          }
        }
      });

    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      supabase.removeChannel(channel);
    };
  }, [
    supabase,
    party.id,
    isHost,
    currentUserId,
    currentAccountId,
    currentUserName,
    currentUserColor,
    currentUserAvatar,
    spawnFloatingReaction,
    pushChatToast,
    startCountdown,
    broadcastHostSync,
    applyHostStateToGuest,
  ]);

  // Listen for iframe playback messages from Host OR drift-guard Guest
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      let evtName = '';
      let currentTime = 0;
      let duration = 0;

      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (!data || typeof data !== 'object') return;

        if (typeof data.type === 'string' && data.type.startsWith('cinesrc:')) {
          const raw = data.type.split(':')[1];
          if (['play', 'pause', 'timeupdate', 'seeked', 'ready'].includes(raw)) {
            evtName = raw;
            currentTime = Number(data.currentTime || 0);
            duration = Number(data.duration || 0);
          }
        } else if (data.type === 'PLAYER_EVENT' && data.data) {
          const raw = data.data.event;
          if (['play', 'pause', 'timeupdate', 'seeked', 'ready'].includes(raw)) {
            evtName = raw;
            currentTime = Number(data.data.currentTime || 0);
            duration = Number(data.data.duration || 0);
          }
        } else if (data.source === 'vidnext-player' || data.source === 'vidprime-player') {
          const raw = data.event;
          if (['play', 'pause', 'timeupdate', 'seeked', 'ready'].includes(raw)) {
            evtName = raw;
            currentTime = Number(data.currentTime || 0);
            duration = Number(data.duration || 0);
          }
        }
      } catch {
        return;
      }

      if (!evtName) return;

      if (duration > 0) setLocalDuration(duration);
      if (Number.isFinite(currentTime) && currentTime >= 0) {
        setLocalTime(currentTime);
        localTimeRef.current = currentTime;
      }

      if (isHost) {
        if (evtName === 'ready') return;
        const nextPlaying =
          evtName === 'play'
            ? true
            : evtName === 'pause'
              ? false
              : syncStateRef.current.isPlaying;

        const nextState: WatchPartySyncState = {
          ...syncStateRef.current,
          status: 'playing',
          isPlaying: nextPlaying,
          currentTime,
          updatedAtMs: Date.now(),
        };
        setSyncState(nextState);
        syncStateRef.current = nextState;
        setLiveHostClockSec(currentTime);

        if (['play', 'pause', 'seeked'].includes(evtName)) {
          broadcastHostSync(evtName, {
            currentTime,
            isPlaying: nextPlaying,
            playbackRate: nextState.playbackRate,
            serverUrl: baseServerRef.current,
          });
          const now = Date.now();
          if (now - lastHeartbeatPersistRef.current > 1200) {
            lastHeartbeatPersistRef.current = now;
            void syncPartyState(party.id, {
              status: 'playing',
              isPlaying: nextPlaying,
              currentTime,
              playbackRate: nextState.playbackRate,
              serverUrl: baseServerRef.current,
            });
          }
        }
      } else {
        // Guest joined late & player just booted -> perform delayed exact seek without clearing prematurely on 'ready'
        if (pendingLateSeekRef.current) {
          const liveExpected = computeLiveSyncTime(syncStateRef.current);
          if (evtName === 'seeked' || (currentTime > 0 && Math.abs(currentTime - liveExpected) < 5)) {
            pendingLateSeekRef.current = null;
          } else {
            flushPendingGuestSeek();
          }
          return;
        }

        // Strict guest sync guard: allow quality/settings inside iframe, block manual skip/pause
        if (Date.now() < ignoreGuestSyncUntilRef.current) return;
        const expectedTime = computeLiveSyncTime(syncStateRef.current);
        const drift = Math.abs(currentTime - expectedTime);
        const now = Date.now();
        if (now - lastGuestCorrectionRef.current < 2400) return;

        const win = iframeRef.current?.contentWindow;
        if (!win) return;

        if (evtName === 'pause' && syncStateRef.current.isPlaying) {
          lastGuestCorrectionRef.current = now;
          ignoreGuestSyncUntilRef.current = now + 2600;
          sendWatchPartySyncCommand(win, baseServerRef.current, 'seeked', expectedTime);
          sendWatchPartySyncCommand(win, baseServerRef.current, 'play', expectedTime);
          showTemporaryNotice(`Synced back to ${syncStateRef.current.hostName}`);
        } else if (
          (evtName === 'seeked' || (evtName === 'timeupdate' && drift > 4.5)) &&
          drift > 3.5
        ) {
          lastGuestCorrectionRef.current = now;
          ignoreGuestSyncUntilRef.current = now + 2600;
          sendWatchPartySyncCommand(win, baseServerRef.current, 'seeked', expectedTime);
          if (syncStateRef.current.isPlaying) {
            sendWatchPartySyncCommand(win, baseServerRef.current, 'play', expectedTime);
          }
          showTemporaryNotice(`Locked to host at ${formatPlaybackTime(expectedTime)}`);
        }
      }
    };

    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [isHost, party.id, broadcastHostSync, flushPendingGuestSeek, showTemporaryNotice]);

  // Auto-scroll chat to bottom
  useEffect(() => {
    if (sidebarTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages, sidebarTab]);

  // Clear unread when viewing chat
  useEffect(() => {
    if (
      !isFullscreen &&
      sidebarTab === 'chat' &&
      (typeof window === 'undefined' || window.innerWidth <= 900 || desktopChatOpen)
    ) {
      setUnreadCount(0);
    }
  }, [isFullscreen, sidebarTab, desktopChatOpen]);

  // Host actions
  const handleStartScreening = async () => {
    if (!isHost) return;
    setPartyStatus('playing');
    setStartOffsetSec(0);
    const snapshot = {
      status: 'playing' as const,
      isPlaying: true,
      currentTime: 0,
      playbackRate: 1,
      serverUrl: baseServerRef.current,
    };
    const nextState: WatchPartySyncState = {
      ...syncStateRef.current,
      ...snapshot,
      updatedAtMs: Date.now(),
    };
    setSyncState(nextState);
    syncStateRef.current = nextState;

    startCountdown();
    broadcastHostSync('play', snapshot);
    await syncPartyState(party.id, snapshot);
    await sendPartyMessage(party.id, 'Screening started', 'system');
  };

  const handleHostServerChange = async (newUrl: string) => {
    if (!isHost) return;
    setServerDropdownOpen(false);
    if (newUrl === baseServerUrl) return;

    const currentHostSec = computeLiveSyncTime(syncStateRef.current);
    setStartOffsetSec(Math.floor(currentHostSec));
    setBaseServerUrl(newUrl);

    const snapshot = {
      status: partyStatusRef.current,
      isPlaying: syncStateRef.current.isPlaying,
      currentTime: currentHostSec,
      playbackRate: syncStateRef.current.playbackRate,
      serverUrl: newUrl,
    };
    setSyncState((prev) => ({ ...prev, ...snapshot, updatedAtMs: Date.now() }));
    broadcastHostSync('seeked', snapshot);
    await syncPartyState(party.id, snapshot);
  };

  const handleHostTogglePlayPause = () => {
    if (!isHost) return;
    togglePlayPause();
    const nextPlay = !isPlaying;
    const t = Math.max(localTimeRef.current, computeLiveSyncTime(syncStateRef.current));
    const snapshot = {
      status: 'playing' as const,
      isPlaying: nextPlay,
      currentTime: t,
      playbackRate,
      serverUrl: baseServerRef.current,
    };
    setSyncState((prev) => ({ ...prev, ...snapshot, updatedAtMs: Date.now() }));
    broadcastHostSync(nextPlay ? 'play' : 'pause', snapshot);
    void syncPartyState(party.id, snapshot);
  };

  const handleHostSeek = (delta: number) => {
    if (!isHost) return;
    seekBy(delta);
    const cur = Math.max(0, computeLiveSyncTime(syncStateRef.current) + delta);
    setLiveHostClockSec(cur);
    const snapshot = {
      status: 'playing' as const,
      isPlaying: syncStateRef.current.isPlaying,
      currentTime: cur,
      playbackRate,
      serverUrl: baseServerRef.current,
    };
    setSyncState((prev) => ({ ...prev, ...snapshot, updatedAtMs: Date.now() }));
    broadcastHostSync('seeked', snapshot);
    void syncPartyState(party.id, snapshot);
  };

  const handleHostSpeed = () => {
    if (!isHost) return;
    const speeds = [0.75, 1, 1.25, 1.5, 2];
    const nextRate = speeds[(speeds.indexOf(playbackRate) + 1) % speeds.length];
    changeSpeed(nextRate);
    const cur = computeLiveSyncTime(syncStateRef.current);
    const snapshot = {
      status: 'playing' as const,
      isPlaying: syncStateRef.current.isPlaying,
      currentTime: cur,
      playbackRate: nextRate,
      serverUrl: baseServerRef.current,
    };
    setSyncState((prev) => ({ ...prev, ...snapshot, updatedAtMs: Date.now() }));
    broadcastHostSync('ratechange', snapshot);
    void syncPartyState(party.id, snapshot);
  };

  const handleGuestManualSync = () => {
    if (isHost) return;
    channelRef.current?.send({
      type: 'broadcast',
      event: 'sync_request',
      payload: { requesterId: currentUserId },
    });
    applyHostStateToGuest(syncStateRef.current, true);
    showTemporaryNotice(`Synced to ${formatPlaybackTime(computeLiveSyncTime(syncStateRef.current))}`);
  };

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

  const handleReaction = async (emoji: string) => {
    spawnFloatingReaction(emoji);
    setShowReactions(false);
    await sendPartyMessage(party.id, emoji, 'reaction');
  };

  const copyCode = () => {
    navigator.clipboard.writeText(party.room_code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const copyInviteLink = () => {
    navigator.clipboard.writeText(`${window.location.origin}/watch-party/${party.room_code}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 1800);
  };

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      stageRef.current?.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  };

  const progressPct =
    localDuration > 0 ? Math.min(100, (liveHostClockSec / localDuration) * 100) : 0;

  return (
    <div className="wp-room-root">
      <style>{`
        .wp-room-root {
          background: #070709;
          color: #F2F2F0;
          height: 100dvh;
          display: flex;
          flex-direction: column;
          overflow: hidden;
          font-family: Inter, system-ui, sans-serif;
        }
        .wp-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 10px 18px;
          background: #0D0D10;
          border-bottom: 1px solid rgba(255, 255, 255, 0.07);
          flex-shrink: 0;
          z-index: 30;
        }
        .wp-header-left {
          display: flex;
          align-items: center;
          gap: 10px;
          min-width: 0;
        }
        .wp-header-actions {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
          justify-content: flex-end;
        }
        .wp-pill-btn {
          height: 34px;
          padding: 0 11px;
          border-radius: 9px;
          background: rgba(255, 255, 255, 0.045);
          border: 1px solid rgba(255, 255, 255, 0.09);
          color: #ECE8DD;
          font-size: 12px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          gap: 6px;
          cursor: pointer;
          white-space: nowrap;
          transition: background 0.15s, border-color 0.15s;
        }
        .wp-pill-btn:hover {
          background: rgba(255, 255, 255, 0.09);
          border-color: rgba(255, 255, 255, 0.18);
        }
        .wp-main {
          flex: 1;
          min-height: 0;
          display: flex;
          overflow: hidden;
        }
        .wp-stage {
          flex: 1;
          min-width: 0;
          min-height: 0;
          position: relative;
          overflow: hidden;
          background: #000;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .wp-panel {
          width: 340px;
          flex-shrink: 0;
          min-height: 0;
          display: flex;
          flex-direction: column;
          background: #0B0B0E;
          border-left: 1px solid rgba(255, 255, 255, 0.07);
          position: relative;
        }
        .wp-panel.collapsed {
          display: none;
        }
        .wp-tab-bar {
          display: grid;
          grid-template-columns: 1fr 1fr;
          padding: 8px;
          gap: 6px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
          flex-shrink: 0;
        }
        .wp-tab-btn {
          height: 34px;
          border-radius: 9px;
          border: none;
          background: transparent;
          color: #8E8E93;
          font-size: 12.5px;
          font-weight: 600;
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          cursor: pointer;
          transition: background 0.15s, color 0.15s;
        }
        .wp-tab-btn.active {
          background: rgba(255, 255, 255, 0.08);
          color: #F2F2F0;
        }
        .wp-messages {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          -webkit-overflow-scrolling: touch;
          padding: 12px 14px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .wp-composer {
          padding: 10px 12px max(10px, env(safe-area-inset-bottom));
          border-top: 1px solid rgba(255, 255, 255, 0.07);
          background: #0D0D10;
          flex-shrink: 0;
          position: relative;
        }
        .wp-desktop-chat-btn {
          display: inline-flex;
        }
        @keyframes wpFloatUp {
          0% { transform: translateY(0) scale(0.95); opacity: 1; }
          100% { transform: translateY(-220px) scale(1.28); opacity: 0; }
        }
        @media (max-width: 900px) {
          .wp-header {
            padding: max(8px, env(safe-area-inset-top)) 12px 8px;
            flex-wrap: wrap;
            gap: 8px;
          }
          .wp-header-left {
            width: 100%;
            justify-content: space-between;
          }
          .wp-header-actions {
            width: 100%;
            justify-content: flex-start;
            overflow-x: auto;
            flex-wrap: nowrap;
            scrollbar-width: none;
            padding-bottom: 2px;
          }
          .wp-header-actions::-webkit-scrollbar {
            display: none;
          }
          .wp-desktop-chat-btn {
            display: none !important;
          }
          .wp-main {
            flex-direction: column;
          }
          .wp-stage {
            flex: 0 0 auto;
            width: 100%;
            aspect-ratio: 16 / 9;
            max-height: 40dvh;
          }
          .wp-panel {
            width: 100%;
            flex: 1;
            border-left: none;
            border-top: 1px solid rgba(255, 255, 255, 0.08);
          }
          .wp-panel.collapsed {
            display: flex;
          }
        }
      `}</style>

      {/* Top Screening Chrome */}
      <header className="wp-header">
        <div className="wp-header-left">
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
            <Link
              href="/watch-party"
              title="Leave room"
              aria-label="Back to Watch Party lobby"
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '9px',
                background: 'rgba(255,255,255,0.05)',
                border: '1px solid rgba(255,255,255,0.09)',
                color: '#ECE8DD',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ArrowLeft size={15} />
            </Link>
            {party.movie_poster && (
              <img
                src={`https://image.tmdb.org/t/p/w92${party.movie_poster}`}
                alt={party.movie_title || 'Poster'}
                style={{
                  width: '26px',
                  height: '38px',
                  objectFit: 'cover',
                  borderRadius: '5px',
                  flexShrink: 0,
                }}
              />
            )}
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '7px',
                  fontSize: '13.5px',
                  fontWeight: 700,
                  color: '#F2F2F0',
                }}
              >
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {party.movie_title || 'Screening Room'}
                </span>
                <span
                  style={{
                    fontSize: '10px',
                    fontWeight: 700,
                    letterSpacing: '0.07em',
                    textTransform: 'uppercase',
                    padding: '2px 7px',
                    borderRadius: '999px',
                    background:
                      partyStatus === 'playing'
                        ? 'rgba(177, 34, 46, 0.22)'
                        : 'rgba(255, 255, 255, 0.08)',
                    border:
                      partyStatus === 'playing'
                        ? '1px solid rgba(255, 107, 107, 0.35)'
                        : '1px solid rgba(255, 255, 255, 0.12)',
                    color: partyStatus === 'playing' ? '#ff8b8b' : '#A1A1A6',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    flexShrink: 0,
                  }}
                >
                  <Radio size={10} />
                  {partyStatus === 'playing' ? 'Live' : 'Standby'}
                </span>
              </div>
              <div
                style={{
                  fontSize: '11.5px',
                  color: '#8E8E93',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginTop: '1px',
                }}
              >
                <span>{members.length} watching</span>
                <span>·</span>
                {isHost ? (
                  <span style={{ color: '#e5b869', display: 'inline-flex', alignItems: 'center', gap: '3px', fontWeight: 600 }}>
                    <Crown size={11} /> Host ({currentUserName})
                  </span>
                ) : (
                  <span>
                    Following <strong style={{ color: '#ECE8DD', fontWeight: 600 }}>{syncState.hostName}</strong>
                    {partyStatus === 'playing' ? ` · ${formatPlaybackTime(liveHostClockSec)}` : ''}
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Actions Strip */}
        <div className="wp-header-actions">
          {/* Server Switcher (Host interactive, Guest read-only badge) */}
          {isHost ? (
            <div style={{ position: 'relative' }}>
              <button
                ref={serverBtnRef}
                type="button"
                className="wp-pill-btn"
                onClick={() => {
                  if (!serverDropdownOpen && serverBtnRef.current) {
                    const rect = serverBtnRef.current.getBoundingClientRect();
                    setServerMenuPos({
                      top: Math.round(rect.bottom + 6),
                      left: Math.max(12, Math.min(Math.round(rect.right - 156), window.innerWidth - 168)),
                    });
                  }
                  setServerDropdownOpen((v) => !v);
                }}
              >
                <span>{activeServerName}</span>
                <svg
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  style={{
                    transform: serverDropdownOpen ? 'rotate(180deg)' : 'none',
                    transition: 'transform 0.2s',
                  }}
                >
                  <polyline points="6 9 12 15 18 9" />
                </svg>
              </button>
              {serverDropdownOpen && (
                <div
                  style={{
                    position: serverMenuPos ? 'fixed' : 'absolute',
                    top: serverMenuPos ? serverMenuPos.top : 'calc(100% + 6px)',
                    left: serverMenuPos ? serverMenuPos.left : 'auto',
                    right: serverMenuPos ? 'auto' : 0,
                    background: '#111114',
                    border: '1px solid rgba(255,255,255,0.14)',
                    borderRadius: '11px',
                    padding: '4px',
                    minWidth: '152px',
                    zIndex: 9999,
                    boxShadow: '0 14px 36px rgba(0,0,0,0.75)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                  }}
                >
                  {watchPartyServers.map((s) => (
                    <button
                      key={s.name}
                      type="button"
                      onClick={() => handleHostServerChange(s.url)}
                      style={{
                        background:
                          baseServerUrl === s.url ? 'rgba(123,16,22,0.34)' : 'transparent',
                        border: 'none',
                        color: '#F2F2F0',
                        fontSize: '12.5px',
                        fontWeight: baseServerUrl === s.url ? 700 : 500,
                        padding: '8px 10px',
                        borderRadius: '7px',
                        textAlign: 'left',
                        cursor: 'pointer',
                      }}
                    >
                      {s.name}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <span
              className="wp-pill-btn"
              style={{ cursor: 'default', opacity: 0.78 }}
              title="Only the host can switch playback servers"
            >
              {activeServerName}
            </span>
          )}

          {/* Host Transport Controls OR Guest Resync */}
          {isHost && partyStatus === 'playing' && canRemoteControl && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
              <button
                type="button"
                className="wp-pill-btn"
                onClick={() => handleHostSeek(-10)}
                title="Rewind 10s for room"
                aria-label="Rewind 10 seconds"
              >
                <RotateCcw size={13} />
              </button>
              <button
                type="button"
                className="wp-pill-btn"
                onClick={handleHostTogglePlayPause}
                title={isPlaying ? 'Pause for room' : 'Play for room'}
              >
                {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                <span>{isPlaying ? 'Pause' : 'Play'}</span>
              </button>
              <button
                type="button"
                className="wp-pill-btn"
                onClick={() => handleHostSeek(10)}
                title="Forward 10s for room"
                aria-label="Forward 10 seconds"
              >
                <RotateCw size={13} />
              </button>
              {wpCapabilities.canSpeed && (
                <button
                  type="button"
                  className="wp-pill-btn"
                  onClick={handleHostSpeed}
                  title="Playback speed"
                >
                  {playbackRate}×
                </button>
              )}
            </div>
          )}

          {!isHost && partyStatus === 'playing' && (
            <button
              type="button"
              className="wp-pill-btn"
              onClick={handleGuestManualSync}
              title="Jump directly to host timestamp"
              style={{
                background: 'rgba(123, 16, 22, 0.2)',
                borderColor: 'rgba(177, 34, 46, 0.4)',
                color: '#ffb0b0',
              }}
            >
              <RefreshCw size={13} />
              <span>Sync to Host</span>
            </button>
          )}

          {/* Shield Toggle */}
          <button
            type="button"
            className="wp-pill-btn"
            onClick={toggleShield}
            aria-pressed={shieldEnabled}
            style={{
              background: shieldEnabled ? 'rgba(34,197,94,0.12)' : 'rgba(245,158,11,0.12)',
              borderColor: shieldEnabled ? 'rgba(34,197,94,0.32)' : 'rgba(245,158,11,0.32)',
              color: shieldEnabled ? '#86efac' : '#fcd34d',
            }}
          >
            {shieldEnabled ? <ShieldCheck size={13} /> : <ShieldAlert size={13} />}
            <span>{shieldEnabled ? 'Shield' : 'Compat'}</span>
          </button>

          {/* Room Code Copy */}
          <button type="button" className="wp-pill-btn" onClick={copyCode} title="Copy room code">
            <span style={{ color: '#8E8E93', fontSize: '10.5px', textTransform: 'uppercase' }}>
              Code
            </span>
            <span
              style={{
                fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                fontWeight: 800,
                letterSpacing: '0.1em',
              }}
            >
              {party.room_code}
            </span>
            {copiedCode ? <Check size={13} color="#4ade80" /> : <Copy size={12} color="#8E8E93" />}
          </button>

          {/* Invite Link */}
          <button type="button" className="wp-pill-btn" onClick={copyInviteLink}>
            {copiedLink ? <Check size={13} color="#4ade80" /> : <Share2 size={13} />}
            <span>{copiedLink ? 'Copied' : 'Invite'}</span>
          </button>

          {/* Desktop Chat Collapse Toggle */}
          <button
            type="button"
            className="wp-pill-btn wp-desktop-chat-btn"
            onClick={() => {
              setDesktopChatOpen((v) => !v);
              setUnreadCount(0);
            }}
          >
            <MessageSquare size={13} />
            <span>{desktopChatOpen ? 'Hide Chat' : `Chat${unreadCount > 0 ? ` (${unreadCount})` : ''}`}</span>
          </button>
        </div>
      </header>

      {/* Main Theater + Panel */}
      <div className="wp-main">
        {/* Video Theater Stage */}
        <div
          ref={stageRef}
          className="wp-stage"
          onPointerDownCapture={isFullscreen ? revealStageHud : undefined}
        >
          {/* Live Progress Line */}
          {partyStatus === 'playing' && localDuration > 0 && (
            <div
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '3px',
                background: 'rgba(255,255,255,0.08)',
                zIndex: 40,
                pointerEvents: 'none',
              }}
            >
              <div
                style={{
                  height: '100%',
                  width: `${progressPct}%`,
                  background: '#B1222E',
                  transition: 'width 0.8s linear',
                }}
              />
            </div>
          )}

          {/* Sync Status Pill */}
          {guestNotice && (
            <div
              style={{
                position: 'absolute',
                top: '14px',
                left: '50%',
                transform: 'translateX(-50%)',
                zIndex: 45,
                padding: '6px 12px',
                borderRadius: '999px',
                background: 'rgba(13, 13, 16, 0.86)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                backdropFilter: 'blur(10px)',
                WebkitBackdropFilter: 'blur(10px)',
                fontSize: '12px',
                fontWeight: 600,
                color: '#F2F2F0',
                pointerEvents: 'none',
              }}
            >
              {guestNotice}
            </div>
          )}

          {/* Guest Host-Paused Banner */}
          {!isHost && partyStatus === 'playing' && !syncState.isPlaying && (
            <div
              style={{
                position: 'absolute',
                top: '14px',
                left: '14px',
                zIndex: 44,
                padding: '6px 12px',
                borderRadius: '999px',
                background: 'rgba(13, 13, 16, 0.88)',
                border: '1px solid rgba(255, 107, 107, 0.28)',
                color: '#ffb4b4',
                fontSize: '11.5px',
                fontWeight: 600,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                pointerEvents: 'none',
              }}
            >
              <Pause size={12} />
              <span>Paused by {syncState.hostName} at {formatPlaybackTime(liveHostClockSec)}</span>
            </div>
          )}

          {/* Floating Incoming Chat Toasts (useful in fullscreen or collapsed panel) */}
          {chatToasts.length > 0 && (
            <div
              style={{
                position: 'absolute',
                bottom: '18px',
                left: '16px',
                zIndex: 48,
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
                maxWidth: 'min(320px, 78vw)',
                pointerEvents: 'none',
              }}
            >
              {chatToasts.map((toast) => (
                <button
                  key={toast.id}
                  type="button"
                  onClick={() => {
                    if (document.fullscreenElement) {
                      document.exitFullscreen().catch(() => {});
                    }
                    setDesktopChatOpen(true);
                    setSidebarTab('chat');
                    setUnreadCount(0);
                    setChatToasts((prev) => prev.filter((t) => t.id !== toast.id));
                  }}
                  style={{
                    pointerEvents: 'auto',
                    textAlign: 'left',
                    padding: '8px 12px',
                    borderRadius: '11px',
                    background: 'rgba(14, 14, 18, 0.88)',
                    border: '1px solid rgba(255,255,255,0.14)',
                    backdropFilter: 'blur(10px)',
                    WebkitBackdropFilter: 'blur(10px)',
                    color: '#F2F2F0',
                    fontSize: '12px',
                    cursor: 'pointer',
                    boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
                  }}
                >
                  <strong style={{ color: '#ff8b8b', marginRight: '6px' }}>{toast.sender}:</strong>
                  <span>{toast.content}</span>
                </button>
              ))}
            </div>
          )}

          <PlayerShieldNotice
            floating
            message={redirectNotice}
            onEnableShield={toggleShield}
            onDismiss={dismissRedirectNotice}
          />

          {/* Player Iframe */}
          {partyStatus === 'playing' ? (
            <iframe
              ref={iframeRef}
              key={`${baseServerUrl}-${iframeKeySuffix}`}
              src={iframeSrc}
              onLoad={() => {
                if (!isHost && pendingLateSeekRef.current) {
                  setTimeout(flushPendingGuestSeek, 750);
                  setTimeout(flushPendingGuestSeek, 1800);
                }
              }}
              style={{
                position: 'absolute',
                inset: 0,
                width: '100%',
                height: '100%',
                border: 'none',
                display: 'block',
                transform: getVideoFitTransform(videoFitMode),
                transformOrigin: 'center center',
                transition: 'transform 0.25s cubic-bezier(0.22, 1, 0.36, 1)',
              }}
              allowFullScreen
              allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
              {...playerIframeProps}
              title={party.movie_title || 'Watch Party Player'}
            />
          ) : (
            /* Clean Cinema Standby Screen */
            <div
              style={{
                width: '100%',
                height: '100%',
                position: 'relative',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '24px',
                background: '#08080A',
                overflow: 'hidden',
              }}
            >
              {party.movie_poster && (
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    backgroundImage: `url(https://image.tmdb.org/t/p/w780${party.movie_poster})`,
                    backgroundSize: 'cover',
                    backgroundPosition: 'center',
                    filter: 'blur(42px) brightness(0.24)',
                    transform: 'scale(1.1)',
                    pointerEvents: 'none',
                  }}
                />
              )}
              <div
                style={{
                  position: 'relative',
                  zIndex: 2,
                  maxWidth: '420px',
                  width: '100%',
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: '12px',
                }}
              >
                <div
                  style={{
                    width: '48px',
                    height: '48px',
                    borderRadius: '14px',
                    background: 'rgba(123, 16, 22, 0.22)',
                    border: '1px solid rgba(177, 34, 46, 0.4)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ff9090',
                  }}
                >
                  <Clapperboard size={22} />
                </div>
                <div>
                  <h2
                    style={{
                      margin: '0 0 6px',
                      fontSize: 'clamp(1.15rem, 2.5vw, 1.5rem)',
                      fontWeight: 700,
                      color: '#F2F2F0',
                    }}
                  >
                    {isHost ? 'Screening Room Ready' : `Waiting for ${syncState.hostName}`}
                  </h2>
                  <p style={{ margin: 0, fontSize: '13.5px', color: '#9D9DA5', lineHeight: 1.5 }}>
                    {isHost
                      ? 'Start playback when everyone has joined. Viewers will sync to your stream automatically.'
                      : 'The video will start automatically as soon as the host begins the screening.'}
                  </p>
                </div>

                {isHost && (
                  <button
                    type="button"
                    onClick={handleStartScreening}
                    style={{
                      marginTop: '6px',
                      minHeight: '46px',
                      padding: '0 28px',
                      borderRadius: '12px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #7B1016, #B1222E)',
                      color: '#FFFFFF',
                      fontSize: '14px',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      boxShadow: '0 10px 30px rgba(123, 16, 22, 0.45)',
                    }}
                  >
                    <Play size={16} fill="currentColor" />
                    <span>Start Screening</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Countdown Overlay */}
          {countdown !== null && (
            <div
              style={{
                position: 'absolute',
                inset: 0,
                zIndex: 55,
                background: 'rgba(5, 5, 7, 0.78)',
                backdropFilter: 'blur(6px)',
                WebkitBackdropFilter: 'blur(6px)',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '10px',
              }}
            >
              <div
                style={{
                  fontSize: '84px',
                  fontWeight: 900,
                  lineHeight: 1,
                  color: '#F2F2F0',
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                {countdown}
              </div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: '#9D9DA5', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
                Starting Screening
              </div>
            </div>
          )}

          {/* Tap Reveal Strip when Fullscreen HUD fades out */}
          {isFullscreen && !stageHudVisible && (
            <button
              type="button"
              data-compact="true"
              aria-label="Show stage controls"
              onPointerDown={revealStageHud}
              onClick={revealStageHud}
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: '76px',
                zIndex: 49,
                background: 'transparent',
                border: 0,
                padding: 0,
                cursor: 'default',
              }}
            />
          )}

          {/* Stage Fullscreen + Screen Fit Buttons */}
          <div
            onPointerDown={isFullscreen ? revealStageHud : undefined}
            style={{
              position: 'absolute',
              top: '12px',
              right: '12px',
              zIndex: 50,
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              opacity: isFullscreen && !stageHudVisible ? 0 : 1,
              transform: isFullscreen && !stageHudVisible ? 'translateY(-8px)' : 'translateY(0)',
              pointerEvents: isFullscreen && !stageHudVisible ? 'none' : 'auto',
              transition: 'opacity 0.32s ease, transform 0.32s ease',
            }}
          >
            {partyStatus === 'playing' && (
              <button
                type="button"
                onClick={() => {
                  if (isFullscreen) revealStageHud();
                  cycleVideoFit();
                }}
                title={`Screen framing: ${videoFitMode}. Click to switch Fit / Fill / Zoom.`}
                aria-label={`Screen framing: ${videoFitMode}`}
                style={{
                  height: '36px',
                  padding: '0 10px',
                  borderRadius: '9px',
                  background: videoFitMode !== 'fit' ? 'rgba(123, 16, 22, 0.85)' : 'rgba(13, 13, 16, 0.72)',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#F2F2F0',
                  fontSize: '11.5px',
                  fontWeight: 600,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '5px',
                  cursor: 'pointer',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
                }}
              >
                <Expand size={14} />
                <span>{videoFitMode === 'fit' ? 'Fit' : videoFitMode === 'fill' ? 'Fill' : 'Zoom'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isFullscreen) revealStageHud();
                toggleFullscreen();
              }}
              title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '9px',
                background: 'rgba(13, 13, 16, 0.72)',
                border: '1px solid rgba(255, 255, 255, 0.14)',
                color: '#F2F2F0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                backdropFilter: 'blur(8px)',
                WebkitBackdropFilter: 'blur(8px)',
              }}
            >
              {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
            </button>
          </div>
        </div>

        {/* Right (Desktop) / Bottom (Mobile) Live Chat & Viewers Panel */}
        <aside className={`wp-panel ${!desktopChatOpen ? 'collapsed' : ''}`}>
          {/* Floating Reactions */}
          <div
            style={{
              position: 'absolute',
              inset: 0,
              pointerEvents: 'none',
              overflow: 'hidden',
              zIndex: 15,
            }}
          >
            {floatingReactions.map((r) => (
              <div
                key={r.id}
                style={{
                  position: 'absolute',
                  bottom: '74px',
                  left: `${r.x}%`,
                  fontSize: '26px',
                  animation: 'wpFloatUp 2.2s ease-out forwards',
                }}
              >
                {r.emoji}
              </div>
            ))}
          </div>

          {/* Segmented Tabs: Chat | Viewers */}
          <div className="wp-tab-bar">
            <button
              type="button"
              className={`wp-tab-btn ${sidebarTab === 'chat' ? 'active' : ''}`}
              onClick={() => {
                setSidebarTab('chat');
                setUnreadCount(0);
              }}
            >
              <MessageSquare size={14} />
              <span>Chat</span>
              {unreadCount > 0 && sidebarTab !== 'chat' && (
                <span
                  style={{
                    minWidth: '18px',
                    height: '18px',
                    padding: '0 5px',
                    borderRadius: '999px',
                    background: '#B1222E',
                    color: '#fff',
                    fontSize: '10px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {unreadCount}
                </span>
              )}
            </button>
            <button
              type="button"
              className={`wp-tab-btn ${sidebarTab === 'viewers' ? 'active' : ''}`}
              onClick={() => setSidebarTab('viewers')}
            >
              <Users size={14} />
              <span>Viewers ({members.length})</span>
            </button>
          </div>

          {sidebarTab === 'viewers' ? (
            <div className="wp-messages">
              {members.map((m) => {
                const bg =
                  VIEWER_PALETTES[(m.color ?? 0) % VIEWER_PALETTES.length];
                const isMemberMe = (m.viewer_id || m.user_id) === currentUserId;
                return (
                  <div
                    key={m.viewer_id || m.user_id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: '11px',
                      background: 'rgba(255,255,255,0.03)',
                      border: '1px solid rgba(255,255,255,0.06)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <div
                        style={{
                          width: '30px',
                          height: '30px',
                          borderRadius: '50%',
                          background: bg,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '12px',
                          fontWeight: 700,
                          color: '#F2F2F0',
                          overflow: 'hidden',
                          flexShrink: 0,
                        }}
                      >
                        {m.avatar_url ? (
                          <img
                            src={m.avatar_url}
                            alt={m.display_name}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        ) : (
                          m.display_name?.[0]?.toUpperCase() || 'V'
                        )}
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div
                          style={{
                            fontSize: '13px',
                            fontWeight: 600,
                            color: '#F2F2F0',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {m.display_name} {isMemberMe ? '(You)' : ''}
                        </div>
                      </div>
                    </div>
                    <span
                      style={{
                        fontSize: '10px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.07em',
                        padding: '3px 8px',
                        borderRadius: '999px',
                        background: m.is_host
                          ? 'rgba(229, 184, 105, 0.14)'
                          : 'rgba(255, 255, 255, 0.06)',
                        color: m.is_host ? '#e5b869' : '#8E8E93',
                      }}
                    >
                      {m.is_host ? 'Host' : 'Viewer'}
                    </span>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              <div className="wp-messages">
                {messages.length === 0 && (
                  <div
                    style={{
                      margin: 'auto',
                      textAlign: 'center',
                      color: '#6B6B72',
                      fontSize: '13px',
                      padding: '24px 12px',
                    }}
                  >
                    No messages yet. Say hello to start the chat.
                  </div>
                )}

                {messages.map((msg) => {
                  if (msg.message_type === 'system') {
                    return (
                      <div key={msg.id} style={{ textAlign: 'center', padding: '2px 0' }}>
                        <span
                          style={{
                            fontSize: '11px',
                            color: '#7E7E86',
                            background: 'rgba(255,255,255,0.035)',
                            padding: '4px 10px',
                            borderRadius: '999px',
                          }}
                        >
                          {msg.content}
                        </span>
                      </div>
                    );
                  }

                  if (msg.message_type === 'reaction') {
                    return (
                      <div
                        key={msg.id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          fontSize: '12px',
                          color: '#8E8E93',
                        }}
                      >
                        <span style={{ fontWeight: 600 }}>{msg.display_name}</span>
                        <span>reacted</span>
                        <span style={{ fontSize: '17px' }}>{msg.content}</span>
                      </div>
                    );
                  }

                  const isMe =
                    msg.user_id === currentAccountId && msg.display_name === currentUserName;

                  return (
                    <div
                      key={msg.id}
                      style={{
                        display: 'flex',
                        gap: '8px',
                        alignItems: 'flex-start',
                        flexDirection: isMe ? 'row-reverse' : 'row',
                      }}
                    >
                      <div
                        style={{
                          width: '26px',
                          height: '26px',
                          borderRadius: '50%',
                          background: isMe ? '#7B1016' : '#26262C',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          fontSize: '11px',
                          fontWeight: 700,
                          color: '#F2F2F0',
                          flexShrink: 0,
                        }}
                      >
                        {msg.display_name?.[0]?.toUpperCase() || 'U'}
                      </div>
                      <div style={{ maxWidth: '80%' }}>
                        {!isMe && (
                          <div
                            style={{
                              fontSize: '11px',
                              color: '#8E8E93',
                              fontWeight: 600,
                              marginBottom: '2px',
                            }}
                          >
                            {msg.display_name}
                          </div>
                        )}
                        <div
                          style={{
                            background: isMe
                              ? 'rgba(123, 16, 22, 0.34)'
                              : 'rgba(255, 255, 255, 0.05)',
                            border: `1px solid ${
                              isMe ? 'rgba(177, 34, 46, 0.42)' : 'rgba(255, 255, 255, 0.07)'
                            }`,
                            borderRadius: isMe ? '13px 4px 13px 13px' : '4px 13px 13px 13px',
                            padding: '8px 11px',
                            fontSize: '13px',
                            color: '#ECE8DD',
                            lineHeight: 1.4,
                            wordBreak: 'break-word',
                          }}
                        >
                          {msg.content}
                        </div>
                        <div
                          suppressHydrationWarning
                          style={{
                            fontSize: '10px',
                            color: '#63636A',
                            marginTop: '2px',
                            textAlign: isMe ? 'right' : 'left',
                          }}
                        >
                          {new Date(msg.created_at).toLocaleTimeString([], {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              {/* Clean Composer */}
              <div className="wp-composer">
                {showReactions && (
                  <div
                    style={{
                      position: 'absolute',
                      bottom: 'calc(100% + 6px)',
                      left: '12px',
                      background: '#141418',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      padding: '6px 8px',
                      display: 'flex',
                      gap: '4px',
                      boxShadow: '0 12px 30px rgba(0,0,0,0.6)',
                      zIndex: 25,
                    }}
                  >
                    {QUICK_REACTIONS.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        onClick={() => handleReaction(emoji)}
                        style={{
                          width: '34px',
                          height: '34px',
                          borderRadius: '8px',
                          border: 'none',
                          background: 'transparent',
                          fontSize: '18px',
                          cursor: 'pointer',
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                )}

                <form onSubmit={handleSend} style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                  <button
                    type="button"
                    onClick={() => setShowReactions((v) => !v)}
                    aria-label="Send reaction"
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      background: 'rgba(255,255,255,0.045)',
                      border: '1px solid rgba(255,255,255,0.09)',
                      color: showReactions ? '#ff8b8b' : '#9D9DA5',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      flexShrink: 0,
                    }}
                  >
                    {showReactions ? <X size={16} /> : <SmilePlus size={16} />}
                  </button>
                  <input
                    ref={inputRef}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={`Message as ${currentUserName}...`}
                    maxLength={300}
                    style={{
                      flex: 1,
                      minWidth: 0,
                      height: '40px',
                      background: 'rgba(255,255,255,0.045)',
                      border: '1px solid rgba(255,255,255,0.09)',
                      color: '#ECE8DD',
                      padding: '0 13px',
                      borderRadius: '10px',
                      fontSize: '16px',
                      fontFamily: 'Inter, sans-serif',
                      outline: 'none',
                    }}
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || sending}
                    aria-label="Send message"
                    style={{
                      width: '40px',
                      height: '40px',
                      borderRadius: '10px',
                      background: '#7B1016',
                      border: 'none',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: !input.trim() || sending ? 'not-allowed' : 'pointer',
                      opacity: !input.trim() || sending ? 0.45 : 1,
                      flexShrink: 0,
                    }}
                  >
                    <Send size={15} />
                  </button>
                </form>
              </div>
            </>
          )}
        </aside>
      </div>
    </div>
  );
}
