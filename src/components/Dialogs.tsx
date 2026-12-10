import {
  KeyRound,
  ListMusic,
  Loader2,
  MessageCircle,
  Music2,
  Plus,
  QrCode,
  RefreshCw,
  UserCircle2,
  X,
} from "lucide-react";
import QRCode from "qrcode";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { api } from "../lib/api";
import { remoteToTrack } from "../types";
import VipBadge from "./VipBadge";
import type {
  AccountInfo,
  ListenRank,
  RemotePlaylist,
  Track,
  UserPlaylist,
  UserProfile,
} from "../types";

function Overlay({
  children,
  onClose,
}: {
  children: ReactNode;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      {children}
    </div>
  );
}

export function NameDialog({
  title,
  initial = "",
  submitLabel = "確定",
  onCancel,
  onSubmit,
}: {
  title: string;
  initial?: string;
  submitLabel?: string;
  onCancel: () => void;
  onSubmit: (name: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  const submit = () => {
    const name = value.trim();
    if (name) onSubmit(name);
  };

  return (
    <Overlay onClose={onCancel}>
      <div className="w-96 rounded-xl border border-white/10 bg-zinc-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
          <button
            onClick={onCancel}
            className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") submit();
            if (e.key === "Escape") onCancel();
          }}
          placeholder="輸入名稱"
          className="h-9 w-full rounded-lg border border-white/10 bg-zinc-800 px-3 text-sm text-zinc-100 outline-none focus:border-brand/70"
        />
        <div className="mt-4 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-lg px-4 py-1.5 text-sm text-zinc-400 hover:bg-white/5"
          >
            取消
          </button>
          <button
            onClick={submit}
            className="rounded-lg bg-brand px-4 py-1.5 text-sm font-medium text-white hover:bg-brand/90"
          >
            {submitLabel}
          </button>
        </div>
      </div>
    </Overlay>
  );
}

export function ConfirmDialog({
  title,
  message,
  onCancel,
  onConfirm,
}: {
  title: string;
  message: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <Overlay onClose={onCancel}>
      <div className="w-96 rounded-xl border border-white/10 bg-zinc-900 p-5 shadow-2xl">
        <h3 className="text-sm font-semibold text-zinc-100">{title}</h3>
        <p className="mt-2 text-sm leading-6 text-zinc-400">{message}</p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="rounded-lg px-4 py-1.5 text-sm text-zinc-400 hover:bg-white/5"
          >
            取消
          </button>
          <button
            onClick={onConfirm}
            className="rounded-lg bg-red-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-red-500"
          >
            刪除
          </button>
        </div>
      </div>
    </Overlay>
  );
}

export function PlaylistPicker({
  playlists,
  onPick,
  onCreate,
  onCancel,
}: {
  playlists: UserPlaylist[];
  onPick: (playlist: UserPlaylist) => void;
  onCreate: () => void;
  onCancel: () => void;
}) {
  return (
    <Overlay onClose={onCancel}>
      <div className="w-96 rounded-xl border border-white/10 bg-zinc-900 p-5 shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-100">加入播放清單</h3>
          <button
            onClick={onCancel}
            className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-64 space-y-1 overflow-y-auto">
          {playlists.length === 0 && (
            <p className="px-2 py-4 text-center text-xs text-zinc-600">
              還沒有播放清單
            </p>
          )}
          {playlists.map((playlist) => (
            <button
              key={playlist.id}
              onClick={() => onPick(playlist)}
              className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm text-zinc-300 hover:bg-white/5"
            >
              <ListMusic className="h-4 w-4 text-zinc-500" />
              <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
              <span className="text-[11px] text-zinc-600">
                {playlist.tracks.length} 首
              </span>
            </button>
          ))}
        </div>

        <button
          onClick={onCreate}
          className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-white/15 py-2 text-sm text-zinc-400 hover:border-brand/60 hover:text-zinc-200"
        >
          <Plus className="h-4 w-4" />
          新建播放清單
        </button>
      </div>
    </Overlay>
  );
}

