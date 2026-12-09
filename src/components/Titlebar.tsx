import { getCurrentWindow } from "@tauri-apps/api/window";
import { Search, Minus, Square, X } from "lucide-react";

interface Props {
  query: string;
  onQuery: (value: string) => void;
  onSearch: () => void;
}

export default function Titlebar({ query, onQuery, onSearch }: Props) {
  const win = getCurrentWindow();

  return (
    <header
      data-tauri-drag-region
      className="flex h-10 shrink-0 items-center gap-3 border-b border-white/5 bg-zinc-900/80 px-3 backdrop-blur-md"
    >
      <div className="flex items-center gap-2" data-tauri-drag-region>
        <div className="flex h-6 w-6 items-center justify-center rounded-full bg-brand text-[10px] font-bold text-white">
          雲
        </div>
        <span
          className="text-sm font-semibold tracking-wide text-zinc-200"
          data-tauri-drag-region
        >
          網易雲音樂
        </span>
      </div>

      <div className="flex flex-1 justify-center" data-tauri-drag-region>
        <div className="relative w-72">
          <Search className="absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
          <input
            value={query}
            onChange={(e) => onQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") onSearch();
            }}
            placeholder="搜尋歌曲、歌手或歌單…"
            className="h-7 w-full select-text rounded-full border border-white/5 bg-zinc-800/80 pl-9 pr-3 text-xs text-zinc-200 placeholder:text-zinc-500 focus:border-brand/60 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex items-center">
        <button
          onClick={() => win.minimize()}
          title="最小化"
          className="flex h-8 w-10 items-center justify-center text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          onClick={() => win.toggleMaximize()}
          title="最大化"
          className="flex h-8 w-10 items-center justify-center text-zinc-400 transition-colors hover:bg-white/5 hover:text-zinc-100"
        >
          <Square className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={() => win.close()}
          title="關閉"
          className="flex h-8 w-10 items-center justify-center text-zinc-400 transition-colors hover:bg-red-600 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
