# Ringo

> 以 Tauri 2 + React + TypeScript 打造的網易雲音樂桌面播放器（開發中 WIP）

非官方專案，僅供學習與個人使用。

## 功能

- 本地音樂庫掃描（FLAC / MP3 / M4A 等），讀取標題、歌手、專輯與封面
- 網易雲線上搜尋、歌單瀏覽、每日推薦
- 播放清單管理，與網易雲歌單雙向同步（快照差分、衝突合併、失敗重試）
- 歌詞顯示：線上歌詞 + 本地 `.lrc`，支援翻譯與逐行高亮
- 三種登入方式：掃碼登入、帳號密碼、QQ 快捷登入
- 個人檔案：頭像、等級、簽名、歌單 / 關注 / 粉絲數

## 技術棧

| 層級 | 技術 |
|---|---|
| 桌面框架 | Tauri 2 |
| 後端 | Rust、rodio、lofty、reqwest |
| 前端 | React 18、TypeScript、Vite |
| 樣式 | Tailwind CSS、Lucide Icons |

## 開發

### 環境需求

- Node.js 18+
- Rust stable
- Windows：WebView2 Runtime

### 啟動開發模式

```bash
npm install
npm run tauri dev
```

### 打包

```bash
npm run tauri build
```

## 專案狀態

仍在開發中，登入、同步與播放功能可能隨版本調整。

## 免責聲明

本專案為個人學習作品，與網易雲音樂官方無關，不使用任何破解或付費繞過手段；音樂與相關商標版權歸原權利人所有。
