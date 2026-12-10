use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::mpsc::{
    channel, sync_channel, Receiver, RecvTimeoutError, Sender, SyncSender, TrySendError,
};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use lofty::prelude::TaggedFileExt;
use lofty::tag::ItemKey;
use rodio::decoder::Mp4Type;
use rodio::source::SeekError;
use rodio::{Decoder, OutputStream, OutputStreamHandle, Sink, Source};
use serde::Serialize;
use tauri::{AppHandle, Emitter};

/// 均衡器中心頻率（10 段，涵蓋 31Hz – 16kHz）。
pub const EQ_FREQUENCIES: [f32; 10] = [
    31.0, 62.0, 125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0, 16000.0,
];

#[derive(Debug, Clone, Serialize)]
pub struct PlayerState {
    pub position: f64,
    pub duration: f64,
    pub paused: bool,
    pub empty: bool,
    pub volume: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct AudioSettings {
    /// 播放速度（0.5 – 2.0）
    pub speed: f32,
    pub eq_enabled: bool,
    /// 10 段增益（dB，-12 – +12）
    pub eq_gains: Vec<f32>,
    /// ReplayGain 音量平衡
    pub normalization: bool,
    /// 切換歌曲時淡入淡出
    pub seamless: bool,
}

impl Default for AudioSettings {
    fn default() -> Self {
        Self {
            speed: 1.0,
            eq_enabled: false,
            eq_gains: vec![0.0; EQ_FREQUENCIES.len()],
            normalization: false,
            seamless: true,
        }
    }
}

impl AudioSettings {
    fn sanitize(&mut self) {
        self.speed = self.speed.clamp(0.5, 2.0);
        let mut gains = self.eq_gains.clone();
        gains.resize(EQ_FREQUENCIES.len(), 0.0);
        for gain in &mut gains {
            if !gain.is_finite() {
                *gain = 0.0;
            }
            *gain = gain.clamp(-12.0, 12.0);
        }
        self.eq_gains = gains;
    }
}

enum AudioCmd {
    Play(PathBuf),
    Toggle,
    Stop,
    SetVolume(f32),
    Seek(f64),
    SetSpeed(f32),
    SetEq { gains: Vec<f32>, enabled: bool },
    SetNormalization(bool),
    SetSeamless(bool),
}

/// 音訊播放引擎：獨立的 rodio 執行緒，UI 只透過命令與快照互動。
#[derive(Clone)]
pub struct AudioEngine {
    /// std mpsc 的 Sender 不是 Sync，包一層 Mutex 讓 State 可安全共享。
    tx: Arc<Mutex<Sender<AudioCmd>>>,
    snap: Arc<Mutex<PlayerState>>,
    settings: Arc<Mutex<AudioSettings>>,
    /// 即時頻譜（0.0 – 1.0），由音訊執行緒更新，供視覺化使用。
    spectrum: Arc<Mutex<Vec<f32>>>,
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
        let settings = Arc::new(Mutex::new(AudioSettings::default()));
        let spectrum = Arc::new(Mutex::new(vec![0.0; SPECTRUM_BANDS]));
        let (spectrum_tx, spectrum_rx) = sync_channel::<(f32, Vec<f32>)>(8);
        {
            let worker_bands = Arc::clone(&spectrum);
            std::thread::spawn(move || run_spectrum_worker(spectrum_rx, worker_bands));
        }
        let thread_snap = Arc::clone(&snap);
        let thread_settings = Arc::clone(&settings);
        let thread_spectrum = Arc::clone(&spectrum);
        std::thread::spawn(move || {
            run_audio(
                rx,
                thread_snap,
                thread_settings,
                spectrum_tx,
                thread_spectrum,
                app,
            )
        });
        Self {
            tx: Arc::new(Mutex::new(tx)),
            snap,
            settings,
            spectrum,
        }
    }

    fn send(&self, cmd: AudioCmd) {
        if let Ok(sender) = self.tx.lock() {
            let _ = sender.send(cmd);
        }
    }

