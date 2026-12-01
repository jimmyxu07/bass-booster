"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioDecodeError,
  audioContext,
  computePeaks,
  decodeAudioFile,
  encodeWav,
  extensionOf,
  formatBytes,
  formatLabelFor,
  formatTime,
  outputFileName,
  renderBoost,
  type BoostSettings,
} from "@/lib/bass-engine";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/telemetry";

// The bass-boost tool. Everything runs on the visitor's device: the file is
// decoded, boosted and re-encoded in this browser tab. No network call carries
// the audio. The whole loop — choose a file, press "Boost bass", compare
// before/after, download the WAV — is laid out as one screen on desktop:
// inputs and settings in the left column, the result in the right column.
// The demo track and every sample in the library are one click end to end:
// pressing one loads the track AND runs the boost, so a visitor with no file
// handy still sees a full result (QA real-use + measure-boost-quality path).

type Phase = "idle" | "loading" | "working" | "success" | "error";
// What a fresh visitor starts from (and what Reset saved settings returns to).
const DEFAULT_SETTINGS: BoostSettings = { intensityDb: 6, cutoffHz: 150, anticlip: true };

type ErrorKind = "ext" | "decode" | "job" | "file" | null;

// The visitor's loaded source: the decoded buffer plus the file facts the
// fileinfo line and the before-waveform show while they adjust settings.
type Source = {
  buffer: AudioBuffer;
  file: File;
  bytes: number;
  label: string;
  durationSec: number;
};

// A finished boost: the WAV download, both waveforms' peaks and the numbers
// the result line reports (the settings actually applied, the headroom the
// anti-clipping guard gave back, and the seconds the processing took).
type Outcome = {
  buffer: AudioBuffer;
  peaks: number[];
  url: string;
  bytes: number;
  limited: boolean;
  limitReductionDb: number;
  applied: BoostSettings;
  seconds: number;
};

// Ready inputs from the sample library (P18): real, bass-rich music under
// CC BY 4.0 by Kevin MacLeod (incompetech.com), credited in the panel foot.
type SampleTrack = { file: string; name: string; labelKey: keyof UiStrings };

const DEMO_TRACK = {
  url: "/audio/demo-pamgaea.mp3",
  name: "Pamgaea (demo track).mp3",
};

const SAMPLE_LIBRARY: SampleTrack[] = [
  { file: "/audio/sample-impact-lento.mp3", name: "Impact Lento (sample).mp3", labelKey: "sampleCinematic" },
  { file: "/audio/sample-electrodoodle.mp3", name: "Electrodoodle (sample).mp3", labelKey: "sampleElectro" },
  { file: "/audio/sample-digital-lemonade.mp3", name: "Digital Lemonade (sample).mp3", labelKey: "sampleFunk" },
  { file: "/audio/sample-george-street.mp3", name: "George Street Shuffle (sample).mp3", labelKey: "sampleJazz" },
];

const SETTINGS_KEY = "bass-booster/settings-v2";
const ACCEPTED = new Set(["mp3", "wav", "flac", "ogg", "oga", "opus", "m4a"]);

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

