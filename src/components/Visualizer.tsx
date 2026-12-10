import { useEffect, useRef } from "react";
import { api } from "../lib/api";
import { usePlayerTransport } from "../lib/playerStore";
import { useUiSettings } from "../lib/uiSettings";

interface Props {
  className?: string;
  height?: number;
}

/**
 * 即時頻譜視覺化：資料來自 Rust 音訊執行緒對實際輸出樣本做的分析，
 * 不是模擬資料；關閉時不輪詢、不繪製。
 */
export default function Visualizer({ className = "", height = 56 }: Props) {
  const { visualizer, visualizerStyle, animations } = useUiSettings();
  const { paused, empty } = usePlayerTransport();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const valuesRef = useRef<number[]>([]);
  const playingRef = useRef(false);

  playingRef.current = !paused && !empty;

  useEffect(() => {
    if (!visualizer) return;
    let cancelled = false;
    let frame = 0;
    let last = 0;
    let inFlight = false;

    const render = (values: number[]) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const dpr = window.devicePixelRatio || 1;
      const width = canvas.clientWidth;
      const barHeight = canvas.clientHeight;
      if (width === 0 || barHeight === 0) return;
      if (canvas.width !== Math.round(width * dpr)) {
        canvas.width = Math.round(width * dpr);
        canvas.height = Math.round(barHeight * dpr);
      }
      const context = canvas.getContext("2d");
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, barHeight);

      const count = Math.max(values.length, 16);
      const gradient = context.createLinearGradient(0, barHeight, 0, 0);
      gradient.addColorStop(0, "rgba(127, 29, 29, 0.55)");
      gradient.addColorStop(0.6, "rgba(239, 68, 68, 0.85)");
      gradient.addColorStop(1, "rgba(248, 113, 113, 0.95)");

      if (visualizerStyle === "wave") {
        context.beginPath();
        context.lineWidth = 1.6;
        context.strokeStyle = gradient;
        for (let index = 0; index < count; index += 1) {
          const value = values[index] ?? 0;
          const x = ((index + 0.5) / count) * width;
          const y = barHeight - value * (barHeight - 4) - 2;
          if (index === 0) context.moveTo(x, y);
          else context.lineTo(x, y);
        }
        context.stroke();
        return;
      }

      const gap = count > 64 ? 1 : 2;
      const barWidth = Math.max(1.5, width / count - gap);
      context.fillStyle = gradient;
      for (let index = 0; index < count; index += 1) {
        const value = values[index] ?? 0;
        const bar = Math.max(2, value * (barHeight - 4));
        const x = ((index + 0.5) / count) * width - barWidth / 2;
        context.fillRect(x, barHeight - bar - 1, barWidth, bar);
      }
    };

    const tick = (time: number) => {
      if (cancelled) return;
      frame = requestAnimationFrame(tick);
      if (document.hidden) return;
      if (time - last < 50) return;
      last = time;

      const canvas = canvasRef.current;
      if (!canvas || canvas.clientWidth === 0) return;

      if (!playingRef.current) {
        // 暫停時逐漸收斂到零，避免殘留舊頻譜
        valuesRef.current = valuesRef.current.map((value) =>
          value > 0.01 ? value * 0.82 : 0
        );
        render(valuesRef.current);
        return;
      }
      if (inFlight) return;
      inFlight = true;
      void api
        .spectrum()
        .then((values) => {
          if (cancelled) return;
          valuesRef.current = values;
          render(values);
        })
        .catch(() => {})
        .finally(() => {
          inFlight = false;
        });
    };

    frame = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [visualizer, visualizerStyle, animations]);

  if (!visualizer) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      style={{ height }}
      className={`w-full ${className}`}
    />
  );
}
