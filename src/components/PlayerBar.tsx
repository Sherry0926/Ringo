import {
  Heart,
  ListMusic,
  Loader2,
  MicVocal,
  Music2,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useState } from "react";
import { coverSrc, fmtTime } from "../lib/format";
import type { RepeatMode, Track } from "../types";

interface Props {
  current: Track | null;
  playing: boolean;
  loading: boolean;
  liked: boolean;
  shuffle: boolean;
  repeat: RepeatMode;
  position: number;
  duration: number;
  volume: number;
  muted: boolean;
  queueOpen: boolean;
  lyricsOpen: boolean;
  onToggleLike: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onSeek: (position: number) => void;
  onVolume: (volume: number) => void;
  onToggleMute: () => void;
  onToggleQueue: () => void;
  onToggleLyrics: () => void;
}

export default function PlayerBar(props: Props) {
  const {
    current,
    playing,
    loading,
    liked,
    shuffle,
    repeat,
    position,
    duration,
    volume,
    muted,
    queueOpen,
    lyricsOpen,
    onToggleLike,
    onPrev,
    onNext,
    onToggle,
    onToggleShuffle,
    onCycleRepeat,
    onSeek,
    onVolume,
    onToggleMute,
    onToggleQueue,
    onToggleLyrics,
  } = props;

  const [drag, setDrag] = useState<number | null>(null);
  const max = Math.max(duration, current?.duration ?? 0, 1);
  const shown = drag ?? Math.min(position, max);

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
    <footer className="grid h-20 shrink-0 grid-cols-[1fr_1.5fr_1fr] items-center gap-4 border-t border-white/5 bg-zinc-900/80 px-4 backdrop-blur-md">
      {/* 左側：目前播放 */}
      <div className="flex min-w-0 items-center gap-3">
        <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-zinc-800 shadow">
          {current?.cover ? (
            <img
              src={coverSrc(current.cover)}
              alt=""
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-zinc-600">
              <Music2 className="h-5 w-5" />
            </div>
          )}
        </div>
        <div className="min-w-0">
          <p className="truncate text-sm font-medium text-zinc-100">
            {current?.title ?? "未播放"}
          </p>
          <p className="truncate text-xs text-zinc-500">
            {current?.artist ?? "選擇一首歌開始播放"}
          </p>
        </div>
        {current && (
          <button
            onClick={onToggleLike}
            title={liked ? "取消收藏" : "收藏"}
            className={`ml-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
              liked ? "text-brand" : "text-zinc-500"
            }`}
          >
            <Heart className={`h-4 w-4 ${liked ? "fill-current" : ""}`} />
          </button>
        )}
      </div>

      {/* 中央：控制與進度 */}
      <div className="flex min-w-0 flex-col items-center gap-1.5">
        <div className="flex items-center gap-3">
          <button
            onClick={onToggleShuffle}
            title="隨機播放"
            className={`transition-colors ${
              shuffle ? "text-brand" : "text-zinc-500 hover:text-zinc-200"
            }`}
          >
            <Shuffle className="h-4 w-4" />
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
            onClick={onCycleRepeat}
            title="循環模式"
            className={`transition-colors ${
              repeat === "off"
                ? "text-zinc-500 hover:text-zinc-200"
                : "text-brand"
            }`}
          >
            {repeat === "one" ? (
              <Repeat1 className="h-4 w-4" />
            ) : (
              <Repeat className="h-4 w-4" />
            )}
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
            {fmtTime(duration || current?.duration || 0)}
          </span>
        </div>
      </div>

      {/* 右側：歌詞、佇列與音量 */}
      <div className="flex items-center justify-end gap-3">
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