    pub fn play(&self, path: PathBuf) {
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

    pub fn set_speed(&self, speed: f32) {
        self.send(AudioCmd::SetSpeed(speed));
    }

    pub fn set_equalizer(&self, gains: Vec<f32>, enabled: bool) {
        self.send(AudioCmd::SetEq { gains, enabled });
    }

    pub fn set_normalization(&self, enabled: bool) {
        self.send(AudioCmd::SetNormalization(enabled));
    }

    pub fn set_seamless(&self, enabled: bool) {
        self.send(AudioCmd::SetSeamless(enabled));
    }

    pub fn state(&self) -> PlayerState {
        self.snap.lock().expect("player snapshot").clone()
    }

    pub fn settings(&self) -> AudioSettings {
        self.settings.lock().expect("audio settings").clone()
    }

    /// 最新即時頻譜（0.0 – 1.0，固定 SPECTRUM_BANDS 段）。
    pub fn spectrum(&self) -> Vec<f32> {
        self.spectrum
            .lock()
            .map(|value| value.clone())
            .unwrap_or_default()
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

/// 預解碼緩衝：在獨立執行緒解碼，避免系統排程（例如切換視窗）造成音訊斷流。
const PREFETCH_SAMPLES: usize = 8192;
const PREFETCH_CHUNKS: usize = 64;

struct PrefetchSource {
    rx: Receiver<(u64, Vec<f32>)>,
    seek_tx: Sender<f64>,
    ack_rx: Receiver<u64>,
    generation: Arc<AtomicU64>,
    current: Vec<f32>,
    index: usize,
    channels: u16,
    sample_rate: u32,
    total_duration: Option<Duration>,
}

impl PrefetchSource {
    fn new<S>(input: S) -> Self
    where
        S: Source<Item = f32> + Send + 'static,
    {
        let channels = input.channels();
        let sample_rate = input.sample_rate();
        let total_duration = input.total_duration();
        let generation = Arc::new(AtomicU64::new(0));
        let (data_tx, data_rx) = sync_channel::<(u64, Vec<f32>)>(PREFETCH_CHUNKS);
        let (seek_tx, seek_rx) = channel::<f64>();
        let (ack_tx, ack_rx) = channel::<u64>();
        let worker_generation = Arc::clone(&generation);
        std::thread::spawn(move || {
            prefetch_worker(input, data_tx, seek_rx, ack_tx, worker_generation)
        });

        let mut source = Self {
            rx: data_rx,
            seek_tx,
            ack_rx,
            generation,
            current: Vec::new(),
            index: 0,
            channels,
            sample_rate,
            total_duration,
        };
        // 先取得第一塊，避免 current_frame_len 回報 0 被誤判為播放結束。
        if let Ok((_, chunk)) = source.rx.recv() {
            source.current = chunk;
        }
        source
    }
}

impl Iterator for PrefetchSource {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        loop {
            if self.index < self.current.len() {
                let sample = self.current[self.index];
                self.index += 1;
                return Some(sample);
            }
            match self.rx.recv() {
                Ok((generation, chunk)) => {
                    if generation < self.generation.load(Ordering::SeqCst) {
                        continue;
                    }
                    if chunk.is_empty() {
                        continue;
                    }
                    self.current = chunk;
                    self.index = 0;
                }
                Err(_) => return None,
            }
        }
    }
}

impl Source for PrefetchSource {
    fn current_frame_len(&self) -> Option<usize> {
        let remaining = self.current.len().saturating_sub(self.index);
        if remaining == 0 {
            None
        } else {
            Some(remaining)
        }
    }

    fn channels(&self) -> u16 {
        self.channels
    }

    fn sample_rate(&self) -> u32 {
        self.sample_rate
    }

    fn total_duration(&self) -> Option<Duration> {
        self.total_duration
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        let target = self.generation.fetch_add(1, Ordering::SeqCst) + 1;
        self.current.clear();
        self.index = 0;
        if self.seek_tx.send(pos.as_secs_f64()).is_err() {
            return Err(SeekError::NotSupported {
                underlying_source: "prefetch",
            });
        }
        loop {
            match self.ack_rx.recv() {
                Ok(generation) if generation >= target => return Ok(()),
                Ok(_) => continue,
                Err(_) => {
                    return Err(SeekError::NotSupported {
                        underlying_source: "prefetch",
                    })
                }
            }
        }
    }
}

fn prefetch_worker<S>(
    mut input: S,
    data_tx: SyncSender<(u64, Vec<f32>)>,
    seek_rx: Receiver<f64>,
    ack_tx: Sender<u64>,
    generation: Arc<AtomicU64>,
) where
    S: Source<Item = f32>,
{
    loop {
        while let Ok(seconds) = seek_rx.try_recv() {
            let _ = input.try_seek(Duration::from_secs_f64(seconds.max(0.0)));
            let _ = ack_tx.send(generation.load(Ordering::SeqCst));
        }

        let chunk_generation = generation.load(Ordering::SeqCst);
        let mut chunk = Vec::with_capacity(PREFETCH_SAMPLES);
        while chunk.len() < PREFETCH_SAMPLES {
            match input.next() {
                Some(sample) => chunk.push(sample),
                None => break,
            }
        }
        if chunk.is_empty() {
            return;
        }
        if chunk_generation != generation.load(Ordering::SeqCst) {
            continue;
        }

        let mut pending = Some((chunk_generation, chunk));
        while let Some(payload) = pending.take() {
            match data_tx.try_send(payload) {
                Ok(()) => {}
                Err(TrySendError::Full(value)) => {
                    pending = Some(value);
                    // 緩衝已滿時仍即時處理 seek，避免拖慢拖動進度條。
                    if let Ok(seconds) = seek_rx.try_recv() {
                        let _ = input.try_seek(Duration::from_secs_f64(seconds.max(0.0)));
                        let _ = ack_tx.send(generation.load(Ordering::SeqCst));
                        break;
                    }
                    std::thread::sleep(Duration::from_millis(5));
                }
                Err(TrySendError::Disconnected(_)) => return,
            }
        }
    }
}


/// 即時頻譜：音訊執行緒只負責收集樣本並丟進通道，實際分析在獨立執行緒，
/// 避免 Goertzel 運算影響播放 callback。資料來自真正輸出的樣本。
const SPECTRUM_BANDS: usize = 48;
const SPECTRUM_WINDOW: usize = 1024;

type SpectrumSender = SyncSender<(f32, Vec<f32>)>;

fn analyze_spectrum(sample_rate: f32, buffer: &[f32]) -> Vec<f32> {
    let count = buffer.len();
    let mut next = vec![0.0f32; SPECTRUM_BANDS];
    if count < 64 {
        return next;
    }
    let min_f = 40.0f32;
    let max_f = (sample_rate * 0.45).min(16_000.0);
    // 預先算好 Hann window，避免每個頻段重複計算 cos。
    let window: Vec<f32> = (0..count)
        .map(|index| {
            0.5 - 0.5
                * (2.0 * std::f32::consts::PI * index as f32 / (count - 1) as f32).cos()
        })
        .collect();
    for (band, slot) in next.iter_mut().enumerate() {
        let ratio = band as f32 / (SPECTRUM_BANDS - 1) as f32;
        let frequency = min_f * (max_f / min_f).powf(ratio);
        let omega = 2.0 * std::f32::consts::PI * frequency / sample_rate;
        let coeff = 2.0 * omega.cos();
        let mut s1 = 0.0f32;
        let mut s2 = 0.0f32;
        for (sample, window) in buffer.iter().zip(&window) {
            let s0 = sample * window + coeff * s1 - s2;
            s2 = s1;
            s1 = s0;
        }
        let power = (s1 * s1 + s2 * s2 - coeff * s1 * s2).max(0.0);
        let magnitude = power.sqrt() / (count as f32 * 0.5);
        // 對數壓縮，讓小音量也看得到起伏
        *slot = ((1.0 + magnitude * 14.0).ln() / 3.2).clamp(0.0, 1.0);
    }
    next
}

fn run_spectrum_worker(
    rx: Receiver<(f32, Vec<f32>)>,
    bands: Arc<Mutex<Vec<f32>>>,
) {
    while let Ok((sample_rate, buffer)) = rx.recv() {
        let next = analyze_spectrum(sample_rate, &buffer);
        if let Ok(mut target) = bands.lock() {
            if target.len() != next.len() {
                *target = next;
            } else {
                for (slot, value) in target.iter_mut().zip(next) {
                    // 平滑衰減，避免畫面過度跳動
                    *slot = *slot * 0.55 + value * 0.45;
                }
            }
        }
    }
}

struct SpectrumSource<S> {
    inner: S,
    tx: SpectrumSender,
    channels: usize,
    channel_index: usize,
    mono: f32,
    buffer: Vec<f32>,
    sample_rate: f32,
}

impl<S: Source<Item = f32>> SpectrumSource<S> {
    fn new(inner: S, tx: SpectrumSender) -> Self {
        let channels = inner.channels().max(1) as usize;
        let sample_rate = inner.sample_rate().max(1) as f32;
        Self {
            inner,
            tx,
            channels,
            channel_index: 0,
            mono: 0.0,
            buffer: Vec::with_capacity(SPECTRUM_WINDOW),
            sample_rate,
        }
    }
}

impl<S: Source<Item = f32>> Iterator for SpectrumSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let sample = self.inner.next()?;
        self.mono += sample;
        self.channel_index += 1;
        if self.channel_index >= self.channels {
            self.buffer.push(self.mono / self.channels as f32);
            self.mono = 0.0;
            self.channel_index = 0;
            if self.buffer.len() >= SPECTRUM_WINDOW {
                let chunk = std::mem::take(&mut self.buffer);
                // 通道滿時直接丟棄這一塊，絕不阻塞音訊執行緒。
                let _ = self.tx.try_send((self.sample_rate, chunk));
                self.buffer = Vec::with_capacity(SPECTRUM_WINDOW);
            }
        }
        Some(sample)
    }
}

