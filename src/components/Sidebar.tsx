import {
  Bookmark,
  Cloud,
  Compass,
  Disc3,
  Heart,
  History,
  Library,
  ListMusic,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  RefreshCw,
  Settings2,
  Trash2,
  UserCircle2,
} from "lucide-react";
import type { ReactNode } from "react";
import type { AccountInfo, UserPlaylist, ViewKind } from "../types";

interface Props {
  view: ViewKind;
  onNav: (view: ViewKind) => void;
  playlists: UserPlaylist[];
  activePlaylistId: string | null;
  onSelectPlaylist: (id: string) => void;
  onCreatePlaylist: () => void;
  onRenamePlaylist: (playlist: UserPlaylist) => void;
  onDeletePlaylist: (playlist: UserPlaylist) => void;
  account: AccountInfo | null;
  onLogin: () => void;
  onLogout: () => void;
  onProfile: () => void;
  syncing: boolean;
  onSync: () => void;
}

function NavItem({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${
        active
          ? "bg-white/10 font-medium text-white"
          : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
      }`}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

export default function Sidebar(props: Props) {
  const {
    view,
    onNav,
    playlists,
    activePlaylistId,
    onSelectPlaylist,
    onCreatePlaylist,
    onRenamePlaylist,
    onDeletePlaylist,
    account,
    onLogin,
    onLogout,
    onProfile,
    syncing,
    onSync,
  } = props;

  return (
    <aside className="flex w-60 shrink-0 flex-col border-r border-white/5 bg-zinc-900/60">
      <nav className="space-y-1 px-3 pt-4">
        <NavItem
          active={view === "explore"}
          icon={<Compass className="h-4 w-4" />}
          label="探索"
          onClick={() => onNav("explore")}
        />
        <NavItem
          active={view === "now"}
          icon={<Disc3 className="h-4 w-4" />}
          label="正在播放"
          onClick={() => onNav("now")}
        />
        <NavItem
          active={view === "library"}
          icon={<Library className="h-4 w-4" />}
          label="本地音樂庫"
          onClick={() => onNav("library")}
        />
        <NavItem
          active={view === "favorites"}
          icon={<Heart className="h-4 w-4" />}
          label="我喜歡的音樂"
          onClick={() => onNav("favorites")}
        />
        <NavItem
          active={view === "history"}
          icon={<History className="h-4 w-4" />}
          label="聆聽紀錄"
          onClick={() => onNav("history")}
        />
        <NavItem
          active={view === "collections"}
          icon={<Bookmark className="h-4 w-4" />}
          label="收藏歌單"
          onClick={() => onNav("collections")}
        />
        <NavItem
          active={view === "settings"}
          icon={<Settings2 className="h-4 w-4" />}
          label="設定"
          onClick={() => onNav("settings")}
        />
      </nav>

      <div className="mt-6 flex items-center justify-between px-4 pb-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
          播放清單
        </span>
        <div className="flex items-center gap-1">
          <button
            onClick={onSync}
            disabled={!account || syncing}
            title={account ? "與網易雲同步歌單" : "登入後可同步歌單"}
            className="rounded p-1 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
          >
            {syncing ? (
              <Loader2 className="h-4 w-4 animate-spin text-brand" />
            ) : (
              <RefreshCw className="h-4 w-4" />
            )}
          </button>
          <button
            onClick={onCreatePlaylist}
            title="新增播放清單"
            className="rounded p-1 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white"
          >
            <Plus className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 pb-3">
        {playlists.length === 0 && (
          <p className="px-3 py-2 text-xs leading-5 text-zinc-600">
            還沒有播放清單，點右上角 + 建立。
          </p>
        )}
        {playlists.map((playlist) => (
          <div
            key={playlist.id}
            className={`group flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${
              view === "playlist" && activePlaylistId === playlist.id
                ? "bg-white/10 text-white"
                : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            }`}
          >
            <button
              onClick={() => onSelectPlaylist(playlist.id)}
              className="flex min-w-0 flex-1 items-center gap-2 text-left"
            >
              <ListMusic className="h-4 w-4 shrink-0 text-zinc-500" />
              <span className="truncate">{playlist.name}</span>
              {playlist.remoteId != null && (
                <Cloud
                  className={`h-3.5 w-3.5 shrink-0 group-hover:hidden ${
                    playlist.syncError ? "text-amber-500" : "text-brand/70"
                  }`}
                />
              )}
              <span className="ml-auto shrink-0 text-[11px] text-zinc-600 group-hover:hidden">
                {playlist.tracks.length}
              </span>
            </button>
            {!playlist.special && (
              <div className="hidden shrink-0 items-center gap-1 group-hover:flex">
                <button
                  onClick={() => onRenamePlaylist(playlist)}
                  title="重新命名"
                  className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button
                  onClick={() => onDeletePlaylist(playlist)}
                  title="刪除"
                  className="rounded p-1 text-zinc-500 hover:bg-red-600/80 hover:text-white"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
          </div>
        ))}
      </div>

      <div className="border-t border-white/5 p-3">
        {account ? (
          <div className="flex items-center gap-1">
            <button
              onClick={onProfile}
              title="查看個人檔案"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg p-1 text-left transition-colors hover:bg-white/5"
            >
              <div className="h-8 w-8 shrink-0 overflow-hidden rounded-full bg-zinc-800">
                {account.avatar ? (
                  <img
                    src={account.avatar}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-500">
                    <UserCircle2 className="h-6 w-6" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-zinc-200">
                  {account.nickname}
                </p>
                <span className="text-[11px] text-zinc-500">
                  查看個人檔案
                </span>
              </div>
            </button>
            <button
              onClick={onLogout}
              title="登出"
              className="rounded p-1.5 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            onClick={onLogin}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-brand/90 px-3 py-2 text-sm font-medium text-white transition-colors hover:bg-brand"
          >
            登入網易雲
          </button>
        )}
      </div>
    </aside>
  );
}
