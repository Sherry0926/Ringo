import { useEffect, useMemo, useRef } from "react";
import { currentLineIndex, translationAt } from "../lib/lyrics";
import type { LyricLine } from "../types";

interface Props {
  lines: LyricLine[];
  translated: LyricLine[];
  position: number;
  fontSize: number;
  /** 目前歌詞顏色（hex） */
  color: string;
  showTranslation: boolean;
  animate: boolean;
  onSeek?: (time: number) => void;
  className?: string;
  emptyText?: string;
}

/** 可重用的歌詞列表：自動高亮、平滑滾動、點擊跳轉與中英層級。 */
export default function LyricLines({
  lines,
  translated,
  position,
  fontSize,
  color,
  showTranslation,
  animate,
  onSeek,
  className = "",
  emptyText = "暫無歌詞",
}: Props) {
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const index = useMemo(
    () => currentLineIndex(lines, position),
    [lines, position]
  );

  useEffect(() => {
    if (index < 0) return;
    const reduceMotion =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    refs.current[index]?.scrollIntoView({
      block: "center",
      behavior: animate && !reduceMotion ? "smooth" : "auto",
    });
  }, [index, animate]);

  return (
    <div className={`min-h-0 flex-1 overflow-y-auto ${className}`}>
      <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center px-2 py-10">
        {lines.length === 0 && (
          <p className="py-16 text-center text-sm text-zinc-600">
            {emptyText}
          </p>
        )}
        {lines.map((line, lineIndex) => {
          const active = lineIndex === index;
          const translation = showTranslation
            ? translationAt(translated, line.time)
            : "";
          return (
            <div
              key={`${line.time}-${lineIndex}`}
              ref={(element) => {
                refs.current[lineIndex] = element;
              }}
              onClick={() => onSeek?.(line.time)}
              style={{
                fontSize: active ? fontSize * 1.08 : fontSize,
                lineHeight: 1.65,
                color: active ? color : undefined,
              }}
              className={`${
                onSeek ? "cursor-pointer" : ""
              } rounded-lg px-3 py-2 text-center ${
                active
                  ? "font-semibold"
                  : "text-zinc-500 hover:text-zinc-300"
              } ${
                animate
                  ? "transition-all duration-300 ease-out hover:bg-white/5"
                  : ""
              }`}
            >
              <p className="whitespace-pre-wrap">{line.text}</p>
              {translation && (
                <p
                  className="mt-1 text-zinc-400"
                  style={{
                    fontSize: Math.max(12, fontSize * 0.62),
                    opacity: active ? 0.85 : 0.55,
                  }}
                >
                  {translation}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
