import {
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Minus,
  Music2,
  Plus,
  Sparkles,
} from "lucide-react";
import { useLyrics } from "../lib/lyrics";
import { coverSrc } from "../lib/format";
import { usePlayerState } from "../lib/playerStore";
import {
  LYRIC_COLORS,
  updateUiSettings,
  useUiSettings,
  type LyricColor,
} from "../lib/uiSettings";
import type { Track } from "../types";
import ImmersiveBackground from "./ImmersiveBackground";
import LyricLines from "./LyricLines";
import Visualizer from "./Visualizer";
import VipBadge from "./VipBadge";

interface Props {
  current: Track | null;
  playing: boolean;
  liked: boolean;
  onToggleLike: () => void;
  onOpenQueue: () => void;
  onOpenFullscreen: () => void;
  onSeek: (time: number) => void;
}

/** 沉浸式「正在播放」頁：左側歌曲資訊、右側歌詞與即時視覺化。 */
export default function NowPlayingView({
  current,
  playing,
  liked,
  onToggleLike,
  onOpenQueue,
  onOpenFullscreen,
  onSeek,
}: Props) {
  const settings = useUiSettings();
  const player = usePlayerState();
  const { lyrics, loading, error } = useLyrics(current);
  const color = LYRIC_COLORS[settings.lyricColor];

  return (
    <div className="relative flex h-full min-h-0 overflow-hidden">
      <ImmersiveBackground
        cover={current?.cover}
        blur={settings.backgroundBlur}
        enabled={settings.dynamicBackground}
      />

      <div className="relative z-10 flex min-h-0 w-full flex-col gap-5 overflow-y-auto px-5 py-6 md:px-8 lg:flex-row lg:gap-10 lg:overflow-hidden lg:px-10">
        {/* 歌曲資訊：封面寬度綁定欄寬與視窗高度，維持封面為主視覺 */}
        <aside className="flex shrink-0 items-center gap-4 md:items-end lg:min-h-0 lg:w-[320px] lg:flex-col lg:items-stretch lg:gap-0 lg:overflow-y-auto lg:pr-1 lg:[justify-content:safe_center] xl:w-[380px] 2xl:w-[clamp(380px,17vw,440px)]">
          <div
            key={current?.key ?? "empty"}
            className="animate-cover-in aspect-square h-24 w-24 shrink-0 overflow-hidden rounded-2xl bg-zinc-800 shadow-2xl shadow-black/50 md:h-32 md:w-32 lg:h-auto lg:w-[min(100%,42vh)] lg:self-start"
          >
            {current?.cover ? (
              <img
                src={coverSrc(current.cover)}
                alt=""
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                <Music2 className="h-8 w-8 lg:h-14 lg:w-14" />
              </div>
            )}
          </div>

          <div className="min-w-0 flex-1 lg:mt-6 lg:w-full lg:flex-none">
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="truncate text-lg font-bold leading-tight text-zinc-50 sm:text-xl md:text-2xl lg:text-[clamp(1.625rem,2.2vw,2.5rem)]">
                {current?.title ?? "尚未播放"}
              </h1>
              {current?.vip && <VipBadge />}
            </div>
            <p className="mt-1.5 truncate text-sm text-zinc-300 lg:text-[clamp(0.9375rem,1.1vw,1.1875rem)]">
              {current?.artist ?? "選擇一首歌開始播放"}
            </p>
            {current?.album && (
              <p className="mt-1 truncate text-xs text-zinc-500 lg:text-[clamp(0.8125rem,0.95vw,1rem)]">
                {current.album}
              </p>
            )}
            {current && (
              <div className="mt-4 flex items-center gap-2 lg:mt-5">
                <button
                  onClick={onToggleLike}
                  title={liked ? "取消收藏" : "收藏"}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 transition-colors hover:bg-white/15 lg:h-10 lg:w-10 ${
                    liked ? "text-brand" : "text-zinc-300"
                  }`}
                >
                  <Heart
                    className={`h-4 w-4 ${liked ? "fill-current" : ""}`}
                  />
                </button>
                <button
                  onClick={onOpenQueue}
                  title="播放佇列"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition-colors hover:bg-white/15 lg:h-10 lg:w-10"
                >
                  <ListMusic className="h-4 w-4" />
                </button>
                <button
                  onClick={onOpenFullscreen}
                  title="全屏歌詞"
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-white/10 bg-white/5 text-zinc-300 transition-colors hover:bg-white/15 lg:h-10 lg:w-10"
                >
                  <Maximize2 className="h-4 w-4" />
                </button>
              </div>
            )}
            {settings.visualizer && (
              <div className="mt-5 hidden w-full lg:block">
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-medium uppercase tracking-wider text-zinc-500">
                  <span>即時頻譜</span>
                  {playing && <span className="text-brand">LIVE</span>}
                </div>
                <Visualizer height={44} />
              </div>
            )}
          </div>
        </aside>

        {/* 歌詞 */}
        <section className="flex min-h-[320px] flex-1 flex-col lg:min-h-0">
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 pb-2">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Sparkles className="h-4 w-4 text-brand" />
              歌詞
              {playing && (
                <span className="rounded-full bg-brand/15 px-2 py-0.5 text-[10px] text-brand">
                  播放中
                </span>
              )}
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
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/5 text-zinc-400 hover:bg-white/10"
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
                className="flex h-6 w-6 items-center justify-center rounded-full bg-white/5 text-zinc-400 hover:bg-white/10"
              >
                <Plus className="h-3.5 w-3.5" />
              </button>
              <div className="ml-1 flex items-center gap-1">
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
            </div>
          </div>

          {!current ? (
            <div className="flex flex-1 items-center justify-center text-sm text-zinc-600">
              播放歌曲後顯示歌詞
            </div>
          ) : loading ? (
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
              color={color}
              showTranslation={settings.lyricTranslation}
              animate={settings.lyricAnimation}
              onSeek={onSeek}
            />
          )}
        </section>
      </div>
    </div>
  );
}
