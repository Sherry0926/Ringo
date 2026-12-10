import { Trash2, X } from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "../lib/api";
import type { AudioSettings, CacheStats } from "../types";

const EQ_FREQUENCIES = [
  "31Hz",
  "62Hz",
  "125Hz",
  "250Hz",
  "500Hz",
  "1kHz",
  "2kHz",
  "4kHz",
  "8kHz",
  "16kHz",
];

const EQ_PRESETS: { name: string; gains: number[] }[] = [
  { name: "默認", gains: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { name: "流行", gains: [1.5, 2.5, 1.5, 0.5, 0, 0.5, 1, 2, 2.5, 2] },
  { name: "搖滾", gains: [3, 2.5, 1.5, 0.5, -0.5, -0.5, 0.5, 1.5, 2.5, 3] },
  { name: "低音", gains: [5, 4, 3, 1.5, 0, 0, 0, 0, 0, 0] },
  { name: "人聲", gains: [-1, -1, 0, 1, 2.5, 3, 2, 1, 0, -1] },
  { name: "古典", gains: [2.5, 2, 1.5, 1, 0, 0, 0, 1, 1.5, 2] },
];

const SPEEDS = [0.75, 1, 1.25, 1.5, 2];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

function Switch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button
      onClick={() => onChange(!checked)}
      className={`relative h-5 w-9 shrink-0 rounded-full transition-colors ${
        checked ? "bg-brand" : "bg-zinc-700"
      }`}
      title={checked ? "關閉" : "開啟"}
    >
      <span
        className={`absolute top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

export default function AudioSettingsDialog({
  settings,
  onChange,
  onClose,
}: {
  settings: AudioSettings;
  onChange: (next: AudioSettings) => void;
  onClose: () => void;
}) {
  const [cache, setCache] = useState<CacheStats | null>(null);
  const [clearing, setClearing] = useState(false);
  const [cacheError, setCacheError] = useState("");

  const refreshCache = () => {
    void api
      .cacheStats()
      .then(setCache)
      .catch((err) => setCacheError(String(err)));
  };

  useEffect(() => {
    refreshCache();
  }, []);

  const patch = (part: Partial<AudioSettings>) =>
    onChange({ ...settings, ...part });

  const setBand = (index: number, gain: number) => {
    const gains = settings.eq_gains.slice();
    while (gains.length < EQ_FREQUENCIES.length) gains.push(0);
    gains[index] = gain;
    patch({ eq_gains: gains });
  };

  const clearCache = async () => {
    setClearing(true);
    setCacheError("");
    try {
      await api.clearCache();
      refreshCache();
    } catch (err) {
      setCacheError(String(err));
    } finally {
      setClearing(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="max-h-[min(82vh,calc(100vh_-_1.5rem))] w-[min(560px,calc(100vw_-_2rem))] overflow-y-auto rounded-xl border border-white/10 bg-zinc-900 shadow-2xl">
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-white/10 bg-zinc-900 px-5 py-3">
          <h3 className="min-w-0 truncate text-base font-semibold text-zinc-100">
            播放與音效
          </h3>
          <button
            onClick={onClose}
            title="關閉"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-zinc-500 transition-colors hover:bg-white/10 hover:text-white active:scale-90"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-5 px-5 py-4">
          <section>
            <div className="flex items-center justify-between">
              <span className="text-sm text-zinc-300">播放速度</span>
              <span className="text-sm tabular-nums text-brand">
                {settings.speed.toFixed(2)}x
              </span>
            </div>
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={settings.speed}
              onChange={(event) =>
                patch({ speed: Number(event.target.value) })
              }
              className="brand mt-2 w-full"
            />
            <div className="mt-2 flex gap-2">
              {SPEEDS.map((speed) => (
                <button
                  key={speed}
                  onClick={() => patch({ speed })}
                  className={`rounded px-2 py-1 text-xs transition-colors ${
                    Math.abs(settings.speed - speed) < 0.001
                      ? "bg-brand text-white"
                      : "bg-white/5 text-zinc-400 hover:bg-white/10 hover:text-white"
                  }`}
                >
                  {speed}x
                </button>
              ))}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-zinc-300">音效均衡器</p>
                <p className="text-[11px] text-zinc-600">
                  10 段等化器，調整後立即生效
                </p>
              </div>
              <Switch
                checked={settings.eq_enabled}
                onChange={(value) => patch({ eq_enabled: value })}
              />
            </div>

            <div className="mt-2 flex flex-wrap gap-2">
              {EQ_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  onClick={() =>
                    patch({ eq_gains: preset.gains.slice(), eq_enabled: true })
                  }
                  className="rounded bg-white/5 px-2 py-1 text-xs text-zinc-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  {preset.name}
                </button>
              ))}
            </div>

            <div
              className={`mt-3 space-y-1.5 ${
                settings.eq_enabled ? "" : "pointer-events-none opacity-40"
              }`}
            >
              {EQ_FREQUENCIES.map((label, index) => (
                <div key={label} className="flex items-center gap-3">
                  <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-zinc-500">
                    {label}
                  </span>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={settings.eq_gains[index] ?? 0}
                    onChange={(event) =>
                      setBand(index, Number(event.target.value))
                    }
                    className="brand flex-1"
                  />
                  <span className="w-12 shrink-0 text-right text-[11px] tabular-nums text-zinc-400">
                    {(settings.eq_gains[index] ?? 0).toFixed(1)} dB
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-zinc-300">音量平衡</p>
                <p className="text-[11px] text-zinc-600">
                  依 ReplayGain 標籤平衡不同歌曲音量（無標籤時維持原音量）
                </p>
              </div>
              <Switch
                checked={settings.normalization}
                onChange={(value) => patch({ normalization: value })}
              />
            </div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm text-zinc-300">無縫切換</p>
                <p className="text-[11px] text-zinc-600">
                  切歌時淡出舊曲、淡入新曲，避免爆音與突兀停頓
                </p>
              </div>
              <Switch
                checked={settings.seamless}
                onChange={(value) => patch({ seamless: value })}
              />
            </div>
          </section>

          <section className="rounded-lg bg-white/5 px-3 py-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="text-sm text-zinc-300">離線快取</p>
                <p className="text-[11px] text-zinc-600">
                  {cache
                    ? `${cache.files} 個檔案 · ${formatBytes(cache.bytes)}`
                    : "正在讀取…"}
                </p>
              </div>
              <button
                onClick={() => void clearCache()}
                disabled={clearing}
                className="flex items-center gap-1.5 rounded bg-white/10 px-2.5 py-1.5 text-xs text-zinc-300 transition-colors hover:bg-red-600/80 hover:text-white disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                {clearing ? "清理中…" : "清除快取"}
              </button>
            </div>
            {cacheError && (
              <p className="mt-2 text-[11px] text-amber-400">{cacheError}</p>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