impl<S: Source<Item = f32>> Source for SpectrumSource<S> {
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }

    fn channels(&self) -> u16 {
        self.inner.channels()
    }

    fn sample_rate(&self) -> u32 {
        self.inner.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.buffer.clear();
        self.mono = 0.0;
        self.channel_index = 0;
        self.inner.try_seek(pos)
    }
}

#[derive(Debug, Clone, Copy)]
struct Biquad {
    b0: f32,
    b1: f32,
    b2: f32,
    a1: f32,
    a2: f32,
    z1: f32,
    z2: f32,
}

impl Biquad {
    fn peaking(frequency: f32, gain_db: f32, sample_rate: f32) -> Self {
        if gain_db.abs() < 0.01 || sample_rate <= 0.0 {
            return Self {
                b0: 1.0,
                b1: 0.0,
                b2: 0.0,
                a1: 0.0,
                a2: 0.0,
                z1: 0.0,
                z2: 0.0,
            };
        }
        let a = 10f32.powf(gain_db / 40.0);
        let w0 = 2.0 * std::f32::consts::PI * frequency.min(sample_rate * 0.45) / sample_rate;
        let cos = w0.cos();
        let alpha = w0.sin() / (2.0 * 1.0);
        let a0 = 1.0 + alpha / a;
        Self {
            b0: (1.0 + alpha * a) / a0,
            b1: (-2.0 * cos) / a0,
            b2: (1.0 - alpha * a) / a0,
            a1: (-2.0 * cos) / a0,
            a2: (1.0 - alpha / a) / a0,
            z1: 0.0,
            z2: 0.0,
        }
    }

