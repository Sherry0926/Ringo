import { Disc3 } from "lucide-react";
import { coverSrc } from "../lib/format";
import type { Track } from "../types";

interface Props {
  tracks: Track[];
  onSelect: (album: string) => void;
}

export default function AlbumGrid({ tracks, onSelect }: Props) {
  const albums = new Map<string, { name: string; artist: string; cover?: string | null; count: number }>();
  for (const track of tracks) {
    const name = track.album || "未知專輯";
    const entry = albums.get(name);
    if (entry) {
      entry.count += 1;
      if (!entry.cover && track.cover) entry.cover = track.cover;
    } else {
      albums.set(name, {
        name,
        artist: track.artist,
        cover: track.cover,
        count: 1,
      });
    }
  }

  const list = [...albums.values()].sort((a, b) => a.name.localeCompare(b.name));

  if (list.length === 0) {
    return (
      <div className="flex h-48 flex-col items-center justify-center gap-3 text-sm text-zinc-600">
        <Disc3 className="h-10 w-10" />
        本地音樂庫還是空的
      </div>
    );
  }

  return (
    <div className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-5">
      {list.map((album) => (
        <button
          key={album.name}
          onClick={() => onSelect(album.name)}
          className="group text-left"
        >
          <div className="relative aspect-square overflow-hidden rounded-xl bg-zinc-800 shadow-lg shadow-black/30">
            {album.cover ? (
              <img
                src={coverSrc(album.cover)}
                alt={album.name}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="flex h-full w-full items-center justify-center text-zinc-600">
                <Disc3 className="h-12 w-12" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
          </div>
          <p className="mt-2 truncate text-sm font-medium text-zinc-200">
            {album.name}
          </p>
          <p className="truncate text-xs text-zinc-500">
            {album.artist} · {album.count} 首
          </p>
        </button>
      ))}
    </div>
  );
}