function QrLoginPanel({ onSuccess }: { onSuccess: (account: AccountInfo) => void }) {
  const [image, setImage] = useState("");
  const [status, setStatus] = useState("正在取得二維碼…");
  const [expired, setExpired] = useState(false);
  const [key, setKey] = useState("");
  const successRef = useRef(onSuccess);
  successRef.current = onSuccess;

  const create = async () => {
    setImage("");
    setExpired(false);
    setKey("");
    setStatus("正在取得二維碼…");
    try {
      const data = await api.qrLoginCreate();
      const url = await QRCode.toDataURL(data.url, {
        width: 220,
        margin: 1,
        color: { dark: "#18181b", light: "#ffffff" },
      });
      setKey(data.key);
      setImage(url);
      setStatus("請使用網易雲音樂 App 掃碼登入");
    } catch (error) {
      setStatus(String(error));
      setExpired(true);
    }
  };

  useEffect(() => {
    void create();
  }, []);

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const timer = window.setInterval(async () => {
      try {
        const state = await api.qrLoginCheck(key);
        if (cancelled) return;
        if (state.code === 800) {
          setStatus("二維碼已失效，請重新整理");
          setExpired(true);
          window.clearInterval(timer);
        } else if (state.code === 801) {
          setStatus("等待掃碼…");
        } else if (state.code === 802) {
          setStatus("已掃碼，請在手機上確認");
        } else if (state.code === 803 && state.account) {
          window.clearInterval(timer);
          successRef.current(state.account);
        }
      } catch {
        // 網路暫時失敗：下一輪自動重試
      }
    }, 2000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [key]);

  return (
    <div className="flex flex-col items-center gap-3 py-2">
      <div className="flex h-[236px] w-[236px] items-center justify-center rounded-xl border border-white/10 bg-white p-2">
        {image ? (
          <img src={image} alt="登入二維碼" className="h-full w-full" />
        ) : (
          <Loader2 className="h-6 w-6 animate-spin text-zinc-400" />
        )}
      </div>
      <p className="text-xs text-zinc-500">{status}</p>
      {expired && (
        <button
          onClick={() => void create()}
          className="flex items-center gap-1 rounded-full bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          重新整理
        </button>
      )}
    </div>
  );
}

