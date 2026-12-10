mod audio;
mod graphics;
mod library;
mod media;
mod netease;
mod qq_login;

use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use audio::{AudioEngine, AudioSettings, PlayerState};
use media::{MediaController, MediaMetadataPayload};
use netease::{
    parse_lyric, AccountInfo, AlbumDetail, ArtistDetail, CacheStats, CommentsPayload,
    ListenRank, LyricPayload, NeteaseApi, PlaylistDetail, RemoteAlbum, RemoteArtist,
    RemotePlaylist, RemoteSong, UserProfile,
};
use qq_login::QqLogin;
use serde::Serialize;
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::Emitter;
use tauri::Manager;

pub struct AppState {
    audio: AudioEngine,
    api: NeteaseApi,
    qq: QqLogin,
    media: Arc<Mutex<Option<MediaController>>>,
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
fn get_spectrum(state: tauri::State<'_, AppState>) -> Vec<f32> {
    state.audio.spectrum()
}

#[tauri::command]
fn get_hardware_acceleration() -> bool {
    graphics::hardware_acceleration()
}

#[tauri::command]
fn set_hardware_acceleration(enabled: bool) -> Result<(), String> {
    graphics::set_hardware_acceleration(enabled)
}

#[tauri::command]
fn restart_app(app: tauri::AppHandle) {
    app.restart();
}

#[tauri::command]
fn get_audio_settings(state: tauri::State<'_, AppState>) -> AudioSettings {
    state.audio.settings()
}

#[tauri::command]
fn set_playback_speed(state: tauri::State<'_, AppState>, speed: f32) {
    state.audio.set_speed(speed);
}

#[tauri::command]
fn set_equalizer(state: tauri::State<'_, AppState>, gains: Vec<f32>, enabled: bool) {
    state.audio.set_equalizer(gains, enabled);
}

#[tauri::command]
fn set_normalization(state: tauri::State<'_, AppState>, enabled: bool) {
    state.audio.set_normalization(enabled);
}

#[tauri::command]
fn set_seamless(state: tauri::State<'_, AppState>, enabled: bool) {
    state.audio.set_seamless(enabled);
}

#[tauri::command]
fn cache_stats(state: tauri::State<'_, AppState>) -> CacheStats {
    state.api.cache_stats()
}

#[tauri::command]
fn clear_cache(state: tauri::State<'_, AppState>) -> Result<u64, String> {
    state.api.clear_cache().map_err(|err| err.to_string())
}

#[tauri::command]
fn media_set_metadata(
    app: tauri::AppHandle,
    state: tauri::State<'_, AppState>,
    title: String,
    artist: String,
    album: String,
    cover: Option<String>,
    duration: Option<f64>,
) {
    if let Some(media) = ensure_media(&app, &state.media) {
        media.set_metadata(MediaMetadataPayload {
            title,
            artist,
            album,
            cover,
            duration,
        });
    }
}

/// 建立（或取得）系統媒體控制器；主視窗尚未就緒時回傳 None。
fn ensure_media(
    app: &tauri::AppHandle,
    slot: &Arc<Mutex<Option<MediaController>>>,
) -> Option<MediaController> {
    let mut guard = slot.lock().ok()?;
    if guard.is_none() {
        #[cfg(target_os = "windows")]
        {
            let hwnd = app
                .get_webview_window("main")
                .and_then(|window| window.hwnd().ok())
                .map(|hwnd| hwnd.0 as usize)
                .unwrap_or(0);
            if hwnd != 0 {
                *guard = Some(MediaController::new(app.clone(), hwnd));
            }
        }
    }
    guard.clone()
}

/// 以系統瀏覽器開啟外部連結（僅允許 https）。
#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    if !url.starts_with("https://") {
        return Err("只允許開啟 https 連結".to_string());
    }
    open::that(url).map_err(|err| format!("無法開啟瀏覽器：{err}"))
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
async fn online_search_artists(
    state: tauri::State<'_, AppState>,
    keyword: String,
    limit: Option<u32>,
) -> Result<Vec<RemoteArtist>, String> {
    state
        .api
        .search_artists(&keyword, limit.unwrap_or(30))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_search_albums(
    state: tauri::State<'_, AppState>,
    keyword: String,
    limit: Option<u32>,
) -> Result<Vec<RemoteAlbum>, String> {
    state
        .api
        .search_albums(&keyword, limit.unwrap_or(30))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_artist_detail(
    state: tauri::State<'_, AppState>,
    id: u64,
) -> Result<ArtistDetail, String> {
    state
        .api
        .artist_detail(id)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_album_detail(
    state: tauri::State<'_, AppState>,
    id: u64,
) -> Result<AlbumDetail, String> {
    state
        .api
        .album_detail(id)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_personalized_playlists(
    state: tauri::State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<RemotePlaylist>, String> {
    state
        .api
        .personalized_playlists(limit.unwrap_or(12))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_subscribed_playlists(
    state: tauri::State<'_, AppState>,
) -> Result<Vec<RemotePlaylist>, String> {
    state
        .api
        .subscribed_playlists()
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_new_songs(
    state: tauri::State<'_, AppState>,
    limit: Option<u32>,
) -> Result<Vec<RemoteSong>, String> {
    state
        .api
        .new_songs(limit.unwrap_or(12))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_song_comments(
    state: tauri::State<'_, AppState>,
    id: u64,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<CommentsPayload, String> {
    state
        .api
        .song_comments(id, limit.unwrap_or(30), offset.unwrap_or(0))
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_resource_comments(
    state: tauri::State<'_, AppState>,
    thread: String,
    limit: Option<u32>,
    offset: Option<u32>,
) -> Result<CommentsPayload, String> {
    if !(thread.starts_with("R_SO_4_")
        || thread.starts_with("R_AL_3_")
        || thread.starts_with("A_PL_0_"))
    {
        return Err("不支援的評論類型".to_string());
    }
    state
        .api
        .resource_comments(thread, limit.unwrap_or(30), offset.unwrap_or(0))
        .await
        .map_err(|err| err.to_string())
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
    uid: Option<u64>,
) -> Result<Option<UserProfile>, String> {
    state
        .api
        .user_profile_of(uid)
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
async fn online_user_playlists(
    state: tauri::State<'_, AppState>,
    uid: u64,
) -> Result<Vec<RemotePlaylist>, String> {
    state
        .api
        .playlists_of(uid)
        .await
        .map_err(|err| err.to_string())
}

#[tauri::command]
async fn online_listen_rank(
    state: tauri::State<'_, AppState>,
    uid: Option<u64>,
) -> Result<ListenRank, String> {
    let target = match uid {
        Some(value) => value,
        None => state
            .api
            .user_account()
            .await
            .map_err(|err| err.to_string())?
            .ok_or_else(|| "請先登入網易雲音樂".to_string())?
            .uid,
    };
    state
        .api
        .listen_rank(target)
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
            // 主視窗改為手動建立：依「硬體加速」設定決定 WebView2 啟動參數。
            let mut window_builder = tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("網易雲音樂")
            .inner_size(1280.0, 800.0)
            .min_inner_size(1024.0, 640.0)
            .center()
            .decorations(false)
            .resizable(true);
            if let Some(args) = graphics::webview_args() {
                window_builder = window_builder.additional_browser_args(&args);
            }
            window_builder.build()?;

            let audio = AudioEngine::new(app.handle().clone());
            let api = NeteaseApi::new().map_err(|err| err.to_string())?;

            // 媒體控制器延遲建立：確保主視窗（HWND）已就緒。
            let media_slot: Arc<Mutex<Option<MediaController>>> = Arc::new(Mutex::new(None));
            {
                let slot = Arc::clone(&media_slot);
                let handle = app.handle().clone();
                let audio = audio.clone();
                std::thread::spawn(move || {
                    let mut last = (true, u64::MAX);
                    loop {
                        std::thread::sleep(std::time::Duration::from_millis(1000));
                        let Some(controller) = ensure_media(&handle, &slot) else {
                            continue;
                        };
                        let state = audio.state();
                        if state.empty {
                            if !last.0 {
                                controller.set_playback(false, None);
                                last = (true, u64::MAX);
                            }
                            continue;
                        }
                        let key = (!state.paused, state.position as u64);
                        if key != last {
                            controller.set_playback(!state.paused, Some(state.position));
                            last = key;
                        }
                    }
                });
            }

            // 系統托盤：顯示視窗、播放控制、退出
            let show_item = MenuItem::with_id(app, "show", "顯示主視窗", true, None::<&str>)?;
            let toggle_item =
                MenuItem::with_id(app, "toggle", "播放 / 暫停", true, None::<&str>)?;
            let next_item = MenuItem::with_id(app, "next", "下一首", true, None::<&str>)?;
            let quit_item = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;
            let tray_menu = Menu::with_items(
                app,
                &[&show_item, &toggle_item, &next_item, &quit_item],
            )?;
            let mut tray_builder = TrayIconBuilder::with_id("ringo-tray")
                .menu(&tray_menu)
                .show_menu_on_left_click(false)
                .tooltip("Ringo")
                .on_menu_event(|app, event| match event.id.as_ref() {
                    "show" => {
                        if let Some(window) = app.get_webview_window("main") {
                            let _ = window.show();
                            let _ = window.set_focus();
                        }
                    }
                    "toggle" => {
                        let _ = app.emit("tray-action", "toggle");
                    }
                    "next" => {
                        let _ = app.emit("tray-action", "next");
                    }
                    "quit" => app.exit(0),
                    _ => {}
                })
                .on_tray_icon_event(|tray, event| {
                    if let TrayIconEvent::Click {
                        button: MouseButton::Left,
                        ..
                    } = event
                    {
                        let app = tray.app_handle();
                        if let Some(window) = app.get_webview_window("main") {
                            if window.is_visible().unwrap_or(false) {
                                let _ = window.hide();
                            } else {
                                let _ = window.show();
                                let _ = window.set_focus();
                            }
                        }
                    }
                });
            if let Some(icon) = app.default_window_icon().cloned() {
                tray_builder = tray_builder.icon(icon);
            }
            match tray_builder.build(app) {
                Ok(_tray) => {}
                Err(err) => eprintln!("系統托盤建立失敗：{err}"),
            }

            // 關閉視窗時縮到托盤，持續背景播放。
            if let Some(window) = app.get_webview_window("main") {
                let handle = app.handle().clone();
                window.on_window_event(move |event| {
                    if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                        api.prevent_close();
                        if let Some(window) = handle.get_webview_window("main") {
                            let _ = window.hide();
                        }
                    }
                });
            }

            // 音訊輸出裝置變更（例如拔耳機）時暫停播放。
            {
                let handle = app.handle().clone();
                let audio = audio.clone();
                std::thread::spawn(move || {
                    use cpal::traits::{DeviceTrait, HostTrait};
                    let host = cpal::default_host();
                    let mut last = host
                        .default_output_device()
                        .and_then(|device| device.name().ok())
                        .unwrap_or_default();
                    loop {
                        // 裝置列舉（WASAPI）成本較高，拉長到 5 秒可降低待機 CPU。
                        std::thread::sleep(std::time::Duration::from_secs(5));
                        let current = host
                            .default_output_device()
                            .and_then(|device| device.name().ok())
                            .unwrap_or_default();
                        if !last.is_empty() && !current.is_empty() && current != last {
                            let state = audio.state();
                            if !state.empty && !state.paused {
                                audio.toggle();
                                let _ = handle.emit("audio-device-changed", current.clone());
                            }
                        }
                        last = current;
                    }
                });
            }

            app.manage(AppState {
                audio,
                api,
                qq: QqLogin::new(),
                media: media_slot,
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
            get_spectrum,
            get_hardware_acceleration,
            set_hardware_acceleration,
            restart_app,
            get_audio_settings,
            set_playback_speed,
            set_equalizer,
            set_normalization,
            set_seamless,
            cache_stats,
            clear_cache,
            media_set_metadata,
            open_external,
            scan_library,
            online_search_songs,
            online_search_playlists,
            online_search_artists,
            online_search_albums,
            online_artist_detail,
            online_album_detail,
            online_personalized_playlists,
            online_subscribed_playlists,
            online_new_songs,
            online_song_comments,
            online_resource_comments,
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
            online_user_playlists,
            online_listen_rank,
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
