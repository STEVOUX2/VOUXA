export type WatchPartySyncState = {
  hostViewerId: string;
  hostName: string;
  hostColor: number;
  status: 'waiting' | 'playing';
  isPlaying: boolean;
  currentTime: number;
  playbackRate: number;
  serverUrl: string;
  updatedAtMs: number;
};

export function parseWatchPartySyncState(raw: string | null | undefined): WatchPartySyncState | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return null;
    return {
      hostViewerId: String(parsed.hostViewerId || ''),
      hostName: String(parsed.hostName || 'Host'),
      hostColor: Number.isInteger(parsed.hostColor) ? parsed.hostColor : 0,
      status: parsed.status === 'playing' ? 'playing' : 'waiting',
      isPlaying: Boolean(parsed.isPlaying),
      currentTime: Number.isFinite(Number(parsed.currentTime)) ? Math.max(0, Number(parsed.currentTime)) : 0,
      playbackRate: Number.isFinite(Number(parsed.playbackRate)) && Number(parsed.playbackRate) > 0 ? Number(parsed.playbackRate) : 1,
      serverUrl: String(parsed.serverUrl || ''),
      updatedAtMs: Number.isFinite(Number(parsed.updatedAtMs)) ? Number(parsed.updatedAtMs) : Date.now(),
    };
  } catch {
    return null;
  }
}

export function computeLiveSyncTime(
  state: Pick<WatchPartySyncState, 'status' | 'isPlaying' | 'currentTime' | 'playbackRate' | 'updatedAtMs'>,
  nowMs: number = Date.now()
): number {
  if (state.status !== 'playing') return 0;
  if (!state.isPlaying) return Math.max(0, state.currentTime || 0);
  const elapsedSec = Math.max(0, (nowMs - (state.updatedAtMs || nowMs)) / 1000);
  return Math.max(0, (state.currentTime || 0) + elapsedSec * (state.playbackRate || 1));
}

export function formatPlaybackTime(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${hrs}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}
