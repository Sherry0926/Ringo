use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use aes::cipher::{block_padding::Pkcs7, BlockEncryptMut, KeyIvInit};
use anyhow::{anyhow, Result};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine as _;
use futures_util::StreamExt;
use md5::{Digest, Md5};
use num_bigint::BigUint;
use rand::distributions::Alphanumeric;
use rand::Rng;
use serde::Serialize;
use serde_json::{json, Value};
use tokio::io::{AsyncWriteExt, BufWriter};

const DOMAIN: &str = "https://music.163.com";
const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";
const IV: &[u8; 16] = b"0102030405060708";
const PRESET_KEY: &[u8; 16] = b"0CoJUm6Qyw8W8jud";
const RSA_PUBLIC_KEY: &str = "010001";
const RSA_MODULUS: &str = "00e0b509f6259df8642dbc35662901477df22677ec152b5ff68ace615bb7b725152b3ab17a876aea8a5aa76d2e417629ec4ee341f56135fccf695280104e0312ecbda92557c93870114af6c9d05c4f7f0c3685b7a46bee255932575cce10b424d813cfe4875d3e82047b97ddef52741d546b8e289dc6935b3ece0462db0a22b8e7";

#[derive(Debug, Clone, Serialize, Default)]
pub struct RemoteSong {
    pub id: u64,
    pub name: String,
    pub artists: String,
    pub album: String,
    /// 秒
    pub duration: f64,
    pub cover: Option<String>,
    /// 需要 VIP 才能完整播放。
    #[serde(default)]
    pub vip: bool,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct RemotePlaylist {
    pub id: u64,
    pub name: String,
    pub track_count: u64,
    pub creator: String,
    pub cover: Option<String>,
    /// 是否為目前帳號收藏（訂閱）的歌單。
    #[serde(default)]
    pub subscribed: bool,
    /// 建立者 UID，用於區分自建與收藏。
    #[serde(default)]
    pub creator_id: u64,
    /// 「我喜歡的音樂」等特殊歌單不可刪除／改名。
    #[serde(default)]
    pub special: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct RemoteArtist {
    pub id: u64,
    pub name: String,
    pub avatar: Option<String>,
    pub album_size: u64,
    pub music_size: u64,
    pub brief: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RemoteAlbum {
    pub id: u64,
    pub name: String,
    pub artist: String,
    pub cover: Option<String>,
    pub track_count: u64,
    pub publish_time: Option<i64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ArtistDetail {
    pub artist: RemoteArtist,
    pub songs: Vec<RemoteSong>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AlbumDetail {
    pub album: RemoteAlbum,
    pub songs: Vec<RemoteSong>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CommentItem {
    pub id: u64,
    pub nickname: String,
    pub avatar: Option<String>,
    pub content: String,
    pub time: i64,
    pub liked: u64,
    pub user_id: u64,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct CommentsPayload {
    pub total: u64,
    pub hot: Vec<CommentItem>,
    pub latest: Vec<CommentItem>,
}

#[derive(Debug, Clone, Serialize)]
pub struct RankedSong {
    pub song: RemoteSong,
    pub play_count: u64,
    pub score: u64,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct ListenRank {
    pub all: Vec<RankedSong>,
    pub week: Vec<RankedSong>,
}

#[derive(Debug, Clone, Serialize)]
pub struct PlaylistDetail {
    pub info: RemotePlaylist,
    pub tracks: Vec<RemoteSong>,
}

#[derive(Debug, Clone, Serialize)]
pub struct AccountInfo {
    pub uid: u64,
    pub nickname: String,
    pub avatar: Option<String>,
}

/// 離線音源快取統計。
#[derive(Debug, Clone, Serialize, Default)]
pub struct CacheStats {
    pub files: u64,
    pub bytes: u64,
}

/// 網易雲個人檔案（用於側欄頭像與個人資料面板）。
#[derive(Debug, Clone, Serialize)]
pub struct UserProfile {
    pub uid: u64,
    pub nickname: String,
    pub avatar: Option<String>,
    pub background: Option<String>,
    pub signature: Option<String>,
    pub level: i64,
    pub playlist_count: u64,
    pub follows: u64,
    pub followers: u64,
    pub vip_type: i64,
    /// 動態數
    pub events: u64,
    /// 累計聽歌數
    pub listen_songs: u64,
    /// 註冊時間（毫秒）
    pub create_time: i64,
}

#[derive(Debug, Clone, Serialize)]
pub struct LyricLine {
    pub time: f64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Default)]
pub struct LyricPayload {
    pub lines: Vec<LyricLine>,
    /// 翻譯歌詞（以 time 對齊原文，前端可選用）
    pub translated: Vec<LyricLine>,
}

#[derive(Debug, Clone)]
struct SongUrl {
    url: String,
    trial: bool,
    br: u64,
}

fn aes_cbc_base64(data: &[u8], key: &[u8]) -> String {
    let cipher =
        cbc::Encryptor::<aes::Aes128>::new_from_slices(key, IV).expect("valid aes key/iv");
    let encrypted = cipher.encrypt_padded_vec_mut::<Pkcs7>(data);
    B64.encode(encrypted)
}

fn rsa_encrypt(text: &str) -> String {
    let reversed: String = text.chars().rev().collect();
    let hex: String = reversed.bytes().map(|byte| format!("{byte:02x}")).collect();
    let modulus = BigUint::parse_bytes(RSA_MODULUS.as_bytes(), 16).expect("modulus");
    let exponent = BigUint::parse_bytes(RSA_PUBLIC_KEY.as_bytes(), 16).expect("exponent");
    let message = BigUint::parse_bytes(hex.as_bytes(), 16).expect("message");
    let encrypted = message.modpow(&exponent, &modulus);
    format!("{:0>256}", encrypted.to_str_radix(16))
}

fn weapi_params(payload: &Value) -> Vec<(&'static str, String)> {
    let text = serde_json::to_string(payload).expect("serialize payload");
    let secret: String = rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(16)
        .map(char::from)
        .collect();
    let first = aes_cbc_base64(text.as_bytes(), PRESET_KEY);
    let params = aes_cbc_base64(first.as_bytes(), secret.as_bytes());
    let enc_sec_key = rsa_encrypt(&secret);
    vec![("params", params), ("encSecKey", enc_sec_key)]
}

fn md5_hex(text: &str) -> String {
    let mut hasher = Md5::new();
    hasher.update(text.as_bytes());
    format!("{:x}", hasher.finalize())
}

fn parse_cookies(raw: &str) -> HashMap<String, String> {
    raw.split(';')
        .filter_map(|part| {
            let part = part.trim();
            if part.is_empty() {
                return None;
            }
            let (name, value) = part.split_once('=')?;
            Some((name.trim().to_string(), value.trim().to_string()))
        })
        .collect()
}

fn seed_device_cookies(cookie: &mut HashMap<String, String>) {
    let random_hex = |len: usize| -> String {
        rand::thread_rng()
            .sample_iter(&Alphanumeric)
            .take(len)
            .map(char::from)
            .collect::<String>()
            .to_ascii_lowercase()
    };
    cookie
        .entry("os".into())
        .or_insert_with(|| "pc".into());
    cookie
        .entry("osver".into())
        .or_insert_with(|| "Microsoft-Windows-10-Professional-build-19045-64bit".into());
    cookie
        .entry("appver".into())
        .or_insert_with(|| "2.10.13".into());
    cookie
        .entry("versioncode".into())
        .or_insert_with(|| "201013".into());
    cookie
        .entry("channel".into())
        .or_insert_with(|| "netease".into());
    cookie
        .entry("buildver".into())
        .or_insert_with(|| "1730000000".into());
    cookie
        .entry("resolution".into())
        .or_insert_with(|| "1920x1080".into());
    let device_id = cookie
        .entry("deviceId".into())
        .or_insert_with(|| random_hex(32))
        .clone();
    cookie.entry("_ntes_nuid".into()).or_insert(device_id);
    cookie
        .entry("_ntes_nnid".into())
        .or_insert_with(|| format!("{},1730000000000", random_hex(32)));
    cookie
        .entry("WEVNSM".into())
        .or_insert_with(|| "1.0.0".into());
    cookie
        .entry("__remember_me".into())
        .or_insert_with(|| "true".into());
}

/// 網易雲 API 客戶端（weapi 加密 + 登入態 Cookie）。
pub struct NeteaseApi {
    http: reqwest::Client,
    cookie: Mutex<HashMap<String, String>>,
    session_path: PathBuf,
    cache_dir: PathBuf,
    download_locks: Mutex<HashMap<u64, Arc<tokio::sync::Mutex<()>>>>,
}

impl NeteaseApi {
    pub fn new() -> Result<Self> {
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(20))
            .connect_timeout(Duration::from_secs(10))
            .user_agent(UA)
            .build()?;

        let session_path = dirs::config_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("netease-desktop")
            .join("session.txt");
        std::fs::create_dir_all(session_path.parent().unwrap_or(Path::new("."))).ok();

        // 若本程式尚無登入態，沿用先前 TUI 版的 session，免去重新登入。
        let legacy = dirs::config_dir().map(|dir| dir.join("netease-tui").join("session.txt"));
        let mut cookie = HashMap::new();
        let source = if session_path.is_file() {
            Some((session_path.clone(), false))
        } else {
            legacy
                .filter(|path| path.is_file())
                .map(|path| (path, true))
        };
        if let Some((path, is_legacy)) = source {
            if let Ok(raw) = std::fs::read_to_string(&path) {
                cookie = parse_cookies(&raw);
                if is_legacy {
                    std::fs::write(&session_path, raw).ok();
                }
            }
        }
        seed_device_cookies(&mut cookie);

        let cache_dir = dirs::cache_dir()
            .unwrap_or_else(|| PathBuf::from("."))
            .join("netease-desktop")
            .join("tracks");
        std::fs::create_dir_all(&cache_dir).ok();

        Ok(Self {
            http,
            cookie: Mutex::new(cookie),
            session_path,
            cache_dir,
            download_locks: Mutex::new(HashMap::new()),
        })
    }

    fn cookie_header(&self) -> String {
        self.cookie
            .lock()
            .expect("cookie")
            .iter()
            .map(|(name, value)| format!("{name}={value}"))
            .collect::<Vec<_>>()
            .join("; ")
    }

    fn csrf(&self) -> String {
        self.cookie
            .lock()
            .expect("cookie")
            .get("__csrf")
            .cloned()
            .unwrap_or_default()
    }

    fn absorb_cookies(&self, headers: &reqwest::header::HeaderMap) {
        let mut store = self.cookie.lock().expect("cookie");
        for value in headers.get_all(reqwest::header::SET_COOKIE) {
            if let Ok(text) = value.to_str() {
                let first = text.split(';').next().unwrap_or("").trim();
                if let Some((name, val)) = first.split_once('=') {
                    if !name.is_empty() {
                        store.insert(name.trim().to_string(), val.trim().to_string());
                    }
                }
            }
        }
    }

    fn save_session(&self) -> Result<()> {
        let raw = self.cookie_header();
        std::fs::write(&self.session_path, raw)?;
        Ok(())
    }

    /// 合併外部取得的登入 Cookie（掃碼 / QQ 授權）並持久化。
    pub fn set_session_cookies(&self, raw: &str) {
        let parsed = parse_cookies(raw);
        {
            let mut store = self.cookie.lock().expect("cookie");
            for (name, value) in parsed {
                if !value.is_empty() {
                    store.insert(name, value);
                }
            }
        }
        self.save_session().ok();
    }

    async fn plain_post(&self, path: &str, form: Vec<(String, String)>) -> Result<Value> {
        let mut request = self
            .http
            .post(format!("{DOMAIN}{path}"))
            .timeout(Duration::from_secs(10))
            .header("User-Agent", UA)
            .header("Referer", DOMAIN)
            .form(&form);
        let cookie = self.cookie_header();
        if !cookie.is_empty() {
            request = request.header("Cookie", cookie);
        }
        let response = request.send().await?;
        self.absorb_cookies(response.headers());
        Ok(response.json::<Value>().await?)
    }

    async fn plain_get(&self, path: &str, params: Vec<(&str, String)>) -> Result<Value> {
        let query = params
            .iter()
            .map(|(key, value)| format!("{key}={value}"))
            .collect::<Vec<_>>()
            .join("&");
        let url = if query.is_empty() {
            format!("{DOMAIN}{path}")
        } else {
            format!("{DOMAIN}{path}?{query}")
        };
        let mut request = self
            .http
            .get(url)
            .timeout(Duration::from_secs(10))
            .header("User-Agent", UA)
            .header("Referer", DOMAIN);
        let cookie = self.cookie_header();
        if !cookie.is_empty() {
            request = request.header("Cookie", cookie);
        }
        let response = request.send().await?;
        self.absorb_cookies(response.headers());
        Ok(response.json::<Value>().await?)
    }

    async fn weapi_post(&self, path: &str, payload: Value) -> Result<Value> {
        let mut payload = payload;
        if let Some(object) = payload.as_object_mut() {
            object.insert("csrf_token".into(), json!(self.csrf()));
        }
        let form = weapi_params(&payload);
        let url = format!("{DOMAIN}/weapi/{}", path.trim_start_matches("/api/"));
        let mut request = self
            .http
            .post(url)
            .timeout(Duration::from_secs(12))
            .header("User-Agent", UA)
            .header("Referer", DOMAIN)
            .form(&form);
        let cookie = self.cookie_header();
        if !cookie.is_empty() {
            request = request.header("Cookie", cookie);
        }
        let response = request.send().await?;
        self.absorb_cookies(response.headers());
        Ok(response.json::<Value>().await?)
    }

    pub async fn search_songs(&self, keyword: &str, limit: u32) -> Result<Vec<RemoteSong>> {
        let value = self
            .plain_post(
                "/api/search/get",
                vec![
                    ("s".into(), keyword.to_string()),
                    ("type".into(), "1".into()),
                    ("limit".into(), limit.to_string()),
                    ("offset".into(), "0".into()),
                ],
            )
            .await?;
        Ok(value
            .pointer("/result/songs")
            .and_then(|songs| songs.as_array())
            .map(|songs| songs.iter().filter_map(remote_song).collect())
            .unwrap_or_default())
    }

    pub async fn search_playlists(
        &self,
        keyword: &str,
        limit: u32,
    ) -> Result<Vec<RemotePlaylist>> {
        let value = self
            .plain_post(
                "/api/search/get",
                vec![
                    ("s".into(), keyword.to_string()),
                    ("type".into(), "1000".into()),
                    ("limit".into(), limit.to_string()),
                    ("offset".into(), "0".into()),
                ],
            )
            .await?;
        Ok(value
            .pointer("/result/playlists")
            .and_then(|lists| lists.as_array())
            .map(|lists| lists.iter().filter_map(remote_playlist).collect())
            .unwrap_or_default())
    }

    pub async fn search_artists(
        &self,
        keyword: &str,
        limit: u32,
    ) -> Result<Vec<RemoteArtist>> {
        let value = self
            .plain_post(
                "/api/search/get",
                vec![
                    ("s".into(), keyword.to_string()),
                    ("type".into(), "100".into()),
                    ("limit".into(), limit.to_string()),
                    ("offset".into(), "0".into()),
                ],
            )
            .await?;
        Ok(value
            .pointer("/result/artists")
            .and_then(|items| items.as_array())
            .map(|items| items.iter().filter_map(remote_artist).collect())
            .unwrap_or_default())
    }

    pub async fn search_albums(
        &self,
        keyword: &str,
        limit: u32,
    ) -> Result<Vec<RemoteAlbum>> {
        let value = self
            .plain_post(
                "/api/search/get",
                vec![
                    ("s".into(), keyword.to_string()),
                    ("type".into(), "10".into()),
                    ("limit".into(), limit.to_string()),
                    ("offset".into(), "0".into()),
                ],
            )
            .await?;
        Ok(value
            .pointer("/result/albums")
            .and_then(|items| items.as_array())
            .map(|items| items.iter().filter_map(remote_album).collect())
            .unwrap_or_default())
    }

    /// 歌手詳情與熱門歌曲。
    pub async fn artist_detail(&self, id: u64) -> Result<ArtistDetail> {
        let value = self
            .weapi_post(&format!("/api/v1/artist/{id}"), json!({}))
            .await?;
        let artist = value
            .get("artist")
            .and_then(remote_artist)
            .ok_or_else(|| anyhow!("找不到歌手資料"))?;
        let songs = value
            .get("hotSongs")
            .and_then(|value| value.as_array())
            .map(|items| items.iter().filter_map(remote_song).collect())
            .unwrap_or_default();
        Ok(ArtistDetail { artist, songs })
    }

    /// 專輯詳情與曲目。
    pub async fn album_detail(&self, id: u64) -> Result<AlbumDetail> {
        let value = self
            .weapi_post(&format!("/api/v1/album/{id}"), json!({}))
            .await?;
        let album = value
            .get("album")
            .and_then(remote_album)
            .ok_or_else(|| anyhow!("找不到專輯資料"))?;
        let songs = value
            .get("songs")
            .and_then(|value| value.as_array())
            .map(|items| items.iter().filter_map(remote_song).collect())
            .unwrap_or_default();
        Ok(AlbumDetail { album, songs })
    }

    /// 個性化推薦歌單。
    pub async fn personalized_playlists(&self, limit: u32) -> Result<Vec<RemotePlaylist>> {
        let value = self
            .plain_post(
                "/api/personalized/playlist",
                vec![
                    ("limit".into(), limit.to_string()),
                    ("total".into(), "true".into()),
                    ("n".into(), "1000".into()),
                ],
            )
            .await?;
        let lists = value.get("result").and_then(|value| value.as_array());
        Ok(lists
            .map(|items| {
                items
                    .iter()
                    .filter_map(remote_playlist)
                    .filter(|playlist| !playlist.special)
                    .collect()
            })
            .unwrap_or_default())
    }

    /// 目前帳號收藏（訂閱）的歌單。
    pub async fn subscribed_playlists(&self) -> Result<Vec<RemotePlaylist>> {
        let Some(account) = self.user_account().await? else {
            return Ok(Vec::new());
        };
        let value = self
            .weapi_post(
                "/api/user/playlist",
                json!({
                    "uid": account.uid,
                    "limit": 1000,
                    "offset": 0,
                    "includeVideo": true,
                }),
            )
            .await?;
        let lists = value
            .get("playlist")
            .and_then(|value| value.as_array())
            .cloned()
            .unwrap_or_default();
        Ok(lists
            .iter()
            .filter(|item| {
                item.get("subscribed")
                    .and_then(|value| value.as_bool())
                    .unwrap_or(false)
            })
            .filter_map(remote_playlist)
            .collect())
    }

    /// 個性化新歌推薦。
    pub async fn new_songs(&self, limit: u32) -> Result<Vec<RemoteSong>> {
        // 此介面只接受 weapi 加密（明文 /api 會回 404）。
        let value = self
            .weapi_post(
                "/api/personalized/newsong",
                json!({ "type": "recommend", "limit": limit }),
            )
            .await?;
        Ok(value
            .get("result")
            .and_then(|value| value.as_array())
            .map(|items| {
                items
                    .iter()
                    .map(|item| item.get("song").unwrap_or(item))
                    .filter_map(remote_song)
                    .collect()
            })
            .unwrap_or_default())
    }

    /// 歌曲評論（熱門 + 最新）。
    pub async fn song_comments(
        &self,
        id: u64,
        limit: u32,
        offset: u32,
    ) -> Result<CommentsPayload> {
        self.resource_comments(format!("R_SO_4_{id}"), limit, offset)
            .await
    }

    /// 通用資源評論（thread 例如 R_SO_4_、R_AL_3_、A_PL_0_）。
    pub async fn resource_comments(
        &self,
        thread: String,
        limit: u32,
        offset: u32,
    ) -> Result<CommentsPayload> {
        let value = self
            .plain_get(
                &format!("/api/v1/resource/comments/{thread}"),
                vec![("limit", limit.to_string()), ("offset", offset.to_string())],
            )
            .await?;
        let hot = value
            .get("hotComments")
            .and_then(|value| value.as_array())
            .map(|items| items.iter().filter_map(comment_item).collect())
            .unwrap_or_default();
        let latest = value
            .get("comments")
            .and_then(|value| value.as_array())
            .map(|items| items.iter().filter_map(comment_item).collect())
            .unwrap_or_default();
        Ok(CommentsPayload {
            total: value
                .get("total")
                .and_then(|value| value.as_u64())
                .unwrap_or(0),
            hot,
            latest,
        })
    }

    pub async fn playlist_detail(&self, id: u64) -> Result<PlaylistDetail> {
        let value = self
            .weapi_post(
                "/api/v6/playlist/detail",
                json!({ "id": id, "n": 1000, "s": 8 }),
            )
            .await?;
        let playlist = value
            .get("playlist")
            .filter(|value| !value.is_null())
            .ok_or_else(|| anyhow!("歌單不存在或無權限存取"))?;
        let info = remote_playlist(playlist).unwrap_or(RemotePlaylist {
            id,
            name: "歌單".into(),
            ..Default::default()
        });
        let mut tracks: Vec<RemoteSong> = playlist
            .get("tracks")
            .and_then(|value| value.as_array())
            .map(|items| items.iter().filter_map(remote_song).collect())
            .unwrap_or_default();
        if tracks.is_empty() {
            let ids: Vec<u64> = playlist
                .get("trackIds")
                .and_then(|value| value.as_array())
                .map(|items| {
                    items
                        .iter()
                        .filter_map(|item| item.get("id").and_then(|id| id.as_u64()))
                        .take(1000)
                        .collect()
                })
                .unwrap_or_default();
            if !ids.is_empty() {
                tracks = self.song_details(&ids).await.unwrap_or_default();
            }
        }
        Ok(PlaylistDetail { info, tracks })
    }

    async fn song_details(&self, ids: &[u64]) -> Result<Vec<RemoteSong>> {
        let c = format!(
            "[{}]",
            ids.iter()
                .map(|id| format!("{{\"id\":{id}}}"))
                .collect::<Vec<_>>()
                .join(",")
        );
        let ids_param = format!(
            "[{}]",
            ids.iter()
                .map(|id| id.to_string())
                .collect::<Vec<_>>()
                .join(",")
        );
        let value = self
            .weapi_post(
                "/api/v3/song/detail",
                json!({ "c": c, "ids": ids_param }),
            )
            .await?;
        Ok(value
            .get("songs")
            .and_then(|value| value.as_array())
            .map(|items| items.iter().filter_map(remote_song).collect())
            .unwrap_or_default())
    }

    pub async fn daily_songs(&self) -> Result<Vec<RemoteSong>> {
        let value = self
            .weapi_post("/api/v3/discovery/recommend/songs", json!({}))
            .await?;
        Ok(value
            .pointer("/data/dailySongs")
            .and_then(|songs| songs.as_array())
            .map(|items| items.iter().filter_map(remote_song).collect())
            .unwrap_or_default())
    }

    pub async fn toplist(&self) -> Result<Vec<RemotePlaylist>> {
        let value = self
            .plain_post(
                "/api/toplist/detail",
                vec![("csrf_token".into(), self.csrf())],
            )
            .await?;
        Ok(value
            .get("list")
            .and_then(|lists| lists.as_array())
            .map(|items| items.iter().filter_map(remote_playlist).collect())
            .unwrap_or_default())
    }

    pub async fn login_password(&self, username: &str, password: &str) -> Result<AccountInfo> {
        let value = self
            .plain_post(
                "/api/w/login",
                vec![
                    ("username".into(), username.to_string()),
                    ("password".into(), md5_hex(password)),
                    ("type".into(), "0".into()),
                    ("https".into(), "true".into()),
                    ("rememberLogin".into(), "true".into()),
                ],
            )
            .await?;
        let code = value.get("code").and_then(|code| code.as_i64()).unwrap_or(-1);
        if code != 200 {
            let message = value
                .get("message")
                .or_else(|| value.get("msg"))
                .and_then(|value| value.as_str())
                .unwrap_or("登入失敗，請確認帳號密碼");
            return Err(anyhow!("{message}（code {code}）"));
        }
        self.save_session().ok();
        self.user_account()
            .await?
            .ok_or_else(|| anyhow!("登入成功但無法取得帳號資料"))
    }

    pub async fn user_account(&self) -> Result<Option<AccountInfo>> {
        let value = self
            .weapi_post("/api/nuser/account/get", json!({}))
            .await?;
        let profile = value.get("profile").filter(|value| !value.is_null());
        Ok(profile.map(|profile| AccountInfo {
            uid: profile
                .get("userId")
                .and_then(|value| value.as_u64())
                .unwrap_or(0),
            nickname: profile
                .get("nickname")
                .and_then(|value| value.as_str())
                .unwrap_or("網易雲用戶")
                .to_string(),
            avatar: profile
                .get("avatarUrl")
                .and_then(|value| value.as_str())
                .filter(|value| !value.is_empty())
                .map(|value| value.to_string()),
        }))
    }

    /// 取得指定使用者的個人檔案；None 表示目前登入帳號。
    pub async fn user_profile_of(&self, uid: Option<u64>) -> Result<Option<UserProfile>> {
        let account = self.user_account().await?;
        let target = match uid {
            Some(value) => value,
            None => match account.as_ref() {
                Some(account) => account.uid,
                None => return Ok(None),
            },
        };

        if let Ok(value) = self
            .weapi_post(&format!("/api/v1/user/detail/{target}"), json!({}))
            .await
        {
            if let Some(profile) = value.get("profile").filter(|value| !value.is_null()) {
                return Ok(Some(UserProfile {
                    uid: profile
                        .get("userId")
                        .and_then(|value| value.as_u64())
                        .unwrap_or(target),
                    nickname: profile
                        .get("nickname")
                        .and_then(|value| value.as_str())
                        .unwrap_or("")
                        .to_string(),
                    avatar: profile
                        .get("avatarUrl")
                        .and_then(|value| value.as_str())
                        .filter(|value| !value.is_empty())
                        .map(|value| value.to_string()),
                    background: profile
                        .get("backgroundUrl")
                        .and_then(|value| value.as_str())
                        .filter(|value| !value.is_empty())
                        .map(|value| value.to_string()),
                    signature: profile
                        .get("signature")
                        .and_then(|value| value.as_str())
                        .filter(|value| !value.is_empty())
                        .map(|value| value.to_string()),
                    level: value.get("level").and_then(|value| value.as_i64()).unwrap_or(0),
                    playlist_count: profile
                        .get("playlistCount")
                        .and_then(|value| value.as_u64())
                        .unwrap_or(0),
                    follows: profile
                        .get("follows")
                        .and_then(|value| value.as_u64())
                        .unwrap_or(0),
                    followers: profile
                        .get("followeds")
                        .and_then(|value| value.as_u64())
                        .unwrap_or(0),
                    vip_type: profile
                        .get("vipType")
                        .and_then(|value| value.as_i64())
                        .unwrap_or(0),
                    events: profile
                        .get("eventCount")
                        .and_then(|value| value.as_u64())
                        .unwrap_or(0),
                    listen_songs: value
                        .get("listenSongs")
                        .or_else(|| profile.get("listenSongs"))
                        .and_then(|value| value.as_u64())
                        .unwrap_or(0),
                    create_time: profile
                        .get("createTime")
                        .and_then(|value| value.as_i64())
                        .unwrap_or(0),
                }));
            }
        }

        // 詳細介面失敗時：自己退回登入態基本資料，他人則視為無資料。
        if let Some(account) = account {
            if account.uid == target {
                return Ok(Some(UserProfile {
                    uid: account.uid,
                    nickname: account.nickname,
                    avatar: account.avatar,
                    background: None,
                    signature: None,
                    level: 0,
                    playlist_count: 0,
                    follows: 0,
                    followers: 0,
                    vip_type: 0,
                    events: 0,
                    listen_songs: 0,
                    create_time: 0,
                }));
            }
        }
        Ok(None)
    }

    /// 取得歌曲歌詞（原文 + 翻譯）。
    pub async fn song_lyric(&self, id: u64) -> Result<LyricPayload> {
        let value = self
            .plain_post(
                "/api/song/lyric",
                vec![
                    ("id".into(), id.to_string()),
                    ("lv".into(), "-1".into()),
                    ("kv".into(), "-1".into()),
                    ("tv".into(), "-1".into()),
                ],
            )
            .await?;
        let lrc = value
            .pointer("/lrc/lyric")
            .and_then(|value| value.as_str())
            .unwrap_or("");
        let translated = value
            .pointer("/tlyric/lyric")
            .and_then(|value| value.as_str())
            .unwrap_or("");
        Ok(LyricPayload {
            lines: parse_lyric(lrc),
            translated: parse_lyric(translated),
        })
    }

    pub async fn qr_login_key(&self) -> Result<(String, String)> {
        let value = self
            .plain_post(
                "/api/login/qrcode/unikey",
                vec![("type".into(), "1".into())],
            )
            .await?;
        let key = value
            .get("unikey")
            .and_then(|value| value.as_str())
            .ok_or_else(|| anyhow!("無法取得登入二維碼，請稍後再試"))?
            .to_string();
        let url = format!("https://music.163.com/login?codekey={key}");
        Ok((key, url))
    }

    pub async fn qr_login_check(&self, key: &str) -> Result<(i64, Option<AccountInfo>)> {
        let value = self
            .plain_post(
                "/api/login/qrcode/client/login",
                vec![("key".into(), key.to_string()), ("type".into(), "1".into())],
            )
            .await?;
        let code = value.get("code").and_then(|value| value.as_i64()).unwrap_or(0);
        if code == 803 {
            self.save_session().ok();
            let account = self.user_account().await.ok().flatten();
            return Ok((code, account));
        }
        Ok((code, None))
    }

    pub async fn my_playlists(&self) -> Result<Vec<RemotePlaylist>> {
        let account = self
            .user_account()
            .await?
            .ok_or_else(|| anyhow!("請先登入網易雲音樂"))?;
        self.playlists_of(account.uid).await
    }

    /// 指定使用者的公開歌單。
    pub async fn playlists_of(&self, uid: u64) -> Result<Vec<RemotePlaylist>> {
        let value = self
            .weapi_post(
                "/api/user/playlist",
                json!({ "uid": uid, "limit": 1000, "offset": 0, "includeVideo": true }),
            )
            .await?;
        Ok(value
            .get("playlist")
            .and_then(|value| value.as_array())
            .map(|items| items.iter().filter_map(remote_playlist).collect())
            .unwrap_or_default())
    }

    /// 聽歌排行：全部時間與最近一週。
    pub async fn listen_rank(&self, uid: u64) -> Result<ListenRank> {
        let value = self
            .weapi_post(
                "/api/v1/play/record",
                json!({ "uid": uid, "type": 0 }),
            )
            .await?;
        let map = |key: &str| -> Vec<RankedSong> {
            value
                .get(key)
                .and_then(|value| value.as_array())
                .map(|items| items.iter().filter_map(ranked_song).collect())
                .unwrap_or_default()
        };
        Ok(ListenRank {
            all: map("allData"),
            week: map("weekData"),
        })
    }

    pub async fn create_playlist(&self, name: &str) -> Result<u64> {
        let value = self
            .weapi_post(
                "/api/playlist/create",
                json!({ "name": name, "privacy": 10, "type": "NORMAL" }),
            )
            .await?;
        ensure_ok(&value)?;
        value
            .pointer("/playlist/id")
            .or_else(|| value.get("id"))
            .and_then(|value| value.as_u64())
            .ok_or_else(|| anyhow!("歌單已建立但無法取得 ID"))
    }

    pub async fn rename_playlist(&self, id: u64, name: &str) -> Result<()> {
        let value = self
            .weapi_post(
                "/api/playlist/update",
                json!({ "id": id, "name": name, "desc": "", "tags": [] }),
            )
            .await?;
        ensure_ok(&value)
    }

    pub async fn delete_playlist(&self, id: u64) -> Result<()> {
        let value = self
            .weapi_post("/api/playlist/delete", json!({ "pid": id }))
            .await?;
        ensure_ok(&value)
    }

    pub async fn add_tracks(&self, id: u64, ids: &[u64]) -> Result<()> {
        self.manipulate_tracks("add", id, ids).await
    }

    pub async fn remove_tracks(&self, id: u64, ids: &[u64]) -> Result<()> {
        self.manipulate_tracks("del", id, ids).await
    }

    async fn manipulate_tracks(&self, op: &str, id: u64, ids: &[u64]) -> Result<()> {
        for chunk in ids.chunks(500) {
            if chunk.is_empty() {
                continue;
            }
            let track_ids = format!(
                "[{}]",
                chunk
                    .iter()
                    .map(|id| id.to_string())
                    .collect::<Vec<_>>()
                    .join(",")
            );
            let value = self
                .weapi_post(
                    "/api/playlist/manipulate/tracks",
                    json!({ "op": op, "pid": id, "trackIds": track_ids, "imme": "true" }),
                )
                .await?;
            ensure_ok(&value)?;
        }
        Ok(())
    }

    pub async fn logout(&self) -> Result<()> {
        let _ = self.weapi_post("/api/logout", json!({})).await;
        {
            let mut store = self.cookie.lock().expect("cookie");
            store.clear();
            // 保留裝置 Cookie，避免下次登入被風控攔截。
            seed_device_cookies(&mut store);
        }
        std::fs::remove_file(&self.session_path).ok();
        Ok(())
    }

    async fn song_url(&self, id: u64) -> Result<Option<SongUrl>> {
        // 依帳號權限取最高音質：無損優先，其次 exhigh（320k）。
        let mut best: Option<SongUrl> = None;
        let better = |candidate: SongUrl, best: &mut Option<SongUrl>| -> bool {
            // 完整且 >=320k 直接採用；試聽片段永遠排在完整版本之後。
            if !candidate.trial && candidate.br >= 320_000 {
                *best = Some(candidate);
                return true;
            }
            let score = |item: &SongUrl| (if item.trial { 0u8 } else { 1u8 }, item.br);
            let improves = best
                .as_ref()
                .map(|current| score(&candidate) > score(current))
                .unwrap_or(true);
            if improves {
                *best = Some(candidate);
            }
            false
        };
        for level in ["lossless", "exhigh"] {
            if let Ok(value) = self
                .weapi_post(
                    "/api/song/enhance/player/url/v1",
                    json!({
                        "ids": format!("[{id}]"),
                        "level": level,
                        "encodeType": "flac",
                    }),
                )
                .await
            {
                if let Some(found) = extract_song_url(&value) {
                    if better(found, &mut best) {
                        return Ok(best);
                    }
                }
            }
        }
        for br in ["320000", "128000"] {
            if let Ok(value) = self
                .weapi_post(
                    "/api/song/enhance/player/url",
                    json!({ "ids": format!("[{id}]"), "br": br }),
                )
                .await
            {
                if let Some(found) = extract_song_url(&value) {
                    if better(found, &mut best) {
                        return Ok(best);
                    }
                }
            }
        }
        Ok(best)
    }

    fn download_lock(&self, id: u64) -> Arc<tokio::sync::Mutex<()>> {
        self.download_locks
            .lock()
            .expect("locks")
            .entry(id)
            .or_insert_with(|| Arc::new(tokio::sync::Mutex::new(())))
            .clone()
    }

    fn marker_path(&self, id: u64) -> PathBuf {
        self.cache_dir.join(format!("{id}.ok"))
    }

    fn cached_file(&self, id: u64) -> Option<(PathBuf, bool)> {
        let content = std::fs::read_to_string(self.marker_path(id)).ok()?;
        let content = content.trim();
        // v2 之後改為優先無損 / 320k；舊的低音質快取直接忽略並重新下載。
        if !content.starts_with("v2:") {
            return None;
        }
        let trial = content == "v2:trial";
        ["mp3", "flac", "m4a", "ogg", "wav"]
            .iter()
            .map(|ext| self.cache_dir.join(format!("{id}.{ext}")))
            .find(|path| path.is_file())
            .map(|path| (path, trial))
    }

    fn mark_cached(&self, id: u64, trial: bool) {
        std::fs::create_dir_all(&self.cache_dir).ok();
        let content = if trial { "v2:trial" } else { "v2:full" };
        std::fs::write(self.marker_path(id), content).ok();
    }

    /// 解析線上歌曲並下載到本地快取，回傳可交給 rodio 播放的路徑。
    pub async fn resolve_song_path(&self, id: u64) -> Result<PathBuf> {
        if let Some((path, _)) = self.cached_file(id) {
            return Ok(path);
        }
        let lock = self.download_lock(id);
        let _guard = lock.lock().await;
        if let Some((path, _)) = self.cached_file(id) {
            return Ok(path);
        }

        let track = self
            .song_url(id)
            .await?
            .ok_or_else(|| anyhow!("這首歌沒有可用音源（可能為 VIP / 版權受限）"))?;
        let ext = audio_ext(&track.url);
        let path = self.cache_dir.join(format!("{id}.{ext}"));
        let stamp = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|value| value.as_nanos())
            .unwrap_or(0);
        let partial = self.cache_dir.join(format!("{id}.{ext}.{stamp}.part"));

        self.download(&track.url, &partial).await?;
        tokio::fs::remove_file(&path).await.ok();
        match tokio::fs::rename(&partial, &path).await {
            Ok(()) => {}
            Err(err) => {
                tokio::fs::remove_file(&partial).await.ok();
                if !path.is_file() {
                    return Err(anyhow!("寫入音源快取失敗：{err}"));
                }
            }
        }
        self.mark_cached(id, track.trial);
        Ok(path)
    }

    /// 離線快取使用量（檔案數與位元組）。
    pub fn cache_stats(&self) -> CacheStats {
        let mut stats = CacheStats::default();
        let Ok(entries) = std::fs::read_dir(&self.cache_dir) else {
            return stats;
        };
        for entry in entries.flatten() {
            let Ok(metadata) = entry.metadata() else {
                continue;
            };
            if metadata.is_file() {
                stats.files += 1;
                stats.bytes += metadata.len();
            }
        }
        stats
    }

    /// 清除離線快取，回傳刪除的檔案數。
    pub fn clear_cache(&self) -> Result<u64> {
        let entries = std::fs::read_dir(&self.cache_dir)?;
        let mut removed = 0u64;
        for entry in entries.flatten() {
            let path = entry.path();
            if path.is_file() && std::fs::remove_file(&path).is_ok() {
                removed += 1;
            }
        }
        Ok(removed)
    }

    async fn download(&self, url: &str, dest: &Path) -> Result<()> {
        let mut last_err = None;
        for attempt in 0..2 {
            match self.download_once(url, dest).await {
                Ok(()) => return Ok(()),
                Err(err) => {
                    last_err = Some(err);
                    if attempt == 0 {
                        tokio::time::sleep(Duration::from_millis(500)).await;
                    }
                }
            }
        }
        Err(last_err.unwrap_or_else(|| anyhow!("下載音源失敗")))
    }

    async fn download_once(&self, url: &str, dest: &Path) -> Result<()> {
        let mut request = self
            .http
            .get(url)
            .timeout(Duration::from_secs(600))
            .header("User-Agent", UA)
            .header("Referer", DOMAIN);
        let cookie = self.cookie_header();
        if !cookie.is_empty() {
            request = request.header("Cookie", cookie);
        }
        let response = request.send().await?;
        if !response.status().is_success() {
            return Err(anyhow!("下載失敗（HTTP {}）", response.status()));
        }
        let expected = response.content_length();
        if let Some(parent) = dest.parent() {
            tokio::fs::create_dir_all(parent).await.ok();
        }
        let mut file =
            BufWriter::with_capacity(256 * 1024, tokio::fs::File::create(dest).await?);
        let mut written: u64 = 0;
        let mut stream = response.bytes_stream();
        while let Some(chunk) = stream.next().await {
            let chunk = chunk?;
            written += chunk.len() as u64;
            file.write_all(&chunk).await?;
        }
        file.flush().await?;
        if let Some(expected) = expected {
            if written != expected {
                return Err(anyhow!("下載不完整（{written}/{expected} bytes）"));
            }
        }
        Ok(())
    }
}

fn extract_song_url(value: &Value) -> Option<SongUrl> {
    let entry = value.get("data")?.as_array()?.first()?;
    if let Some(code) = entry.get("code").and_then(|code| code.as_i64()) {
        if code != 200 {
            return None;
        }
    }
    let url = entry
        .get("url")
        .and_then(|value| value.as_str())
        .filter(|url| !url.is_empty())?;
    let trial = entry
        .get("freeTrialInfo")
        .map(|value| !value.is_null())
        .unwrap_or(false);
    Some(SongUrl {
        url: url.to_string(),
        trial,
        br: entry
            .get("br")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
    })
}

fn audio_ext(url: &str) -> &'static str {
    let lower = url.to_ascii_lowercase();
    if lower.contains(".flac") {
        "flac"
    } else if lower.contains(".m4a") {
        "m4a"
    } else if lower.contains(".ogg") {
        "ogg"
    } else if lower.contains(".wav") {
        "wav"
    } else {
        "mp3"
    }
}

fn remote_song(value: &Value) -> Option<RemoteSong> {
    let id = value.get("id")?.as_u64()?;
    let name = value
        .get("name")
        .and_then(|value| value.as_str())
        .unwrap_or("未知歌曲")
        .to_string();
    let artists = value
        .get("artists")
        .or_else(|| value.get("ar"))
        .and_then(|value| value.as_array())
        .map(|items| {
            items
                .iter()
                .filter_map(|item| item.get("name").and_then(|name| name.as_str()))
                .collect::<Vec<_>>()
                .join(" / ")
        })
        .unwrap_or_default();
    let album = value
        .get("album")
        .or_else(|| value.get("al"))
        .and_then(|album| album.get("name"))
        .and_then(|name| name.as_str())
        .unwrap_or("")
        .to_string();
    let cover = value
        .get("album")
        .or_else(|| value.get("al"))
        .and_then(|album| album.get("picUrl"))
        .and_then(|url| url.as_str())
        .map(|url| url.to_string());
    let duration = value
        .get("duration")
        .or_else(|| value.get("dt"))
        .and_then(|value| value.as_u64())
        .map(|ms| ms as f64 / 1000.0)
        .unwrap_or(0.0);

    let fee = value
        .get("fee")
        .or_else(|| value.pointer("/privilege/fee"))
        .and_then(|value| value.as_u64())
        .unwrap_or(0);

    Some(RemoteSong {
        id,
        name,
        artists: if artists.is_empty() {
            "未知歌手".to_string()
        } else {
            artists
        },
        album,
        duration,
        cover,
        vip: fee == 1,
    })
}

fn remote_playlist(value: &Value) -> Option<RemotePlaylist> {
    let id = value.get("id")?.as_u64()?;
    let name = value
        .get("name")
        .and_then(|value| value.as_str())
        .unwrap_or("歌單")
        .to_string();
    let track_count = value
        .get("trackCount")
        .or_else(|| value.get("trackcount"))
        .and_then(|value| value.as_u64())
        .or_else(|| {
            value
                .get("trackIds")
                .and_then(|value| value.as_array())
                .map(|items| items.len() as u64)
        })
        .or_else(|| {
            value
                .get("tracks")
                .and_then(|value| value.as_array())
                .map(|items| items.len() as u64)
        })
        .unwrap_or(0);
    let creator = value
        .get("creator")
        .and_then(|creator| creator.get("nickname"))
        .and_then(|value| value.as_str())
        .unwrap_or("")
        .to_string();
    let cover = value
        .get("coverImgUrl")
        .or_else(|| value.get("picUrl"))
        .and_then(|value| value.as_str())
        .map(|value| value.to_string());
    let special = value
        .get("specialType")
        .and_then(|value| value.as_u64())
        .unwrap_or(0)
        != 0;
    let creator_id = value
        .get("creator")
        .and_then(|creator| creator.get("userId"))
        .and_then(|value| value.as_u64())
        .unwrap_or(0);
    let subscribed = value
        .get("subscribed")
        .and_then(|value| value.as_bool())
        .unwrap_or(false);
    Some(RemotePlaylist {
        id,
        name,
        track_count,
        creator,
        cover,
        subscribed,
        creator_id,
        special,
    })
}

fn remote_artist(value: &Value) -> Option<RemoteArtist> {
    let id = value.get("id")?.as_u64()?;
    Some(RemoteArtist {
        id,
        name: value
            .get("name")
            .and_then(|value| value.as_str())
            .unwrap_or("未知歌手")
            .to_string(),
        avatar: value
            .get("picUrl")
            .or_else(|| value.get("img1v1Url"))
            .or_else(|| value.get("avatar"))
            .and_then(|value| value.as_str())
            .filter(|value| !value.is_empty())
            .map(|value| value.to_string()),
        album_size: value
            .get("albumSize")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
        music_size: value
            .get("musicSize")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
        brief: value
            .get("briefDesc")
            .and_then(|value| value.as_str())
            .filter(|value| !value.is_empty())
            .map(|value| value.to_string()),
    })
}

fn remote_album(value: &Value) -> Option<RemoteAlbum> {
    let id = value.get("id")?.as_u64()?;
    let artist = value
        .get("artist")
        .map(|artist| {
            artist
                .get("name")
                .and_then(|value| value.as_str())
                .or_else(|| artist.as_str())
                .unwrap_or("")
                .to_string()
        })
        .unwrap_or_default();
    Some(RemoteAlbum {
        id,
        name: value
            .get("name")
            .and_then(|value| value.as_str())
            .unwrap_or("未知專輯")
            .to_string(),
        artist,
        cover: value
            .get("picUrl")
            .and_then(|value| value.as_str())
            .filter(|value| !value.is_empty())
            .map(|value| value.to_string()),
        track_count: value
            .get("trackCount")
            .or_else(|| value.get("size"))
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
        publish_time: value.get("publishTime").and_then(|value| value.as_i64()),
    })
}

fn comment_item(value: &Value) -> Option<CommentItem> {
    let id = value
        .get("commentId")
        .or_else(|| value.get("commentIdStr"))
        .and_then(|value| {
            value
                .as_u64()
                .or_else(|| value.as_str().and_then(|text| text.parse().ok()))
        })?;
    Some(CommentItem {
        id,
        nickname: value
            .pointer("/user/nickname")
            .and_then(|value| value.as_str())
            .unwrap_or("匿名用戶")
            .to_string(),
        avatar: value
            .pointer("/user/avatarUrl")
            .and_then(|value| value.as_str())
            .filter(|value| !value.is_empty())
            .map(|value| value.to_string()),
        content: value
            .get("content")
            .and_then(|value| value.as_str())
            .unwrap_or("")
            .to_string(),
        time: value.get("time").and_then(|value| value.as_i64()).unwrap_or(0),
        liked: value
            .get("likedCount")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
        user_id: value
            .pointer("/user/userId")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
    })
}

fn ranked_song(value: &Value) -> Option<RankedSong> {
    let song = value.get("song").and_then(remote_song)?;
    Some(RankedSong {
        song,
        play_count: value
            .get("playCount")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
        score: value
            .get("score")
            .and_then(|value| value.as_u64())
            .unwrap_or(0),
    })
}

fn ensure_ok(value: &Value) -> Result<()> {
    let code = value
        .get("code")
        .and_then(|value| value.as_i64())
        .unwrap_or(200);
    if code != 200 {
        let message = value
            .get("message")
            .or_else(|| value.get("msg"))
            .and_then(|value| value.as_str())
            .unwrap_or("網易雲操作失敗");
        return Err(anyhow!("{message}（code {code}）"));
    }
    Ok(())
}

/// 解析 LRC 歌詞；支援一行多時間標籤，並依時間排序。
pub fn parse_lyric(raw: &str) -> Vec<LyricLine> {
    let mut lines = Vec::new();
    for line in raw.lines() {
        let mut rest = line.trim();
        let mut times = Vec::new();
        while let Some(stripped) = rest.strip_prefix('[') {
            let Some(end) = stripped.find(']') else { break };
            let tag = &stripped[..end];
            if let Some(time) = parse_timestamp(tag) {
                times.push(time);
            }
            rest = stripped[end + 1..].trim_start();
        }
        let text = rest.trim();
        if text.is_empty() {
            continue;
        }
        for time in times {
            lines.push(LyricLine {
                time,
                text: text.to_string(),
            });
        }
    }
    lines.sort_by(|a, b| a.time.total_cmp(&b.time));
    lines
}

fn parse_timestamp(tag: &str) -> Option<f64> {
    let mut parts = tag.split(':');
    let minutes: f64 = parts.next()?.trim().parse().ok()?;
    let seconds: f64 = parts.next()?.trim().parse().ok()?;
    if minutes < 0.0 || seconds < 0.0 {
        return None;
    }
    Some(minutes * 60.0 + seconds)
}

#[cfg(test)]
mod tests {
    use super::parse_lyric;

    #[test]
    fn parses_sorted_lines() {
        let raw = "[00:05.50]第二句\n[00:01.00]第一句\n";
        let lines = parse_lyric(raw);
        assert_eq!(lines.len(), 2);
        assert!((lines[0].time - 1.0).abs() < 0.001);
        assert_eq!(lines[0].text, "第一句");
        assert!((lines[1].time - 5.5).abs() < 0.001);
    }

    #[test]
    fn expands_multiple_timestamps() {
        let raw = "[00:01.00][00:03.00]同一句\n";
        let lines = parse_lyric(raw);
        assert_eq!(lines.len(), 2);
        assert_eq!(lines[0].text, "同一句");
        assert_eq!(lines[1].text, "同一句");
    }

    #[test]
    fn ignores_metadata_and_empty_lines() {
        let raw = "[ar:歌手]\n[00:01.00]\n\n[00:02.00]歌詞\n";
        let lines = parse_lyric(raw);
        assert_eq!(lines.len(), 1);
        assert_eq!(lines[0].text, "歌詞");
    }
}
