import { useSyncExternalStore } from "react";
import type { PlayerState } from "../types";
import { api } from "./api";

/**
 * 播放引擎狀態的外部 store。
 *
 * 原本 App 每 500ms 輪詢一次並 setState，會讓整個頁面（含上千首歌曲列表）
 * 跟著重繪。改由這個 store 管理後，只有真正需要進度條的元件（PlayerBar、
 * 歌詞頁）訂閱高頻更新，App 只訂閱暫停/結束等低頻狀態。
 */

const EMPTY: PlayerState = {
  position: 0,
  duration: 0,
  paused: true,
  empty: true,
  volume: 0.8,
};

const POLL_INTERVAL = 500;
/** 暫停／結束時不需要高頻更新，降低輪詢頻率。 */
const IDLE_INTERVAL = 1200;
/** 視窗隱藏到托盤時不需要更新 UI，降低輪詢頻率以節省 CPU。 */
const HIDDEN_INTERVAL = 4000;

let snapshot: PlayerState = EMPTY;
let transport = {
  paused: true,
  empty: true,
  duration: 0,
};
const listeners = new Set<() => void>();

let timer: number | undefined;
let inFlight = false;

function publish(next: PlayerState) {
  const previous = snapshot;
  if (
    previous.position === next.position &&
    previous.duration === next.duration &&
    previous.paused === next.paused &&
    previous.empty === next.empty &&
    previous.volume === next.volume
  ) {
    return;
  }
  snapshot = next;
  if (
    previous.paused !== next.paused ||
    previous.empty !== next.empty ||
    previous.duration !== next.duration
  ) {
    transport = {
      paused: next.paused,
      empty: next.empty,
      duration: next.duration,
    };
  }
  listeners.forEach((listener) => listener());
}

async function poll() {
  if (inFlight) return;
  inFlight = true;
  try {
    publish(await api.getPlayerState());
  } catch {
    // 引擎尚未就緒或視窗關閉時忽略
  } finally {
    inFlight = false;
  }
}

function schedule() {
  window.clearTimeout(timer);
  const delay = document.hidden
    ? HIDDEN_INTERVAL
    : snapshot.paused || snapshot.empty
      ? IDLE_INTERVAL
      : POLL_INTERVAL;
  timer = window.setTimeout(() => {
    if (listeners.size === 0) {
      stop();
      return;
    }
    void poll();
    schedule();
  }, delay);
}

function onVisibilityChange() {
  if (!document.hidden) void poll();
  schedule();
}

function start() {
  if (timer !== undefined) return;
  void poll();
  schedule();
  document.addEventListener("visibilitychange", onVisibilityChange);
}

function stop() {
  window.clearTimeout(timer);
  timer = undefined;
  document.removeEventListener("visibilitychange", onVisibilityChange);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  start();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) stop();
  };
}

/** 訂閱完整播放狀態（進度條、歌詞高亮用）。 */
export function usePlayerState(): PlayerState {
  return useSyncExternalStore(subscribe, () => snapshot);
}

/** 只訂閱低頻的播放狀態，避免每次進度更新都重繪整個 App。 */
export function usePlayerTransport() {
  return useSyncExternalStore(subscribe, () => transport);
}

/** 讓操作（播放、暫停、拖動進度）後能立即取得最新狀態。 */
export function currentPlayerState(): PlayerState {
  return snapshot;
}

export function refreshPlayerState(): Promise<void> {
  return poll();
}
