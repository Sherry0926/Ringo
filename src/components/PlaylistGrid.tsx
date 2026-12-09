import { ListMusic } from "lucide-react";
import { coverSrc } from "../lib/format";
import type { RemotePlaylist } from "../types";

interface Props {
  playlists: RemotePlaylist[];
  onSelect: (playlist: RemotePlaylist) => void;
}

export default function PlaylistGrid({ playlists, onSelect }: Props) {
  if (playlists.length === 0) {
    return (
      <div className="flex h-28 items-center justify-center gap-2 text-sm text-zinc-600">
        <ListMusic className="h-5 w-5" />
        暫無歌單
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(160px,1fr))] gap-5">
      {playlists.map((playlist) => (
        <button
          key={playlist.id}
          onClick={() => onSelect(playlist)}
          className="group text-left"
        >
          <div className="relative aspect-square overflow-hidden rounded-xl bg-zinc-800 shadow-lg shadow-black/30">
            {playlist.cover ? (
              <img
                src={coverSrc(playlist.cover)}
                alt={playlist.name}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                <ListMusic className="h-12 w-12" />
              </div>
            )}
          </div>
          <p className="mt-2 line-clamp-2 text-sm font-medium text-zinc-200">
            {playlist.name}
          </p>
          <p className="truncate text-xs text-zinc-500">
            {playlist.creator || "網易雲"} · {playlist.track_count} 首
          </p>
        </button>
      ))}
    </div>
  );
}
