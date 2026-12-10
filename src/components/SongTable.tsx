import {
  Heart,
  Loader2,
  MessageSquare,
  Music2,
  Play,
  Plus,
  Trash2,
} from "lucide-react";
import { coverSrc, fmtTime } from "../lib/format";
import type { Track } from "../types";
import VipBadge from "./VipBadge";

interface Props {
  tracks: Track[];
  currentKey?: string | null;
  favorites: Set<string>;
  loadingKey?: string | null;
  onPlay: (track: Track, index: number) => void;
  onToggleFavorite: (track: Track) => void;
  onAddToPlaylist?: (track: Track) => void;
  onComments?: (track: Track) => void;
  onRemove?: (track: Track) => void;
  emptyText?: string;
}

export default function SongTable({
  tracks,
  currentKey,
  favorites,
  loadingKey,
  onPlay,
  onToggleFavorite,
  onAddToPlaylist,
  onComments,
  onRemove,
  emptyText = "這裡還沒有歌曲",
}: Props) {
  if (tracks.length === 0) {
    return (
      <div className="flex h-40 flex-col items-center justify-center gap-2 text-sm text-zinc-600">
        <Music2 className="h-8 w-8" />
        {emptyText}
      </div>
    );
  }

  return (
    <div className="w-full">
      <div className="grid grid-cols-[48px_minmax(0,1fr)_180px_120px_58px_104px] items-center gap-2 border-b border-white/5 px-3 pb-2 text-[11px] uppercase tracking-wider text-zinc-500">
        <span className="text-center">#</span>
        <span>歌名 / 歌手</span>
        <span>專輯</span>
        <span>時長</span>
        <span />
        <span />
      </div>

      {tracks.map((track, index) => {
        const active = track.key === currentKey;
        const liked = favorites.has(track.key);
        const loading = track.key === loadingKey;
        return (
          <div
            key={track.key}
            onDoubleClick={() => onPlay(track, index)}
            className={`group grid grid-cols-[48px_minmax(0,1fr)_180px_120px_58px_104px] items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors ${
              active ? "bg-white/10" : "hover:bg-white/5"
            }`}
          >
            <div className="flex h-6 items-center justify-center text-xs text-zinc-500">
              {loading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
              ) : (
                <>
                  <span className="group-hover:hidden">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <button
                    onClick={() => onPlay(track, index)}
                    className="hidden text-zinc-200 group-hover:block"
                    title="播放"
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </button>
                </>
              )}
            </div>

            <div className="flex min-w-0 items-center gap-3">
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded bg-zinc-800">
                {track.cover ? (
                  <img
                    src={coverSrc(track.cover)}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-600">
                    <Music2 className="h-4 w-4" />
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <div className="flex min-w-0 items-center gap-1.5">
                  <p
                    className={`truncate font-medium ${
                      active ? "text-brand" : "text-zinc-100"
                    }`}
                  >
                    {track.title}
                  </p>
                  {track.vip && <VipBadge />}
                </div>
                <p className="truncate text-xs text-zinc-500">{track.artist}</p>
              </div>
            </div>

            <span className="truncate text-xs text-zinc-500">
              {track.album || "—"}
            </span>
            <span className="text-xs tabular-nums text-zinc-500">
              {fmtTime(track.duration)}
            </span>

            <button
              onClick={() => onToggleFavorite(track)}
              title={liked ? "取消收藏" : "收藏"}
              className={`flex h-7 w-7 items-center justify-center rounded transition-colors hover:bg-white/10 ${
                liked ? "text-brand" : "text-zinc-600"
              }`}
            >
              <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
            </button>

            <div className="flex items-center justify-end gap-1">
              {onComments && track.source === "remote" && (
                <button
                  onClick={() => onComments(track)}
                  title="查看評論"
                  className="flex h-7 w-7 items-center justify-center rounded text-zinc-600 transition-colors hover:bg-white/10 hover:text-zinc-200"
                >
                  <MessageSquare className="h-4 w-4" />
                </button>
              )}
              {onAddToPlaylist && (
                <button
                  onClick={() => onAddToPlaylist(track)}
                  title="加入播放清單"
                  className="flex h-7 w-7 items-center justify-center rounded text-zinc-600 transition-colors hover:bg-white/10 hover:text-zinc-200"
                >
                  <Plus className="h-4 w-4" />
                </button>
              )}
              {onRemove && (
                <button
                  onClick={() => onRemove(track)}
                  title="從清單移除"
                  className="flex h-7 w-7 items-center justify-center rounded text-zinc-600 transition-colors hover:bg-red-600/80 hover:text-white"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
