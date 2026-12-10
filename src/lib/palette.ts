import { useEffect, useState } from "react";
import { coverSrc } from "./format";

export interface Palette {
  primary: [number, number, number];
  secondary: [number, number, number];
}

const FALLBACK: Palette = {
  primary: [194, 12, 12],
  secondary: [24, 24, 27],
};

function toRgb(value: number) {
  return Math.max(0, Math.min(255, Math.round(value)));
}

/** 從專輯封面取出主要色彩；跨網域读取失败时回退到品牌红。 */
export function useCoverPalette(cover?: string | null): Palette {
  const [palette, setPalette] = useState<Palette>(FALLBACK);

  useEffect(() => {
    if (!cover) {
      setPalette(FALLBACK);
      return;
    }
    let cancelled = false;
    const image = new Image();
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (cancelled) return;
      try {
        const size = 24;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const context = canvas.getContext("2d", { willReadFrequently: true });
        if (!context) throw new Error("canvas unavailable");
        context.drawImage(image, 0, 0, size, size);
        const data = context.getImageData(0, 0, size, size).data;
        let r = 0;
        let g = 0;
        let b = 0;
        let total = 0;
        for (let index = 0; index < data.length; index += 4) {
          if (data[index + 3] < 128) continue;
          const red = data[index];
          const green = data[index + 1];
          const blue = data[index + 2];
          const max = Math.max(red, green, blue);
          const min = Math.min(red, green, blue);
          if (max < 24) continue;
          // 偏向有彩度的像素，避免整張圖被灰黑色支配
          const weight = (max - min) / 255 + 0.25;
          r += red * weight;
          g += green * weight;
          b += blue * weight;
          total += weight;
        }
        if (!total) throw new Error("no color");
        const primary: [number, number, number] = [
          toRgb(r / total),
          toRgb(g / total),
          toRgb(b / total),
        ];
        const secondary: [number, number, number] = [
          toRgb(primary[0] * 0.28),
          toRgb(primary[1] * 0.28),
          toRgb(primary[2] * 0.3),
        ];
        if (!cancelled) setPalette({ primary, secondary });
      } catch {
        if (!cancelled) setPalette(FALLBACK);
      }
    };
    image.onerror = () => {
      if (!cancelled) setPalette(FALLBACK);
    };
    image.src = coverSrc(cover);
    return () => {
      cancelled = true;
    };
  }, [cover]);

  return palette;
}

export function rgba(
  color: [number, number, number],
  alpha: number
): string {
  return `rgba(${color[0]}, ${color[1]}, ${color[2]}, ${alpha})`;
}
