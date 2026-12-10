import {
  ArrowRight,
  ChevronDown,
  Heart,
  Loader2,
  MicVocal,
  Minus,
  Music2,
  Pause,
  Play,
  Plus,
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
import { useLyrics } from "../lib/lyrics";
import { usePlayerState } from "../lib/playerStore";
import {
  LYRIC_COLORS,
  updateUiSettings,
  useUiSettings,
  type LyricColor,
} from "../lib/uiSettings";
import type { PlayMode, Track } from "../types";
import ImmersiveBackground from "./ImmersiveBackground";
import LyricLines from "./LyricLines";
import Visualizer from "./Visualizer";
import VipBadge from "./VipBadge";

interface Props {
  track: Track | null;
  playing: boolean;
  loading: boolean;
  liked: boolean;
  volume: number;
  muted: boolean;
  playMode: PlayMode;
  onToggleLike: () => void;
  onPrev: () => void;
  onNext: () => void;
  onToggle: () => void;
  onSeek: (time: number) => void;
  onVolume: (volume: number) => void;
  onToggleMute: () => void;
  onCyclePlayMode: () => void;
  onClose: () => void;
}

/** 播放模式對應的提示文字（與底部播放列一致）。 */
const PLAY_MODE_LABEL: Record<PlayMode, string> = {
  order: "順序播放",
  loop: "列表循環",
  single: "單曲循環",
  shuffle: "隨機播放",
};

/** 全屏歌詞：蓋住整個視窗，固定顯示封面／歌名／歌手與精簡播放控制。 */
export default function LyricsPanel({
  track,
  playing,
  loading,
  liked,
  volume,
  muted,
  playMode,
  onToggleLike,
  onPrev,
  onNext,
  onToggle,
  onSeek,
  onVolume,
  onToggleMute,
  onCyclePlayMode,
  onClose,
}: Props) {
  const settings = useUiSettings();
  const player = usePlayerState();
  const { lyrics, loading: loadingLyric, error } = useLyrics(track);
  const [drag, setDrag] = useState<number | null>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  // 切換歌曲時重置拖拽預覽，避免顯示上一首的進度
  useEffect(() => {
    setDrag(null);
  }, [track?.key]);

  const max = Math.max(player.duration, track?.duration ?? 0, 1);
  const shown = drag ?? Math.min(player.position, max);
  const album = track?.album?.trim();

  const commitSeek = () => {
    if (drag !== null) {
      onSeek(drag);
      setDrag(null);
    }
  };

  return (
    <div className="animate-overlay-in fixed inset-0 z-40 flex flex-col bg-zinc-950">
      <ImmersiveBackground
        cover={track?.cover}
        blur={settings.backgroundBlur + 12}
        enabled={settings.dynamicBackground}
      />

      <header className="relative z-10 flex h-12 shrink-0 items-center justify-between gap-3 px-4 md:px-8">
        <div className="flex min-w-0 items-center gap-2 text-xs text-zinc-400">
          <MicVocal className="h-4 w-4 shrink-0" />
          <span>全屏歌詞</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() =>
              updateUiSettings({
                lyricTranslation: !settings.lyricTranslation,
              })
            }
            className={`rounded-full px-2.5 py-1 text-[11px] transition-colors ${
              settings.lyricTranslation
                ? "bg-brand/20 text-brand"
                : "bg-white/5 text-zinc-400 hover:bg-white/10"
            }`}
          >
            翻譯
          </button>
          <button
            onClick={() =>
              updateUiSettings({
                lyricFontSize: Math.max(16, settings.lyricFontSize - 2),
              })
            }
            title="縮小歌詞"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/5 text-zinc-300 hover:bg-white/10"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() =>
              updateUiSettings({
                lyricFontSize: Math.min(40, settings.lyricFontSize + 2),
              })
            }
            title="放大歌詞"
            className="flex h-6 w-6 items-center justify-center rounded-full bg-white/5 text-zinc-300 hover:bg-white/10"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <div className="hidden items-center gap-1 sm:flex">
            {(Object.keys(LYRIC_COLORS) as LyricColor[]).map((key) => (
              <button
                key={key}
                onClick={() => updateUiSettings({ lyricColor: key })}
                title={`歌詞顏色：${key}`}
                className={`h-3.5 w-3.5 rounded-full border transition-transform hover:scale-110 ${
                  settings.lyricColor === key
                    ? "border-white"
                    : "border-transparent"
                }`}
                style={{ backgroundColor: LYRIC_COLORS[key] }}
              />
            ))}
          </div>
          <button
            onClick={onClose}
            title="收起歌詞（Esc）"
            className="ml-1 flex shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
          >
            <ChevronDown className="h-4 w-4" />
            收起
          </button>
        </div>
      </header>

      <div className="relative z-10 flex min-h-0 flex-1 flex-col gap-4 px-5 md:flex-row md:items-stretch md:gap-10 md:px-10 lg:px-16">
        <aside className="flex shrink-0 items-center gap-4 md:w-64 md:flex-col md:items-start md:justify-center lg:w-80">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-zinc-800 shadow-2xl md:h-56 md:w-56 lg:h-64 lg:w-64">
            {track?.cover ? (
              <img
                src={coverSrc(track.cover)}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                <Music2 className="h-6 w-6 md:h-12 md:w-12" />
              </div>
            )}
          </div>
          <div className="min-w-0 md:w-full">
            <div className="flex min-w-0 items-center gap-2">
              <h2 className="truncate text-base font-semibold text-zinc-100 md:text-2xl">
                {track?.title ?? "未播放"}
              </h2>
              {track?.vip && <VipBadge />}
            </div>
            <p className="mt-1 truncate text-xs text-zinc-400 md:text-sm">
              {track?.artist ?? "選擇一首歌開始播放"}
            </p>
            {album && (
              <p className="mt-0.5 hidden truncate text-[11px] text-zinc-500 md:block">
                {album}
              </p>
            )}
            {track && (
              <button
                onClick={onToggleLike}
                title={liked ? "取消收藏" : "收藏"}
                className={`mt-2 flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 text-xs transition-colors hover:bg-white/10 ${
                  liked ? "text-brand" : "text-zinc-400"
                }`}
              >
                <Heart className={`h-3.5 w-3.5 ${liked ? "fill-current" : ""}`} />
                {liked ? "已收藏" : "收藏"}
              </button>
            )}
            <div className="mt-4 hidden md:block">
              <Visualizer height={44} />
            </div>
          </div>
        </aside>

        {loadingLyric ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2 className="h-5 w-5 animate-spin text-brand" />
          </div>
        ) : error ? (
          <p className="flex flex-1 items-center justify-center text-sm text-amber-400">
            {error}
          </p>
        ) : (
          <LyricLines
            lines={lyrics?.lines ?? []}
            translated={lyrics?.translated ?? []}
            position={player.position}
            fontSize={settings.lyricFontSize}
            color={LYRIC_COLORS[settings.lyricColor]}
            showTranslation={settings.lyricTranslation}
            animate={settings.lyricAnimation}
            onSeek={onSeek}
            emptyText={track ? "暫無歌詞" : "播放歌曲後顯示歌詞"}
          />
        )}
      </div>

      <div className="relative z-10 shrink-0 border-t border-white/5 bg-zinc-950/70 px-3 pb-3 pt-2 md:px-10 md:pb-4">
        <div className="mx-auto flex max-w-4xl flex-col gap-2">
          {/* 進度列：拖拽即時預覽時間，放開後跳轉；點擊軌道任意處直接跳轉 */}
          <div className="flex items-center gap-2">
            <span className="w-11 shrink-0 text-right text-[11px] tabular-nums text-zinc-500 md:w-12">
              {fmtTime(shown)}
            </span>
            <input
              type="range"
              min={0}
              max={max}
              step={0.1}
              value={shown}
              aria-label="播放進度"
              onChange={(event) => setDrag(Number(event.target.value))}
              onPointerUp={commitSeek}
              onPointerCancel={() => setDrag(null)}
              onKeyUp={commitSeek}
              onBlur={() => setDrag(null)}
              className="brand touch-range min-w-0 flex-1"
            />
            <span className="w-11 shrink-0 text-[11px] tabular-nums text-zinc-500 md:w-12">
              {fmtTime(player.duration || track?.duration || 0)}
            </span>
          </div>

          {/* 控制區：可換行，行動端熱區維持 44px 以上 */}
          <div className="flex flex-wrap items-center justify-center gap-1 md:gap-3">
            <button
              onClick={onCyclePlayMode}
              title={`${PLAY_MODE_LABEL[playMode]}（點擊切換）`}
              className={`flex h-11 w-11 items-center justify-center rounded-full transition-transform hover:bg-white/10 active:scale-90 md:h-10 md:w-10 ${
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
              className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-300 transition-transform hover:bg-white/10 hover:text-white active:scale-90 md:h-10 md:w-10"
            >
              <SkipBack className="h-5 w-5 fill-current" />
            </button>
            <button
              onClick={onToggle}
              title={playing ? "暫停" : "播放"}
              className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-zinc-950 shadow transition-transform hover:scale-105 active:scale-95 md:h-11 md:w-11"
            >
              {loading ? (
                <Loader2 className="h-5 w-5 animate-spin" />
              ) : playing ? (
                <Pause className="h-5 w-5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-5 w-5 fill-current" />
              )}
            </button>
            <button
              onClick={onNext}
              title="下一首"
              className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-300 transition-transform hover:bg-white/10 hover:text-white active:scale-90 md:h-10 md:w-10"
            >
              <SkipForward className="h-5 w-5 fill-current" />
            </button>
            <div className="flex items-center gap-1 md:gap-2">
              <button
                onClick={onToggleMute}
                title={muted ? "取消靜音" : "靜音"}
                className="flex h-11 w-11 items-center justify-center rounded-full text-zinc-400 transition-transform hover:bg-white/10 hover:text-white active:scale-90 md:h-9 md:w-9"
              >
                {muted ? (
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
                aria-label="音量"
                onChange={(event) => onVolume(Number(event.target.value))}
                className="brand touch-range w-20 md:w-24"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
