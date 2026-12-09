import { ListMusic, X } from "lucide-react";
import type { Track } from "../types";

interface Props {
  queue: Track[];
  currentKey: string | null;
  onSelect: (index: number) => void;
  onClose: () => void;
}

export default function QueuePanel({
  queue,
  currentKey,
  onSelect,
  onClose,
}: Props) {
  return (
    <aside className="flex w-80 shrink-0 flex-col border-l border-white/5 bg-zinc-900/70">
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/5 px-4">
        <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
          <ListMusic className="h-4 w-4" />
          播放佇列
          <span className="text-xs text-zinc-500">({queue.length})</span>
        </div>
        <button
          onClick={onClose}
          className="rounded p-1 text-zinc-500 hover:bg-white/10 hover:text-white"
          title="關閉"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {queue.length === 0 && (
          <p className="px-3 py-6 text-center text-xs text-zinc-600">
            佇列是空的
          </p>
        )}
        {queue.map((track, index) => (
          <button
            key={`${track.key}-${index}`}
            onClick={() => onSelect(index)}
            className={`flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left transition-colors ${
              track.key === currentKey
                ? "bg-white/10 text-brand"
                : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
            }`}
          >
            <span className="w-5 shrink-0 text-center text-[11px] text-zinc-600">
              {index + 1}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm">{track.title}</span>
              <span className="block truncate text-[11px] text-zinc-600">
                {track.artist}
              </span>
            </span>
          </button>
        ))}
      </div>
    </aside>
  );
}
