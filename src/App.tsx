import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import { Cloud, FolderSearch, Loader2, Music2, Play, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import AlbumGrid from "./components/AlbumGrid";
import {
  ConfirmDialog,
  LoginDialog,
  NameDialog,
  PlaylistPicker,
  ProfileDialog,
} from "./components/Dialogs";
import LyricsPanel from "./components/LyricsPanel";
import PlayerBar from "./components/PlayerBar";
import PlaylistGrid from "./components/PlaylistGrid";
import QueuePanel from "./components/QueuePanel";
import Sidebar from "./components/Sidebar";
import SongTable from "./components/SongTable";
import Titlebar from "./components/Titlebar";
import { api } from "./lib/api";
import { loadJSON, saveJSON } from "./lib/storage";
import { syncPlaylists, withRetry } from "./lib/sync";
import {
  remoteToTrack,
  type AccountInfo,
  type PlayerState,
  type QqLoginResult,
  type RemotePlaylist,
  type RepeatMode,
  type Track,
  type UserPlaylist,
  type ViewKind,
} from "./types";

const EMPTY_PLAYER: PlayerState = {
  position: 0,
  duration: 0,
  paused: true,
  empty: true,
  volume: 0.8,
};

type NameDialogState =
  | { mode: "create"; pendingTrack?: Track }
  | { mode: "rename"; id: string; initial: string }
  | null;

export default function App() {
  // 導覽
  const [view, setView] = useState<ViewKind>("explore");
  const [activePlaylistId, setActivePlaylistId] = useState<string | null>(null);
  const [albumFilter, setAlbumFilter] = useState<string | null>(null);
  const [remoteDetail, setRemoteDetail] = useState<{
    info: RemotePlaylist;
    tracks: Track[];
  } | null>(null);

  // 資料
  const [library, setLibrary] = useState<Track[]>(() =>
    loadJSON<Track[]>("nd.library", [])
  );
  const [favorites, setFavorites] = useState<Track[]>(() =>
    loadJSON<Track[]>("nd.favorites", [])
  );
  const [playlists, setPlaylists] = useState<UserPlaylist[]>(() =>
    loadJSON<UserPlaylist[]>("nd.playlists", [])
  );
  const [daily, setDaily] = useState<Track[]>([]);
  const [toplists, setToplists] = useState<RemotePlaylist[]>([]);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [syncing, setSyncing] = useState(false);

  // 搜尋
  const [query, setQuery] = useState("");
  const [searchResults, setSearchResults] = useState<Track[]>([]);
  const [searching, setSearching] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);

  // 播放
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [current, setCurrent] = useState<Track | null>(null);
  const [player, setPlayer] = useState<PlayerState>(EMPTY_PLAYER);
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  // UI
  const [scanning, setScanning] = useState(false);
  const [loginOpen, setLoginOpen] = useState(false);
  const [nameDialog, setNameDialog] = useState<NameDialogState>(null);
  const [deleteTarget, setDeleteTarget] = useState<UserPlaylist | null>(null);
  const [pickTrack, setPickTrack] = useState<Track | null>(null);
  const [toastMsg, setToastMsg] = useState("");

  const toastTimer = useRef<number | undefined>(undefined);
  const lastVolume = useRef(0.8);
  const playRequest = useRef(0);
  const nextRef = useRef<(auto?: boolean) => void>(() => {});

  // 同步引擎狀態（以 ref 保存，避免閉包拿到過期資料）
  const playlistsRef = useRef(playlists);
  const accountRef = useRef<AccountInfo | null>(account);
  const syncingRef = useRef(false);
  const pendingSyncRef = useRef(false);
  const skipSyncRef = useRef(0);
  const syncTimerRef = useRef<number | undefined>(undefined);
  const runSyncRef = useRef<() => void>(() => {});

  const toast = (message: string) => {
    setToastMsg(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToastMsg(""), 3000);
  };

  // 持久化
  useEffect(() => saveJSON("nd.library", library), [library]);
  useEffect(() => saveJSON("nd.favorites", favorites), [favorites]);
  useEffect(() => saveJSON("nd.playlists", playlists), [playlists]);

  // 同步引擎：以 ref 追蹤最新資料，避免閉包過期
  useEffect(() => {
    playlistsRef.current = playlists;
  }, [playlists]);

  useEffect(() => {
    accountRef.current = account;
  }, [account]);

  const runSync = async (loggedInOverride = false) => {
    if (!loggedInOverride && !accountRef.current) return;
    if (syncingRef.current) {
      pendingSyncRef.current = true;
      return;
    }
    syncingRef.current = true;
    setSyncing(true);
    const snapshot = playlistsRef.current;
    try {
      const { playlists: next, report } = await syncPlaylists(snapshot, true);
      if (playlistsRef.current !== snapshot) {
        // 同步期間本地資料被修改：丟棄本次結果，稍後以最新資料重跑，避免覆蓋使用者操作。
        pendingSyncRef.current = true;
        return;
      }
      skipSyncRef.current += 1;
      playlistsRef.current = next;
      setPlaylists(next);
      const changed = report.updated + report.created + report.pushed;
      if (report.errors.length > 0) {
        toast(report.errors[0]);
      } else if (changed > 0) {
        toast(
          `歌單同步完成：更新 ${report.updated}、新增 ${report.created}、上傳 ${report.pushed}`
        );
      }
    } catch (error) {
      toast(`同步失敗：${error}`);
    } finally {
      syncingRef.current = false;
      setSyncing(false);
      if (pendingSyncRef.current) {
        pendingSyncRef.current = false;
        window.clearTimeout(syncTimerRef.current);
        syncTimerRef.current = window.setTimeout(
          () => runSyncRef.current(),
          1200
        );
      }
    }
  };
  runSyncRef.current = () => void runSync();

  // 登入後自動同步一次
  useEffect(() => {
    if (account) void runSync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [account]);

  // 本地歌單變更後 debounce 1.2 秒推送到網易雲
  useEffect(() => {
    if (skipSyncRef.current > 0) {
      skipSyncRef.current -= 1;
      return;
    }
    if (!accountRef.current) return;
    window.clearTimeout(syncTimerRef.current);
    syncTimerRef.current = window.setTimeout(() => runSyncRef.current(), 1200);
  }, [playlists]);

  // 每 60 秒週期同步，持續與網易雲保持一致
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (accountRef.current) runSyncRef.current();
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // 初始載入線上資料
  useEffect(() => {
    void api
      .account()
      .then((acc) => {
        setAccount(acc);
        if (acc) {
          void api
            .dailySongs()
            .then((songs) => setDaily(songs.map(remoteToTrack)))
            .catch(() => {});
        }
      })
      .catch(() => {});
    void api.toplist().then(setToplists).catch(() => {});
    void api.setVolume(0.8).catch(() => {});
  }, []);

  // 播放器狀態輪詢
  useEffect(() => {
    let alive = true;
    const tick = () => {
      void api
        .getPlayerState()
        .then((state) => {
          if (alive) setPlayer(state);
        })
        .catch(() => {});
    };
    tick();
    const timer = window.setInterval(tick, 500);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  const playing = !player.paused && !player.empty;

  const playTrack = async (track: Track) => {
    const token = ++playRequest.current;
    setLoadingKey(track.key);
    try {
      let path = track.path;
      if (track.source === "remote") {
        if (!track.remoteId) throw new Error("缺少線上歌曲 ID");
        path = await api.resolveSong(track.remoteId);
      }
      if (!path) throw new Error("找不到可播放的音訊檔案");
      if (token !== playRequest.current) return;
      await api.playPath(path);
      setCurrent(track);
    } catch (err) {
      if (token === playRequest.current) toast(String(err));
    } finally {
      if (token === playRequest.current) setLoadingKey(null);
    }
  };

  const playFromList = (tracks: Track[], index: number) => {
    if (tracks.length === 0) return;
    const safe = Math.min(Math.max(index, 0), tracks.length - 1);
    setQueue(tracks);
    setQueueIndex(safe);
    void playTrack(tracks[safe]);
  };

  const togglePlay = () => {
    if (!current) {
      const source = queue.length > 0 ? queue : library;
      if (source.length > 0) playFromList(source, 0);
      return;
    }
    if (player.empty) {
      void playTrack(current);
      return;
    }
    void api.togglePlayback();
  };

  nextRef.current = (auto = false) => {
    if (queue.length === 0) return;
    if (auto && repeat === "one") {
      void playTrack(queue[queueIndex] ?? queue[0]);
      return;
    }
    let index: number | null = null;
    if (shuffle && queue.length > 1) {
      let pick = Math.floor(Math.random() * queue.length);
      if (pick === queueIndex) pick = (pick + 1) % queue.length;
      index = pick;
    } else if (queueIndex + 1 < queue.length) {
      index = queueIndex + 1;
    } else if (repeat === "all") {
      index = 0;
    }
    if (index === null) {
      void api.stopPlayback();
      return;
    }
    setQueueIndex(index);
    void playTrack(queue[index]);
  };

  const prevTrack = () => {
    if (!current) return;
    if (player.position > 3) {
      void api.seek(0);
      return;
    }
    if (queue.length === 0) return;
    let index = queueIndex - 1;
    if (index < 0) index = repeat === "all" ? queue.length - 1 : 0;
    setQueueIndex(index);
    void playTrack(queue[index]);
  };

  // 曲目結束自動下一首
  useEffect(() => {
    let unlistenEnded: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;
    let unlistenQq: (() => void) | undefined;
    void listen("playback-ended", () => nextRef.current(true)).then((fn) => {
      unlistenEnded = fn;
    });
    void listen<string>("player-error", (event) => {
      toast(event.payload);
    }).then((fn) => {
      unlistenError = fn;
    });
    void listen<QqLoginResult>("qq-login-result", (event) => {
      const result = event.payload;
      if (result.ok && result.account) {
        applyAccount(result.account);
      } else if (result.error) {
        toast(`QQ 登入失敗：${result.error}`);
      }
    }).then((fn) => {
      unlistenQq = fn;
    });
    return () => {
      unlistenEnded?.();
      unlistenError?.();
      unlistenQq?.();
    };
  }, []);

  const changeVolume = (value: number) => {
    setVolume(value);
    setMuted(value === 0);
    if (value > 0) lastVolume.current = value;
    void api.setVolume(value).catch(() => {});
  };

  const toggleMute = () => {
    if (muted || volume === 0) {
      const restored = lastVolume.current || 0.8;
      setMuted(false);
      setVolume(restored);
      void api.setVolume(restored).catch(() => {});
    } else {
      lastVolume.current = volume;
      setMuted(true);
      void api.setVolume(0).catch(() => {});
    }
  };

  // 收藏
  const favoriteSet = useMemo(
    () => new Set(favorites.map((track) => track.key)),
    [favorites]
  );

  const toggleFavorite = (track: Track) => {
    setFavorites((prev) =>
      prev.some((item) => item.key === track.key)
        ? prev.filter((item) => item.key !== track.key)
        : [track, ...prev]
    );
  };

  // 掃描本地音樂
  const scanFolder = async () => {
    try {
      const dir = await open({
        directory: true,
        multiple: false,
        title: "選擇音樂資料夾",
      });
      if (!dir || Array.isArray(dir)) return;
      setScanning(true);
      const tracks = await api.scanLibrary(dir);
      setLibrary(tracks);
      setAlbumFilter(null);
      setView("library");
      toast(`已載入 ${tracks.length} 首歌曲`);
    } catch (err) {
      toast(String(err));
    } finally {
      setScanning(false);
    }
  };

  // 搜尋
  const doSearch = async () => {
    const keyword = query.trim();
    if (!keyword) return;
    setView("search");
    setSearching(true);
    setSearchResults([]);
    try {
      const songs = await api.searchSongs(keyword, 50);
      setSearchResults(songs.map(remoteToTrack));
    } catch (err) {
      toast(String(err));
    } finally {
      setSearching(false);
    }
  };

  const openRemote = async (playlist: RemotePlaylist) => {
    setLoadingRemote(true);
    try {
      const detail = await api.playlistDetail(playlist.id);
      setRemoteDetail({
        info: detail.info,
        tracks: detail.tracks.map(remoteToTrack),
      });
      setView("remote");
    } catch (err) {
      toast(String(err));
    } finally {
      setLoadingRemote(false);
    }
  };

  // 播放清單 CRUD
  const createPlaylist = (name: string, pendingTrack?: Track) => {
    const playlist: UserPlaylist = {
      id: crypto.randomUUID(),
      name,
      tracks: pendingTrack ? [pendingTrack] : [],
    };
    setPlaylists((prev) => [...prev, playlist]);
    toast(`已建立「${name}」`);
  };

  const submitNameDialog = (name: string) => {
    if (!nameDialog) return;
    if (nameDialog.mode === "rename") {
      setPlaylists((prev) =>
        prev.map((playlist) =>
          playlist.id === nameDialog.id ? { ...playlist, name } : playlist
        )
      );
      toast("已重新命名");
    } else {
      createPlaylist(name, nameDialog.pendingTrack);
    }
    setNameDialog(null);
  };

  const addToPlaylist = (playlistId: string, track: Track) => {
    const target = playlists.find((playlist) => playlist.id === playlistId);
    if (target?.special) {
      toast("「我喜歡的音樂」為線上特殊歌單，無法手動加歌");
      return;
    }
    setPlaylists((prev) =>
      prev.map((playlist) => {
        if (playlist.id !== playlistId) return playlist;
        if (playlist.tracks.some((item) => item.key === track.key)) {
          return playlist;
        }
        return { ...playlist, tracks: [...playlist.tracks, track] };
      })
    );
    setPickTrack(null);
    toast(`已加入「${track.title}」`);
  };

  const removeFromPlaylist = (playlistId: string, track: Track) => {
    setPlaylists((prev) =>
      prev.map((playlist) =>
        playlist.id === playlistId
          ? {
              ...playlist,
              tracks: playlist.tracks.filter((item) => item.key !== track.key),
            }
          : playlist
      )
    );
  };

  const deletePlaylist = async (target: UserPlaylist) => {
    if (target.special) {
      toast("「我喜歡的音樂」為線上特殊歌單，無法刪除");
      setDeleteTarget(null);
      return;
    }
    if (target.remoteId != null) {
      try {
        await withRetry(() => api.deletePlaylist(target.remoteId as number));
      } catch (error) {
        toast(`刪除網易雲歌單失敗：${error}`);
        return;
      }
    }
    // 遠端已同步刪除，跳過這次本地變更觸發的自動同步
    skipSyncRef.current += 1;
    setPlaylists((prev) =>
      prev.filter((playlist) => playlist.id !== target.id)
    );
    if (activePlaylistId === target.id) {
      setActivePlaylistId(null);
      setView("explore");
    }
    setDeleteTarget(null);
    toast("已刪除播放清單");
  };

  // 登入
  const applyAccount = (acc: AccountInfo) => {
    setAccount(acc);
    setLoginOpen(false);
    toast(`已登入：${acc.nickname}`);
    void api
      .dailySongs()
      .then((songs) => setDaily(songs.map(remoteToTrack)))
      .catch(() => {});
  };

  const submitLogin = async (username: string, password: string) => {
    const acc = await api.login(username, password);
    applyAccount(acc);
  };

  const logout = async () => {
    try {
      await api.logout();
      setAccount(null);
      setProfileOpen(false);
      setDaily([]);
      toast("已登出");
    } catch (err) {
      toast(String(err));
    }
  };

  const activePlaylist =
    playlists.find((playlist) => playlist.id === activePlaylistId) ?? null;

  const libraryTracks = useMemo(
    () =>
      albumFilter
        ? library.filter((track) => (track.album || "未知專輯") === albumFilter)
        : library,
    [library, albumFilter]
  );

  const likeCurrent = current ? favoriteSet.has(current.key) : false;

  const sectionTitle = (title: string, extra?: string) => (
    <div className="mb-3 flex items-baseline gap-3">
      <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
      {extra && <span className="text-xs text-zinc-500">{extra}</span>}
    </div>
  );

  const renderMain = () => {
    if (view === "explore") {
      return (
        <div className="space-y-9 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-wide text-zinc-100">
                探索
              </h1>
              <p className="mt-1 text-sm text-zinc-500">
                本地專輯、每日推薦與熱門歌單
              </p>
            </div>
            <button
              onClick={() => void scanFolder()}
              disabled={scanning}
              className="flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-white/10 disabled:opacity-60"
            >
              {scanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderSearch className="h-4 w-4" />
              )}
              掃描資料夾
            </button>
          </div>

          {daily.length > 0 && (
            <section>
              {sectionTitle("每日推薦", `${daily.length} 首`)}
              <SongTable
                tracks={daily}
                currentKey={current?.key}
                favorites={favoriteSet}
                loadingKey={loadingKey}
                onPlay={(_, index) => playFromList(daily, index)}
                onToggleFavorite={toggleFavorite}
                onAddToPlaylist={setPickTrack}
              />
            </section>
          )}

          {toplists.length > 0 && (
            <section>
              {sectionTitle("熱門歌單")}
              <PlaylistGrid playlists={toplists} onSelect={(p) => void openRemote(p)} />
            </section>
          )}

          <section>
            <div className="mb-3 flex items-center justify-between">
              {sectionTitle("本地專輯", `${library.length} 首`)}
            </div>
            <AlbumGrid
              tracks={library}
              onSelect={(album) => {
                setAlbumFilter(album);
                setView("library");
              }}
            />
          </section>
        </div>
      );
    }

    if (view === "library") {
      return (
        <div className="p-6">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-baseline gap-3">
              <h1 className="text-2xl font-bold text-zinc-100">本地音樂庫</h1>
              <span className="text-sm text-zinc-500">
                {libraryTracks.length} 首
              </span>
              {albumFilter && (
                <button
                  onClick={() => setAlbumFilter(null)}
                  className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-xs text-zinc-300 hover:bg-white/15"
                >
                  專輯：{albumFilter}
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            <button
              onClick={() => void scanFolder()}
              disabled={scanning}
              className="flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-sm text-zinc-300 hover:bg-white/10 disabled:opacity-60"
            >
              {scanning ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FolderSearch className="h-4 w-4" />
              )}
              掃描資料夾
            </button>
          </div>

          <SongTable
            tracks={libraryTracks}
            currentKey={current?.key}
            favorites={favoriteSet}
            loadingKey={loadingKey}
            onPlay={(_, index) => playFromList(libraryTracks, index)}
            onToggleFavorite={toggleFavorite}
            onAddToPlaylist={setPickTrack}
            emptyText="點右上角「掃描資料夾」加入音樂"
          />
        </div>
      );
    }

    if (view === "favorites") {
      return (
        <div className="p-6">
          <h1 className="mb-4 text-2xl font-bold text-zinc-100">最愛歌曲</h1>
          <SongTable
            tracks={favorites}
            currentKey={current?.key}
            favorites={favoriteSet}
            loadingKey={loadingKey}
            onPlay={(_, index) => playFromList(favorites, index)}
            onToggleFavorite={toggleFavorite}
            onAddToPlaylist={setPickTrack}
            emptyText="點歌曲右側的愛心收藏"
          />
        </div>
      );
    }

    if (view === "playlist") {
      if (!activePlaylist) {
        return (
          <div className="flex h-full items-center justify-center text-sm text-zinc-600">
            請選擇一個播放清單
          </div>
        );
      }
      return (
        <div className="p-6">
          <div className="mb-4 flex items-center gap-4">
            <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-brand/20 text-brand">
              <Music2 className="h-7 w-7" />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-bold text-zinc-100">
                {activePlaylist.name}
              </h1>
              <p className="text-sm text-zinc-500">
                {activePlaylist.tracks.length} 首
              </p>
              {activePlaylist.remoteId != null ? (
                <p className="mt-0.5 flex items-center gap-1 text-xs text-brand/80">
                  <Cloud className="h-3.5 w-3.5" />
                  已與網易雲歌單同步
                </p>
              ) : (
                <p className="mt-0.5 text-xs text-zinc-600">
                  本機播放清單，含線上歌曲時會自動上傳同步
                </p>
              )}
              {activePlaylist.syncError && (
                <p className="mt-0.5 text-xs text-amber-400">
                  {activePlaylist.syncError}
                </p>
              )}
            </div>
            <button
              onClick={() => playFromList(activePlaylist.tracks, 0)}
              disabled={activePlaylist.tracks.length === 0}
              className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" />
              播放全部
            </button>
          </div>

          <SongTable
            tracks={activePlaylist.tracks}
            currentKey={current?.key}
            favorites={favoriteSet}
            loadingKey={loadingKey}
            onPlay={(_, index) => playFromList(activePlaylist.tracks, index)}
            onToggleFavorite={toggleFavorite}
            onRemove={
              activePlaylist.special
                ? undefined
                : (track) => removeFromPlaylist(activePlaylist.id, track)
            }
            emptyText="從歌曲右側的 + 加入播放清單"
          />
        </div>
      );
    }

    if (view === "search") {
      return (
        <div className="p-6">
          <h1 className="mb-1 text-2xl font-bold text-zinc-100">搜尋結果</h1>
          <p className="mb-4 text-sm text-zinc-500">
            「{query}」{searching ? "搜尋中…" : `${searchResults.length} 首`}
          </p>
          {searching ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand" />
            </div>
          ) : (
            <SongTable
              tracks={searchResults}
              currentKey={current?.key}
              favorites={favoriteSet}
              loadingKey={loadingKey}
              onPlay={(_, index) => playFromList(searchResults, index)}
              onToggleFavorite={toggleFavorite}
              onAddToPlaylist={setPickTrack}
              emptyText="找不到歌曲"
            />
          )}
        </div>
      );
    }

    return (
      <div className="p-6">
        {remoteDetail ? (
          <>
            <div className="mb-5 flex items-center gap-4">
              <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl bg-zinc-800">
                {remoteDetail.info.cover ? (
                  <img
                    src={remoteDetail.info.cover}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-600">
                    <Music2 className="h-8 w-8" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-2xl font-bold text-zinc-100">
                  {remoteDetail.info.name}
                </h1>
                <p className="text-sm text-zinc-500">
                  {remoteDetail.info.creator || "網易雲"} ·{" "}
                  {remoteDetail.info.track_count} 首
                </p>
              </div>
              <button
                onClick={() => playFromList(remoteDetail.tracks, 0)}
                disabled={remoteDetail.tracks.length === 0}
                className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                播放全部
              </button>
            </div>
            <SongTable
              tracks={remoteDetail.tracks}
              currentKey={current?.key}
              favorites={favoriteSet}
              loadingKey={loadingKey}
              onPlay={(_, index) => playFromList(remoteDetail.tracks, index)}
              onToggleFavorite={toggleFavorite}
              onAddToPlaylist={setPickTrack}
            />
          </>
        ) : (
          <div className="flex h-full items-center justify-center text-sm text-zinc-600">
            {loadingRemote ? (
              <Loader2 className="h-6 w-6 animate-spin text-brand" />
            ) : (
              "尚未載入歌單"
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950">
      <Titlebar query={query} onQuery={setQuery} onSearch={() => void doSearch()} />

      <div className="flex min-h-0 flex-1">
        <Sidebar
          view={view}
          onNav={(next) => {
            setView(next);
            setAlbumFilter(null);
          }}
          playlists={playlists}
          activePlaylistId={activePlaylistId}
          onSelectPlaylist={(id) => {
            setActivePlaylistId(id);
            setView("playlist");
          }}
          onCreatePlaylist={() => setNameDialog({ mode: "create" })}
          onRenamePlaylist={(playlist) =>
            setNameDialog({
              mode: "rename",
              id: playlist.id,
              initial: playlist.name,
            })
          }
          onDeletePlaylist={setDeleteTarget}
          account={account}
          onLogin={() => setLoginOpen(true)}
          onLogout={() => void logout()}
          onProfile={() => setProfileOpen(true)}
          syncing={syncing}
          onSync={() => void runSync()}
        />

        <main className="min-w-0 flex-1 overflow-y-auto">{renderMain()}</main>

        {queueOpen && (
          <QueuePanel
            queue={queue}
            currentKey={current?.key ?? null}
            onSelect={(index) => {
              setQueueIndex(index);
              void playTrack(queue[index]);
            }}
            onClose={() => setQueueOpen(false)}
          />
        )}

        {lyricsOpen && (
          <LyricsPanel
            track={current}
            position={player.position}
            onSeek={(time) => void api.seek(time).catch(() => {})}
            onClose={() => setLyricsOpen(false)}
          />
        )}
      </div>

      <PlayerBar
        current={current}
        playing={playing}
        loading={loadingKey !== null}
        liked={likeCurrent}
        shuffle={shuffle}
        repeat={repeat}
        position={player.position}
        duration={player.duration || current?.duration || 0}
        volume={volume}
        muted={muted}
        queueOpen={queueOpen}
        lyricsOpen={lyricsOpen}
        onToggleLike={() => current && toggleFavorite(current)}
        onPrev={prevTrack}
        onNext={() => nextRef.current(false)}
        onToggle={togglePlay}
        onToggleShuffle={() => setShuffle((v) => !v)}
        onCycleRepeat={() =>
          setRepeat((mode) =>
            mode === "off" ? "all" : mode === "all" ? "one" : "off"
          )
        }
        onSeek={(position) => void api.seek(position).catch(() => {})}
        onVolume={changeVolume}
        onToggleMute={toggleMute}
        onToggleQueue={() => {
          setQueueOpen((value) => !value);
          setLyricsOpen(false);
        }}
        onToggleLyrics={() => {
          setLyricsOpen((value) => !value);
          setQueueOpen(false);
        }}
      />

      {/* 對話框 */}
      {loginOpen && (
        <LoginDialog
          onCancel={() => setLoginOpen(false)}
          onPassword={submitLogin}
          onQrSuccess={applyAccount}
          onQqStart={() => api.qqLoginStart()}
        />
      )}

      {profileOpen && account && (
        <ProfileDialog
          account={account}
          onCancel={() => setProfileOpen(false)}
        />
      )}

      {nameDialog && (
        <NameDialog
          title={nameDialog.mode === "create" ? "新增播放清單" : "重新命名"}
          initial={nameDialog.mode === "rename" ? nameDialog.initial : ""}
          onCancel={() => setNameDialog(null)}
          onSubmit={submitNameDialog}
        />
      )}

      {deleteTarget && (
        <ConfirmDialog
          title="刪除播放清單"
          message={
            deleteTarget.remoteId != null
              ? `確定要刪除「${deleteTarget.name}」嗎？此歌單也會從網易雲同步刪除。`
              : `確定要刪除「${deleteTarget.name}」嗎？此操作無法復原。`
          }
          onCancel={() => setDeleteTarget(null)}
          onConfirm={() => void deletePlaylist(deleteTarget)}
        />
      )}

      {pickTrack && (
        <PlaylistPicker
          playlists={playlists}
          onPick={(playlist) => addToPlaylist(playlist.id, pickTrack)}
          onCreate={() => {
            const track = pickTrack;
            setPickTrack(null);
            setNameDialog({ mode: "create", pendingTrack: track });
          }}
          onCancel={() => setPickTrack(null)}
        />
      )}

      {toastMsg && (
        <div className="pointer-events-none fixed bottom-24 right-6 z-50 rounded-lg border border-white/10 bg-zinc-800/95 px-4 py-2 text-sm text-zinc-200 shadow-xl backdrop-blur">
          {toastMsg}
        </div>
      )}
    </div>
  );
}
