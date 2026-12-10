use std::path::PathBuf;

use serde::{Deserialize, Serialize};

const APP_DIR: &str = "com.sou.neteasedesktop";
const CONFIG_FILE: &str = "graphics.json";

#[derive(Debug, Serialize, Deserialize)]
struct GraphicsConfig {
    hardware_acceleration: bool,
}

fn config_path() -> PathBuf {
    let base = dirs::data_dir().unwrap_or_else(std::env::temp_dir);
    base.join(APP_DIR).join(CONFIG_FILE)
}

/// 硬體加速預設開啟；只有使用者明確關閉時才回傳 false。
pub fn hardware_acceleration() -> bool {
    std::fs::read_to_string(config_path())
        .ok()
        .and_then(|raw| serde_json::from_str::<GraphicsConfig>(&raw).ok())
        .map(|config| config.hardware_acceleration)
        .unwrap_or(true)
}

pub fn set_hardware_acceleration(enabled: bool) -> Result<(), String> {
    let path = config_path();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|err| format!("建立設定目錄失敗：{err}"))?;
    }
    let raw = serde_json::to_string_pretty(&GraphicsConfig {
        hardware_acceleration: enabled,
    })
    .map_err(|err| format!("序列化設定失敗：{err}"))?;
    std::fs::write(&path, raw).map_err(|err| format!("寫入設定失敗：{err}"))
}

/// 依設定組出 WebView2 啟動參數。
/// 硬體加速開啟時回傳 None，沿用 wry 的預設值（GPU 加速）。
pub fn webview_args() -> Option<String> {
    if hardware_acceleration() {
        return None;
    }
    // 保留 wry 預設的 --disable-features，再額外停用 GPU。
    Some(
        "--disable-features=msWebOOUI,msPdfOOUI,msSmartScreenProtection \
         --disable-gpu --disable-gpu-compositing"
            .to_string(),
    )
}
