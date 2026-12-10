import { listen } from "@tauri-apps/api/event";
import { open } from "@tauri-apps/plugin-dialog";
import {
  Cloud,
  FolderSearch,
  Loader2,
  MessageSquare,
  Music2,
  Play,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";

import AlbumGrid from "./components/AlbumGrid";
import AudioSettingsDialog from "./components/AudioSettingsDialog";
import CommentsDialog, { type CommentTarget } from "./components/CommentsDialog";
import SettingsView from "./components/SettingsView";
import {
  ConfirmDialog,
  LoginDialog,
  NameDialog,
  PlaylistPicker,
  ProfileDialog,
} from "./components/Dialogs";
import LyricsPanel from "./components/LyricsPanel";
import NowPlayingView from "./components/NowPlayingView";
import PlayerBar from "./components/PlayerBar";
import PlaylistGrid from "./components/PlaylistGrid";
import QueuePanel from "./components/QueuePanel";
import Sidebar from "./components/Sidebar";
import SongTable from "./components/SongTable";
import Titlebar from "./components/Titlebar";
import { api } from "./lib/api";
import { coverSrc } from "./lib/format";
import {
  currentPlayerState,
  refreshPlayerState,
  usePlayerTransport,
} from "./lib/playerStore";
import { loadJSON, saveJSON } from "./lib/storage";
import { syncPlaylists, withRetry } from "./lib/sync";
import { useUiSettings } from "./lib/uiSettings";
import {
  remoteToTrack,
  type AccountInfo,
  type AlbumDetail,
  type ArtistDetail,
  type AudioSettings,
  type MediaControlPayload,
  type PlayMode,
  type QqLoginResult,
  type RemoteAlbum,
  type RemoteArtist,
  type RemotePlaylist,
  type RepeatMode,
  type Track,
  type UserPlaylist,
  type ViewKind,
} from "./types";

const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  speed: 1,
  eq_enabled: false,
  eq_gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  normalization: false,
  seamless: true,
};

type NameDialogState =
  | { mode: "create"; pendingTrack?: Track }
  | { mode: "rename"; id: string; initial: string }
  | null;

interface PlayStat {
  track: Track;
  count: number;
  last: number;
}

