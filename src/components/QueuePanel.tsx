import { GripVertical, ListMusic, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { Track } from "../types";
import VipBadge from "./VipBadge";

interface Props {
  queue: Track[];
  currentKey: string | null;
  onSelect: (index: number) => void;
  onRemove: (index: number) => void;
  onClear: () => void;
  onReorder: (from: number, to: number) => void;
  onClose: () => void;
}

/** 右側滑出播放佇列：可切換、移除、清空與拖曳排序。 */
export default function QueuePanel({
  queue,
  currentKey,
  onSelect,
  onRemove,
  onClear,
  onReorder,
  onClose,
}: Props) {
  const [dragging, setDragging] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);

  const requestClose = () => {
    if (closing) return;
    setClosing(true);
    window.setTimeout(onClose, 180);
  };

  return (
    <aside
      className={`flex w-80 shrink-0 flex-col border-l border-white/5 bg-zinc-900/95 ${
        closing ? "animate-panel-out" : "animate-panel-in"
      }`}
    >
      <div className="flex h-11 shrink-0 items-center justify-between border-b border-white/5 px-4">
        <div className="flex items-center gap-2 text-sm font-medium text-zinc-200">
          <ListMusic className="h-4 w-4" />
          播放佇列
          <span className="text-xs text-zinc-500">({queue.length})</span>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={onClear}
            disabled={queue.length === 0}
            title="清空播放佇列"
            className="rounded p-1 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-30"
          >
            <Trash2 className="h-4 w-4" />
          </button>
          <button
            onClick={requestClose}
            className="rounded p-1 text-zinc-500 transition-colors hover:bg-white/10 hover:text-white"
            title="關閉"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {queue.length === 0 && (
          <p className="px-3 py-6 text-center text-xs text-zinc-600">
            佇列是空的
          </p>
        )}
        {queue.map((track, index) => {
          const active = track.key === currentKey;
          return (
            <div
              key={`${track.key}-${index}`}
              draggable
              onDragStart={(event) => {
                setDragging(index);
                event.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(index);
              }}
              onDragLeave={() => setOver((value) => (value === index ? null : value))}
              onDrop={(event) => {
                event.preventDefault();
                if (dragging !== null && dragging !== index) {
                  onReorder(dragging, index);
                }
                setDragging(null);
                setOver(null);
              }}
              onDragEnd={() => {
                setDragging(null);
                setOver(null);
              }}
              onClick={() => onSelect(index)}
              className={`group flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-2 text-left transition-colors ${
                active
                  ? "bg-brand/10 text-brand"
                  : "text-zinc-400 hover:bg-white/5 hover:text-zinc-200"
              } ${over === index ? "ring-1 ring-brand/60" : ""} ${
                dragging === index ? "opacity-50" : ""
              }`}
            >
              <GripVertical className="h-3.5 w-3.5 shrink-0 cursor-grab text-zinc-700 group-hover:text-zinc-500" />
              <span className="w-4 shrink-0 text-center text-[11px] text-zinc-600">
                {active ? "▶" : index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-1.5">
                  <span className="truncate text-sm">{track.title}</span>
                  {track.vip && <VipBadge />}
                </span>
                <span className="block truncate text-[11px] text-zinc-600">
                  {track.artist}
                </span>
              </span>
              <button
                onClick={(event) => {
                  event.stopPropagation();
                  onRemove(index);
                }}
                title="從佇列移除"
                className="shrink-0 rounded p-1 text-zinc-600 opacity-0 transition-colors hover:bg-white/10 hover:text-white group-hover:opacity-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
}