    fn reset(&mut self) {
        self.z1 = 0.0;
        self.z2 = 0.0;
    }

    fn process(&mut self, sample: f32) -> f32 {
        let output = self.b0 * sample + self.z1;
        self.z1 = self.b1 * sample - self.a1 * output + self.z2;
        self.z2 = self.b2 * sample - self.a2 * output;
        output
    }
}

/// 10 段串聯 EQ，每個聲道各自維護濾波器狀態。
struct EqSource<S> {
    inner: S,
    filters: Vec<[Biquad; 10]>,
    enabled: bool,
    sample_index: usize,
}

impl<S: Source<Item = f32>> EqSource<S> {
    fn new(inner: S, gains: &[f32], enabled: bool) -> Self {
        let channels = inner.channels().max(1) as usize;
        let sample_rate = inner.sample_rate() as f32;
        let filters = (0..channels)
            .map(|_| {
                std::array::from_fn(|index| {
                    let gain = gains.get(index).copied().unwrap_or(0.0);
                    Biquad::peaking(EQ_FREQUENCIES[index], gain, sample_rate)
                })
            })
            .collect();
        Self {
            inner,
            filters,
            enabled,
            sample_index: 0,
        }
    }
}

impl<S: Source<Item = f32>> Iterator for EqSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let sample = self.inner.next()?;
        if !self.enabled || self.filters.is_empty() {
            return Some(sample);
        }
        let channels = self.filters.len();
        let channel = self.sample_index % channels;
        self.sample_index = self.sample_index.wrapping_add(1);
        let mut output = sample;
        for filter in self.filters[channel].iter_mut() {
            output = filter.process(output);
        }
        Some(output)
    }
}