function BoostCurve({ cutoffHz, gainDb }: { cutoffHz: number; gainDb: number }) {
  // A first-order shelf drawn from the slider values: full gain below the
  // cutoff, falling to 0 an octave-and-change above it. A visualization of
  // what the sliders set, not a measurement.
  const points: string[] = [];
  for (let i = 0; i <= 40; i++) {
    const freq = 20 * Math.pow(1000, i / 40);
    const db = gainDb / Math.sqrt(1 + Math.pow(freq / cutoffHz, 2));
    const x = (i / 40) * 100;
    const y = 30 - ((db + 2) / 22) * 26;
    points.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${clamp(y, 2, 28).toFixed(1)}`);
  }
  return (
    <svg
      className="curve"
      viewBox="0 0 100 30"
      preserveAspectRatio="none"
      role="img"
      aria-label={`Bass shelf: +${gainDb} dB at ${cutoffHz} Hz`}
    >
      <path d={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="1.8" />
    </svg>
  );
}

function WaveBars({ peaks, tone }: { peaks: number[] | null; tone: "before" | "after" }) {
  const bars = peaks && peaks.length ? peaks.slice(0, 120) : [];
  return (
    <div className={`wavebars ${tone}`} aria-hidden="true">
      {bars.map((p, i) => (
        <span key={i} style={{ height: `${Math.max(8, Math.round(p * 100))}%` }} />
      ))}
    </div>
  );
}

function WaveCanvas({ peaks, progress, tone }: { peaks: number[]; progress: number; tone: "before" | "after" }) {
  const ref = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const n = Math.max(1, peaks.length);
      const barW = Math.max(1.5, w / n - 1);
      for (let i = 0; i < n; i++) {
        const p = peaks[i] || 0;
        const bh = Math.max(2, p * (h - 4));
        const x = (i * w) / n;
        const played = i / n <= progress;
        ctx.fillStyle = played
          ? tone === "after"
            ? "#ffb347"
            : "#9a8f7d"
          : "rgba(244,239,230,0.26)";
        ctx.fillRect(x, (h - bh) / 2, barW, bh);
      }
      const px = Math.min(w - 1.5, progress * w);
      ctx.fillStyle = tone === "after" ? "#ffb347" : "#9a8f7d";
      ctx.fillRect(px, 0, 1.5, h);
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [peaks, progress, tone]);
  return <canvas ref={ref} className="wave-canvas" aria-hidden="true" />;
}

export default function BassBoosterTool({ uiStrings: t }: { uiStrings: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [settings, setSettings] = useState<BoostSettings>(DEFAULT_SETTINGS);
  const [loaded, setLoaded] = useState<Source | null>(null);
  const [loadedPeaks, setLoadedPeaks] = useState<number[] | null>(null);
  const [result, setResult] = useState<Outcome | null>(null);
  const [meta, setMeta] = useState<{ name: string; bytes: number; duration: number; formatLabel: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<ErrorKind>(null);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState(0);
  const [pendingName, setPendingName] = useState<string | null>(null);
  const [pendingBytes, setPendingBytes] = useState<number | null>(null);
  const [sizeWarned, setSizeWarned] = useState(false);
  const [picking, setPicking] = useState(false);
  const [savedCleared, setSavedCleared] = useState(false);
  const [restoredSaved, setRestoredSaved] = useState(false);
  const [stale, setStale] = useState(false);
  const [abSide, setAbSide] = useState<"before" | "after">("before");
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [copied, setCopied] = useState(false);

  const busyRef = useRef(false);
  const tokenRef = useRef(0);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const resultRef = useRef<Outcome | null>(null);
  const settingsRef = useRef(settings);
  const beforeUrlRef = useRef<string | null>(null);
  const keepPosRef = useRef(0);
  const pendingSeekRef = useRef(0);
  const seekDraggingRef = useRef(false);
  const wantBoostRef = useRef(false);

  settingsRef.current = settings;

  const busy = phase === "loading" || phase === "working";

  // Saved settings come back after a reload. (Settings, not the file: the
  // visitor always picks their own audio.)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<BoostSettings>;
      setSettings({
        intensityDb: clamp(Math.round(Number(saved.intensityDb ?? DEFAULT_SETTINGS.intensityDb)), 0, 24),
        cutoffHz: clamp(Math.round(Number(saved.cutoffHz ?? DEFAULT_SETTINGS.cutoffHz)), 40, 320),
        anticlip: typeof saved.anticlip === "boolean" ? saved.anticlip : true,
      });
      setRestoredSaved(true);
    } catch {
      /* ignore a malformed entry */
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      /* private mode: settings just do not persist */
    }
  }, [settings]);

  // The result's meta moves out of date the moment the visitor touches a
  // slider — say so instead of letting them re-download an older render.
  useEffect(() => {
    const r = resultRef.current;
    setStale(
      Boolean(
        r &&
          (r.applied.intensityDb !== settings.intensityDb ||
            r.applied.cutoffHz !== settings.cutoffHz ||
            r.applied.anticlip !== settings.anticlip),
      ),
    );
  }, [settings]);

  // One <audio> element plays both sides of the comparison. Switching sides
  // swaps the source and restores the position once the new file's metadata
  // is known, so A/B stays at the same place in the song.
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const want = result && abSide === "after" ? result.url : beforeUrlRef.current;
    if (!want) {
      try {
        a.pause();
      } catch {
        /* already stopped */
      }
      if (a.getAttribute("src")) a.removeAttribute("src");
      return;
    }
    if (a.src !== want) {
      try {
        a.pause();
      } catch {
        /* already stopped */
      }
      pendingSeekRef.current = keepPosRef.current;
      a.src = want;
    }
  }, [result, abSide, loaded]);

  const setOutcome = (next: Outcome | null) => {
    if (resultRef.current && resultRef.current.url !== next?.url) {
      try {
        URL.revokeObjectURL(resultRef.current.url);
      } catch {
        /* nothing to revoke */
      }
    }
    resultRef.current = next;
    setResult(next);
  };

  const setSource = (next: Source | null) => {
    if (beforeUrlRef.current) {
      try {
        URL.revokeObjectURL(beforeUrlRef.current);
      } catch {
        /* nothing to revoke */
      }
      beforeUrlRef.current = null;
    }
    if (next) {
      try {
        beforeUrlRef.current = URL.createObjectURL(next.file);
      } catch {
        /* keep playing from the old source if the URL fails */
      }
    }
    setLoaded(next);
  };

  const fail = (kind: Exclude<ErrorKind, null>, message: string, reason: string) => {
    tokenRef.current++;
    busyRef.current = false;
    wantBoostRef.current = false;
    setError(message);
    setErrorKind(kind);
    setPhase("error");
    setProgress(0);
    setStage("");
    track("task_error", { reason });
  };

  const applySettings = (next: BoostSettings) => {
    setSettings(next);
  };

  const applyPreset = (db: number, hz: number) => {
    setSettings({ intensityDb: db, cutoffHz: hz, anticlip: settingsRef.current.anticlip });
  };

  const resetSaved = () => {
    try {
      localStorage.removeItem(SETTINGS_KEY);
    } catch {
      /* nothing stored */
    }
    setSettings(DEFAULT_SETTINGS);
    setRestoredSaved(false);
    setSavedCleared(true);
    setStale(false);
  };

  const openPicker = () => {
    setPicking(true);
    fileInputRef.current?.click();
  };

  const clearError = () => {
    setError(null);
    setErrorKind(null);
    setPicking(false);
    setPhase("idle");
  };

  const resetForNew = () => {
    if (busyRef.current) return;
    tokenRef.current++;
    busyRef.current = false;
    setOutcome(null);
    setSource(null);
    setLoadedPeaks(null);
    setMeta(null);
    setError(null);
    setErrorKind(null);
    setPendingName(null);
    setPendingBytes(null);
    setPhase("idle");
    setStage("");
    setProgress(0);
    setStale(false);
    setAbSide("before");
    setPlaying(false);
    setPosition(0);
    setPicking(false);
    keepPosRef.current = 0;
    pendingSeekRef.current = 0;
    wantBoostRef.current = false;
  };

  const cancelJob = () => {
    tokenRef.current++;
    busyRef.current = false;
    wantBoostRef.current = false;
    setPhase(loaded ? "idle" : "idle");
    setProgress(0);
    setStage("");
    setPicking(false);
  };

  // A visitor file loads in two steps: decode now (fileinfo + before-waveform
  // appear, the primary button unlocks), boost when they press it.
  const loadFile = async (file: File) => {
    if (busyRef.current) return;
    const ext = extensionOf(file.name);
    if (!ACCEPTED.has(ext)) {
      fail("ext", formatMessage(t.errorUnknownExt, { ext: `.${ext}` }), "unsupported_format");
      return;
    }
    if (file.size === 0) {
      fail("file", t.errorEmpty, "empty_file");
      return;
    }
    const token = ++tokenRef.current;
    busyRef.current = true;
    setError(null);
    setErrorKind(null);
    setPicking(false);
    setStale(false);
    setPendingName(file.name);
    setPendingBytes(file.size);
    if (file.size > 600 * 1024 * 1024) setSizeWarned(true);
    setPhase("loading");
    setStage(t.stageReading);
    setProgress(8);
    try {
      const buffer = await decodeAudioFile(file, audioContext(), (s) =>
        setStage(s === "decoding" ? t.stageDecoding : t.stageReading),
      );
      if (token !== tokenRef.current) return;
      const label = formatLabelFor(ext);
      const peaks = computePeaks(buffer, 120);
      setSource({ buffer, file, bytes: file.size, label, durationSec: buffer.duration });
      setLoadedPeaks(peaks);
      setMeta({ name: file.name, bytes: file.size, duration: buffer.duration, formatLabel: label });
      setOutcome(null);
      setAbSide("before");
      setPosition(0);
      setPlaying(false);
      keepPosRef.current = 0;
      pendingSeekRef.current = 0;
      track("task_start", { source: "file" });
      if (wantBoostRef.current) {
        // The visitor pressed the primary while this file was still decoding:
        // the boost starts the moment the decode lands.
        wantBoostRef.current = false;
        const boostToken = ++tokenRef.current;
        busyRef.current = true;
        setPhase("working");
        setProgress(40);
        void finishBoost(buffer, boostToken);
        return;
      }
      setPhase("idle");
      setProgress(0);
      setStage("");
      setPendingName(null);
      setPendingBytes(null);
    } catch (err) {
      if (token !== tokenRef.current) return;
      if (err instanceof AudioDecodeError) {
        if (err.reason === "empty") fail("file", t.errorEmpty, "empty_file");
        else fail("decode", formatMessage(t.errorDecodeNamed, { fmt: `.${err.ext}` }), "decode_failed");
      } else {
        fail("decode", t.errorDecodeGeneric, "decode_failed");
      }
    } finally {
      if (token === tokenRef.current) busyRef.current = false;
    }
  };

  // Finish a boost for the source already on screen. The busy state and the
  // stage are set synchronously, before the first await, so the button and
  // the progress bar respond on the same tick as the click.
  const finishBoost = async (buffer: AudioBuffer, token: number) => {
    const boostSettings = { ...settingsRef.current };
    setStage(formatMessage(t.stageBoostingDetail, { db: boostSettings.intensityDb, hz: boostSettings.cutoffHz }));
    setProgress(45);
    const started = performance.now();
    try {
      const res = await renderBoost(buffer, settingsRef.current);
      if (token !== tokenRef.current) return;
      const blob = encodeWav(res.buffer);
      if (token !== tokenRef.current) return;
      const url = URL.createObjectURL(blob);
      const seconds = Math.max(0.1, (performance.now() - started) / 1000);
      setOutcome({
        buffer: res.buffer,
        peaks: computePeaks(res.buffer, 120),
        url,
        bytes: blob.size,
        limited: res.limited,
        limitReductionDb: res.limitReductionDb,
        applied: boostSettings,
        seconds,
      });
      setStale(false);
      setAbSide("after");
      setPosition(0);
      setPlaying(false);
      keepPosRef.current = 0;
      pendingSeekRef.current = 0;
      setPhase("success");
      setProgress(100);
      setPendingName(null);
      setPendingBytes(null);
      track("task_complete", { seconds: Math.round(seconds * 10) / 10 });
    } catch {
      if (token !== tokenRef.current) return;
      fail("job", t.errorJob, "boost_failed");
    } finally {
      if (token === tokenRef.current) busyRef.current = false;
    }
  };

  const boost = () => {
    const src = loaded;
    if (!src || busyRef.current) return;
    const token = ++tokenRef.current;
    busyRef.current = true;
    setError(null);
    setStale(false);
    setPhase("working");
    setProgress(40);
    void finishBoost(src.buffer, token);
  };

  // One click, whole run: fetch the ready input, decode it, boost it. The
  // busy state, stage and progress bar are all set before the first await —
  // a visitor with no file handy still lands on a full result.
  const runBundled = async (opts: { url: string; name: string; label: string; source: "demo" | "sample" }) => {
    if (busyRef.current) return;
    const token = ++tokenRef.current;
    busyRef.current = true;
    setError(null);
    setErrorKind(null);
    setStale(false);
    setPendingName(opts.name);
    setPendingBytes(null);
    setPhase("working");
    setStage(t.stageDemo);
    setProgress(5);
    let fetched = false;
    try {
      const res = await fetch(opts.url);
      fetched = true;
      if (!res.ok) throw new Error(`sample fetch ${res.status}`);
      const blob = await res.blob();
      const file = new File([blob], opts.name, { type: "audio/mpeg" });
      if (token !== tokenRef.current) return;
      setPendingBytes(file.size);
      setStage(t.stageDecoding);
      setProgress(25);
      const buffer = await decodeAudioFile(file, audioContext(), (s) =>
        setStage(s === "decoding" ? t.stageDecoding : t.stageReading),
      );
      if (token !== tokenRef.current) return;
      const peaks = computePeaks(buffer, 120);
      setSource({ buffer, file, bytes: file.size, label: opts.label, durationSec: buffer.duration });
      setLoadedPeaks(peaks);
      setMeta({ name: opts.name, bytes: file.size, duration: buffer.duration, formatLabel: opts.label });
      track("task_start", { source: opts.source });
      await finishBoost(buffer, token);
    } catch (err) {
      if (token !== tokenRef.current) return;
      if (!fetched) {
        fail("file", t.errorDemoLoad, "demo_fetch_failed");
        return;
      }
      if (err instanceof AudioDecodeError) {
        fail("decode", err.name ? formatMessage(t.errorDecodeNamed, { fmt: err.name }) : t.errorDecodeGeneric, "decode_failed");
      } else {
        fail("job", t.errorJob, "boost_failed");
      }
    } finally {
      if (token === tokenRef.current) busyRef.current = false;
    }
  };

  // A click that landed before hydration (a fast visitor, or an automated
  // pass) would be lost: the example buttons submit a GET form, so such a
  // click lands back on this page as ?example=…, and the ready tool
  // consumes it exactly once here.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const queued = params.get("example");
    if (queued) {
      // Consumed once: strip it, so a reload or a shared link never re-runs it.
      params.delete("example");
      const rest = params.toString();
      window.history.replaceState(
        null,
        "",
        `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`,
      );
    }
    if (!queued || busyRef.current) return;
    if (queued === "__demo__") {
      void runBundled({ url: DEMO_TRACK.url, name: DEMO_TRACK.name, label: "MP3", source: "demo" });
      return;
    }
    const sample = SAMPLE_LIBRARY.find((s) => s.file === queued);
    if (sample) void runBundled({ url: sample.file, name: sample.name, label: "MP3", source: "sample" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files && e.target.files[0];
    if (file) void loadFile(file);
    // input.files keeps the chosen File (the recorded upload check reads it);
    // the input is cleared on click before the picker opens instead.
  };

  const onPrimary = () => {
    if (busyRef.current) {
      // A file is still decoding: hold the press and run the boost the moment
      // the decode lands, instead of refusing it.
      if (phase === "loading") wantBoostRef.current = true;
      return;
    }
    // An example queued before hydration is already on its way: its result
    // lands on its own, so this press neither refuses nor double-runs.
    if (new URLSearchParams(window.location.search).has("example")) return;
    if (loaded) {
      boost();
      return;
    }
    fail("file", t.errorNoFile, "empty_file");
  };

  // Playback: one control toggles play/pause and names its state in text.
  const togglePlay = () => {
    const a = audioRef.current;
    if (!a || !a.src) return;
    if (a.paused) void a.play().catch(() => setPlaying(false));
    else a.pause();
  };

  const seekTo = (time: number) => {
    const a = audioRef.current;
    const duration = meta?.duration ?? 0;
    const target = duration > 0 ? clamp(time, 0, duration) : Math.max(0, time);
    if (a) {
      try {
        a.currentTime = target;
      } catch {
        /* seek before metadata: the value applies once it loads */
      }
    }
    keepPosRef.current = target;
    setPosition(target);
  };

  const onDisplayClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const fraction = (e.clientX - rect.left) / Math.max(1, rect.width);
    seekTo(fraction * (meta?.duration ?? 0));
  };

  // Pointer drag scrubs the same scrubber: the pointer is captured so move
  // events keep arriving outside the strip, and the knob and the time readout
  // move on every pointermove — the readout never waits for a timeupdate.
  const seekFromClientX = (clientX: number, target: HTMLDivElement) => {
    const rect = target.getBoundingClientRect();
    const fraction = clamp((clientX - rect.left) / Math.max(1, rect.width), 0, 1);
    seekTo(fraction * (meta?.duration ?? 0));
  };

  const onDisplayPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!meta || !(meta.duration > 0)) return;
    seekDraggingRef.current = true;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* capture is best-effort */
    }
    seekFromClientX(e.clientX, e.currentTarget);
  };

  const onDisplayPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!seekDraggingRef.current) return;
    seekFromClientX(e.clientX, e.currentTarget);
  };

  const onDisplayPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!seekDraggingRef.current) return;
    seekDraggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      /* already released */
    }
  };

  const onDisplayKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowRight") {
      e.preventDefault();
      seekTo(position + 5);
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      seekTo(position - 5);
    }
  };

  const copyShareLink = () => {
    try {
      void navigator.clipboard
        .writeText(`${window.location.origin}/`)
        .then(() => {
          setCopied(true);
          window.setTimeout(() => setCopied(false), 2500);
        })
        .catch(() => setCopied(false));
    } catch {
      /* clipboard unavailable */
    }
  };

  const presets: Array<{ label: string; db: number; hz: number }> = [
    { label: t.presetGentle, db: 3, hz: 90 },
    { label: t.presetWarm, db: 6, hz: 120 },
    { label: t.presetStrong, db: 10, hz: 150 },
    { label: t.presetDeep, db: 14, hz: 80 },
    { label: t.presetExtreme, db: 18, hz: 120 },
  ];
  const activePreset = presets.find((p) => p.db === settings.intensityDb && p.hz === settings.cutoffHz);

  // The CC BY 4.0 credit names every ready input: each work's title in
  // quotes, then the creator and the source link. Titles come from the file
  // names of the demo track and the sample library.
  const sampleTitles = [
    DEMO_TRACK.name.replace(" (demo track)", "").replace(/\.[a-z0-9]+$/i, ""),
    ...SAMPLE_LIBRARY.map((s) => s.name.replace(/\.[a-z0-9]+$/i, "").replace(/ \(sample\)$/i, "")),
  ];

  const progressPct = Math.round(clamp(progress, 0, 100));
  const secondsLabel = result ? (result.seconds < 10 ? result.seconds.toFixed(1) : String(Math.round(result.seconds))) : "";

  return (
    <section
      className="tool-card"
      data-tool="bass-boost"
      data-capability="bass-boost"
      data-operation="tool-spec"
      data-state={phase}
      aria-label={t.panelTitle}
    >
      <div className="tool-head">
        <h2 className="tool-title">{t.panelTitle}</h2>
        <p className="tool-formats">{t.formatsLine}</p>
      </div>

      {error ? (
        <div className="error-box" role="alert" data-tool-error>
          <p className="error-message">{error}</p>
          {errorKind === "ext" ? <p className="error-formats">{t.errorFormatsLine}</p> : null}
          <button className="btn btn-ghost btn-sm" onClick={clearError}>
            {t.tryAgain}
          </button>
        </div>
      ) : null}

      <div className="tool-grid">
        <div className="tool-col tool-inputs">
          {phase === "loading" ? (
            <div className="loadcard" role="status" data-load-panel>
              <span className="spinner" aria-hidden="true" />
              <div className="loadcard-row">
                <span className="loadcard-name">{pendingName ?? t.stageReading}</span>
                {pendingBytes ? <span className="loadcard-bytes">{formatBytes(pendingBytes)}</span> : null}
              </div>
              <p className="stage-status">{stage}</p>
              <div className="jobbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
                <div className="jobbar-fill" style={{ width: `${progressPct}%` }} />
              </div>
            </div>
          ) : loaded && meta ? (
            <div className="fileinfo file-chip">
              <div className="wave-bars-holder load-wave">
                <WaveBars peaks={loadedPeaks} tone="before" />
              </div>
              <div className="file-body">
                <span className="file-name">{meta.name}</span>
                <span className="file-meta">
                  {formatMessage(t.fileMetaLine, {
                    duration: formatTime(meta.duration),
                    size: formatBytes(meta.bytes),
                    format: meta.formatLabel,
                  })}
                </span>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={openPicker}>
                {t.changeFile}
              </button>
            </div>
          ) : (
            <div
              className={`zone${dragging ? " dragover" : ""}`}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const file = e.dataTransfer.files && e.dataTransfer.files[0];
                if (file) void loadFile(file);
              }}
            >
              <label className="drop" htmlFor="bb-source">
                <svg className="drop-icon" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    d="M12 3v12m0 0 4-4m-4 4-4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
                <span className="drop-title">{t.dropTitle}</span>
                <span className="btn btn-ghost btn-choose">{t.chooseFile}</span>
                <span className="drop-hint">{t.dropHint}</span>
                <span className="drop-fmt">{t.formatsLine}</span>
              </label>
              <input
                ref={fileInputRef}
                className="file-input"
                id="bb-source"
                type="file"
                accept=".mp3,.wav,.flac,.ogg,.oga,.opus,.m4a,audio/*"
                data-tool-input="source"
                aria-label={t.fileInputAria}
                onClick={(e) => {
                  // Clear before the picker opens, so choosing the same file
                  // again still fires change. Between picks input.files keeps
                  // the chosen File (the recorded upload check reads it).
                  e.currentTarget.value = "";
                  setPicking(true);
                }}
                onChange={onInputChange}
              />
            </div>
          )}

          {picking ? (
            <p className="status-line" role="status">
              {t.pickInDialog}
            </p>
          ) : null}
          {sizeWarned && loaded ? (
            <p className="status-line" role="status">
              {formatMessage(t.sizeWarn, { size: formatBytes(loaded.bytes) })}
            </p>
          ) : null}
          {savedCleared ? (
            <p className="status-line" role="status">
              {t.savedCleared}
            </p>
          ) : null}

          <div className="tool-actions">
            <button
              className={`btn btn-primary tool-primary primary${!loaded && !busy ? " is-idle" : ""}`}
              data-tool-primary="true"
              data-jtbd-action="boost"
              aria-disabled={busy ? "true" : undefined}
              onClick={onPrimary}
            >
              {busy ? (
                <>
                  <span className="spinner" aria-hidden="true" />
                  {phase === "loading" ? t.stageReading : t.boostWorking}
                </>
              ) : loaded ? (
                result ? (
                  t.boostAgain
                ) : (
                  t.boostReady
                )
              ) : (
                t.boostNotReady
              )}
            </button>
            <p className="tool-note">{loaded ? t.readyHint : t.hintNotReady}</p>
          </div>

          <div className="chips" role="group" aria-label={t.presetsLabel}>
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                className={`chip${activePreset === p ? " on" : ""}`}
                aria-pressed={activePreset === p}
                aria-label={`${p.label}: +${p.db} dB at ${p.hz} Hz`}
                onClick={() => applyPreset(p.db, p.hz)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="fields">
            <div className="field">
              <div className="field-head">
                <label htmlFor="bb-intensity">{t.intensityLabel}</label>
                <output htmlFor="bb-intensity" className="field-value">
                  {formatMessage(t.intensityDbValue, { db: settings.intensityDb })}
                </output>
              </div>
              <input
                id="bb-intensity"
                data-tool-input="intensity"
                type="range"
                min={0}
                max={24}
                step={1}
                value={settings.intensityDb}
                aria-valuetext={formatMessage(t.intensityDbValue, { db: settings.intensityDb })}
                onChange={(e) => applySettings({ ...settings, intensityDb: Number(e.target.value) })}
              />
              <p className="field-hint">{t.intensityHint}</p>
            </div>
            <div className="field">
              <div className="field-head">
                <label htmlFor="bb-cutoff">{t.cutoffLabel}</label>
                <output htmlFor="bb-cutoff" className="field-value">
                  {settings.cutoffHz} Hz
                </output>
              </div>
              <input
                id="bb-cutoff"
                data-tool-input="frequency"
                type="range"
                min={40}
                max={320}
                step={10}
                value={settings.cutoffHz}
                aria-valuetext={`${settings.cutoffHz} Hz`}
                onChange={(e) => applySettings({ ...settings, cutoffHz: Number(e.target.value) })}
              />
              <p className="field-hint">{t.cutoffHint}</p>
            </div>
          </div>

          {/* Kept closed even when settings were restored: an open panel pushes
              the download controls below the 900px fold (finding
              route-1:tool-loop-needs-scroll). The restored values already show
              in the sliders. */}
          <details className="tool-extras">
            <summary>{t.moreOptions}</summary>
            <div className="extras-body">
              <BoostCurve cutoffHz={settings.cutoffHz} gainDb={settings.intensityDb} />
              <div className="field-inline">
                <label htmlFor="bb-anticlip">{t.anticlipLabel}</label>
                <select
                  id="bb-anticlip"
                  data-tool-input="anticlip"
                  value={settings.anticlip ? "on" : "off"}
                  onChange={(e) => applySettings({ ...settings, anticlip: e.target.value === "on" })}
                >
                  <option value="on">{t.anticlipOn}</option>
                  <option value="off">{t.anticlipOff}</option>
                </select>
              </div>
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetSaved}>
                {t.resetSavedLabel}
              </button>
            </div>
          </details>
        </div>

        <div className="tool-col tool-result">
          {phase === "working" ? (
            <div className="working" role="status" data-working-panel>
              <p className="stage" data-stage-status>
                {stage}
                {pendingName ? <span className="stage-file">{pendingName}</span> : null}
              </p>
              <div className="jobbar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
                <div className="jobbar-fill" style={{ width: `${progressPct}%` }} />
              </div>
              <div className="estimate">
                <span>{t.workingHint}</span>
                <button className="quiet" onClick={cancelJob}>
                  {t.cancel}
                </button>
              </div>
            </div>
          ) : result && meta ? (
            <>
              <p className="meta meta-line" data-tool-output>
                <span data-tool-status>
                  {formatMessage(t.resultMetaLine, { db: result.applied.intensityDb, hz: result.applied.cutoffHz })}
                </span>
                <span>
                  {formatTime(meta.duration)} · {formatBytes(result.bytes)} · WAV · +
                  {result.applied.intensityDb} dB
                </span>
                <span className="device-note">{formatMessage(t.deviceTime, { s: secondsLabel })}</span>
                {result.limited ? (
                  <span className="limited-note">{formatMessage(t.guardNote, { db: result.limitReductionDb.toFixed(1) })}</span>
                ) : null}
                {stale ? (
                  <span className="stale-note" data-stale-note>
                    {t.settingsChanged}
                  </span>
                ) : null}
              </p>

              <div className="wave-stack">
                <div className="wave-block">
                  <span className="wave-label">{t.waveBeforeLabel}</span>
                  <div className="wave-bars-holder">
                    <WaveBars peaks={loadedPeaks} tone="before" />
                  </div>
                </div>
                <div className="wave-block">
                  <span className="wave-label">{t.waveAfterLabel}</span>
                  <div
                    className="display"
                    role="slider"
                    tabIndex={0}
                    aria-label={t.seekAria}
                    aria-orientation="horizontal"
                    aria-valuemin={0}
                    aria-valuemax={Math.max(1, Math.round(meta.duration))}
                    aria-valuenow={Math.round(position)}
                    aria-valuetext={`${formatTime(position)} / ${formatTime(meta.duration)}`}
                    onClick={onDisplayClick}
                    onPointerDown={onDisplayPointerDown}
                    onPointerMove={onDisplayPointerMove}
                    onPointerUp={onDisplayPointerEnd}
                    onPointerCancel={onDisplayPointerEnd}
                    onKeyDown={onDisplayKey}
                  >
                    <WaveCanvas peaks={result.peaks} progress={meta.duration > 0 ? position / meta.duration : 0} tone="after" />
                  </div>
                </div>
              </div>

              <div className="player">
                <button className="playbtn" onClick={togglePlay}>
                  {playing ? (
                    <svg viewBox="0 0 16 16" aria-hidden="true" className="playbtn-icon">
                      <rect x="3" y="2.5" width="3.6" height="11" rx="1" fill="currentColor" />
                      <rect x="9.4" y="2.5" width="3.6" height="11" rx="1" fill="currentColor" />
                    </svg>
                  ) : (
                    <svg viewBox="0 0 16 16" aria-hidden="true" className="playbtn-icon">
                      <path d="M4 2.8v10.4a.8.8 0 0 0 1.22.68l8.1-5.2a.8.8 0 0 0 0-1.36l-8.1-5.2A.8.8 0 0 0 4 2.8Z" fill="currentColor" />
                    </svg>
                  )}
                  <span className="playbtn-label">{playing ? t.pauseLabel : t.playLabel}</span>
                </button>
                <span className="time">
                  {formatTime(position)} / {formatTime(meta.duration)}
                </span>
                <span className="nowplaying" role="status" data-now-playing>
                  {playing ? (abSide === "after" ? t.playingAfter : t.playingBefore) : ""}
                  {playing ? (
                    <span className="eqbars" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : null}
                </span>
              </div>

              <div className="ab-toggle" role="group" aria-label={t.abGroupLabel} data-ab-toggle="true">
                <button
                  className={`ab-btn${abSide === "before" ? " on" : ""}`}
                  aria-pressed={abSide === "before"}
                  data-ab-toggle="before"
                  onClick={() => setAbSide("before")}
                >
                  {t.sideBefore}
                </button>
                <button
                  className={`ab-btn${abSide === "after" ? " on" : ""}`}
                  aria-pressed={abSide === "after"}
                  data-ab-toggle="after"
                  onClick={() => setAbSide("after")}
                >
                  {t.sideAfter}
                </button>
              </div>
              <p className="ab-hint">{t.abHint}</p>

              <div className="result-actions">
                <a className="btn btn-primary" data-download="wav" data-jtbd-action="export" href={result.url} download={outputFileName(meta.name)}>
                  {t.downloadWav}
                </a>
                <button className="btn btn-ghost" onClick={resetForNew}>
                  {t.chooseAnother}
                </button>
              </div>

              <div className="share-card">
                <span className="share-made">{t.shareMade}</span>
                <button className="btn btn-ghost btn-sm" onClick={copyShareLink}>
                  {copied ? t.shareCopied : t.shareCopy}
                </button>
              </div>
            </>
          ) : loaded && meta && loadedPeaks ? (
            <div className="ready-panel">
              <div className="wave-block">
                <span className="wave-label">{t.waveBeforeLabel}</span>
                <div className="wave-bars-holder">
                  <WaveBars peaks={loadedPeaks} tone="before" />
                </div>
              </div>
              <p className="tool-note">{t.readyFileHint}</p>
            </div>
          ) : (
            <div className="result-empty">
              <p className="empty-title">{t.resultPlaceholderTitle}</p>
              <p className="empty-hint">{t.resultPlaceholderBody}</p>
            </div>
          )}
        </div>
      </div>

      {!loaded && !busy ? (
        // A GET form, not bare buttons: a click that lands before hydration
        // (no script can have run yet) still reaches the tool — the
        // submission reloads this page with ?example=…, which the ready
        // tool replays exactly once. Once hydrated, onSubmit keeps the
        // click on the page and the buttons run the example directly.
        <form className="panel-foot" method="get" action="/" onSubmit={(e) => e.preventDefault()}>
          <div className="demo-line" data-shipsite-example>
            <span>{t.demoAsk}</span>
            <button
              type="submit"
              name="example"
              value="__demo__"
              className="demo-btn"
              data-example-action="__demo__"
              onClick={() =>
                void runBundled({ url: DEMO_TRACK.url, name: DEMO_TRACK.name, label: "MP3", source: "demo" })
              }
            >
              {t.demoTry}
            </button>
          </div>
          <div className="sample-row" role="group" aria-label={t.samplesLabel}>
            <span className="samples-label">{t.samplesLabel}</span>
            {SAMPLE_LIBRARY.map((sample) => (
              <button
                key={sample.file}
                type="submit"
                name="example"
                value={sample.file}
                className="chip sample-chip"
                data-example-action={sample.file}
                onClick={() => void runBundled({ url: sample.file, name: sample.name, label: "MP3", source: "sample" })}
              >
                {formatMessage(t[sample.labelKey], {})}
              </button>
            ))}
            <span className="credit-note" data-shipsite-example-credit>
              {t.libraryCreditBefore}{" "}
              {sampleTitles.map((title) => `"${title}"`).join(", ")}{" "}by{" "}
              <a href="https://incompetech.com/" target="_blank" rel="noopener noreferrer">
                {t.libraryCreditArtist}
              </a>{" "}
              {t.libraryCreditAfter}
            </span>
          </div>
        </form>
      ) : null}

      <audio
        ref={audioRef}
        onLoadedMetadata={() => {
          const a = audioRef.current;
          if (a && pendingSeekRef.current > 0) {
            try {
              a.currentTime = pendingSeekRef.current;
            } catch {
              /* seek lands once the browser can */
            }
            pendingSeekRef.current = 0;
            setPosition(a.currentTime);
          }
        }}
        onTimeUpdate={() => {
          const a = audioRef.current;
          if (a) {
            keepPosRef.current = a.currentTime;
            setPosition(a.currentTime);
          }
        }}
        onPlay={() => setPlaying(true)}
        onPause={() => {
          setPlaying(false);
          const a = audioRef.current;
          if (a) keepPosRef.current = a.currentTime;
        }}
        onEnded={() => setPlaying(false)}
      />
    </section>
  );
}
