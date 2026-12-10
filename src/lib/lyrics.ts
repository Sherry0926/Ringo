import { useEffect, useState } from "react";
import { api } from "./api";
import type { LyricLine, LyricPayload, Track } from "../types";

/** 載入目前歌曲歌詞（線上 API 或本地 .lrc）。 */
export function useLyrics(track: Track | null) {
  const [lyrics, setLyrics] = useState<LyricPayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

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

  return { lyrics, loading, error };
}

/** 目前播放時間對應的歌詞行索引（-1 表示尚未開始）。 */
export function currentLineIndex(lines: LyricLine[], position: number): number {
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
export function translationAt(lines: LyricLine[], time: number): string {
  for (const line of lines) {
    if (Math.abs(line.time - time) <= 0.05) {
      return line.text;
    }
    if (line.time > time + 0.05) {
      break;
    }
  }
  return "";
}
