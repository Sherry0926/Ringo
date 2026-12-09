use std::fs::File;
use std::io::BufReader;
use std::path::Path;
use std::sync::mpsc::{channel, Receiver, RecvTimeoutError, Sender};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use rodio::decoder::Mp4Type;
use rodio::{Decoder, OutputStream, Sink, Source};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

#[derive(Debug, Clone, Serialize)]
pub struct PlayerState {
    pub position: f64,
    pub duration: f64,
    pub paused: bool,
    pub empty: bool,
    pub volume: f32,
}

enum AudioCmd {
    Play(std::path::PathBuf),
    Toggle,
    Stop,
    SetVolume(f32),
    Seek(f64),
}

/// 音訊播放引擎：獨立的 rodio 執行緒，UI 只透過命令與快照互動。
#[derive(Clone)]
pub struct AudioEngine {
    /// std mpsc 的 Sender 不是 Sync，包一層 Mutex 讓 State 可安全共享。
    tx: Arc<Mutex<Sender<AudioCmd>>>,
    snap: Arc<Mutex<PlayerState>>,
}

impl AudioEngine {
    pub fn new(app: AppHandle) -> Self {
        let (tx, rx) = channel();
        let snap = Arc::new(Mutex::new(PlayerState {
            position: 0.0,
            duration: 0.0,
            paused: true,
            empty: true,
            volume: 0.8,
        }));
        let thread_snap = Arc::clone(&snap);
        std::thread::spawn(move || run_audio(rx, thread_snap, app));
        Self {
            tx: Arc::new(Mutex::new(tx)),
            snap,
        }
    }

    fn send(&self, cmd: AudioCmd) {
        if let Ok(sender) = self.tx.lock() {
            let _ = sender.send(cmd);
        }
    }

    pub fn play(&self, path: std::path::PathBuf) {
        self.send(AudioCmd::Play(path));
    }

    pub fn toggle(&self) {
        self.send(AudioCmd::Toggle);
    }

    pub fn stop(&self) {
        self.send(AudioCmd::Stop);
    }

    pub fn set_volume(&self, volume: f32) {
        self.send(AudioCmd::SetVolume(volume));
    }

    pub fn seek(&self, position: f64) {
        self.send(AudioCmd::Seek(position));
    }

    pub fn state(&self) -> PlayerState {
        self.snap.lock().expect("player snapshot").clone()
    }
}

fn open_decoder(path: &Path) -> Result<Decoder<BufReader<File>>, String> {
    let file = File::open(path).map_err(|err| format!("無法開啟音訊檔案：{err}"))?;
    let reader = BufReader::new(file);
    let ext = path
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "m4a" | "mp4" => {
            Decoder::new_mp4(reader, Mp4Type::M4a).map_err(|err| format!("解碼失敗：{err}"))
        }
        _ => Decoder::new(reader).map_err(|err| format!("解碼失敗：{err}")),
    }
}

fn run_audio(rx: Receiver<AudioCmd>, snap: Arc<Mutex<PlayerState>>, app: AppHandle) {
    let (_stream, handle) = match OutputStream::try_default() {
        Ok(value) => value,
        Err(err) => {
            let _ = app.emit("player-error", format!("音訊輸出裝置無效：{err}"));
            return;
        }
    };

    let mut sink: Option<Sink> = None;
    let mut volume: f32 = 0.8;
    let mut ended_armed = false;

    loop {
        match rx.recv_timeout(Duration::from_millis(120)) {
            Ok(cmd) => match cmd {
                AudioCmd::Play(path) => {
                    ended_armed = false;
                    if let Some(old) = sink.take() {
                        old.stop();
                    }
                    match open_decoder(&path) {
                        Ok(decoder) => {
                            let duration = decoder
                                .total_duration()
                                .map(|value| value.as_secs_f64())
                                .unwrap_or(0.0);
                            match Sink::try_new(&handle) {
                                Ok(new_sink) => {
                                    new_sink.set_volume(volume);
                                    new_sink.append(decoder);
                                    sink = Some(new_sink);
                                    ended_armed = true;
                                    let mut snapshot = snap.lock().expect("snapshot");
                                    snapshot.position = 0.0;
                                    snapshot.duration = duration;
                                    snapshot.paused = false;
                                    snapshot.empty = false;
                                    snapshot.volume = volume;
                                }
                                Err(err) => {
                                    let _ = app.emit(
                                        "player-error",
                                        format!("音訊輸出失敗：{err}"),
                                    );
                                }
                            }
                        }
                        Err(err) => {
                            let _ = app.emit("player-error", err);
                        }
                    }
                }
                AudioCmd::Toggle => {
                    if let Some(current) = &sink {
                        if current.is_paused() {
                            current.play();
                        } else {
                            current.pause();
                        }
                    }
                }
                AudioCmd::Stop => {
                    ended_armed = false;
                    if let Some(current) = sink.take() {
                        current.stop();
                    }
                    let mut snapshot = snap.lock().expect("snapshot");
                    snapshot.position = 0.0;
                    snapshot.paused = true;
                    snapshot.empty = true;
                }
                AudioCmd::SetVolume(value) => {
                    volume = value.clamp(0.0, 1.0);
                    if let Some(current) = &sink {
                        current.set_volume(volume);
                    }
                    snap.lock().expect("snapshot").volume = volume;
                }
                AudioCmd::Seek(seconds) => {
                    if let Some(current) = &sink {
                        let _ = current.try_seek(Duration::from_secs_f64(seconds.max(0.0)));
                    }
                }
            },
            Err(RecvTimeoutError::Timeout) => {}
            Err(RecvTimeoutError::Disconnected) => break,
        }

        let (position, paused, empty) = match &sink {
            Some(current) => (
                current.get_pos().as_secs_f64(),
                current.is_paused(),
                current.empty(),
            ),
            None => (0.0, true, true),
        };

        if ended_armed && empty {
            ended_armed = false;
            let _ = app.emit("playback-ended", ());
        }

        let mut snapshot = snap.lock().expect("snapshot");
        snapshot.position = position;
        snapshot.paused = paused;
        snapshot.empty = empty;
        snapshot.volume = volume;
    }
}
