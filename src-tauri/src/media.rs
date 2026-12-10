use std::sync::mpsc::{channel, Receiver, Sender};
use std::sync::{Arc, Mutex};

use serde::Serialize;
use tauri::AppHandle;

#[derive(Debug, Clone, Serialize)]
pub struct MediaControlPayload {
    pub action: String,
    pub position: Option<f64>,
    pub delta: Option<f64>,
}

#[derive(Debug, Clone, Default)]
pub struct MediaMetadataPayload {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub cover: Option<String>,
    pub duration: Option<f64>,
}

enum MediaCmd {
    Metadata(MediaMetadataPayload),
    Playback { playing: bool, position: Option<f64> },
}

/// 系統媒體控制器（Windows SMTC）：透過 souvlaki 在獨立執行緒持有 COM 物件。
#[derive(Clone)]
pub struct MediaController {
    tx: Arc<Mutex<Sender<MediaCmd>>>,
}

impl MediaController {
    pub fn new(app: AppHandle, hwnd: usize) -> Self {
        let (tx, rx) = channel();
        std::thread::spawn(move || run(rx, app, hwnd));
        Self {
            tx: Arc::new(Mutex::new(tx)),
        }
    }

    fn send(&self, cmd: MediaCmd) {
        if let Ok(sender) = self.tx.lock() {
            let _ = sender.send(cmd);
        }
    }

    pub fn set_metadata(&self, payload: MediaMetadataPayload) {
        self.send(MediaCmd::Metadata(payload));
    }

    pub fn set_playback(&self, playing: bool, position: Option<f64>) {
        self.send(MediaCmd::Playback { playing, position });
    }
}

#[cfg(target_os = "windows")]
fn run(rx: Receiver<MediaCmd>, app: AppHandle, hwnd: usize) {
    use std::ffi::c_void;
    use std::time::Duration;

    use souvlaki::{
        MediaControlEvent, MediaControls, MediaMetadata, MediaPlayback, MediaPosition,
        PlatformConfig, SeekDirection,
    };
    use tauri::Emitter;

    // WinRT 啟用需要公寓初始化；媒體控制執行緒不屬於主執行緒。
    unsafe {
        use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};
        let _ = RoInitialize(RO_INIT_MULTITHREADED);
    }

    let config = PlatformConfig {
        dbus_name: "org.ringo.Ringo",
        display_name: "Ringo",
        hwnd: Some(hwnd as *mut c_void),
    };
    let mut controls = match MediaControls::new(config) {
        Ok(controls) => controls,
        Err(_) => return,
    };

    let handler_app = app.clone();
    let attached = controls.attach(move |event| {
        let (action, position, delta) = match event {
            MediaControlEvent::Play => ("play", None, None),
            MediaControlEvent::Pause => ("pause", None, None),
            MediaControlEvent::Toggle => ("toggle", None, None),
            MediaControlEvent::Next => ("next", None, None),
            MediaControlEvent::Previous => ("previous", None, None),
            MediaControlEvent::Stop => ("stop", None, None),
            MediaControlEvent::SetPosition(MediaPosition(pos)) => {
                ("position", Some(pos.as_secs_f64()), None)
            }
            MediaControlEvent::SeekBy(direction, amount) => {
                let seconds = amount.as_secs_f64();
                let signed = if matches!(direction, SeekDirection::Forward) {
                    seconds
                } else {
                    -seconds
                };
                ("seek-by", None, Some(signed))
            }
            _ => ("", None, None),
        };
        if action.is_empty() {
            return;
        }
        let _ = handler_app.emit(
            "media-control",
            MediaControlPayload {
                action: action.to_string(),
                position,
                delta,
            },
        );
    });
    if attached.is_err() {
        return;
    }

    while let Ok(cmd) = rx.recv() {
        match cmd {
            MediaCmd::Metadata(payload) => {
                let duration = payload
                    .duration
                    .filter(|value| *value > 0.0)
                    .map(Duration::from_secs_f64);
                let _ = controls.set_metadata(MediaMetadata {
                    title: Some(&payload.title),
                    artist: Some(&payload.artist),
                    album: Some(&payload.album),
                    cover_url: payload.cover.as_deref(),
                    duration,
                });
            }
            MediaCmd::Playback { playing, position } => {
                let progress = position
                    .filter(|value| *value >= 0.0)
                    .map(|value| MediaPosition(Duration::from_secs_f64(value)));
                let playback = if playing {
                    MediaPlayback::Playing { progress }
                } else {
                    MediaPlayback::Paused { progress }
                };
                let _ = controls.set_playback(playback);
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn run(rx: Receiver<MediaCmd>, _app: AppHandle, _hwnd: usize) {
    while rx.recv().is_ok() {}
}
