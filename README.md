# Ringo

> A modern NetEase Cloud Music desktop player built with Tauri 2, React and Rust.

Ringo is an unofficial, work-in-progress desktop client focused on immersive
playback, lossless-first audio and a polished dark UI. It is intended for
learning and personal use only.

[中文說明](#中文說明) · [Features](#features) · [Tech Stack](#tech-stack) · [Getting Started](#getting-started) · [Disclaimer](#disclaimer)

## Features

### Music & Library

- Local library scan (FLAC / MP3 / M4A and more) with title, artist, album and cover metadata.
- NetEase Cloud Music integration: search, playlists, daily recommendations, albums, artists and comments.
- Playlist management with bidirectional sync to NetEase Cloud Music (snapshot diffing, conflict merge and retry).
- Three sign-in methods: QR code, account/password and QQ quick login.
- User profiles: avatar, level, signature, playlists, following and follower counts.

### Playback

- Lossless-first source selection with automatic fallback to the highest available bitrate.
- Background prefetch decoding to reduce stutter when switching tracks or windows.
- Audio settings: 10-band equalizer, playback speed, ReplayGain-style normalization and seamless track transition.
- Native media integration: Windows SMTC / media keys and system tray controls.
- Queue panel with drag-to-reorder, remove, clear and current-track highlighting.
- Four play modes: order, list loop, single loop and shuffle.

### Immersive UI

- Dedicated **Now Playing** view with a large cover, clear title/artist/album hierarchy, favorite, queue and fullscreen lyrics entries.
- Dynamic background built from a blurred cover plus a dominant color extracted on a canvas, with a brand-red fallback when the image is CORS-restricted.
- Dark and pure-black themes, adjustable background blur and reduce-motion support.
- Audio Visualizer driven by **real audio samples** tapped from the Rust output pipeline (Goertzel spectrum analysis on a dedicated thread), with bar and wave styles.
- VIP badges for tracks that require a VIP account, shown consistently across song lists, queue, player bar and lyrics views.

### Lyrics

- Online lyrics and local `.lrc` files, with Chinese translation.
- Per-line highlight synced to playback position and smooth auto-centering.
- Click any lyric line to seek to its timestamp.
- Fullscreen lyrics mode with:
  - draggable progress bar (live preview, seek on release, click-to-seek);
  - `MM:SS` current time and duration;
  - previous / play-pause / next controls with boundary handling;
  - volume slider and mute toggle (persisted);
  - play mode cycle with distinct icons and tooltips;
  - fixed bottom control bar and 44×44 px touch targets on mobile.

### Insights & Settings

- Listening history with recent plays, play counts, last-played time and most-played ranking.
- Settings panel covering appearance, lyrics, playback and interface:
  - theme (dark / pure black), dynamic background, background blur;
  - lyric font size, color, translation and animation;
  - volume, playback speed and play mode;
  - animations, Audio Visualizer style and window fullscreen.
- Hardware acceleration is **enabled by default** and can be disabled in Settings (requires restart); the current WebGL renderer is displayed for verification.

### Performance

- Player state is published through a small external store, so only the components that need progress updates re-render.
- Adaptive polling intervals (playing / paused / window hidden) and reduced idle wake-ups in the Rust audio loop.
- Spectrum analysis runs off the audio thread; visualization only polls while enabled and playing.
- No permanent `backdrop-filter` surfaces; animations respect `prefers-reduced-motion`.

## Tech Stack

| Layer            | Technology                          |
| ---------------- | ----------------------------------- |
| Desktop shell    | Tauri 2                             |
| Backend          | Rust, rodio, lofty, reqwest         |
| Frontend         | React 19, TypeScript, Vite 6        |
| Styling          | Tailwind CSS 3, Lucide Icons        |
| State / storage  | React hooks, Tauri commands, `localStorage` |

## Project Structure

```
src/                 React frontend (views, components, stores)
src-tauri/           Rust backend (audio engine, NetEase API, media, tray)
src-tauri/src/audio.rs       rodio playback, prefetch, EQ, spectrum tap
src-tauri/src/netease.rs     NetEase weapi client and data mapping
src-tauri/src/graphics.rs    hardware acceleration setting
src/components/      UI components (Now Playing, lyrics, queue, settings...)
src/lib/             API wrapper, player store, lyrics/palette helpers
```

## Getting Started

### Prerequisites

- Node.js 18+
- Rust stable toolchain
- Windows: WebView2 Runtime (usually preinstalled on Windows 10/11)

### Development

```bash
npm install
npm run tauri dev
```

### Build

```bash
npm run tauri build
```

### Checks

```bash
npm run build          # TypeScript check + frontend production build
cd src-tauri
cargo test --lib       # Rust unit tests
```

## Known Limitations

- NetEase endpoints are unofficial and may change without notice.
- Dominant color extraction depends on the cover CDN allowing canvas reads; Ringo falls back to the brand red otherwise.
- Disabling hardware acceleration requires an app restart.
- Some pages and features are still under active development.

## Disclaimer

This is a personal learning project and is not affiliated with NetEase Cloud
Music. All music, artwork and trademarks belong to their respective owners.

---

# 中文說明

> 以 Tauri 2 + React + Rust 打造的網易雲音樂桌面播放器（開發中）。

Ringo 是一個非官方桌面客戶端，重點放在沉浸式播放體驗、無損優先音質與現代化深色介面，僅供學習與個人使用。

## 主要功能

- **音樂與內容**：本地音樂庫掃描；網易雲搜尋、歌單、每日推薦、專輯、歌手與評論；歌單雙向同步；掃碼／帳密／QQ 三種登入；個人檔案。
- **播放**：無損優先與最高可用音質回退、預解碼緩衝、10 段等化器、播放速度、音量平衡、無縫切換、Windows 媒體控制與系統托盤；播放佇列支援拖曳排序、移除與清空。
- **沉浸式介面**：獨立「正在播放」頁、以封面模糊圖與主色調構成的動態背景、深色／純黑主題、可調模糊度、真實音訊頻譜視覺化（頻譜柱／波形）。
- **歌詞**：線上歌詞與本地 `.lrc`、中文翻譯、逐行高亮與自動置中、點擊歌詞跳轉；全屏歌詞頁提供完整播放控制（進度拖拽預覽與點擊跳轉、時間顯示、上下首、音量與靜音、播放模式、固定底部控制列、行動端 44px 熱區）。
- **其他**：VIP 歌曲標註、聆聽紀錄（次數／最近時間／最常播放）、完整設定面板（外觀、歌詞、播放、介面、效能）。
- **效能**：播放狀態選擇性訂閱、自適應輪詢、頻譜分析移出音訊執行緒、硬體加速預設開啟且可關閉（需重啟）。

## 開發

```bash
npm install
npm run tauri dev
```

打包：`npm run tauri build`

檢查：`npm run build`、`cd src-tauri && cargo test --lib`

## 免責聲明

本專案為個人學習作品，與網易雲音樂官方無關；音樂、封面與相關商標版權歸原權利人所有。
