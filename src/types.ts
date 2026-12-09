export type TrackSource = "local" | "remote";

export interface Track {
  /** 本機為檔案路徑，線上為 remote:<id> */
  key: string;
  title: string;
  artist: string;
  album: string;
  /** 秒 */
  duration: number;
  cover?: string | null;
  source: TrackSource;
  path?: string;
  remoteId?: number;
}

export interface PlayerState {
  position: number;
  duration: number;
  paused: boolean;
  empty: boolean;
  volume: number;
}

export interface RemoteSong {
  id: number;
  name: string;
  artists: string;
  album: string;
  duration: number;
  cover?: string | null;
}

export interface RemotePlaylist {
  id: number;
  name: string;
  track_count: number;
  creator: string;
  cover?: string | null;
  special: boolean;
}

export interface PlaylistSyncSnapshot {
  name: string;
  trackIds: number[];
}

export interface AccountInfo {
  uid: number;
  nickname: string;
  avatar?: string | null;
}

export interface UserProfile {
  uid: number;
  nickname: string;
  avatar?: string | null;
  background?: string | null;
  signature?: string | null;
  level: number;
  playlist_count: number;
  follows: number;
  followers: number;
  vip_type: number;
}

export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricPayload {
  lines: LyricLine[];
  translated: LyricLine[];
}

export interface UserPlaylist {
  id: string;
  name: string;
  tracks: Track[];
  /** 對應的網易雲歌單 ID */
  remoteId?: number;
  /** 「我喜歡的音樂」等特殊歌單，只下拉不合併上傳 */
  special?: boolean;
  /** 上次同步時的遠端快照，用於偵測雙方變更 */
  lastSync?: PlaylistSyncSnapshot;
  syncError?: string | null;
}

export interface QrLoginKey {
  key: string;
  url: string;
}

export interface QrLoginState {
  code: number;
  account: AccountInfo | null;
}

export interface QqLoginResult {
  ok: boolean;
  error?: string | null;
  account?: AccountInfo | null;
}

export type ViewKind =
  | "explore"
  | "library"
  | "favorites"
  | "playlist"
  | "search"
  | "remote";

export type RepeatMode = "off" | "all" | "one";

export function remoteToTrack(song: RemoteSong): Track {
  return {
    key: `remote:${song.id}`,
    title: song.name,
    artist: song.artists,
    album: song.album,
    duration: song.duration,
    cover: song.cover,
    source: "remote",
    remoteId: song.id,
  };
}
