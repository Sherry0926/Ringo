import { api } from "./api";
import {
  remoteToTrack,
  type RemotePlaylist,
  type Track,
  type UserPlaylist,
} from "../types";

export interface SyncReport {
  updated: number;
  created: number;
  pushed: number;
  errors: string[];
}

const delay = (ms: number) => new Promise((resolve) => window.setTimeout(resolve, ms));

/** 網路操作最多重試 3 次（指數退避），避免暫時性錯誤造成同步中斷。 */
export async function withRetry<T>(
  action: () => Promise<T>,
  attempts = 3
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      lastError = error;
      if (attempt < attempts - 1) {
        await delay(400 * 2 ** attempt);
      }
    }
  }
  throw lastError;
}

export function remoteIdsOf(tracks: Track[]): number[] {
  return tracks
    .filter((track) => track.source === "remote" && track.remoteId != null)
    .map((track) => track.remoteId as number);
}

function sameSet(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort((x, y) => x - y);
  const right = [...b].sort((x, y) => x - y);
  return left.every((value, index) => value === right[index]);
}

/** 以 key 去重合併，base 優先保留順序。 */
function mergeTracks(base: Track[], extra: Track[]): Track[] {
  const map = new Map<string, Track>();
  for (const track of base) map.set(track.key, track);
  for (const track of extra) {
    if (!map.has(track.key)) map.set(track.key, track);
  }
  return [...map.values()];
}

async function mergeLinked(
  local: UserPlaylist,
  info: RemotePlaylist,
  remoteTracks: Track[],
  report: SyncReport
): Promise<UserPlaylist> {
  const remoteId = local.remoteId as number;

  // 特殊歌單（如「我喜歡的音樂」）只下拉，不主動改寫遠端。
  if (local.special || info.special) {
    return {
      ...local,
      name: info.name,
      special: true,
      tracks: mergeTracks(
        remoteTracks,
        local.tracks.filter((track) => track.source === "local")
      ),
      lastSync: { name: info.name, trackIds: remoteIdsOf(remoteTracks) },
      syncError: null,
    };
  }

  const localIds = remoteIdsOf(local.tracks);
  const remoteIds = remoteIdsOf(remoteTracks);
  const snap = local.lastSync;

  const nameChangedLocal = snap ? local.name !== snap.name : local.name !== info.name;
  const nameChangedRemote = snap ? info.name !== snap.name : false;
  const tracksChangedLocal = snap ? !sameSet(localIds, snap.trackIds) : true;
  const tracksChangedRemote = snap ? !sameSet(remoteIds, snap.trackIds) : true;

  const localChanged = nameChangedLocal || tracksChangedLocal;
  const remoteChanged = nameChangedRemote || tracksChangedRemote;

  let name = local.name;
  let merged = local.tracks;
  const add: number[] = [];
  const remove: number[] = [];

  if (!localChanged && remoteChanged) {
    // 只有遠端變更：直接套用遠端結果，保留本地檔案。
    name = info.name;
    merged = mergeTracks(
      remoteTracks,
      local.tracks.filter((track) => track.source === "local")
    );
  } else if (localChanged && !remoteChanged) {
    // 只有本地變更：把差異推到遠端。
    add.push(...localIds.filter((id) => !remoteIds.includes(id)));
    remove.push(...remoteIds.filter((id) => !localIds.includes(id)));
  } else if (localChanged && remoteChanged) {
    // 雙方都變更：以「不遺失資料」為原則，保留兩邊的新增、不刪除歌曲。
    merged = mergeTracks(remoteTracks, local.tracks);
    add.push(...localIds.filter((id) => !remoteIds.includes(id)));
    name = local.name;
  }

  try {
    if (name !== info.name) {
      await withRetry(() => api.renamePlaylist(remoteId, name));
    }
    if (add.length > 0) {
      await withRetry(() => api.addTracks(remoteId, add));
    }
    if (remove.length > 0) {
      await withRetry(() => api.removeTracks(remoteId, remove));
    }
  } catch (error) {
    return { ...local, name, tracks: merged, syncError: `同步失敗：${error}` };
  }

  report.updated += 1;
  const finalIds = remoteIds.filter((id) => !remove.includes(id)).concat(add);
  return {
    ...local,
    name,
    tracks: merged,
    remoteId,
    lastSync: { name, trackIds: finalIds },
    syncError: null,
  };
}

