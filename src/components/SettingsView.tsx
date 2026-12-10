import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  ChevronRight,
  LogOut,
  Maximize2,
  Trash2,
  UserCircle2,
  Zap,
} from "lucide-react";
import { useEffect, useState } from "react";

import { api } from "../lib/api";
import {
  LYRIC_COLORS,
  updateUiSettings,
  useUiSettings,
  type LyricColor,
  type VisualizerStyle,
} from "../lib/uiSettings";
import type { AccountInfo, CacheStats, PlayMode } from "../types";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) {
    return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  }
  return `${(bytes / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

/** 讀取 WebGL 渲染器名稱，用來確認硬體加速是否真的生效。 */
function detectRenderer(): string {
  try {
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl") as WebGLRenderingContext | null;
    if (!gl) return "無 WebGL（可能已停用硬體加速）";
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    const raw = info
      ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    const renderer = String(raw ?? "").trim();
    if (!renderer) return "未知";
    if (/swiftshader|software|basic render/i.test(renderer)) {
      return `軟體渲染（${renderer}）`;
    }
    return renderer;
  } catch {
    return "未知";
  }
}

function Toggle({
  checked,
  label,
  onChange,
}: {
  checked: boolean;
  label: string;
  onChange: (next: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
        checked ? "bg-brand" : "bg-zinc-700"
      }`}
    >
      <span
        className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-5" : "translate-x-0"
        }`}
      />
    </button>
  );
}

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-xl border border-white/5 bg-white/5 p-4">
      <p className="mb-3 text-xs font-semibold uppercase tracking-wider text-zinc-500">
        {title}
      </p>
      {children}
    </section>
  );
}

function Row({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <div className="min-w-0">
        <p className="text-sm text-zinc-300">{title}</p>
        {description && (
          <p className="mt-0.5 text-[11px] leading-5 text-zinc-600">
            {description}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}

export default function SettingsView({
  account,
  historyCount,
  volume,
  speed,
  playMode,
  onVolume,
  onSpeed,
  onPlayMode,
  onOpenAudio,
  onOpenLyrics,
  onClearHistory,
  onLogin,
  onLogout,
}: {
  account: AccountInfo | null;
  historyCount: number;
  volume: number;
  speed: number;
  playMode: PlayMode;
  onVolume: (value: number) => void;
  onSpeed: (value: number) => void;
  onPlayMode: (mode: PlayMode) => void;
  onOpenAudio: () => void;
  onOpenLyrics: () => void;
  onClearHistory: () => void;
  onLogin: () => void;
  onLogout: () => void;
}) {
  const settings = useUiSettings();
  const [cache, setCache] = useState<CacheStats | null>(null);
  const [cacheError, setCacheError] = useState("");
  const [hwAccel, setHwAccel] = useState<boolean | null>(null);
  const [hwPending, setHwPending] = useState(false);
  const [hwRestart, setHwRestart] = useState(false);
  const [hwError, setHwError] = useState("");
  const [renderer] = useState(detectRenderer);
  const [fullscreen, setFullscreen] = useState(false);

  useEffect(() => {
    void api
      .cacheStats()
      .then(setCache)
      .catch((err) => setCacheError(String(err)));
  }, []);

  useEffect(() => {
    void api
      .hardwareAcceleration()
      .then(setHwAccel)
      .catch(() => setHwAccel(true));
  }, []);

  useEffect(() => {
    const win = getCurrentWindow();
    void win.isFullscreen().then(setFullscreen).catch(() => {});
  }, []);

  const toggleFullscreen = async () => {
    try {
      const win = getCurrentWindow();
      const next = !fullscreen;
      await win.setFullscreen(next);
      setFullscreen(next);
    } catch (err) {
      setHwError(String(err));
    }
  };

  const clearCache = async () => {
    setCacheError("");
    try {
      await api.clearCache();
      setCache(await api.cacheStats());
    } catch (err) {
      setCacheError(String(err));
    }
  };

  const toggleHardwareAcceleration = async () => {
    if (hwAccel === null || hwPending) return;
    const next = !hwAccel;
    setHwPending(true);
    setHwError("");
    setHwAccel(next);
    try {
      await api.setHardwareAcceleration(next);
      setHwRestart(true);
    } catch (err) {
      setHwAccel(!next);
      setHwError(String(err));
    } finally {
      setHwPending(false);
    }
  };

  return (
    <div className="p-6">
      <h1 className="mb-5 text-2xl font-bold text-zinc-100">設定</h1>

      <div className="max-w-2xl space-y-4">
        <Section title="帳號">
          {account ? (
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full bg-zinc-800">
                {account.avatar ? (
                  <img
                    src={account.avatar}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-zinc-500">
                    <UserCircle2 className="h-6 w-6" />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm text-zinc-200">
                  {account.nickname}
                </p>
                <p className="text-[11px] text-zinc-500">UID {account.uid}</p>
              </div>
              <button
                onClick={onLogout}
                className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-red-600/80 hover:text-white"
              >
                <LogOut className="h-3.5 w-3.5" />
                登出
              </button>
            </div>
          ) : (
            <div className="flex items-center justify-between">
              <p className="text-sm text-zinc-400">尚未登入網易雲帳號</p>
              <button
                onClick={onLogin}
                className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand/90"
              >
                登入
              </button>
            </div>
          )}
        </Section>

        <Section title="外觀">
          <Row title="主題" description="深色或純黑背景">
            <div className="flex overflow-hidden rounded-lg border border-white/10">
              {(
                [
                  { key: "dark", label: "深色" },
                  { key: "black", label: "純黑" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  onClick={() => updateUiSettings({ theme: item.key })}
                  className={`px-3 py-1.5 text-xs transition-colors ${
                    settings.theme === item.key
                      ? "bg-brand text-white"
                      : "bg-white/5 text-zinc-400 hover:bg-white/10"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </Row>
          <Row
            title="動態背景"
            description="以專輯封面模糊圖與主色調作為背景"
          >
            <Toggle
              checked={settings.dynamicBackground}
              label="動態背景"
              onChange={(next) =>
                updateUiSettings({ dynamicBackground: next })
              }
            />
          </Row>
          <Row title="背景模糊程度" description={`${settings.backgroundBlur}px`}>
            <input
              type="range"
              min={0}
              max={48}
              step={2}
              value={settings.backgroundBlur}
              onChange={(event) =>
                updateUiSettings({
                  backgroundBlur: Number(event.target.value),
                })
              }
              className="brand w-36"
            />
          </Row>
        </Section>

        <Section title="歌詞">
          <Row title="歌詞字級" description={`${settings.lyricFontSize}px`}>
            <input
              type="range"
              min={16}
              max={40}
              step={2}
              value={settings.lyricFontSize}
              onChange={(event) =>
                updateUiSettings({
                  lyricFontSize: Number(event.target.value),
                })
              }
              className="brand w-36"
            />
          </Row>
          <Row title="歌詞顏色">
            <div className="flex items-center gap-2">
              {(Object.keys(LYRIC_COLORS) as LyricColor[]).map((key) => (
                <button
                  key={key}
                  onClick={() => updateUiSettings({ lyricColor: key })}
                  title={key}
                  className={`h-4 w-4 rounded-full border-2 transition-transform hover:scale-110 ${
                    settings.lyricColor === key
                      ? "border-white"
                      : "border-transparent"
                  }`}
                  style={{ backgroundColor: LYRIC_COLORS[key] }}
                />
              ))}
            </div>
          </Row>
          <Row title="顯示中文翻譯">
            <Toggle
              checked={settings.lyricTranslation}
              label="中文翻譯"
              onChange={(next) =>
                updateUiSettings({ lyricTranslation: next })
              }
            />
          </Row>
          <Row title="歌詞動畫" description="平滑滾動與淡入效果">
            <Toggle
              checked={settings.lyricAnimation}
              label="歌詞動畫"
              onChange={(next) => updateUiSettings({ lyricAnimation: next })}
            />
          </Row>
          <Row title="全屏歌詞">
            <button
              onClick={onOpenLyrics}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              進入全屏
            </button>
          </Row>
        </Section>

        <Section title="播放">
          <Row title="預設音量" description={`${Math.round(volume * 100)}%`}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={volume}
              onChange={(event) => onVolume(Number(event.target.value))}
              className="brand w-36"
            />
          </Row>
          <Row title="播放速度">
            <select
              value={speed}
              onChange={(event) => onSpeed(Number(event.target.value))}
              className="rounded-lg border border-white/10 bg-zinc-800 px-2 py-1 text-xs text-zinc-200 focus:outline-none"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((value) => (
                <option key={value} value={value}>
                  {value}x
                </option>
              ))}
            </select>
          </Row>
          <Row title="播放模式">
            <div className="flex flex-wrap justify-end gap-1">
              {(
                [
                  { key: "order", label: "順序" },
                  { key: "loop", label: "循環" },
                  { key: "single", label: "單曲" },
                  { key: "shuffle", label: "隨機" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  onClick={() => onPlayMode(item.key)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] transition-colors ${
                    playMode === item.key
                      ? "bg-brand text-white"
                      : "bg-white/5 text-zinc-400 hover:bg-white/10"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </Row>
          <button
            onClick={onOpenAudio}
            className="mt-1 flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm text-zinc-300 transition-colors hover:bg-white/5"
          >
            <span>
              均衡器、音量平衡與無縫切換
              <span className="mt-0.5 block text-[11px] text-zinc-600">
                這些設定會自動記住並套用到下次播放
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>
        </Section>

        <Section title="介面">
          <Row title="動畫效果" description="關閉後降低低效能裝置的負擔">
            <Toggle
              checked={settings.animations}
              label="動畫效果"
              onChange={(next) => updateUiSettings({ animations: next })}
            />
          </Row>
          <Row title="Audio Visualizer" description="以真實音訊頻譜即時繪製">
            <Toggle
              checked={settings.visualizer}
              label="Audio Visualizer"
              onChange={(next) => updateUiSettings({ visualizer: next })}
            />
          </Row>
          <Row title="視覺化樣式">
            <div className="flex overflow-hidden rounded-lg border border-white/10">
              {(
                [
                  { key: "bars", label: "頻譜柱" },
                  { key: "wave", label: "波形" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  onClick={() =>
                    updateUiSettings({
                      visualizerStyle: item.key as VisualizerStyle,
                    })
                  }
                  className={`px-3 py-1.5 text-xs transition-colors ${
                    settings.visualizerStyle === item.key
                      ? "bg-brand text-white"
                      : "bg-white/5 text-zinc-400 hover:bg-white/10"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </Row>
          <Row title="全螢幕模式">
            <button
              onClick={() => void toggleFullscreen()}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-white/10"
            >
              <Maximize2 className="h-3.5 w-3.5" />
              {fullscreen ? "退出全螢幕" : "進入全螢幕"}
            </button>
          </Row>
        </Section>

        <Section title="效能">
          <div className="flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm text-zinc-300">
                <Zap className="h-4 w-4 shrink-0 text-brand" />
                硬體加速（GPU 渲染）
              </p>
              <p className="mt-1 text-[11px] leading-5 text-zinc-600">
                預設開啟，使用顯示卡分擔畫面渲染以降低 CPU 占用。若畫面異常或
                GPU 占用偏高可關閉，變更後需重新啟動。
              </p>
            </div>
            <button
              role="switch"
              aria-checked={hwAccel ?? true}
              aria-label="硬體加速"
              onClick={() => void toggleHardwareAcceleration()}
              disabled={hwAccel === null || hwPending}
              className={`relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
                hwAccel ? "bg-brand" : "bg-zinc-700"
              }`}
            >
              <span
                className={`absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${
                  hwAccel ? "translate-x-5" : "translate-x-0"
                }`}
              />
            </button>
          </div>
          {hwRestart && (
            <div className="mt-3 flex items-center justify-between gap-3 rounded-lg bg-amber-400/10 px-3 py-2 text-[11px] text-amber-300">
              <span>設定已儲存，重新啟動後生效。</span>
              <button
                onClick={() => void api.restartApp()}
                className="shrink-0 rounded bg-amber-400/20 px-2 py-1 font-medium text-amber-200 transition-colors hover:bg-amber-400/30"
              >
                立即重啟
              </button>
            </div>
          )}
          <p className="mt-2 truncate text-[11px] text-zinc-600" title={renderer}>
            目前渲染器：{renderer}
          </p>
          {hwError && (
            <p className="mt-2 text-[11px] text-amber-400">{hwError}</p>
          )}
        </Section>

        <Section title="播放歷史">
          <div className="flex items-center justify-between">
            <p className="text-sm text-zinc-400">
              已記錄 {historyCount} 首最近播放
            </p>
            <button
              onClick={onClearHistory}
              disabled={historyCount === 0}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-red-600/80 hover:text-white disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清除歷史
            </button>
          </div>
        </Section>

        <Section title="離線快取">
          <div className="flex items-center justify-between">
            <p className="text-sm text-zinc-400">
              {cache
                ? `${cache.files} 個檔案 · ${formatBytes(cache.bytes)}`
                : "正在讀取…"}
            </p>
            <button
              onClick={() => void clearCache()}
              className="flex items-center gap-1.5 rounded-lg bg-white/5 px-3 py-1.5 text-xs text-zinc-300 hover:bg-red-600/80 hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
              清除快取
            </button>
          </div>
          {cacheError && (
            <p className="mt-2 text-[11px] text-amber-400">{cacheError}</p>
          )}
        </Section>

        <Section title="關於">
          <button
            onClick={() =>
              void api
                .openExternal("https://github.com/Sherry0926/Ringo")
                .catch(() => {})
            }
            className="flex w-full items-center justify-between rounded-lg px-2 py-2 text-left text-sm text-zinc-300 transition-colors hover:bg-white/5"
          >
            <span>
              Ringo 0.1.0
              <span className="mt-0.5 block text-[11px] text-zinc-600">
                非官方網易雲音樂桌面播放器（開源專案）
              </span>
            </span>
            <ChevronRight className="h-4 w-4 shrink-0 text-zinc-500" />
          </button>
        </Section>
      </div>
    </div>
  );
}