export function LoginDialog({
  onCancel,
  onPassword,
  onQrSuccess,
  onQqStart,
}: {
  onCancel: () => void;
  onPassword: (username: string, password: string) => Promise<void>;
  onQrSuccess: (account: AccountInfo) => void;
  onQqStart: () => Promise<void>;
}) {
  const [tab, setTab] = useState<"qr" | "password" | "qq">("qr");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [qqStatus, setQqStatus] = useState("");

  const submitPassword = async () => {
    if (!username.trim() || !password) {
      setError("請輸入帳號與密碼");
      return;
    }
    setLoading(true);
    setError("");
    try {
      await onPassword(username.trim(), password);
    } catch (e) {
      setError(String(e));
    } finally {
      setLoading(false);
    }
  };

  const startQq = async () => {
    setQqStatus("");
    try {
      await onQqStart();
      setQqStatus("已開啟 QQ 授權視窗，完成後會自動登入…");
    } catch (e) {
      setQqStatus(String(e));
    }
  };

  const tabs = [
    { id: "qr" as const, label: "掃碼登入", icon: <QrCode className="h-3.5 w-3.5" /> },
    { id: "password" as const, label: "帳號密碼", icon: <KeyRound className="h-3.5 w-3.5" /> },
    { id: "qq" as const, label: "QQ 快捷", icon: <MessageCircle className="h-3.5 w-3.5" /> },
  ];

  return (
    <Overlay onClose={onCancel}>
      <div className="w-[380px] rounded-xl border border-white/10 bg-zinc-900 p-5 shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="text-sm font-semibold text-zinc-100">登入網易雲音樂</h3>
          <button
            onClick={onCancel}
            className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-black/20 p-1">
          {tabs.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs transition-colors ${
                tab === item.id
                  ? "bg-white/10 text-zinc-100"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>

        {tab === "qr" && <QrLoginPanel onSuccess={onQrSuccess} />}

        {tab === "password" && (
          <div className="space-y-3">
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="手機號 / 信箱"
              className="h-9 w-full rounded-lg border border-white/10 bg-zinc-800 px-3 text-sm text-zinc-100 outline-none focus:border-brand/70"
            />
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void submitPassword();
              }}
              placeholder="密碼"
              className="h-9 w-full rounded-lg border border-white/10 bg-zinc-800 px-3 text-sm text-zinc-100 outline-none focus:border-brand/70"
            />
            {error && <p className="text-xs text-amber-400">{error}</p>}
            <button
              onClick={() => void submitPassword()}
              disabled={loading}
              className="w-full rounded-lg bg-brand py-2 text-sm font-medium text-white hover:bg-brand/90 disabled:opacity-60"
            >
              {loading ? "登入中…" : "登入"}
            </button>
          </div>
        )}

        {tab === "qq" && (
          <div className="space-y-3 py-2 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-white/5 text-zinc-400">
              <MessageCircle className="h-7 w-7" />
            </div>
            <p className="text-xs leading-5 text-zinc-500">
              使用已登入 QQ 的授權視窗完成登入，
              <br />
              不需輸入帳號密碼。
            </p>
            <button
              onClick={() => void startQq()}
              className="w-full rounded-lg bg-brand py-2 text-sm font-medium text-white hover:bg-brand/90"
            >
              開啟 QQ 授權登入
            </button>
            {qqStatus && <p className="text-xs text-zinc-500">{qqStatus}</p>}
          </div>
        )}

        <div className="mt-4 flex items-center justify-between">
          <button
            onClick={() => {
              void api
                .openExternal("https://music.163.com/#/register")
                .catch(() => {});
            }}
            className="text-xs text-zinc-500 underline-offset-2 hover:text-brand hover:underline"
          >
            還沒有帳號？前往網易雲官方註冊
          </button>
          <button
            onClick={onCancel}
            className="rounded-lg px-4 py-1.5 text-sm text-zinc-400 hover:bg-white/5"
          >
            取消
          </button>
        </div>
      </div>
    </Overlay>
  );
}

