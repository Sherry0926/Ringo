use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::{Duration, Instant};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

use crate::netease::AccountInfo;

const QQ_LOGIN_URL: &str = "https://music.163.com/api/sns/authorize?snsType=5&clientType=web2&callbackType=Login&forcelogin=true";
const COOKIE_URL: &str = "https://music.163.com/";
const TIMEOUT: Duration = Duration::from_secs(300);

#[derive(Debug, Clone, Serialize)]
pub struct QqLoginResult {
    pub ok: bool,
    pub error: Option<String>,
    pub account: Option<AccountInfo>,
}

/// QQ 快捷登入：直接使用 Tauri 的 WebviewWindow。
/// 先前自建 tao EventLoop + wry WebView 會與 Tauri 的事件迴圈衝突，
/// 造成 0xc0000005（STATUS_ACCESS_VIOLATION）崩潰，因此改為單一 WebView2 環境。
pub struct QqLogin {
    busy: Arc<AtomicBool>,
}

impl QqLogin {
    pub fn new() -> Self {
        Self {
            busy: Arc::new(AtomicBool::new(false)),
        }
    }

    pub fn start(&self, app: AppHandle) -> Result<(), String> {
        if self.busy.swap(true, Ordering::SeqCst) {
            return Err("QQ 登入視窗已開啟，請完成授權".to_string());
        }

        // 清掉殘留的登入視窗，避免同 label 衝突。
        for (label, window) in app.webview_windows() {
            if label.starts_with("qq-login") {
                let _ = window.close();
            }
        }

        let label = format!("qq-login-{}", now_millis());
        let url = match tauri::Url::parse(QQ_LOGIN_URL) {
            Ok(url) => url,
            Err(err) => {
                self.busy.store(false, Ordering::SeqCst);
                return Err(format!("登入網址無效：{err}"));
            }
        };

        let window = match WebviewWindowBuilder::new(
            &app,
            label.as_str(),
            WebviewUrl::External(url),
        )
        .title("網易雲音樂 - QQ 登入")
        .inner_size(1000.0, 760.0)
        .center()
        .build()
        {
            Ok(window) => window,
            Err(err) => {
                self.busy.store(false, Ordering::SeqCst);
                return Err(format!("建立登入視窗失敗：{err}"));
            }
        };

        let busy = Arc::clone(&self.busy);
        tauri::async_runtime::spawn(async move {
            let outcome = poll_login(&app, &window, &label).await;
            let _ = window.close();
            busy.store(false, Ordering::SeqCst);

            match outcome {
                Ok(raw) => {
                    let state = app.state::<crate::AppState>();
                    state.api.set_session_cookies(&raw);
                    let account = state.api.user_account().await.ok().flatten();
                    let ok = account.is_some();
                    let _ = app.emit(
                        "qq-login-result",
                        QqLoginResult {
                            ok,
                            error: if ok {
                                None
                            } else {
                                Some("已取得授權，但無法讀取帳號資料".to_string())
                            },
                            account,
                        },
                    );
                }
                Err(error) => {
                    let _ = app.emit(
                        "qq-login-result",
                        QqLoginResult {
                            ok: false,
                            error: Some(error),
                            account: None,
                        },
                    );
                }
            }
        });

        Ok(())
    }
}

async fn poll_login(
    app: &AppHandle,
    window: &WebviewWindow,
    label: &str,
) -> Result<String, String> {
    let started = Instant::now();
    let mut baseline: Option<String> = None;
    let mut baseline_captured = false;
    let mut seen_qq = false;
    let mut last_check = Instant::now();

    loop {
        tokio::time::sleep(Duration::from_millis(400)).await;

        if app.get_webview_window(label).is_none() {
            return Err("已取消 QQ 登入".to_string());
        }
        if started.elapsed() > TIMEOUT {
            return Err("QQ 登入逾時（5 分鐘）".to_string());
        }

        let current = match window.url() {
            Ok(url) => url,
            Err(_) => return Err("已取消 QQ 登入".to_string()),
        };
        let text = current.as_str();

        if text.contains("graph.qq.com") {
            seen_qq = true;
        }
        if !baseline_captured && text.contains("/api/sns/authorize") {
            baseline = login_cookies(window).map(|(identity, _)| identity);
            baseline_captured = true;
        }

        let back_on_music =
            text.contains("music.163.com") && !text.contains("/api/sns/authorize");
        if back_on_music && last_check.elapsed() >= Duration::from_millis(600) {
            last_check = Instant::now();
            if let Some((identity, raw)) = login_cookies(window) {
                let changed = baseline
                    .as_deref()
                    .map_or(false, |old| old != identity.as_str());
                if seen_qq || text.contains("/back/") || changed {
                    return Ok(raw);
                }
            }
        }
    }
}

fn login_cookies(window: &WebviewWindow) -> Option<(String, String)> {
    let url = tauri::Url::parse(COOKIE_URL).ok()?;
    let cookies = window
        .cookies_for_url(url)
        .or_else(|_| window.cookies())
        .ok()?;
    let identity = cookies
        .iter()
        .find(|cookie| cookie.name() == "MUSIC_U")
        .map(|cookie| cookie.value().to_string())?;
    if identity.is_empty() {
        return None;
    }
    let raw = cookies
        .iter()
        .filter(|cookie| !cookie.value().is_empty())
        .map(|cookie| format!("{}={}", cookie.name(), cookie.value()))
        .collect::<Vec<_>>()
        .join("; ");
    Some((identity, raw))
}

fn now_millis() -> u128 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|duration| duration.as_millis())
        .unwrap_or(0)
}