impl<S: Source<Item = f32>> Source for EqSource<S> {
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }

    fn channels(&self) -> u16 {
        self.inner.channels()
    }

    fn sample_rate(&self) -> u32 {
        self.inner.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)?;
        for channel in &mut self.filters {
            for filter in channel.iter_mut() {
                filter.reset();
            }
        }
        self.sample_index = 0;
        Ok(())
    }
}

/// 固定增益（音量平衡）。
struct GainSource<S> {
    inner: S,
    gain: f32,
}

impl<S: Source<Item = f32>> Iterator for GainSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        self.inner.next().map(|sample| sample * self.gain)
    }
}

impl<S: Source<Item = f32>> Source for GainSource<S> {
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }

    fn channels(&self) -> u16 {
        self.inner.channels()
    }

    fn sample_rate(&self) -> u32 {
        self.inner.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)
    }
}

/// 開頭淡入，避免切歌爆音；duration 為 0 時直接輸出。
struct FadeInSource<S> {
    inner: S,
    total: usize,
    remaining: usize,
}

impl<S: Source<Item = f32>> FadeInSource<S> {
    fn new(inner: S, seconds: f32) -> Self {
        let total = if seconds > 0.0 {
            (seconds * inner.sample_rate() as f32 * inner.channels() as f32) as usize
        } else {
            0
        };
        Self {
            inner,
            total,
            remaining: total,
        }
    }
}

impl<S: Source<Item = f32>> Iterator for FadeInSource<S> {
    type Item = f32;

    fn next(&mut self) -> Option<f32> {
        let sample = self.inner.next()?;
        if self.remaining == 0 || self.total == 0 {
            return Some(sample);
        }
        let progress = 1.0 - self.remaining as f32 / self.total as f32;
        self.remaining -= 1;
        Some(sample * progress.clamp(0.0, 1.0))
    }
}

impl<S: Source<Item = f32>> Source for FadeInSource<S> {
    fn current_frame_len(&self) -> Option<usize> {
        self.inner.current_frame_len()
    }

    fn channels(&self) -> u16 {
        self.inner.channels()
    }

    fn sample_rate(&self) -> u32 {
        self.inner.sample_rate()
    }

    fn total_duration(&self) -> Option<Duration> {
        self.inner.total_duration()
    }

    fn try_seek(&mut self, pos: Duration) -> Result<(), SeekError> {
        self.inner.try_seek(pos)?;
        self.remaining = 0;
        Ok(())
    }
}

fn build_source(
    path: &Path,
    settings: &AudioSettings,
    track_gain: f32,
    spectrum_tx: SpectrumSender,
) -> Result<impl Source<Item = f32> + Send, String> {
    let decoder = open_decoder(path)?;
    let gain = if settings.normalization {
        track_gain
    } else {
        1.0
    };
    let source = FadeInSource::new(
        EqSource::new(
            GainSource {
                inner: PrefetchSource::new(decoder.convert_samples::<f32>()),
                gain,
            },
            &settings.eq_gains,
            settings.eq_enabled,
        ),
        if settings.seamless { 0.18 } else { 0.0 },
    );
    Ok(SpectrumSource::new(source, spectrum_tx))
}

fn replay_gain_db(path: &Path) -> Option<f32> {
    let tagged = lofty::read_from_path(path).ok()?;
    let tag = tagged.primary_tag().or_else(|| tagged.first_tag())?;
    let raw = tag.get_string(&ItemKey::ReplayGainTrackGain)?;
    parse_gain_db(raw)
}

fn parse_gain_db(raw: &str) -> Option<f32> {
    let cleaned = raw
        .trim()
        .trim_end_matches(|ch: char| ch.is_ascii_alphabetic() || ch.is_whitespace());
    cleaned.parse::<f32>().ok()
}

/// ReplayGain 標籤轉線性倍率；沒有標籤或關閉時為 1.0。
fn track_gain(path: &Path) -> f32 {
    replay_gain_db(path)
        .map(|db| 10f32.powf(db / 20.0).clamp(0.1, 4.0))
        .unwrap_or(1.0)
}

