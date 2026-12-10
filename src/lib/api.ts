import { invoke } from "@tauri-apps/api/core";
import type {
  AccountInfo,
  AlbumDetail,
  ArtistDetail,
  AudioSettings,
  CacheStats,
  CommentsPayload,
  ListenRank,
  LyricPayload,
  PlayerState,
  QqLoginResult,
  QrLoginKey,
  QrLoginState,
  RemoteAlbum,
  RemoteArtist,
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
  spectrum: () => invoke<number[]>("get_spectrum"),

  getAudioSettings: () => invoke<AudioSettings>("get_audio_settings"),
  hardwareAcceleration: () => invoke<boolean>("get_hardware_acceleration"),
  setHardwareAcceleration: (enabled: boolean) =>
    invoke<void>("set_hardware_acceleration", { enabled }),
  restartApp: () => invoke<void>("restart_app"),
  setSpeed: (speed: number) =>
    invoke<void>("set_playback_speed", { speed }),
  setEqualizer: (gains: number[], enabled: boolean) =>
    invoke<void>("set_equalizer", { gains, enabled }),
  setNormalization: (enabled: boolean) =>
    invoke<void>("set_normalization", { enabled }),
  setSeamless: (enabled: boolean) => invoke<void>("set_seamless", { enabled }),
  cacheStats: () => invoke<CacheStats>("cache_stats"),
  clearCache: () => invoke<number>("clear_cache"),
  mediaMetadata: (payload: {
    title: string;
    artist: string;
    album: string;
    cover: string | null;
    duration: number;
  }) => invoke<void>("media_set_metadata", payload),
  openExternal: (url: string) => invoke<void>("open_external", { url }),

  scanLibrary: (dir: string) => invoke<Track[]>("scan_library", { dir }),

  searchSongs: (keyword: string, limit = 50) =>
    invoke<RemoteSong[]>("online_search_songs", { keyword, limit }),
  searchPlaylists: (keyword: string, limit = 30) =>
    invoke<RemotePlaylist[]>("online_search_playlists", { keyword, limit }),
  searchArtists: (keyword: string, limit = 30) =>
    invoke<RemoteArtist[]>("online_search_artists", { keyword, limit }),
  searchAlbums: (keyword: string, limit = 30) =>
    invoke<RemoteAlbum[]>("online_search_albums", { keyword, limit }),
  artistDetail: (id: number) =>
    invoke<ArtistDetail>("online_artist_detail", { id }),
  albumDetail: (id: number) =>
    invoke<AlbumDetail>("online_album_detail", { id }),
  personalizedPlaylists: (limit = 12) =>
    invoke<RemotePlaylist[]>("online_personalized_playlists", { limit }),
  subscribedPlaylists: () =>
    invoke<RemotePlaylist[]>("online_subscribed_playlists"),
  newSongs: (limit = 12) =>
    invoke<RemoteSong[]>("online_new_songs", { limit }),
  resourceComments: (thread: string, limit = 30, offset = 0) =>
    invoke<CommentsPayload>("online_resource_comments", {
      thread,
      limit,
      offset,
    }),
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
  userProfile: (uid?: number) =>
    invoke<UserProfile | null>("online_user_profile", { uid: uid ?? null }),
  userPlaylists: (uid: number) =>
    invoke<RemotePlaylist[]>("online_user_playlists", { uid }),
  listenRank: (uid?: number) =>
    invoke<ListenRank>("online_listen_rank", { uid: uid ?? null }),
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
