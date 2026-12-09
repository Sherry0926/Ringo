import { invoke } from "@tauri-apps/api/core";
import type {
  AccountInfo,
  LyricPayload,
  PlayerState,
  QqLoginResult,
  QrLoginKey,
  QrLoginState,
  RemotePlaylist,
  RemoteSong,
  Track,
  UserProfile,
} from "../types";

export const api = {
  playPath: (path: string) => invoke<void>("play_path", { path }),
  togglePlayback: () => invoke<void>("toggle_playback"),
  stopPlayback: () => invoke<void>("stop_playback"),
  seek: (position: number) => invoke<void>("seek", { position }),
  setVolume: (volume: number) => invoke<void>("set_volume", { volume }),
  getPlayerState: () => invoke<PlayerState>("get_player_state"),

  scanLibrary: (dir: string) => invoke<Track[]>("scan_library", { dir }),

  searchSongs: (keyword: string, limit = 50) =>
    invoke<RemoteSong[]>("online_search_songs", { keyword, limit }),
  searchPlaylists: (keyword: string, limit = 30) =>
    invoke<RemotePlaylist[]>("online_search_playlists", { keyword, limit }),
  playlistDetail: (id: number) =>
    invoke<{ info: RemotePlaylist; tracks: RemoteSong[] }>(
      "online_playlist_detail",
      { id }
    ),
  dailySongs: () => invoke<RemoteSong[]>("online_daily"),
  toplist: () => invoke<RemotePlaylist[]>("online_toplist"),
  login: (username: string, password: string) =>
    invoke<AccountInfo>("online_login", { username, password }),
  account: () => invoke<AccountInfo | null>("online_account"),
  userProfile: () => invoke<UserProfile | null>("online_user_profile"),
  logout: () => invoke<void>("online_logout"),
  resolveSong: (id: number) => invoke<string>("resolve_online_song", { id }),

  songLyric: (id: number) => invoke<LyricPayload>("online_song_lyric", { id }),
  localLyric: (path: string) => invoke<LyricPayload | null>("local_lyric", { path }),

  qrLoginCreate: () => invoke<QrLoginKey>("qr_login_create"),
  qrLoginCheck: (key: string) => invoke<QrLoginState>("qr_login_check", { key }),
  qqLoginStart: () => invoke<void>("qq_login_start"),

  myPlaylists: () => invoke<RemotePlaylist[]>("online_my_playlists"),
  createPlaylist: (name: string) => invoke<number>("online_create_playlist", { name }),
  renamePlaylist: (id: number, name: string) =>
    invoke<void>("online_rename_playlist", { id, name }),
  deletePlaylist: (id: number) => invoke<void>("online_delete_playlist", { id }),
  addTracks: (id: number, ids: number[]) =>
    invoke<void>("online_add_tracks", { id, ids }),
  removeTracks: (id: number, ids: number[]) =>
    invoke<void>("online_remove_tracks", { id, ids }),
};

export type { QqLoginResult };
