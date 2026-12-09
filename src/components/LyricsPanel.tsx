import { Loader2, MicVocal, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { api } from "../lib/api";
import type { LyricLine, LyricPayload, Track } from "../types";

interface Props {
  track: Track | null;
  position: number;
  onSeek: (time: number) => void;
  onClose: () => void;
}

/** 找出目前播放時間對應的歌詞行（index 可能為 -1）。 */
function currentIndex(lines: LyricLine[], position: number): number {
  let index = -1;
  for (let i = 0; i < lines.length; i += 1) {
    if (lines[i].time <= position + 0.15) {
      index = i;
    } else {
      break;
    }
  }
  return index;
}

/** 以時間近似比對翻譯行。 */
function translationAt(lines: LyricLine[], time: number): string {
  let found = "";
  for (const line of lines) {
    if (Math.abs(line.time - time) <= 0.05) {
      return line.text;
    }
    if (line.time > time + 0.05) {
      break;
    }
  }
  return found;
}

export default function LyricsPanel({ track, position, onSeek, onClose }: Props) {
  const [lyrics, setLyrics] = useState<LyricPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const lineRefs = useRef<(HTMLDivElement | null)[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLyrics(null);
    setError("");
    if (!track) return;

    const load = async () => {
      setLoading(true);
      try {
        if (track.source === "remote" && track.remoteId) {
          const payload = await api.songLyric(track.remoteId);
          if (!cancelled) setLyrics(payload);
        } else if (track.path) {
          const payload = await api.localLyric(track.path);
          if (!cancelled) {
            setLyrics(payload ?? { lines: [], translated: [] });
          }
        } else if (!cancelled) {
          setLyrics({ lines: [], translated: [] });
        }
      } catch (err) {
        if (!cancelled) setError(String(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
  }, [track?.key]);

  const index = useMemo(
    () => (lyrics ? currentIndex(lyrics.lines, position) : -1),
    [lyrics, position]
  );

  useEffect(() => {
    lineRefs.current[index]?.scrollIntoView({
      block: "center",
      behavior: "smooth",
    });
  }, [index, track?.key]);

  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-white/5 bg-zinc-900/70">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/5 px-4">
        <div className="flex min-w-0 items-center gap-2 text-sm font-medium text-zinc-200">
          <MicVocal className="h-4 w-4 shrink-0" />
          <span className="truncate">歌詞</span>
          {track && (
            <span className="truncate text-xs font-normal text-zinc-500">
              {track.title}
            </span>
          )}
        </div>
        <button
          onClick={onClose}
          className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
          title="關閉"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-8">
        {!track && (
          <p className="py-16 text-center text-xs text-zinc-600">
            播放歌曲後顯示歌詞
          </p>
        )}

        {track && loading && (
          <div className="flex justify-center py-16">
            <Loader2 className="h-5 w-5 animate-spin text-brand" />
          </div>
        )}

        {track && !loading && error && (
          <p className="py-16 text-center text-xs text-amber-400">{error}</p>
        )}

        {track && !loading && !error && lyrics && lyrics.lines.length === 0 && (
          <p className="py-16 text-center text-xs text-zinc-600">
            暫無歌詞
          </p>
        )}

        {track &&
          !loading &&
          !error &&
          lyrics?.lines.map((line, lineIndex) => {
            const active = lineIndex === index;
            const translation =
              lyrics.translated.length > 0
                ? translationAt(lyrics.translated, line.time)
                : "";
            return (
              <div
                key={`${line.time}-${lineIndex}`}
                ref={(element) => {
                  lineRefs.current[lineIndex] = element;
                }}
                onClick={() => onSeek(line.time)}
                className={`cursor-pointer rounded-md px-2 py-2 text-center text-sm leading-6 transition-colors ${
                  active
                    ? "bg-white/5 font-medium text-brand"
                    : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
                }`}
              >
                <p>{line.text}</p>
                {translation && (
                  <p
                    className={`mt-0.5 text-xs ${
                      active ? "text-brand/80" : "text-zinc-600"
                    }`}
                  >
                    {translation}
                  </p>
                )}
              </div>
            );
          })}
      </div>
    </aside>
  );
}
