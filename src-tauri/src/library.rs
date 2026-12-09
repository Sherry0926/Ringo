use std::path::{Path, PathBuf};

use lofty::file::{AudioFile, TaggedFileExt};
use lofty::probe::Probe;
use lofty::tag::Accessor;
use md5::{Digest, Md5};
use serde::Serialize;
use walkdir::WalkDir;

#[derive(Debug, Clone, Serialize)]
pub struct Track {
    /// 以檔案路徑作為唯一識別，收藏與播放清單可直接持久化。
    pub id: String,
    pub path: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    /// 秒
    pub duration: f64,
    pub cover: Option<String>,
    pub source: String,
}

const EXTS: [&str; 6] = ["mp3", "flac", "wav", "m4a", "aac", "ogg"];

fn cover_dir() -> PathBuf {
    let dir = dirs::cache_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("netease-desktop")
        .join("covers");
    std::fs::create_dir_all(&dir).ok();
    dir
}

fn hash_path(path: &Path) -> String {
    let mut hasher = Md5::new();
    hasher.update(path.to_string_lossy().as_bytes());
    format!("{:x}", hasher.finalize())
}

/// 掃描資料夾內的音訊檔，讀取標籤與內嵌封面。
pub fn scan(dir: &Path) -> Vec<Track> {
    let covers = cover_dir();
    let mut tracks = Vec::new();

    for entry in WalkDir::new(dir)
        .follow_links(true)
        .into_iter()
        .filter_map(|entry| entry.ok())
    {
        if !entry.file_type().is_file() {
            continue;
        }
        let path = entry.path();
        let ext = path
            .extension()
            .and_then(|value| value.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !EXTS.contains(&ext.as_str()) {
            continue;
        }
        if let Some(track) = read_track(path, &covers) {
            tracks.push(track);
        }
    }

    tracks.sort_by(|a, b| {
        a.artist
            .cmp(&b.artist)
            .then_with(|| a.album.cmp(&b.album))
            .then_with(|| a.title.cmp(&b.title))
    });
    tracks
}

fn read_track(path: &Path, covers: &Path) -> Option<Track> {
    let stem = path
        .file_stem()
        .and_then(|value| value.to_str())
        .unwrap_or("未知歌曲")
        .to_string();

    let tagged = Probe::open(path).ok()?.read().ok()?;
    let duration = tagged.properties().duration().as_secs_f64();
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag());

    let title = tag
        .and_then(|tag| tag.title().map(|value| value.to_string()))
        .filter(|value| !value.trim().is_empty())
        .unwrap_or(stem);
    let artist = tag
        .and_then(|tag| tag.artist().map(|value| value.to_string()))
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "未知歌手".to_string());
    let album = tag
        .and_then(|tag| tag.album().map(|value| value.to_string()))
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| "未知專輯".to_string());

    let cover = tag.and_then(|tag| {
        let picture = tag.pictures().first()?;
        let data = picture.data();
        let ext = if data.starts_with(&[0x89, 0x50, 0x4e, 0x47]) {
            "png"
        } else {
            "jpg"
        };
        let target = covers.join(format!("{}.{}", hash_path(path), ext));
        if !target.is_file() {
            std::fs::write(&target, data).ok()?;
        }
        Some(target.to_string_lossy().to_string())
    });

    Some(Track {
        id: path.to_string_lossy().to_string(),
        path: path.to_string_lossy().to_string(),
        title,
        artist,
        album,
        duration,
        cover,
        source: "local".to_string(),
    })
}
