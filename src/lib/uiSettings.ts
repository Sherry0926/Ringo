import { useSyncExternalStore } from "react";
import { loadJSON, saveJSON } from "./storage";

export type LyricColor = "white" | "brand" | "amber" | "sky";
export type VisualizerStyle = "bars" | "wave";

export interface UiSettings {
  theme: "dark" | "black";
  dynamicBackground: boolean;
  /** 背景模糊程度（px） */
  backgroundBlur: number;
  /** 歌詞字級（px） */
  lyricFontSize: number;
  lyricColor: LyricColor;
  lyricTranslation: boolean;
  lyricAnimation: boolean;
  animations: boolean;
  visualizer: boolean;
  visualizerStyle: VisualizerStyle;
}

export const LYRIC_COLORS: Record<LyricColor, string> = {
  white: "#fafafa",
  brand: "#f26b6b",
  amber: "#fbbf24",
  sky: "#7dd3fc",
};

export const DEFAULT_UI_SETTINGS: UiSettings = {
  theme: "dark",
  dynamicBackground: true,
  backgroundBlur: 28,
  lyricFontSize: 22,
  lyricColor: "white",
  lyricTranslation: true,
  lyricAnimation: true,
  animations: true,
  visualizer: false,
  visualizerStyle: "bars",
};

const STORAGE_KEY = "nd.ui";

function sanitize(raw: Partial<UiSettings>): UiSettings {
  const merged = { ...DEFAULT_UI_SETTINGS, ...raw };
  return {
    ...merged,
    theme: merged.theme === "black" ? "black" : "dark",
    dynamicBackground: !!merged.dynamicBackground,
    backgroundBlur: Math.min(48, Math.max(0, Number(merged.backgroundBlur) || 0)),
    lyricFontSize: Math.min(40, Math.max(16, Number(merged.lyricFontSize) || 22)),
    lyricColor:
      merged.lyricColor in LYRIC_COLORS ? merged.lyricColor : "white",
    lyricTranslation: !!merged.lyricTranslation,
    lyricAnimation: !!merged.lyricAnimation,
    animations: !!merged.animations,
    visualizer: !!merged.visualizer,
    visualizerStyle: merged.visualizerStyle === "wave" ? "wave" : "bars",
  };
}

let settings: UiSettings = sanitize(
  loadJSON<Partial<UiSettings>>(STORAGE_KEY, {})
);
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useUiSettings(): UiSettings {
  return useSyncExternalStore(subscribe, () => settings);
}

export function getUiSettings(): UiSettings {
  return settings;
}

export function updateUiSettings(patch: Partial<UiSettings>) {
  settings = sanitize({ ...settings, ...patch });
  saveJSON(STORAGE_KEY, settings);
  listeners.forEach((listener) => listener());
}
