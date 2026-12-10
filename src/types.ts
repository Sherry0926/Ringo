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
  /** 需要 VIP 才能完整播放。 */
  vip?: boolean;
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
  vip?: boolean;
}

export interface RemotePlaylist {
  id: number;
  name: string;
  track_count: number;
  creator: string;
  cover?: string | null;
  special: boolean;
  subscribed?: boolean;
  creator_id?: number;
}

export interface RemoteArtist {
  id: number;
  name: string;
  avatar?: string | null;
  album_size: number;
  music_size: number;
  brief?: string | null;
}

export interface RemoteAlbum {
  id: number;
  name: string;
  artist: string;
  cover?: string | null;
  track_count: number;
  publish_time?: number | null;
}

export interface ArtistDetail {
  artist: RemoteArtist;
  songs: RemoteSong[];
}

export interface AlbumDetail {
  album: RemoteAlbum;
  songs: RemoteSong[];
}

export interface CommentItem {
  id: number;
  nickname: string;
  avatar?: string | null;
  content: string;
  time: number;
  liked: number;
  user_id: number;
}

export interface RankedSong {
  song: RemoteSong;
  play_count: number;
  score: number;
}

export interface ListenRank {
  all: RankedSong[];
  week: RankedSong[];
}

export interface CommentsPayload {
  total: number;
  hot: CommentItem[];
  latest: CommentItem[];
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
  events: number;
  listen_songs: number;
  create_time: number;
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
  | "now"
  | "library"
  | "favorites"
  | "history"
  | "collections"
  | "settings"
  | "playlist"
  | "search"
  | "artist"
  | "album"
  | "remote";

export type RepeatMode = "off" | "all" | "one";

export type PlayMode = "order" | "loop" | "single" | "shuffle";

export interface AudioSettings {
  speed: number;
  eq_enabled: boolean;
  eq_gains: number[];
  normalization: boolean;
  seamless: boolean;
}

export interface CacheStats {
  files: number;
  bytes: number;
}

export interface MediaControlPayload {
  action: string;
  position?: number | null;
  delta?: number | null;
}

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
    vip: song.vip,
  };
}