function formatPlayedAt(timestamp?: number): string {
  if (!timestamp) return "—";
  return new Date(timestamp).toLocaleString("zh-TW", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function App() {
  const ui = useUiSettings();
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
  const [history, setHistory] = useState<Track[]>(() =>
    loadJSON<Track[]>("nd.history", [])
  );
  const [stats, setStats] = useState<Record<string, PlayStat>>(() =>
    loadJSON<Record<string, PlayStat>>("nd.stats", {})
  );
  const [historyTab, setHistoryTab] = useState<"recent" | "top">("recent");
  const [subscribed, setSubscribed] = useState<RemotePlaylist[]>([]);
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
  const [searchArtists, setSearchArtists] = useState<RemoteArtist[]>([]);
  const [searchAlbums, setSearchAlbums] = useState<RemoteAlbum[]>([]);
  const [searchPlaylists, setSearchPlaylists] = useState<RemotePlaylist[]>([]);
  const [searchTab, setSearchTab] = useState<
    "songs" | "artists" | "albums" | "playlists"
  >("songs");
  const [searching, setSearching] = useState(false);
  const [loadingRemote, setLoadingRemote] = useState(false);

  // 內容生態
  const [personalized, setPersonalized] = useState<RemotePlaylist[]>([]);
  const [newSongs, setNewSongs] = useState<Track[]>([]);
  const [artistDetail, setArtistDetail] = useState<ArtistDetail | null>(null);
  const [albumDetail, setAlbumDetail] = useState<AlbumDetail | null>(null);
  const [rankCategory, setRankCategory] = useState("全部");
  const [commentsTarget, setCommentsTarget] = useState<CommentTarget | null>(
    null
  );

  // 播放
  const [queue, setQueue] = useState<Track[]>([]);
  const [queueIndex, setQueueIndex] = useState(0);
  const [current, setCurrent] = useState<Track | null>(null);
  const { paused, empty } = usePlayerTransport();
  const [loadingKey, setLoadingKey] = useState<string | null>(null);
  const [playMode, setPlayMode] = useState<PlayMode>(() =>
    loadJSON<PlayMode>("nd.playmode", "order")
  );
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(
    DEFAULT_AUDIO_SETTINGS
  );
  const [audioOpen, setAudioOpen] = useState(false);
  const [volume, setVolume] = useState(() =>
    loadJSON<number>("nd.volume", 0.8)
  );
  const [muted, setMuted] = useState(() =>
    loadJSON<boolean>("nd.muted", false)
  );
  const [queueOpen, setQueueOpen] = useState(false);
  const [lyricsOpen, setLyricsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [otherProfileUid, setOtherProfileUid] = useState<number | null>(null);

  // 四種播放模式：順序 / 列表循環 / 單曲循環 / 隨機
  const shuffle = playMode === "shuffle";
  const repeat: RepeatMode =
    playMode === "single"
      ? "one"
      : playMode === "loop" || playMode === "shuffle"
        ? "all"
        : "off";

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
  const eqTimerRef = useRef<number | undefined>(undefined);
  const retryRef = useRef(0);
  const currentRef = useRef<Track | null>(null);
  const playTrackRef = useRef<(track: Track) => Promise<void>>(async () => {});
  const mediaHandlersRef = useRef<{
    toggle: () => void;
    next: () => void;
    prev: () => void;
    stop: () => void;
    seek: (time: number) => void;
  }>({
    toggle: () => {},
    next: () => {},
    prev: () => {},
    stop: () => {},
    seek: () => {},
  });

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
    void api.personalizedPlaylists(12).then(setPersonalized).catch(() => {});
    void api
      .newSongs(12)
      .then((songs) => setNewSongs(songs.map(remoteToTrack)))
      .catch(() => {});
    void api.setVolume(muted ? 0 : volume).catch(() => {});
  }, []);

  // 記住播放模式；登入後載入收藏歌單
  useEffect(() => {
    saveJSON("nd.playmode", playMode);
  }, [playMode]);

  useEffect(() => {
    if (!account) {
      setSubscribed([]);
      return;
    }
    void api
      .subscribedPlaylists()
      .then(setSubscribed)
      .catch(() => {});
  }, [account?.uid]);

  // 載入並套用播放設定（倍速 / 均衡器 / 音量平衡 / 無縫切換）
  useEffect(() => {
    const saved = loadJSON<AudioSettings>("nd.audio", DEFAULT_AUDIO_SETTINGS);
    const gains =
      Array.isArray(saved.eq_gains) && saved.eq_gains.length === 10
        ? saved.eq_gains
        : DEFAULT_AUDIO_SETTINGS.eq_gains;
    const initial: AudioSettings = {
      ...DEFAULT_AUDIO_SETTINGS,
      ...saved,
      eq_gains: gains,
    };
    setAudioSettings(initial);
    void api.setSpeed(initial.speed).catch(() => {});
    void api.setEqualizer(initial.eq_gains, initial.eq_enabled).catch(() => {});
    void api.setNormalization(initial.normalization).catch(() => {});
    void api.setSeamless(initial.seamless).catch(() => {});
  }, []);

  const applyAudioSettings = (next: AudioSettings) => {
    const previous = audioSettings;
    setAudioSettings(next);
    saveJSON("nd.audio", next);
    if (next.speed !== previous.speed) {
      void api.setSpeed(next.speed).catch(() => {});
    }
    if (next.normalization !== previous.normalization) {
      void api.setNormalization(next.normalization).catch(() => {});
    }
    if (next.seamless !== previous.seamless) {
      void api.setSeamless(next.seamless).catch(() => {});
    }
    const eqChanged =
      next.eq_enabled !== previous.eq_enabled ||
      next.eq_gains.some((gain, index) => gain !== previous.eq_gains[index]);
    if (eqChanged) {
      window.clearTimeout(eqTimerRef.current);
      eqTimerRef.current = window.setTimeout(() => {
        void api.setEqualizer(next.eq_gains, next.eq_enabled).catch(() => {});
      }, 220);
    }
  };

  // 播放器狀態改由 lib/playerStore 訂閱，App 不再每 500ms 重繪。

  // 同步曲目資訊到 Windows 系統媒體控制（SMTC）
  useEffect(() => {
    if (!current) return;
    void api
      .mediaMetadata({
        title: current.title,
        artist: current.artist,
        album: current.album,
        cover: current.cover ?? null,
        duration: current.duration,
      })
      .catch(() => {});
  }, [current?.key]);

  // 預取下載下一首，縮短切歌等待（無縫切換的一部分）
  useEffect(() => {
    if (queue.length === 0) return;
    const next = queue[(queueIndex + 1) % queue.length];
    if (next && next.source === "remote" && next.remoteId) {
      void api.resolveSong(next.remoteId).catch(() => {});
    }
  }, [queue, queueIndex]);

  const playing = !paused && !empty;

  const recordHistory = (track: Track) => {
    setHistory((current) => {
      const next = [
        track,
        ...current.filter((item) => item.key !== track.key),
      ].slice(0, 300);
      saveJSON("nd.history", next);
      return next;
    });
    setStats((current) => {
      const previous = current[track.key];
      const next = {
        ...current,
        [track.key]: {
          track,
          count: (previous?.count ?? 0) + 1,
          last: Date.now(),
        },
      };
      saveJSON("nd.stats", next);
      return next;
    });
  };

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
      void refreshPlayerState();
      setCurrent(track);
      recordHistory(track);
      retryRef.current = 0;
    } catch (err) {
      if (token === playRequest.current) toast(String(err));
    } finally {
      if (token === playRequest.current) setLoadingKey(null);
    }
  };
  playTrackRef.current = playTrack;

  useEffect(() => {
    currentRef.current = current;
  }, [current]);

  const playFromList = (tracks: Track[], index: number) => {
    if (tracks.length === 0) return;
    const safe = Math.min(Math.max(index, 0), tracks.length - 1);
    setQueue(tracks);
    setQueueIndex(safe);
    void playTrack(tracks[safe]);
  };

  const clearHistory = () => {
    setHistory([]);
    setStats({});
    saveJSON("nd.history", []);
    saveJSON("nd.stats", {});
  };

  const removeFromQueue = (index: number) => {
    setQueue((previous) => previous.filter((_, position) => position !== index));
    setQueueIndex((previous) => {
      if (index < previous) return previous - 1;
      if (index === previous) {
        return Math.max(0, Math.min(previous, queue.length - 2));
      }
      return previous;
    });
  };

  const clearQueue = () => {
    setQueue([]);
    setQueueIndex(0);
  };

  const reorderQueue = (from: number, to: number) => {
    setQueue((previous) => {
      if (from === to || from < 0 || from >= previous.length) return previous;
      const next = [...previous];
      const [item] = next.splice(from, 1);
      next.splice(Math.min(Math.max(to, 0), next.length), 0, item);
      return next;
    });
    setQueueIndex((previous) => {
      if (previous === from) return to;
      if (from < previous && to >= previous) return previous - 1;
      if (from > previous && to <= previous) return previous + 1;
      return previous;
    });
  };

  const togglePlay = () => {
    if (!current) {
      const source = queue.length > 0 ? queue : library;
      if (source.length > 0) playFromList(source, 0);
      return;
    }
    if (empty) {
      void playTrack(current);
      return;
    }
    void api.togglePlayback().then(() => refreshPlayerState());
  };

  const cyclePlayMode = () => {
    setPlayMode((mode) =>
      mode === "order"
        ? "loop"
        : mode === "loop"
          ? "single"
          : mode === "single"
            ? "shuffle"
            : "order"
    );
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
    if (currentPlayerState().position > 3) {
      void api.seek(0);
      return;
    }
    if (queue.length === 0) return;
    let index = queueIndex - 1;
    if (index < 0) index = repeat === "all" ? queue.length - 1 : 0;
    setQueueIndex(index);
    void playTrack(queue[index]);
  };

  mediaHandlersRef.current = {
    toggle: togglePlay,
    next: () => nextRef.current(false),
    prev: prevTrack,
    stop: () => {
      void api.stopPlayback();
    },
    seek: (time) => {
      void api.seek(Math.max(0, time)).catch(() => {});
    },
  };

  // 曲目結束、播放錯誤恢復、系統媒體控制與 QQ 登入事件
  useEffect(() => {
    let unlistenEnded: (() => void) | undefined;
    let unlistenError: (() => void) | undefined;
    let unlistenQq: (() => void) | undefined;
    let unlistenMedia: (() => void) | undefined;
    let unlistenTray: (() => void) | undefined;
    let unlistenDevice: (() => void) | undefined;
    void listen("playback-ended", () => nextRef.current(true)).then((fn) => {
      unlistenEnded = fn;
    });
    void listen<string>("player-error", (event) => {
      const track = currentRef.current;
      if (!track || retryRef.current >= 2) {
        retryRef.current = 0;
        toast(event.payload);
        return;
      }
      retryRef.current += 1;
      const resumeAt = currentPlayerState().position;
      toast("播放中斷，正在自動恢復…");
      window.setTimeout(() => {
        void playTrackRef.current(track).then(() => {
          if (resumeAt > 0.5) {
            void api.seek(Math.max(0, resumeAt - 1)).catch(() => {});
          }
        });
      }, 600);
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
    void listen<MediaControlPayload>("media-control", (event) => {
      const payload = event.payload;
      const handlers = mediaHandlersRef.current;
      switch (payload.action) {
        case "play":
          void api
            .getPlayerState()
            .then((state) => {
              if (state.paused && !state.empty) void api.togglePlayback();
            })
            .catch(() => {});
          break;
        case "pause":
          void api
            .getPlayerState()
            .then((state) => {
              if (!state.paused) void api.togglePlayback();
            })
            .catch(() => {});
          break;
        case "toggle":
          handlers.toggle();
          break;
        case "next":
          handlers.next();
          break;
        case "previous":
          handlers.prev();
          break;
        case "stop":
          handlers.stop();
          break;
        case "position":
          if (typeof payload.position === "number") {
            handlers.seek(payload.position);
          }
          break;
        case "seek-by":
          if (typeof payload.delta === "number") {
            handlers.seek(currentPlayerState().position + payload.delta);
          }
          break;
        default:
          break;
      }
    }).then((fn) => {
      unlistenMedia = fn;
    });
    void listen<string>("tray-action", (event) => {
      const handlers = mediaHandlersRef.current;
      if (event.payload === "toggle") handlers.toggle();
      if (event.payload === "next") handlers.next();
    }).then((fn) => {
      unlistenTray = fn;
    });
    void listen<string>("audio-device-changed", () => {
      toast("音訊裝置已變更，已暫停播放");
    }).then((fn) => {
      unlistenDevice = fn;
    });
    return () => {
      unlistenEnded?.();
      unlistenError?.();
      unlistenQq?.();
      unlistenMedia?.();
      unlistenTray?.();
      unlistenDevice?.();
    };
  }, []);

  const changeVolume = (value: number) => {
    setVolume(value);
    setMuted(value === 0);
    saveJSON("nd.volume", value);
    saveJSON("nd.muted", value === 0);
    if (value > 0) lastVolume.current = value;
    void api.setVolume(value).catch(() => {});
  };

  const toggleMute = () => {
    if (muted || volume === 0) {
      const restored = lastVolume.current || 0.8;
      setMuted(false);
      setVolume(restored);
      saveJSON("nd.volume", restored);
      saveJSON("nd.muted", false);
      void api.setVolume(restored).catch(() => {});
    } else {
      lastVolume.current = volume;
      setMuted(true);
      saveJSON("nd.muted", true);
      void api.setVolume(0).catch(() => {});
    }
  };

  // 收藏
  const favoriteSet = useMemo(
    () => new Set(favorites.map((track) => track.key)),
    [favorites]
  );

  const topStats = useMemo(
    () => Object.values(stats).sort((a, b) => b.count - a.count),
    [stats]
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

  const openSongComments = (track: Track) => {
    if (!track.remoteId) return;
    setCommentsTarget({
      title: track.title,
      subtitle: track.artist,
      thread: `R_SO_4_${track.remoteId}`,
    });
  };

  // 搜尋：一次取回歌曲／歌手／專輯／歌單
  const doSearch = async () => {
    const keyword = query.trim();
    if (!keyword) return;
    setView("search");
    setSearching(true);
    setSearchTab("songs");
    try {
      const [songs, artists, albums, playlists] = await Promise.all([
        api.searchSongs(keyword, 50),
        api.searchArtists(keyword, 30),
        api.searchAlbums(keyword, 30),
        api.searchPlaylists(keyword, 30),
      ]);
      setSearchResults(songs.map(remoteToTrack));
      setSearchArtists(artists);
      setSearchAlbums(albums);
      setSearchPlaylists(playlists);
    } catch (err) {
      toast(String(err));
    } finally {
      setSearching(false);
    }
  };

  const openArtist = async (id: number) => {
    setView("artist");
    setArtistDetail(null);
    try {
      setArtistDetail(await api.artistDetail(id));
    } catch (err) {
      toast(String(err));
    }
  };

  const openAlbum = async (id: number) => {
    setView("album");
    setAlbumDetail(null);
    try {
      setAlbumDetail(await api.albumDetail(id));
    } catch (err) {
      toast(String(err));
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

  const artistTracks = useMemo(
    () => artistDetail?.songs.map(remoteToTrack) ?? [],
    [artistDetail]
  );
  const albumTracks = useMemo(
    () => albumDetail?.songs.map(remoteToTrack) ?? [],
    [albumDetail]
  );

  const rankCategories = ["全部", "熱歌", "新歌", "飆升", "原創", "翻唱"];
  const visibleToplists =
    rankCategory === "全部"
      ? toplists
      : toplists.filter((playlist) => playlist.name.includes(rankCategory));

  const likeCurrent = current ? favoriteSet.has(current.key) : false;

  const sectionTitle = (title: string, extra?: string) => (
    <div className="mb-3 flex items-baseline gap-3">
      <h2 className="text-lg font-semibold text-zinc-100">{title}</h2>
      {extra && <span className="text-xs text-zinc-500">{extra}</span>}
    </div>
  );

  const renderMain = () => {
    if (view === "now") {
      // 全屏歌詞開啟時暫停渲染沉浸頁，避免兩個視覺化與歌詞同時輪詢。
      if (lyricsOpen) return <div className="h-full" />;
      return (
        <NowPlayingView
          current={current}
          playing={playing}
          liked={likeCurrent}
          onToggleLike={() => current && toggleFavorite(current)}
          onOpenQueue={() => setQueueOpen(true)}
          onOpenFullscreen={() => {
            setLyricsOpen(true);
            setQueueOpen(false);
          }}
          onSeek={(time) => void api.seek(time).catch(() => {})}
        />
      );
    }

    if (view === "explore") {
      return (
        <div className="space-y-9 p-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-wide text-zinc-100">
                探索
              </h1>
              <p className="mt-1 text-sm text-zinc-500">
                每日推薦、個性化歌單、排行榜與本地專輯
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
                onComments={openSongComments}
              />
            </section>
          )}

          {personalized.length > 0 && (
            <section>
              {sectionTitle("個性化推薦歌單")}
              <PlaylistGrid
                playlists={personalized}
                onSelect={(p) => void openRemote(p)}
              />
            </section>
          )}

          {toplists.length > 0 && (
            <section>
              <div className="mb-3 flex items-center justify-between">
                {sectionTitle("排行榜")}
                <div className="flex gap-1">
                  {rankCategories.map((category) => (
                    <button
                      key={category}
                      onClick={() => setRankCategory(category)}
                      className={`rounded-full px-2.5 py-1 text-xs transition-colors ${
                        rankCategory === category
                          ? "bg-brand text-white"
                          : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white"
                      }`}
                    >
                      {category}
                    </button>
                  ))}
                </div>
              </div>
              <PlaylistGrid
                playlists={visibleToplists}
                onSelect={(p) => void openRemote(p)}
              />
            </section>
          )}

          {newSongs.length > 0 && (
            <section>
              {sectionTitle("新歌推薦", `${newSongs.length} 首`)}
              <SongTable
                tracks={newSongs}
                currentKey={current?.key}
                favorites={favoriteSet}
                loadingKey={loadingKey}
                onPlay={(_, index) => playFromList(newSongs, index)}
                onToggleFavorite={toggleFavorite}
                onAddToPlaylist={setPickTrack}
                onComments={openSongComments}
              />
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
        <div className="p-4 lg:p-6">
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
            onComments={openSongComments}
            emptyText="點右上角「掃描資料夾」加入音樂"
          />
        </div>
      );
    }

    if (view === "favorites") {
      return (
        <div className="p-4 lg:p-6">
          <h1 className="mb-4 text-2xl font-bold text-zinc-100">
            我喜歡的音樂
          </h1>
          <SongTable
            tracks={favorites}
            currentKey={current?.key}
            favorites={favoriteSet}
            loadingKey={loadingKey}
            onPlay={(_, index) => playFromList(favorites, index)}
            onToggleFavorite={toggleFavorite}
            onAddToPlaylist={setPickTrack}
            onComments={openSongComments}
            emptyText="點歌曲右側的愛心收藏"
          />
        </div>
      );
    }

    if (view === "history") {
      const rows =
        historyTab === "recent"
          ? history
          : topStats.slice(0, 100).map((item) => item.track);
      return (
        <div className="p-4 lg:p-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-baseline gap-3">
              <h1 className="text-2xl font-bold text-zinc-100">聆聽紀錄</h1>
              <span className="text-sm text-zinc-500">
                {history.length} 首 · {Object.keys(stats).length} 首有統計
              </span>
            </div>
            <div className="flex items-center gap-2">
              <div className="flex overflow-hidden rounded-full border border-white/10">
                {(
                  [
                    { key: "recent", label: "最近播放" },
                    { key: "top", label: "最常播放" },
                  ] as const
                ).map((item) => (
                  <button
                    key={item.key}
                    onClick={() => setHistoryTab(item.key)}
                    className={`px-3 py-1.5 text-xs transition-colors ${
                      historyTab === item.key
                        ? "bg-brand text-white"
                        : "bg-white/5 text-zinc-400 hover:bg-white/10"
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <button
                onClick={clearHistory}
                disabled={history.length === 0 && topStats.length === 0}
                className="rounded-full bg-white/5 px-4 py-2 text-sm text-zinc-300 transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                清除歷史
              </button>
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="py-16 text-center text-sm text-zinc-600">
              播放過的歌曲會出現在這裡
            </p>
          ) : (
            <div className="space-y-0.5">
              {rows.map((track, index) => {
                const stat = stats[track.key];
                const active = track.key === current?.key;
                return (
                  <button
                    key={`${track.key}-${index}`}
                    onClick={() => playFromList(rows, index)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left transition-colors hover:bg-white/5 ${
                      active ? "bg-brand/10" : ""
                    }`}
                  >
                    <span className="w-6 shrink-0 text-center text-[11px] tabular-nums text-zinc-600">
                      {index + 1}
                    </span>
                    <span className="h-10 w-10 shrink-0 overflow-hidden rounded bg-zinc-800">
                      {track.cover ? (
                        <img
                          src={coverSrc(track.cover)}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className={`truncate text-sm ${
                            active ? "text-brand" : "text-zinc-200"
                          }`}
                        >
                          {track.title}
                        </span>
                        {track.vip && (
                          <span className="shrink-0 rounded border border-amber-400/50 bg-amber-400/10 px-1 text-[10px] leading-4 text-amber-400">
                            VIP
                          </span>
                        )}
                      </span>
                      <span className="block truncate text-[11px] text-zinc-600">
                        {track.artist}
                      </span>
                    </span>
                    <span className="hidden w-24 shrink-0 text-right text-[11px] text-zinc-500 sm:block">
                      {formatPlayedAt(stat?.last)}
                    </span>
                    <span className="w-16 shrink-0 text-right text-[11px] text-zinc-500">
                      {stat ? `${stat.count} 次` : "—"}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      );
    }

    if (view === "collections") {
      return (
        <div className="p-4 lg:p-6">
          <h1 className="mb-4 text-2xl font-bold text-zinc-100">收藏歌單</h1>
          {!account ? (
            <div className="flex h-40 flex-col items-center justify-center gap-3 text-sm text-zinc-600">
              <p>登入網易雲後可查看收藏的歌單</p>
              <button
                onClick={() => setLoginOpen(true)}
                className="rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90"
              >
                登入
              </button>
            </div>
          ) : subscribed.length === 0 ? (
            <p className="py-16 text-center text-sm text-zinc-600">
              尚未收藏任何歌單
            </p>
          ) : (
            <PlaylistGrid
              playlists={subscribed}
              onSelect={(p) => void openRemote(p)}
            />
          )}
        </div>
      );
    }

    if (view === "settings") {
      return (
        <SettingsView
          account={account}
          historyCount={history.length}
          volume={muted ? 0 : volume}
          speed={audioSettings.speed}
          playMode={playMode}
          onVolume={changeVolume}
          onSpeed={(value) =>
            applyAudioSettings({ ...audioSettings, speed: value })
          }
          onPlayMode={setPlayMode}
          onOpenAudio={() => setAudioOpen(true)}
          onOpenLyrics={() => {
            setLyricsOpen(true);
            setQueueOpen(false);
          }}
          onClearHistory={clearHistory}
          onLogin={() => setLoginOpen(true)}
          onLogout={() => void logout()}
        />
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
        <div className="p-4 lg:p-6">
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
            onComments={openSongComments}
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
      const tabs = [
        { id: "songs" as const, label: "單曲", count: searchResults.length },
        { id: "artists" as const, label: "歌手", count: searchArtists.length },
        { id: "albums" as const, label: "專輯", count: searchAlbums.length },
        {
          id: "playlists" as const,
          label: "歌單",
          count: searchPlaylists.length,
        },
      ];
      return (
        <div className="p-4 lg:p-6">
          <h1 className="mb-1 text-2xl font-bold text-zinc-100">搜尋結果</h1>
          <p className="mb-4 text-sm text-zinc-500">
            「{query}」
            {searching ? "搜尋中…" : "可切換單曲／歌手／專輯／歌單"}
          </p>

          <div className="mb-4 flex gap-2">
            {tabs.map((tab) => (
              <button
                key={tab.id}
                onClick={() => setSearchTab(tab.id)}
                className={`rounded-full px-3 py-1.5 text-xs transition-colors ${
                  searchTab === tab.id
                    ? "bg-brand text-white"
                    : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white"
                }`}
              >
                {tab.label} {tab.count}
              </button>
            ))}
          </div>

          {searching ? (
            <div className="flex h-40 items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-brand" />
            </div>
          ) : (
            <>
              {searchTab === "songs" && (
                <SongTable
                  tracks={searchResults}
                  currentKey={current?.key}
                  favorites={favoriteSet}
                  loadingKey={loadingKey}
                  onPlay={(_, index) => playFromList(searchResults, index)}
                  onToggleFavorite={toggleFavorite}
                  onAddToPlaylist={setPickTrack}
                  onComments={openSongComments}
                  emptyText="找不到歌曲"
                />
              )}

              {searchTab === "artists" &&
                (searchArtists.length === 0 ? (
                  <p className="py-16 text-center text-sm text-zinc-600">
                    找不到歌手
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                    {searchArtists.map((artist) => (
                      <button
                        key={artist.id}
                        onClick={() => void openArtist(artist.id)}
                        className="group text-left"
                      >
                        <div className="aspect-square overflow-hidden rounded-xl bg-zinc-800">
                          {artist.avatar ? (
                            <img
                              src={artist.avatar}
                              alt=""
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-600">
                              <UserRound className="h-10 w-10" />
                            </div>
                          )}
                        </div>
                        <p className="mt-2 truncate text-sm text-zinc-200">
                          {artist.name}
                        </p>
                        <p className="text-xs text-zinc-500">
                          {artist.music_size} 首 · {artist.album_size} 張專輯
                        </p>
                      </button>
                    ))}
                  </div>
                ))}

              {searchTab === "albums" &&
                (searchAlbums.length === 0 ? (
                  <p className="py-16 text-center text-sm text-zinc-600">
                    找不到專輯
                  </p>
                ) : (
                  <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5">
                    {searchAlbums.map((album) => (
                      <button
                        key={album.id}
                        onClick={() => void openAlbum(album.id)}
                        className="group text-left"
                      >
                        <div className="aspect-square overflow-hidden rounded-xl bg-zinc-800">
                          {album.cover ? (
                            <img
                              src={album.cover}
                              alt=""
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-zinc-600">
                              <Music2 className="h-8 w-8" />
                            </div>
                          )}
                        </div>
                        <p className="mt-2 truncate text-sm text-zinc-200">
                          {album.name}
                        </p>
                        <p className="truncate text-xs text-zinc-500">
                          {album.artist}
                        </p>
                      </button>
                    ))}
                  </div>
                ))}

              {searchTab === "playlists" &&
                (searchPlaylists.length === 0 ? (
                  <p className="py-16 text-center text-sm text-zinc-600">
                    找不到歌單
                  </p>
                ) : (
                  <PlaylistGrid
                    playlists={searchPlaylists}
                    onSelect={(p) => void openRemote(p)}
                  />
                ))}
            </>
          )}
        </div>
      );
    }

    if (view === "artist") {
      if (!artistDetail) {
        return (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        );
      }
      const { artist } = artistDetail;
      return (
        <div className="p-4 lg:p-6">
          <div className="mb-5 flex items-end gap-5">
            <div className="h-28 w-28 shrink-0 overflow-hidden rounded-full bg-zinc-800">
              {artist.avatar ? (
                <img
                  src={artist.avatar}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-zinc-600">
                  <UserRound className="h-10 w-10" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-bold text-zinc-100">
                {artist.name}
              </h1>
              <p className="mt-1 text-sm text-zinc-500">
                {artist.music_size} 首歌曲 · {artist.album_size} 張專輯
              </p>
              {artist.brief && (
                <p className="mt-1 line-clamp-2 text-xs text-zinc-500">
                  {artist.brief}
                </p>
              )}
            </div>
            <button
              onClick={() => playFromList(artistTracks, 0)}
              disabled={artistTracks.length === 0}
              className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" />
              播放全部
            </button>
          </div>
          <SongTable
            tracks={artistTracks}
            currentKey={current?.key}
            favorites={favoriteSet}
            loadingKey={loadingKey}
            onPlay={(_, index) => playFromList(artistTracks, index)}
            onToggleFavorite={toggleFavorite}
            onAddToPlaylist={setPickTrack}
            onComments={openSongComments}
            emptyText="這位歌手暫時沒有可播放的歌曲"
          />
        </div>
      );
    }

    if (view === "album") {
      if (!albumDetail) {
        return (
          <div className="flex h-full items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-brand" />
          </div>
        );
      }
      const { album } = albumDetail;
      return (
        <div className="p-4 lg:p-6">
          <div className="mb-5 flex items-end gap-5">
            <div className="h-28 w-28 shrink-0 overflow-hidden rounded-xl bg-zinc-800">
              {album.cover ? (
                <img
                  src={album.cover}
                  alt=""
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-zinc-600">
                  <Music2 className="h-9 w-9" />
                </div>
              )}
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-2xl font-bold text-zinc-100">
                {album.name}
              </h1>
              <p className="mt-1 text-sm text-zinc-500">
                {album.artist} · {album.track_count} 首
                {album.publish_time
                  ? ` · ${new Date(album.publish_time).getFullYear()}`
                  : ""}
              </p>
            </div>
            <div className="flex shrink-0 gap-2">
              <button
                onClick={() =>
                  setCommentsTarget({
                    title: album.name,
                    subtitle: "專輯評論",
                    thread: `R_AL_3_${album.id}`,
                  })
                }
                className="flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-sm text-zinc-300 hover:bg-white/10"
              >
                <MessageSquare className="h-4 w-4" />
                評論
              </button>
              <button
                onClick={() => playFromList(albumTracks, 0)}
                disabled={albumTracks.length === 0}
                className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
              >
                <Play className="h-4 w-4 fill-current" />
                播放全部
              </button>
            </div>
          </div>
          <SongTable
            tracks={albumTracks}
            currentKey={current?.key}
            favorites={favoriteSet}
            loadingKey={loadingKey}
            onPlay={(_, index) => playFromList(albumTracks, index)}
            onToggleFavorite={toggleFavorite}
            onAddToPlaylist={setPickTrack}
            onComments={openSongComments}
            emptyText="這張專輯暫時沒有可播放的歌曲"
          />
        </div>
      );
    }

    return (
      <div className="p-4 lg:p-6">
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
              <div className="flex shrink-0 gap-2">
                <button
                  onClick={() =>
                    setCommentsTarget({
                      title: remoteDetail.info.name,
                      subtitle: "歌單評論",
                      thread: `A_PL_0_${remoteDetail.info.id}`,
                    })
                  }
                  className="flex items-center gap-2 rounded-full bg-white/5 px-4 py-2 text-sm text-zinc-300 hover:bg-white/10"
                >
                  <MessageSquare className="h-4 w-4" />
                  評論
                </button>
                <button
                  onClick={() => playFromList(remoteDetail.tracks, 0)}
                  disabled={remoteDetail.tracks.length === 0}
                  className="flex items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-50"
                >
                  <Play className="h-4 w-4 fill-current" />
                  播放全部
                </button>
              </div>
            </div>
            <SongTable
              tracks={remoteDetail.tracks}
              currentKey={current?.key}
              favorites={favoriteSet}
              loadingKey={loadingKey}
              onPlay={(_, index) => playFromList(remoteDetail.tracks, index)}
              onToggleFavorite={toggleFavorite}
              onAddToPlaylist={setPickTrack}
              onComments={openSongComments}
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
    <div
      className={`flex h-screen flex-col overflow-hidden ${
        ui.theme === "black" ? "theme-black bg-black" : "bg-zinc-950"
      } ${ui.animations ? "" : "reduce-motion"}`}
    >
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
            onRemove={removeFromQueue}
            onClear={clearQueue}
            onReorder={reorderQueue}
            onClose={() => setQueueOpen(false)}
          />
        )}
      </div>

      <PlayerBar
        current={current}
        playing={playing}
        loading={loadingKey !== null}
        liked={likeCurrent}
        playMode={playMode}
        volume={volume}
        muted={muted}
        queueOpen={queueOpen}
        lyricsOpen={lyricsOpen}
        onToggleLike={() => current && toggleFavorite(current)}
        onPrev={prevTrack}
        onNext={() => nextRef.current(false)}
        onToggle={togglePlay}
        onCyclePlayMode={cyclePlayMode}
        onOpenAudioSettings={() => setAudioOpen(true)}
        onSeek={(position) => void api.seek(position).catch(() => {})}
        onVolume={changeVolume}
        onToggleMute={toggleMute}
        onToggleQueue={() => {
          setQueueOpen((value) => !value);
          setLyricsOpen(false);
        }}
        onOpenComments={() => {
          if (current) openSongComments(current);
        }}
        commentsEnabled={!!current?.remoteId}
        onToggleLyrics={() => {
          setLyricsOpen((value) => !value);
          setQueueOpen(false);
        }}
      />

      {lyricsOpen && (
        <LyricsPanel
          track={current}
          playing={playing}
          loading={loadingKey !== null}
          liked={likeCurrent}
          volume={volume}
          muted={muted}
          playMode={playMode}
          onToggleLike={() => current && toggleFavorite(current)}
          onPrev={prevTrack}
          onNext={() => nextRef.current(false)}
          onToggle={togglePlay}
          onSeek={(time) => void api.seek(time).catch(() => {})}
          onVolume={changeVolume}
          onToggleMute={toggleMute}
          onCyclePlayMode={cyclePlayMode}
          onClose={() => setLyricsOpen(false)}
        />
      )}

      {/* 對話框 */}
      {loginOpen && (
        <LoginDialog
          onCancel={() => setLoginOpen(false)}
          onPassword={submitLogin}
          onQrSuccess={applyAccount}
          onQqStart={() => api.qqLoginStart()}
        />
      )}

      {(profileOpen || otherProfileUid !== null) && account && (
        <ProfileDialog
          account={account}
          uid={otherProfileUid ?? undefined}
          onCancel={() => {
            setProfileOpen(false);
            setOtherProfileUid(null);
          }}
          onOpenPlaylist={(playlist) => {
            setProfileOpen(false);
            setOtherProfileUid(null);
            void openRemote(playlist);
          }}
          onPlayRank={(tracks, index) => {
            setProfileOpen(false);
            setOtherProfileUid(null);
            playFromList(tracks, index);
          }}
        />
      )}

      {audioOpen && (
        <AudioSettingsDialog
          settings={audioSettings}
          onChange={applyAudioSettings}
          onClose={() => setAudioOpen(false)}
        />
      )}

      {commentsTarget && (
        <CommentsDialog
          target={commentsTarget}
          onClose={() => setCommentsTarget(null)}
          onOpenUser={(uid) => {
            setCommentsTarget(null);
            setOtherProfileUid(uid);
          }}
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