fn start_sink(
    handle: &OutputStreamHandle,
    path: &Path,
    settings: &AudioSettings,
    volume: f32,
    gain: f32,
    position: f64,
    paused: bool,
    spectrum_tx: SpectrumSender,
) -> Result<(Sink, f64), String> {
    let source = build_source(path, settings, gain, spectrum_tx)?;
    let duration = source
        .total_duration()
        .map(|value| value.as_secs_f64())
        .unwrap_or(0.0);
    let sink = Sink::try_new(handle).map_err(|err| format!("音訊輸出失敗：{err}"))?;
    sink.set_volume(volume);
    sink.set_speed(settings.speed);
    sink.append(source);
    if position > 0.0 {
        let _ = sink.try_seek(Duration::from_secs_f64(position));
    }
    if paused {
        sink.pause();
    }
    Ok((sink, duration))
}

fn fade_out(previous: Sink, from_volume: f32) {
    std::thread::spawn(move || {
        for step in 1..=6 {
            previous.set_volume(from_volume * (1.0 - step as f32 / 6.0));
            std::thread::sleep(Duration::from_millis(28));
        }
        previous.stop();
    });
}

fn publish_settings(target: &Arc<Mutex<AudioSettings>>, settings: &AudioSettings) {
    *target.lock().expect("audio settings") = settings.clone();
}

