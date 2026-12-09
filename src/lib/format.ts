import { convertFileSrc } from "@tauri-apps/api/core";

export function fmtTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "00:00";
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** 本地封面走 asset protocol；線上封面直接使用 https。 */
export function coverSrc(cover?: string | null): string {
  if (!cover) return "";
  if (/^https?:\/\//i.test(cover)) return cover;
  try {
    return convertFileSrc(cover);
  } catch {
    return "";
  }
}
