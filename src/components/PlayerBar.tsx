import {
  ArrowRight,
  Heart,
  ListMusic,
  Loader2,
  MessageSquare,
  MicVocal,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useState } from "react";
import { coverSrc, fmtTime } from "../lib/format";
import { usePlayerState } from "../lib/playerStore";
import type { PlayMode, Track } from "../types";
import VipBadge from "./VipBadge";

interface Props {
  current: Track | null;
  playing: boolean;
  loading: boolean;
  liked: boolean;
  playMode: PlayMode;
  volume: number;
  muted: boolean;
  queueOpen: boolean;
  lyricsOpen: boolean;
  onToggleLike: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onCyclePlayMode: () => void;
  onOpenAudioSettings: () => void;
  onSeek: (position: number) => void;
  onVolume: (volume: number) => void;
  onToggleMute: () => void;
  onToggleQueue: () => void;
  onToggleLyrics: () => void;
  onOpenComments: () => void;
  commentsEnabled: boolean;
}

export default function PlayerBar(props: Props) {
  const {
    current,
    playing,
    loading,
    liked,
    playMode,
    volume,
    muted,
    queueOpen,
    lyricsOpen,
    onToggleLike,
    onPrev,
    onNext,
    onToggle,
    onCyclePlayMode,
    onOpenAudioSettings,
    onSeek,
    onVolume,
    onToggleMute,
    onToggleQueue,
    onToggleLyrics,
    onOpenComments,
    commentsEnabled,
  } = props;

  const player = usePlayerState();
  const [drag, setDrag] = useState<number | null>(null);
  const max = Math.max(player.duration, current?.duration ?? 0, 1);
  const shown = drag ?? Math.min(player.position, max);

  useEffect(() => {
    setDrag(null);
  }, [current?.key]);

  const commitSeek = () => {
    if (drag !== null) {
      onSeek(drag);
      setDrag(null);
    }
  };

  return (
    <footer className="grid h-20 shrink-0 grid-cols-[1fr_1.5fr_1fr] items-center gap-4 border-t border-white/5 bg-zinc-900 px-4">
      {/* 左側：目前播放 */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-zinc-800 shadow-lg shadow-black/40">
          {current?.cover ? (
            <img
              key={current?.key}
              src={coverSrc(current.cover)}
              alt=""
              className="animate-cover-in h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-600">
              <Music2 className="h-5 w-5" />
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            <p className="truncate text-sm font-semibold text-zinc-50">
              {current?.title ?? "未播放"}
            </p>
            {current?.vip && <VipBadge />}
          </div>
          <p className="truncate text-xs text-zinc-400">
            {current?.artist ?? "選擇一首歌開始播放"}
          </p>
          {current?.album && (
            <p className="truncate text-[10px] text-zinc-600">{current.album}</p>
          )}
        </div>
        {current && (
          <button
            onClick={onToggleLike}
            title={liked ? "取消收藏" : "收藏"}
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
              liked ? "text-brand" : "text-zinc-500"
            }`}
          >
            <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
          </button>
        )}
        <button
          onClick={onToggleQueue}
          title="播放佇列"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
            queueOpen ? "text-brand" : "text-zinc-500"
          }`}
        >
          <ListMusic className="h-4 w-4" />
        </button>
      </div>

      {/* 中央：控制與進度 */}
      <div className="flex min-w-0 flex-col items-center gap-1.5">
        <div className="flex items-center gap-3">
          <button
            onClick={onCyclePlayMode}
            title={
              playMode === "order"
                ? "順序播放（點擊切換）"
                : playMode === "loop"
                  ? "列表循環（點擊切換）"
                  : playMode === "single"
                    ? "單曲循環（點擊切換）"
                    : "隨機播放（點擊切換）"
            }
            className={`transition-colors ${
              playMode === "order"
                ? "text-zinc-500 hover:text-zinc-200"
                : "text-brand"
            }`}
          >
            {playMode === "shuffle" ? (
              <Shuffle className="h-4 w-4" />
            ) : playMode === "single" ? (
              <Repeat1 className="h-4 w-4" />
            ) : playMode === "loop" ? (
              <Repeat className="h-4 w-4" />
            ) : (
              <ArrowRight className="h-4 w-4" />
            )}
          </button>
          <button
            onClick={onPrev}
            title="上一首"
            className="text-zinc-300 transition-colors hover:text-white"
          >
            <SkipBack className="h-5 w-5 fill-current" />
          </button>
          <button
            onClick={onToggle}
            title={playing ? "暫停" : "播放"}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-zinc-950 shadow transition-transform hover:scale-105"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : playing ? (
              <Pause className="h-4 w-4 fill-current" />
            ) : (
              <Play className="ml-0.5 h-4 w-4 fill-current" />
            )}
          </button>
          <button
            onClick={onNext}
            title="下一首"
            className="text-zinc-300 transition-colors hover:text-white"
          >
            <SkipForward className="h-5 w-5 fill-current" />
          </button>
          <button
            onClick={onOpenAudioSettings}
            title="播放與音效設定"
            className="text-zinc-500 transition-colors hover:text-zinc-200"
          >
            <SlidersHorizontal className="h-4 w-4" />
          </button>
        </div>

        <div className="flex w-full max-w-xl items-center gap-2">
          <span className="w-10 shrink-0 text-right text-[11px] tabular-nums text-zinc-500">
            {fmtTime(shown)}
          </span>
          <input
            type="range"
            min={0}
            max={max}
            step={0.1}
            value={shown}
            onChange={(e) => setDrag(Number(e.target.value))}
            onPointerUp={commitSeek}
            onKeyUp={commitSeek}
            onBlur={commitSeek}
            className="brand flex-1"
          />
          <span className="w-10 shrink-0 text-[11px] tabular-nums text-zinc-500">
            {fmtTime(player.duration || current?.duration || 0)}
          </span>
        </div>
      </div>

      {/* 右側：評論、歌詞、佇列與音量 */}
      <div className="flex items-center justify-end gap-3">
        <button
          onClick={onOpenComments}
          disabled={!commentsEnabled}
          title={commentsEnabled ? "查看評論" : "本地歌曲沒有線上評論"}
          className="text-zinc-500 transition-colors hover:text-zinc-200 disabled:opacity-30"
        >
          <MessageSquare className="h-5 w-5" />
        </button>
        <button
          onClick={onToggleLyrics}
          title="歌詞"
          className={`transition-colors ${
            lyricsOpen ? "text-brand" : "text-zinc-500 hover:text-zinc-200"
          }`}
        >
          <MicVocal className="h-5 w-5" />
        </button>
        <button
          onClick={onToggleQueue}
          title="播放佇列"
          className={`transition-colors ${
            queueOpen ? "text-brand" : "text-zinc-500 hover:text-zinc-200"
          }`}
        >
          <ListMusic className="h-5 w-5" />
        </button>
        <button
          onClick={onToggleMute}
          title={muted ? "取消靜音" : "靜音"}
          className="text-zinc-500 transition-colors hover:text-zinc-200"
        >
          {muted || volume === 0 ? (
            <VolumeX className="h-5 w-5" />
          ) : (
            <Volume2 className="h-5 w-5" />
          )}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={muted ? 0 : volume}
          onChange={(e) => onVolume(Number(e.target.value))}
          className="brand w-24"
          title="音量"
        />
      </div>
    </footer>
  );
}