export function ProfileDialog({
  account,
  uid,
  onCancel,
  onOpenPlaylist,
  onPlayRank,
}: {
  account: AccountInfo;
  uid?: number;
  onCancel: () => void;
  onOpenPlaylist?: (playlist: RemotePlaylist) => void;
  onPlayRank?: (tracks: Track[], index: number) => void;
}) {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<RemotePlaylist[]>([]);
  const [collected, setCollected] = useState<RemotePlaylist[]>([]);
  const [rank, setRank] = useState<ListenRank | null>(null);
  const [rankPeriod, setRankPeriod] = useState<"all" | "week">("all");
  const [tab, setTab] = useState<"created" | "collected" | "rank">("created");

  const targetUid = uid ?? account.uid;
  const isSelf = targetUid === account.uid;
  const ranked = rankPeriod === "all" ? rank?.all ?? [] : rank?.week ?? [];
  const rankTracks = ranked.map((item) => remoteToTrack(item.song));

  useEffect(() => {
    let cancelled = false;
    setProfile(null);
    setError("");
    setTab("created");
    setRankPeriod("all");
    void api
      .userProfile(targetUid)
      .then((value) => {
        if (!cancelled) setProfile(value);
        if (!cancelled && !value) setError("無法取得該用戶的個人檔案");
      })
      .catch((err) => {
        if (!cancelled) setError(String(err));
      });
    void api
      .userPlaylists(targetUid)
      .then((value) => {
        if (cancelled) return;
        // creator_id 才是歌單真正建立者；subscribed 只代表「目前登入者」是否收藏，
        // 不能用來判斷目標用戶的自建歌單。
        setCreated(
          value.filter(
            (item) =>
              !item.special &&
              (item.creator_id
                ? item.creator_id === targetUid
                : !item.subscribed)
          )
        );
        setCollected(
          isSelf
            ? value.filter(
                (item) =>
                  !item.special &&
                  (item.creator_id
                    ? item.creator_id !== targetUid
                    : item.subscribed)
              )
            : []
        );
      })
      .catch(() => {});
    void api
      .listenRank(targetUid)
      .then((value) => {
        if (!cancelled) setRank(value);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [targetUid, isSelf]);

  const avatar = profile?.avatar ?? account.avatar;
  const nickname = profile?.nickname ?? account.nickname;
  const displayUid = profile?.uid ?? targetUid;

  return (
    <Overlay onClose={onCancel}>
      <div className="max-h-[85vh] w-[460px] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-xl border border-white/10 bg-zinc-900 shadow-2xl">
        <div className="relative">
          <div className="relative h-28 overflow-hidden rounded-t-xl bg-gradient-to-r from-brand/40 to-zinc-800">
            {profile?.background && (
              <img
                src={profile.background}
                alt=""
                className="h-full w-full object-cover opacity-60"
              />
            )}
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-zinc-900/90 via-zinc-900/40 to-transparent" />
            <button
              onClick={onCancel}
              className="absolute right-3 top-3 z-30 rounded bg-black/30 p-1 text-zinc-300 hover:bg-black/50 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="absolute left-5 top-[4.5rem] z-30 h-20 w-20 overflow-hidden rounded-full border-4 border-zinc-900 bg-zinc-800 shadow-lg">
            {avatar ? (
              <img src={avatar} alt="" className="h-full w-full object-cover" />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                <UserCircle2 className="h-8 w-8" />
              </div>
            )}
          </div>
        </div>

        <div className="relative z-10 -mt-10 px-5 pb-5">
          <div className="flex h-20 items-center pl-[5.75rem]">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <h3 className="truncate text-lg font-semibold text-zinc-100">
                  {nickname}
                </h3>
                {profile != null && profile.vip_type > 0 && (
                  <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] font-medium text-amber-400">
                    VIP
                  </span>
                )}
              </div>
              <p className="text-xs text-zinc-400">
                UID {displayUid}
                {profile != null && profile.level > 0
                  ? ` · Lv.${profile.level}`
                  : ""}
              </p>
            </div>
          </div>

          {profile?.signature && (
            <p className="mt-4 rounded-lg bg-white/5 px-3 py-2 text-xs leading-5 text-zinc-400">
              {profile.signature}
            </p>
          )}

          {profile != null && (profile.listen_songs > 0 || profile.events > 0) && (
            <p className="mt-3 text-[11px] text-zinc-600">
              累計聽歌 {profile.listen_songs} 首 · 動態 {profile.events} 條
              {profile.create_time > 0
                ? ` · ${new Date(profile.create_time).getFullYear()} 年加入`
                : ""}
            </p>
          )}

          {error && <p className="mt-4 text-xs text-amber-400">{error}</p>}

          <div className="mt-5 grid grid-cols-4 divide-x divide-white/5 rounded-lg bg-white/5 py-3 text-center">
            <div>
              <p className="text-base font-semibold text-zinc-100">
                {profile?.playlist_count ?? "—"}
              </p>
              <p className="text-[11px] text-zinc-500">歌單</p>
            </div>
            <div>
              <p className="text-base font-semibold text-zinc-100">
                {isSelf ? collected.length : profile?.events ?? "—"}
              </p>
              <p className="text-[11px] text-zinc-500">
                {isSelf ? "收藏" : "動態"}
              </p>
            </div>
            <div>
              <p className="text-base font-semibold text-zinc-100">
                {profile?.follows ?? "—"}
              </p>
              <p className="text-[11px] text-zinc-500">關注</p>
            </div>
            <div>
              <p className="text-base font-semibold text-zinc-100">
                {profile?.followers ?? "—"}
              </p>
              <p className="text-[11px] text-zinc-500">粉絲</p>
            </div>
          </div>

          <div className="mt-4 flex gap-4 border-b border-white/5">
            <button
              onClick={() => setTab("created")}
              className={`pb-2 text-xs transition-colors ${
                tab === "created"
                  ? "border-b-2 border-brand text-white"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              {isSelf ? "我的歌單" : "TA 的歌單"} {created.length}
            </button>
            {isSelf && (
              <button
                onClick={() => setTab("collected")}
                className={`pb-2 text-xs transition-colors ${
                  tab === "collected"
                    ? "border-b-2 border-brand text-white"
                    : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                收藏的歌單 {collected.length}
              </button>
            )}
            <button
              onClick={() => setTab("rank")}
              className={`pb-2 text-xs transition-colors ${
                tab === "rank"
                  ? "border-b-2 border-brand text-white"
                  : "text-zinc-500 hover:text-zinc-300"
              }`}
            >
              聽歌排行
            </button>
          </div>

          {tab === "rank" ? (
            <div className="mt-2">
              <div className="mb-2 flex gap-2">
                <button
                  onClick={() => setRankPeriod("all")}
                  className={`rounded px-2 py-1 text-[11px] ${
                    rankPeriod === "all"
                      ? "bg-brand text-white"
                      : "bg-white/5 text-zinc-400 hover:bg-white/10"
                  }`}
                >
                  所有時間
                </button>
                <button
                  onClick={() => setRankPeriod("week")}
                  className={`rounded px-2 py-1 text-[11px] ${
                    rankPeriod === "week"
                      ? "bg-brand text-white"
                      : "bg-white/5 text-zinc-400 hover:bg-white/10"
                  }`}
                >
                  最近一週
                </button>
              </div>
              <div className="max-h-60 space-y-0.5 overflow-y-auto">
                {ranked.map((item, index) => (
                  <button
                    key={`${item.song.id}-${index}`}
                    onClick={() => {
                      onPlayRank?.(rankTracks, index);
                      onCancel();
                    }}
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/5"
                  >
                    <span className="w-5 shrink-0 text-center text-[11px] tabular-nums text-zinc-600">
                      {index + 1}
                    </span>
                    <div className="h-9 w-9 shrink-0 overflow-hidden rounded bg-zinc-800">
                      {item.song.cover ? (
                        <img
                          src={item.song.cover}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center text-zinc-600">
                          <Music2 className="h-4 w-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <p className="truncate text-xs text-zinc-200">
                          {item.song.name}
                        </p>
                        {item.song.vip && <VipBadge />}
                      </div>
                      <p className="truncate text-[10px] text-zinc-600">
                        {item.song.artists}
                      </p>
                    </div>
                    <span className="shrink-0 text-[10px] text-zinc-600">
                      {item.play_count} 次
                    </span>
                  </button>
                ))}
                {ranked.length === 0 && (
                  <p className="py-6 text-center text-[11px] text-zinc-600">
                    暫無聽歌排行資料
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="mt-2 max-h-52 space-y-0.5 overflow-y-auto">
              {(tab === "created" ? created : collected).map((playlist) => (
                <button
                  key={playlist.id}
                  onClick={() => {
                    onOpenPlaylist?.(playlist);
                    onCancel();
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/5"
                >
                  <div className="h-9 w-9 shrink-0 overflow-hidden rounded bg-zinc-800">
                    {playlist.cover ? (
                      <img
                        src={playlist.cover}
                        alt=""
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-zinc-600">
                        <Music2 className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs text-zinc-200">
                      {playlist.name}
                    </p>
                    <p className="text-[10px] text-zinc-600">
                      {playlist.track_count} 首
                    </p>
                  </div>
                </button>
              ))}
              {(tab === "created" ? created : collected).length === 0 && (
                <p className="py-6 text-center text-[11px] text-zinc-600">
                  {tab === "created" ? "尚未建立歌單" : "尚未收藏歌單"}
                </p>
              )}
            </div>
          )}

          {!profile && !error && (
            <p className="mt-3 flex items-center justify-center gap-2 text-xs text-zinc-500">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              正在載入個人檔案…
            </p>
          )}
        </div>
      </div>
    </Overlay>
  );
}