/**
 * 雙向同步：
 * 1. 拉取遠端所有歌單並與本地合併（以 lastSync 快照判斷雙方變更）。
 * 2. 本地新增且含線上歌曲的歌單會建立到網易雲。
 * 3. 遠端已刪除的歌單會解除關聯但保留本地資料。
 */
export async function syncPlaylists(
  local: UserPlaylist[],
  loggedIn: boolean
): Promise<{ playlists: UserPlaylist[]; report: SyncReport }> {
  const report: SyncReport = { updated: 0, created: 0, pushed: 0, errors: [] };
  if (!loggedIn) {
    return { playlists: local, report: { ...report, errors: ["尚未登入"] } };
  }

  let remoteList: RemotePlaylist[];
  try {
    remoteList = await withRetry(() => api.myPlaylists());
  } catch (error) {
    return {
      playlists: local,
      report: { ...report, errors: [`取得網易雲歌單失敗：${error}`] },
    };
  }

  let next: UserPlaylist[] = local.map((playlist) => ({
    ...playlist,
    tracks: [...playlist.tracks],
    syncError: null,
  }));

  // 1. 下拉遠端歌單
  for (const remote of remoteList) {
    let detail;
    try {
      detail = await withRetry(() => api.playlistDetail(remote.id));
    } catch {
      report.errors.push(`讀取「${remote.name}」失敗`);
      continue;
    }
    const remoteTracks = detail.tracks.map(remoteToTrack);
    const index = next.findIndex((playlist) => playlist.remoteId === remote.id);
    if (index === -1) {
      next.push({
        id: crypto.randomUUID(),
        name: detail.info.name,
        tracks: remoteTracks,
        remoteId: remote.id,
        special: detail.info.special,
        lastSync: {
          name: detail.info.name,
          trackIds: remoteIdsOf(remoteTracks),
        },
        syncError: null,
      });
      report.created += 1;
    } else {
      next[index] = await mergeLinked(
        next[index],
        detail.info,
        remoteTracks,
        report
      );
    }
  }

  // 2. 遠端已刪除：解除關聯，保留本地資料避免遺失
  const remoteIdSet = new Set(remoteList.map((playlist) => playlist.id));
  next = next.map((playlist) => {
    if (playlist.remoteId != null && !remoteIdSet.has(playlist.remoteId)) {
      return {
        ...playlist,
        remoteId: undefined,
        lastSync: undefined,
        syncError: "遠端歌單已刪除，已保留本地資料",
      };
    }
    return playlist;
  });

  // 3. 本地新增且含有線上歌曲的歌單 → 建立到網易雲
  for (let index = 0; index < next.length; index += 1) {
    const playlist = next[index];
    if (playlist.remoteId != null || playlist.special) continue;
    const ids = remoteIdsOf(playlist.tracks);
    if (ids.length === 0) continue;
    try {
      const remoteId = await withRetry(() => api.createPlaylist(playlist.name));
      await withRetry(() => api.addTracks(remoteId, ids));
      next[index] = {
        ...playlist,
        remoteId,
        lastSync: { name: playlist.name, trackIds: ids },
        syncError: null,
      };
      report.pushed += 1;
    } catch (error) {
      next[index] = { ...playlist, syncError: `上傳失敗：${error}` };
      report.errors.push(`上傳「${playlist.name}」失敗`);
    }
  }

  return { playlists: next, report };
}
