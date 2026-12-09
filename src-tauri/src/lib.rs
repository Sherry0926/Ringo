mod audio;
mod library;
mod netease;
mod qq_login;

use std::path::{Path, PathBuf};

use audio::{AudioEngine, PlayerState};
use netease::{
    parse_lyric, AccountInfo, LyricPayload, NeteaseApi, PlaylistDetail, RemotePlaylist,
    RemoteSong, UserProfile,
};
use qq_login::QqLogin;
use serde::Serialize;
use tauri::Manager;

pub struct AppState {
    audio: AudioEngine,
    api: NeteaseApi,
    qq: QqLogin,
}

#[derive(Serialize)]
struct QrLoginKey {
    key: String,
    url: String,
}

#[derive(Serialize)]
struct QrLoginState {
    code: i64,
    account: Option<AccountInfo>,
}

#[tauri::command]
fn play_path(state: tauri::State<'_, AppState>, path: String) {
    state.audio.play(PathBuf::from(path));
}

#[tauri::command]
fn toggle_playback(state: tauri::State<'_, AppState>) {
    state.audio.toggle();
}

#[tauri::command]
fn stop_playback(state: tauri::State<'_, AppState>) {
    state.audio.stop();
}

#[tauri::command]
fn seek(state: tauri::State<'_, AppState>, position: f64) {
    state.audio.seek(position);
}

#[tauri::command]
fn set_volume(state: tauri::State<'_, AppState>, volume: f32) {
    state.audio.set_volume(volume);
}

#[tauri::command]
fn get_player_state(state: tauri::State<'_, AppState>) -> PlayerState {
    state.audio.state()
}

#[tauri::command]
async fn scan_library(dir: String) -> Result<Vec<library::Track>, String> {
    tauri::async_runtime::spawn_blocking(move || library::scan(Path::new(&dir)))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_search_songs(
    state: tauri::State<'_, AppState>,
    keyword: String,
    limit: Option<u32>,
) -> Result<Vec<RemoteSong>, String> {
    state
        .api
        .search_songs(&keyword, limit.unwrap_or(50))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_search_playlists(
    state: tauri::State<'_, AppState>,
    keyword: String,
    limit: Option<u32>,
) -> Result<Vec<RemotePlaylist>, String> {
    state
        .api
        .search_playlists(&keyword, limit.unwrap_or(30))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_playlist_detail(
    state: tauri::State<'_, AppState>,
    id: u64,
) -> Result<PlaylistDetail, String> {
    state
        .api
        .playlist_detail(id)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_daily(state: tauri::State<'_, AppState>) -> Result<Vec<RemoteSong>, String> {
    state.api.daily_songs().await.map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_toplist(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<RemotePlaylist>, String> {
    state.api.toplist().await.map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_login(
    state: tauri::State<'_, AppState>,
    username: String,
    password: String,
) -> Result<AccountInfo, String> {
    state
        .api
        .login_password(&username, &password)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_account(
    state: tauri::State<'_, AppState>,
) -> Result<Option<AccountInfo>, String> {
    state
        .api
        .user_account()
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_user_profile(
    state: tauri::State<'_, AppState>,
) -> Result<Option<UserProfile>, String> {
    state
        .api
        .user_profile()
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_song_lyric(
    state: tauri::State<'_, AppState>,
    id: u64,
) -> Result<LyricPayload, String> {
    state
        .api
        .song_lyric(id)
        .await
        .map_err(|err| err.to_string())
}

/// 讀取本地歌曲同目錄的 .lrc 歌詞（若有）。
#[tauri::command]
async fn local_lyric(path: String) -> Result<Option<LyricPayload>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let audio_path = Path::new(&path);
        let lrc_path = audio_path.with_extension("lrc");
        if !lrc_path.is_file() {
            return Ok(None);
        }
        let raw = std::fs::read_to_string(&lrc_path)
            .map_err(|err| format!("讀取歌詞檔失敗：{err}"))?;
        Ok(Some(LyricPayload {
            lines: parse_lyric(&raw),
            translated: Vec::new(),
        }))
    })
    .await
    .map_err(|err| err.to_string())?
}

#[tauri::command]
async fn online_logout(state: tauri::State<'_, AppState>) -> Result<(), String> {
    state.api.logout().await.map_err(|err| err.to_string())
}

#[tauri::command]
async fn qr_login_create(state: tauri::State<'_, AppState>) -> Result<QrLoginKey, String> {
    let (key, url) = state
        .api
        .qr_login_key()
        .await
        .map_err(|err| err.to_string())?;
    Ok(QrLoginKey { key, url })
}

#[tauri::command]
async fn qr_login_check(
    state: tauri::State<'_, AppState>,
    key: String,
) -> Result<QrLoginState, String> {
    let (code, account) = state
        .api
        .qr_login_check(&key)
        .await
        .map_err(|err| err.to_string())?;
    Ok(QrLoginState { code, account })
}

#[tauri::command]
fn qq_login_start(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
) -> Result<(), String> {
    state.qq.start(app)
}

#[tauri::command]
async fn online_my_playlists(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<RemotePlaylist>, String> {
    state
        .api
        .my_playlists()
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_create_playlist(
    state: tauri::State<'_, AppState>,
    name: String,
) -> Result<u64, String> {
    state
        .api
        .create_playlist(&name)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_rename_playlist(
    state: tauri::State<'_, AppState>,
    id: u64,
    name: String,
) -> Result<(), String> {
    state
        .api
        .rename_playlist(id, &name)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_delete_playlist(
    state: tauri::State<'_, AppState>,
    id: u64,
) -> Result<(), String> {
    state
        .api
        .delete_playlist(id)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_add_tracks(
    state: tauri::State<'_, AppState>,
    id: u64,
    ids: Vec<u64>,
) -> Result<(), String> {
    state
        .api
        .add_tracks(id, &ids)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_remove_tracks(
    state: tauri::State<'_, AppState>,
    id: u64,
    ids: Vec<u64>,
) -> Result<(), String> {
    state
        .api
        .remove_tracks(id, &ids)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn resolve_online_song(
    state: tauri::State<'_, AppState>,
    id: u64,
) -> Result<String, String> {
    state
        .api
        .resolve_song_path(id)
        .await
        .map(|path| path.to_string_lossy().to_string())
        .map_err(|err| err.to_string())
}

pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let audio = AudioEngine::new(app.handle().clone());
            let api = NeteaseApi::new().map_err(|err| err.to_string())?;
            app.manage(AppState {
                audio,
                api,
                qq: QqLogin::new(),
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            play_path,
            toggle_playback,
            stop_playback,
            seek,
            set_volume,
            get_player_state,
            scan_library,
            online_search_songs,
            online_search_playlists,
            online_playlist_detail,
            online_daily,
            online_toplist,
            online_login,
            online_account,
            online_user_profile,
            online_song_lyric,
            local_lyric,
            online_logout,
            qr_login_create,
            qr_login_check,
            qq_login_start,
            online_my_playlists,
            online_create_playlist,
            online_rename_playlist,
            online_delete_playlist,
            online_add_tracks,
            online_remove_tracks,
            resolve_online_song,
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