fn run_audio(
    rx: Receiver<AudioCmd>,
    snap: Arc<Mutex<PlayerState>>,
    settings_snap: Arc<Mutex<AudioSettings>>,
    spectrum_tx: SpectrumSender,
    spectrum: Arc<Mutex<Vec<f32>>>,
    app: AppHandle,
) {
    let (_stream, handle) = match OutputStream::try_default() {
        Ok(value) => value,
        Err(err) => {
            let _ = app.emit("player-error", format!("音訊輸出裝置無效：{err}"));
            return;
        }
    };

    let mut sink: Option<Sink> = None;
    let mut settings = AudioSettings::default();
    let mut volume: f32 = 0.8;
    let mut ended_armed = false;
    let mut current_path: Option<PathBuf> = None;
    let mut current_gain: f32 = 1.0;
    // 原始時長；實際顯示時長 = 原始時長 / 播放速度（rodio 的 Speed 會縮短總時長）。
    let mut base_duration: f64 = 0.0;

    // 以目前設定重建播放器（用於 EQ / 音量平衡調整）。
    macro_rules! rebuild {
        () => {
            if let (Some(path), Some(current)) = (current_path.clone(), sink.as_ref()) {
                let position = current.get_pos().as_secs_f64();
                let paused = current.is_paused();
                if let Some(old) = sink.take() {
                    old.stop();
                }
                match start_sink(
                    &handle,
                    &path,
                    &settings,
                    volume,
                    current_gain,
                    position,
                    paused,
                    spectrum_tx.clone(),
                ) {
                    Ok((new_sink, duration)) => {
                        sink = Some(new_sink);
                        ended_armed = true;
                        base_duration = duration;
                        let mut snapshot = snap.lock().expect("snapshot");
                        snapshot.position = position;
                        snapshot.duration = duration / settings.speed.max(0.01) as f64;
                        snapshot.paused = paused;
                        snapshot.empty = false;
                    }
                    Err(err) => {
                        let _ = app.emit("player-error", err);
                    }
                }
            }
        };
    }

    loop {
        // 播放中才需要較密集更新進度；暫停／閒置時拉長喚醒間隔以降低 CPU。
        let timeout = match &sink {
            Some(current) if !current.is_paused() && !current.empty() => {
                Duration::from_millis(250)
            }
            Some(_) => Duration::from_millis(800),
            None => Duration::from_millis(1000),
        };
        match rx.recv_timeout(timeout) {
            Ok(cmd) => match cmd {
                AudioCmd::Play(path) => {
                    ended_armed = false;
                    if let Some(old) = sink.take() {
                        if settings.seamless {
                            fade_out(old, volume);
                        } else {
                            old.stop();
                        }
                    }
                    let gain = track_gain(&path);
                    match start_sink(
                        &handle,
                        &path,
                        &settings,
                        volume,
                        gain,
                        0.0,
                        false,
                        spectrum_tx.clone(),
                    ) {
                        Ok((new_sink, duration)) => {
                            sink = Some(new_sink);
                            current_path = Some(path);
                            current_gain = gain;
                            ended_armed = true;
                            base_duration = duration;
                            let mut snapshot = snap.lock().expect("snapshot");
                            snapshot.position = 0.0;
                            snapshot.duration = duration / settings.speed.max(0.01) as f64;
                            snapshot.paused = false;
                            snapshot.empty = false;
                            snapshot.volume = volume;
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
                    current_path = None;
                    if let Some(current) = sink.take() {
                        current.stop();
                    }
                    if let Ok(mut bands) = spectrum.lock() {
                        bands.iter_mut().for_each(|value| *value = 0.0);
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
                AudioCmd::SetSpeed(value) => {
                    settings.speed = value.clamp(0.5, 2.0);
                    if let Some(current) = &sink {
                        current.set_speed(settings.speed);
                    }
                    if base_duration > 0.0 {
                        snap.lock().expect("snapshot").duration =
                            base_duration / settings.speed.max(0.01) as f64;
                    }
                    publish_settings(&settings_snap, &settings);
                }
                AudioCmd::SetEq { gains, enabled } => {
                    settings.eq_gains = gains;
                    settings.eq_enabled = enabled;
                    settings.sanitize();
                    publish_settings(&settings_snap, &settings);
                    rebuild!();
                }
                AudioCmd::SetNormalization(enabled) => {
                    settings.normalization = enabled;
                    publish_settings(&settings_snap, &settings);
                    rebuild!();
                }
                AudioCmd::SetSeamless(enabled) => {
                    settings.seamless = enabled;
                    publish_settings(&settings_snap, &settings);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parse_gain_handles_db_suffix() {
        assert_eq!(parse_gain_db("-7.34 dB"), Some(-7.34));
        assert_eq!(parse_gain_db("+3.00 dB"), Some(3.0));
        assert_eq!(parse_gain_db("0"), Some(0.0));
        assert_eq!(parse_gain_db("abc"), None);
    }

    #[test]
    fn prefetch_streams_samples() {
        use rodio::source::SineWave;
        let source = PrefetchSource::new(
            SineWave::new(440.0).take_duration(Duration::from_millis(30)),
        );
        let count = source.take(44100).count();
        assert!(count > 0, "預解碼來源應輸出樣本");
    }

    #[test]
    fn spectrum_reports_real_energy() {
        use rodio::source::SineWave;
        let (tx, rx) = sync_channel::<(f32, Vec<f32>)>(8);
        let bands = Arc::new(Mutex::new(vec![0.0; SPECTRUM_BANDS]));
        let worker_bands = Arc::clone(&bands);
        std::thread::spawn(move || run_spectrum_worker(rx, worker_bands));
        let source = SpectrumSource::new(
            SineWave::new(440.0).take_duration(Duration::from_millis(400)),
            tx,
        );
        // 消耗超過一個分析視窗，觸發頻譜計算
        let _ = source.take(48_000).count();
        std::thread::sleep(Duration::from_millis(200));
        let values = bands.lock().expect("spectrum").clone();
        assert_eq!(values.len(), SPECTRUM_BANDS);
        let peak = values.iter().cloned().fold(0.0f32, f32::max);
        assert!(peak > 0.0, "正弦波應在頻譜中產生能量");
    }

    #[test]
    fn zero_gain_biquad_is_flat() {
        let filter = Biquad::peaking(1000.0, 0.0, 44100.0);
        assert!((filter.b0 - 1.0).abs() < f32::EPSILON);
        assert!(filter.b1.abs() < f32::EPSILON);
        assert!(filter.b2.abs() < f32::EPSILON);
        assert!(filter.a1.abs() < f32::EPSILON);
        assert!(filter.a2.abs() < f32::EPSILON);
    }

    #[test]
    fn biquad_output_stays_finite() {
        let mut filter = Biquad::peaking(1000.0, 12.0, 48000.0);
        for index in 0..4800 {
            let sample = if index % 2 == 0 { 0.5 } else { -0.5 };
            let output = filter.process(sample);
            assert!(output.is_finite());
            assert!(output.abs() < 20.0);
        }
    }

    #[test]
    fn settings_clamp_values() {
        let mut settings = AudioSettings {
            speed: 9.0,
            eq_enabled: true,
            eq_gains: vec![99.0, -99.0],
            normalization: true,
            seamless: true,
        };
        settings.sanitize();
        assert_eq!(settings.speed, 2.0);
        assert_eq!(settings.eq_gains.len(), EQ_FREQUENCIES.len());
        assert_eq!(settings.eq_gains[0], 12.0);
        assert_eq!(settings.eq_gains[1], -12.0);
        assert_eq!(settings.eq_gains[2], 0.0);
    }
}
