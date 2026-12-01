"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  shelfResponseDb,
  type BoostSettings,
  type LoadedAudio,
} from "@/lib/bass-engine";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/telemetry";

// The bass-boost tool. Everything runs on the visitor's device: the file is
// decoded, boosted and re-encoded in this browser tab. No network call carries
// audio. Every async entry sets its busy state synchronously, before the first
// await (owner finding: a press that changes nothing for ~700 ms reads as dead).
const SUPPORTED = new Set(["mp3", "wav", "flac", "ogg", "oga", "opus", "m4a"]);
const SETTINGS_KEY = "bass-booster/settings-v2";
const DEFAULT_SETTINGS: BoostSettings = { intensityDb: 6, cutoffHz: 150, anticlip: true };

type Phase = "idle" | "loading" | "working" | "success" | "error";
type FileMeta = { name: string; bytes: number; duration: number; formatLabel: string };
type Boosted = {
  url: string;
  bytes: number;
  peaks: number[];
  limited: boolean;
  limitReductionDb: number;
  applied: BoostSettings;
};

function WaveBars({ peaks, tone }: { peaks: number[] | null; tone: "before" | "after" }) {
  const bars = peaks ?? new Array(96).fill(0.03);
  return (
    <div className={"wave " + tone} aria-hidden="true">
      {bars.map((p, i) => (
        <span
          key={i}
          className="wave-bar"
          style={{ height: `${Math.max(5, Math.min(100, Math.round(Math.pow(p, 0.7) * 100)))}%` }}
        />
      ))}
    </div>
  );
}

function BoostCurve({ cutoffHz, gainDb }: { cutoffHz: number; gainDb: number }) {
  const { freqs, db } = useMemo(() => shelfResponseDb(cutoffHz, gainDb), [cutoffHz, gainDb]);
  const minF = 20;
  const maxF = 1000;
  const pts = freqs
    .map((f, i) => {
      const x =
        (Math.log10(Math.max(f, minF)) - Math.log10(minF)) / (Math.log10(maxF) - Math.log10(minF));
      const y = 1 - (db[i] + 2) / (gainDb + 5);
      return `${(x * 280).toFixed(1)},${Math.max(3, Math.min(57, y * 54 + 3)).toFixed(1)}`;
    })
    .join(" ");
  return (
    <svg className="curve-wrap" viewBox="0 0 280 60" preserveAspectRatio="none" aria-hidden="true">
      <line className="curve-base" x1="0" y1="31" x2="280" y2="31" />
      <polyline className="curve-boost" points={pts} />
    </svg>
  );
}

export default function BassBoosterTool({ uiStrings: t }: { uiStrings: UiStrings }) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errorKind, setErrorKind] = useState<"ext" | "decode" | "job" | "file" | null>(null);
  const [stage, setStage] = useState("");
  const [progress, setProgress] = useState(0);
  const [pendingName, setPendingName] = useState("");
  const [pendingBytes, setPendingBytes] = useState(0);
  const [picking, setPicking] = useState(false);

  const [loaded, setLoaded] = useState<LoadedAudio | null>(null);
  const [loadedPeaks, setLoadedPeaks] = useState<number[] | null>(null);
  const [meta, setMeta] = useState<FileMeta | null>(null);
  const [sizeWarned, setSizeWarned] = useState(false);

  const [settings, setSettings] = useState<BoostSettings>(DEFAULT_SETTINGS);
  const [savedCleared, setSavedCleared] = useState(false);
  const [restoredSaved, setRestoredSaved] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem(SETTINGS_KEY)) setRestoredSaved(true);
    } catch {
      // storage unavailable (private mode)
    }
  }, []);
  const [result, setResult] = useState<Boosted | null>(null);

  const [abSide, setAbSide] = useState<"before" | "after">("before");
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const beforeUrlRef = useRef<string>("");
  const resultUrlRef = useRef<string>("");
  const keepPosRef = useRef(0);
  const playingRef = useRef(false);
  const jobTokenRef = useRef(0);

  // Saved settings restore after first paint (no hydration mismatch).
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(SETTINGS_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw) as Partial<BoostSettings>;
      const intensityDb = typeof saved.intensityDb === "number" ? Math.min(24, Math.max(0, saved.intensityDb)) : DEFAULT_SETTINGS.intensityDb;
      const cutoffHz = typeof saved.cutoffHz === "number" ? Math.min(320, Math.max(40, saved.cutoffHz)) : DEFAULT_SETTINGS.cutoffHz;
      const anticlip = typeof saved.anticlip === "boolean" ? saved.anticlip : true;
      setSettings({ intensityDb, cutoffHz, anticlip });
    } catch {
      // corrupt saved settings: keep defaults
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // storage unavailable: settings just stay for this visit
    }
  }, [settings]);

  // Object URL for the original file, kept for Before playback.
  useEffect(() => {
    if (!loaded) return;
    const url = URL.createObjectURL(loaded.file);
    beforeUrlRef.current = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [loaded]);

  // The audio element follows the A/B side; position is kept across the swap
  // (owner finding: Before/After must swap in place, not restart).
  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    const src = abSide === "after" && result ? result.url : beforeUrlRef.current;
    if (src && a.src !== src) {
      a.src = src;
      a.currentTime = keepPosRef.current;
      if (playingRef.current) void a.play().catch(() => {});
    }
  }, [abSide, result]);

  const stale =
    result != null &&
    (result.applied.intensityDb !== settings.intensityDb ||
      result.applied.cutoffHz !== settings.cutoffHz ||
      result.applied.anticlip !== settings.anticlip);

  const duration = loaded?.duration ?? 0;
  const pct = duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  const clearError = useCallback(() => {
    setError(null);
    setErrorKind(null);
    setPhase("idle");
  }, []);

  const loadFile = useCallback(
    async (file: File, demo?: boolean) => {
      if (busy) return;
      // Busy state lands synchronously, before any await.
      setBusy(true);
      setPhase("loading");
      setError(null);
      setErrorKind(null);
      setPicking(false);
      setPendingName(file.name);
      setPendingBytes(file.size);
      setStage(demo ? t.stageDemo : t.stageReading);
      const ext = extensionOf(file.name);
      if (!SUPPORTED.has(ext)) {
        setPhase("error");
        setError(formatMessage(t.errorUnknownExt, { ext }));
        setErrorKind("ext");
        track("task_error", { reason: "unsupported_format" });
        setBusy(false);
        setPendingName("");
        return;
      }
      try {
        setStage(t.stageDecoding);
        const buffer = await decodeAudioFile(file, audioContext(), (s) =>
          setStage(s === "decoding" ? t.stageDecoding : t.stageReading),
        );
        const peaks = computePeaks(buffer, 96);
        const audio: LoadedAudio = {
          file,
          formatLabel: formatLabelFor(file.name),
          bytes: file.size,
          duration: buffer.duration,
          buffer,
        };
        if (resultUrlRef.current) {
          URL.revokeObjectURL(resultUrlRef.current);
          resultUrlRef.current = "";
        }
        setResult(null);
        setLoaded(audio);
        setLoadedPeaks(peaks);
        setMeta({ name: file.name, bytes: file.size, duration: buffer.duration, formatLabel: audio.formatLabel });
        setPhase("idle");
        setAbSide("before");
        setPlaying(false);
        playingRef.current = false;
        setPosition(0);
        keepPosRef.current = 0;
        setSizeWarned(file.size > 80 * 1024 * 1024);
        track("task_start", { source: demo ? "demo" : "file" });
      } catch (err) {
        setPhase("error");
        if (err instanceof AudioDecodeError) {
          if (err.reason === "empty") {
            setError(t.errorEmpty);
            setErrorKind("file");
            track("task_error", { reason: "empty_file" });
          } else {
            const fmt = formatLabelFor(file.name);
            setError(fmt ? formatMessage(t.errorDecodeNamed, { fmt }) : t.errorDecodeGeneric);
            setErrorKind("decode");
            track("task_error", { reason: "decode_failed" });
          }
        } else {
          setError(t.errorDecodeGeneric);
          setErrorKind("decode");
          track("task_error", { reason: "decode_failed" });
        }
      } finally {
        setBusy(false);
        setPendingName("");
        setPendingBytes(0);
      }
    },
    [busy, t],
  );

  const loadDemo = useCallback(async () => {
    if (busy) return;
    setBusy(true);
    setPhase("loading");
    setError(null);
    setErrorKind(null);
    setPendingName("");
    setPendingBytes(0);
    setStage(t.stageDemo);
    try {
      const res = await fetch("/audio/demo-pamgaea.mp3");
      if (!res.ok) throw new Error("demo fetch failed");
      const blob = await res.blob();
      await loadFile(new File([blob], "Pamgaea (demo track).mp3", { type: blob.type || "audio/mpeg" }), true);
    } catch {
      setPhase("error");
      setError(t.errorDecodeGeneric);
      setErrorKind("job");
      track("task_error", { reason: "demo_fetch_failed" });
    } finally {
      setBusy(false);
    }
  }, [busy, loadFile, t]);

  const boost = useCallback(async () => {
    if (!loaded || busy) return;
    const token = ++jobTokenRef.current;
    setBusy(true);
    setPhase("working");
    setError(null);
    setErrorKind(null);
    setProgress(10);
    setStage(formatMessage(t.stageBoostingDetail, { db: settings.intensityDb, hz: settings.cutoffHz }));
    try {
      await new Promise((r) => window.setTimeout(r, 30));
      if (token !== jobTokenRef.current) return;
      setProgress(45);
      setStage(t.stageBoosting);
      const res = await renderBoost(loaded.buffer, settings);
      if (token !== jobTokenRef.current) return;
      setProgress(85);
      setStage(t.stageFinishing);
      const blob = encodeWav(res.buffer);
      const url = URL.createObjectURL(blob);
      if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = url;
      setResult({
        url,
        bytes: blob.size,
        peaks: computePeaks(res.buffer, 96),
        limited: res.limited,
        limitReductionDb: res.limitReductionDb,
        applied: { ...settings },
      });
      setPhase("success");
      setAbSide("after");
      setPlaying(false);
      playingRef.current = false;
      setPosition(0);
      keepPosRef.current = 0;
      track("task_complete", { seconds: Math.round(loaded.duration) });
    } catch {
      if (token !== jobTokenRef.current) return;
      setPhase("error");
      setError(t.errorDecodeGeneric);
      setErrorKind("job");
      track("task_error", { reason: "boost_failed" });
    } finally {
      if (token === jobTokenRef.current) {
        setBusy(false);
        setProgress(0);
      }
    }
  }, [loaded, busy, settings, t]);

  const cancelJob = () => {
    jobTokenRef.current += 1;
    setBusy(false);
    setPhase("idle");
    setProgress(0);
    setStage("");
  };

  const onPrimary = () => {
    if (busy) return;
    if (!loaded) {
      setError(t.errorNoFile);
      setErrorKind("file");
      setPhase("error");
      fileInputRef.current?.focus();
      return;
    }
    void boost();
  };

  const openPicker = () => {
    setPicking(true);
    fileInputRef.current?.click();
  };

  const resetForNew = () => {
    if (busy) return;
    if (resultUrlRef.current) {
      URL.revokeObjectURL(resultUrlRef.current);
      resultUrlRef.current = "";
    }
    setResult(null);
    setLoaded(null);
    setLoadedPeaks(null);
    setMeta(null);
    setAbSide("before");
    setPlaying(false);
    playingRef.current = false;
    setPosition(0);
    keepPosRef.current = 0;
    setPhase("idle");
    setError(null);
    setErrorKind(null);
    setSizeWarned(false);
  };

  const togglePlay = () => {
    const a = audioRef.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => {});
    else a.pause();
  };

  const seek = (value: number) => {
    const a = audioRef.current;
    if (!a) return;
    a.currentTime = value;
    setPosition(value);
    keepPosRef.current = value;
  };

  const switchSide = (side: "before" | "after") => {
    if (side === abSide) return;
    setAbSide(side);
  };

  const applyPreset = (db: number, hz: number) => {
    setSettings({ ...settings, intensityDb: db, cutoffHz: hz });
  };

  const clearSaved = () => {
    try {
      window.localStorage.removeItem(SETTINGS_KEY);
    } catch {
      // ignore
    }
    setSettings(DEFAULT_SETTINGS);
    setRestoredSaved(false);
    setSavedCleared(true);
  };

  const presets = [
    { label: t.presetGentle, db: 3, hz: 90 },
    { label: t.presetWarm, db: 6, hz: 120 },
    { label: t.presetStrong, db: 10, hz: 150 },
    { label: t.presetDeep, db: 14, hz: 80 },
    { label: t.presetExtreme, db: 18, hz: 120 },
  ];
  const activePreset = presets.find((p) => p.db === settings.intensityDb && p.hz === settings.cutoffHz);

  const playIcon = (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 2.5v11l9-5.5z" fill="currentColor" />
    </svg>
  );
  const pauseIcon = (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 2.5h3v11H4zM9 2.5h3v11H9z" fill="currentColor" />
    </svg>
  );
  const fileIcon = (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 3h8l4 4v14H6z" stroke="#8aa9bd" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M9 13h6M9 16.5h6" stroke="#8aa9bd" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  );

  return (
    <section
      className="tool-card"
      data-tool="bass-boost"
      data-capability="bass-boost"
      data-operation="tool-spec"
      aria-label={t.panelTitle}
     data-state={phase === "error" ? "error" : phase === "success" ? "success" : undefined}>

      {error ? (
        <div className="error-box" role="alert" data-tool-error>
          <p>{error}</p>
          {errorKind === "ext" ? <p>{t.errorFormatsLine}</p> : null}
          <button className="btn btn-ghost btn-sm" onClick={clearError}>
            {t.tryAgain}
          </button>
        </div>
      ) : null}

      <div className="tool-grid">
        <div className="tool-col">
          {phase === "loading" ? (
            <div className="loadcard" role="status" data-load-card>
              <span className="spinner" aria-hidden="true" />
              <span className="load-body">
                {pendingName ? <span className="load-name">{pendingName}</span> : null}
                <span className="load-meta">
                  {pendingBytes ? `${formatBytes(pendingBytes)} · ` : ""}
                  {stage}
                </span>
              </span>
            </div>
          ) : loaded && meta ? (
            <div className="file-chip">
              {fileIcon}
              <span className="file-body">
                <span className="file-name">{meta.name}</span>
                <span className="file-meta">
                  {formatMessage(t.fileMetaLine, {
                    duration: formatTime(meta.duration),
                    size: formatBytes(meta.bytes),
                    format: meta.formatLabel,
                  })}
                </span>
              </span>
              <button className="btn btn-ghost btn-sm" onClick={openPicker} disabled={busy || undefined}>
                {t.changeFile}
              </button>
            </div>
          ) : (
            <div
              className={"zone" + (picking ? " picking" : "")}
              onDragOver={(e) => {
                e.preventDefault();
                e.currentTarget.classList.add("dragover");
              }}
              onDragLeave={(e) => e.currentTarget.classList.remove("dragover")}
              onDrop={(e) => {
                e.preventDefault();
                e.currentTarget.classList.remove("dragover");
                const file = e.dataTransfer.files?.[0];
                if (file) void loadFile(file);
              }}
            >
              <label className="drop" htmlFor="bb-source" onClick={() => setPicking(true)}>
                <span className="drop-icon" aria-hidden="true">
                <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 3v10" />
                  <path d="M8 9l4 4 4-4" />
                  <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
                </svg>
              </span>
              <span className="drop-title">{t.dropTitle}</span>
              <span className="btn-choose">{t.chooseFile}</span>
              <span className="drop-fmt">{t.formatsLine}</span>
              </label>
              <input
                ref={fileInputRef}
                id="bb-source"
                type="file"
                className="file-input"
                accept="audio/*,.mp3,.wav,.flac,.ogg,.oga,.opus,.m4a"
                aria-label={t.fileInputAria}
                data-tool-input="source"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void loadFile(file);
                  e.target.value = "";
                }}
              />
            </div>
          )}

          {!loaded && !busy && phase !== "loading" ? (
            <div className="demo-line" data-shipsite-example>
              <span>{t.demoAsk}</span>
              <button className="quiet-link" onClick={() => void loadDemo()} disabled={busy || undefined}>
                {t.demoTry}
              </button>
            <span className="credit-note demo-credit" data-shipsite-example-credit>{t.demoCreditBefore}{" "}
          <a href="https://incompetech.com/music/royalty-free/music.html" target="_blank" rel="noopener noreferrer">
            {t.demoArtist}
          </a>
          {t.demoCreditAfter}</span>
            </div>
          ) : null}

          {picking && !busy ? <p className="status-line" role="status">{t.pickInDialog}</p> : null}
          {loaded && sizeWarned ? (
            <p className="status-line" role="status">
              {formatMessage(t.sizeWarn, { size: formatBytes(loaded.bytes) })}
            </p>
          ) : null}
          {savedCleared ? <p className="status-line" role="status">{t.savedCleared}</p> : null}

          {loaded && loadedPeaks && phase !== "success" && phase !== "working" ? (
            <div className="load-wave">
              <span className="wave-label">{t.waveBeforeLabel}</span>
              <WaveBars peaks={loadedPeaks} tone="before" />
            </div>
          ) : null}
      <div className="tool-actions">
        <button
          className={`btn btn-primary tool-primary${!loaded && !busy ? " is-idle" : ""}`}
          data-tool-primary="true"
          data-jtbd-action="boost"
          onClick={onPrimary}
          disabled={busy || undefined}
        >
          {busy ? (
            <>
              <span className="spinner" aria-hidden="true" />
              {phase === "loading" ? t.stageDemo : t.boostWorking}
            </>
          ) : loaded ? (
            t.boostReady
          ) : (
            t.boostNotReady
          )}
        </button>
        <p className="tool-note">{loaded ? t.readyHint : t.hintNotReady}</p>
      </div>

      {phase === "working" || phase === "success" ? (
        <div className="result" aria-live="polite">
          {phase === "working" ? (
            <div className="working">
              <p className="stage" data-stage-status>
                {stage}
                {meta?.name ? <span className="stage-file">{meta.name}</span> : null}
              </p>
              <div
                className="jobbar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress)}
                aria-label={t.boostWorking}
              >
                <div className="jobbar-fill" style={{ width: `${progress}%` }} />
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
              <p className="meta-line" data-tool-output>
                <span data-tool-status>
                  {formatMessage(t.resultStatusLine, {
                    intensity: result.applied.intensityDb,
                    hz: result.applied.cutoffHz,
                  })}
                </span>
                <span>{formatTime(duration)}</span>
                <span>{formatBytes(result.bytes)}</span>
                {result.limited ? (
                  <span className="limited-note">
                    {formatMessage(t.guardNote, { db: result.limitReductionDb.toFixed(1) })}
                  </span>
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
                  <WaveBars peaks={loadedPeaks} tone="before" />
                </div>
                <div className="wave-block">
                  <span className="wave-label">{t.waveAfterLabel}</span>
                  <div className="wave-holder" role="img" aria-label={t.waveformAria}>
                    <WaveBars peaks={result.peaks} tone="after" />
                    <span className="playhead" style={{ left: `${pct}%` }} />
                  </div>
                </div>
              </div>

              <div className="player">
                <button
                  className="play-btn"
                  onClick={togglePlay}
                  aria-label={
                    playing
                      ? abSide === "after"
                        ? t.pauseAriaAfter
                        : t.pauseAriaBefore
                      : abSide === "after"
                        ? t.playAriaAfter
                        : t.playAriaBefore
                  }
                >
                  {playing ? pauseIcon : playIcon}
                </button>
                <span className="time">
                  {formatTime(position)} / {formatTime(duration)}
                </span>
                <input
                  className="seek"
                  type="range"
                  min={0}
                  max={Math.max(duration, 0.1)}
                  step={0.1}
                  value={position}
                  aria-label={t.seekAria}
                  onChange={(e) => seek(Number(e.target.value))}
                />
                <span className="nowplaying" role="status" data-now-playing>
                  {playing ? (
                    <span className="eqbars" aria-hidden="true">
                      <span />
                      <span />
                      <span />
                      <span />
                    </span>
                  ) : null}
                  {playing ? (abSide === "after" ? t.playingAfter : t.playingBefore) : ""}
                </span>
              </div>

              <div className="ab-toggle" role="group" aria-label={t.abGroupLabel}>
                <button
                  className={"ab-btn" + (abSide === "before" ? " on" : "")}
                  data-ab-toggle="before"
                  aria-pressed={abSide === "before"}
                  onClick={() => switchSide("before")}
                >
                  {t.sideBefore}
                </button>
                <button
                  className={"ab-btn" + (abSide === "after" ? " on" : "")}
                  data-ab-toggle="after"
                  aria-pressed={abSide === "after"}
                  onClick={() => switchSide("after")}
                >
                  {t.sideAfter}
                </button>
              </div>
              <p className="ab-hint">{t.abHint}</p>

              <div className="result-actions">
                <a
                  className="btn btn-primary"
                  data-download="wav"
                  href={result.url}
                  download={outputFileName(meta.name)}
                  onClick={() => track("export", { format: "wav" })}
                >
                  {t.downloadWav}
                </a>
                <button className="btn btn-ghost" onClick={resetForNew} disabled={busy || undefined}>
                  {t.chooseAnother}
                </button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}
        </div>

        <div className="tool-col">
          <div className="chips" role="group" aria-label={t.presetsLabel}>
            {presets.map((p) => (
              <button
                key={p.label}
                type="button"
                className={"chip" + (activePreset === p ? " on" : "")}
                aria-pressed={activePreset === p}
                aria-label={`${p.label}: +${p.db} dB at ${p.hz} Hz`}
                onClick={() => applyPreset(p.db, p.hz)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="field">
            <div className="field-row">
              <label htmlFor="bb-intensity">{t.intensityLabel}</label>
              <output htmlFor="bb-intensity" className="field-value">
                {settings.intensityDb} / 24
              </output>
            </div>
            <input
              id="bb-intensity"
              type="range"
              min={0}
              max={24}
              step={1}
              value={settings.intensityDb}
              data-tool-input="intensity"
              onChange={(e) => setSettings({ ...settings, intensityDb: Number(e.target.value) })}
            />
          </div>

          <div className="field">
            <div className="field-row">
              <label htmlFor="bb-frequency">{t.cutoffLabel}</label>
              <output htmlFor="bb-frequency" className="field-value">
                {settings.cutoffHz} Hz
              </output>
            </div>
            <input
              id="bb-frequency"
              type="range"
              min={40}
              max={320}
              step={5}
              value={settings.cutoffHz}
              data-tool-input="frequency"
              onChange={(e) => setSettings({ ...settings, cutoffHz: Number(e.target.value) })}
            />
          </div>

          <div className="field">
            <label htmlFor="bb-anticlip">{t.anticlipLabel}</label>
            <select
              id="bb-anticlip"
              data-tool-input="anticlip"
              value={settings.anticlip ? "on" : "off"}
              onChange={(e) => setSettings({ ...settings, anticlip: e.target.value === "on" })}
            >
              <option value="on">{t.anticlipOn}</option>
              <option value="off">{t.anticlipOff}</option>
            </select>
            {!settings.anticlip ? (
              <p className="field-hint">
                {t.guardOffWarn}
              </p>
            ) : null}
          </div>

          <BoostCurve cutoffHz={settings.cutoffHz} gainDb={settings.intensityDb} />
        </div>
      </div>

      <div className="tool-foot">
        
        {restoredSaved ? (
          <button className="quiet" onClick={clearSaved}>
            {t.resetSaved}
          </button>
        ) : null}
      </div>

      <audio
        ref={audioRef}
        preload="auto"
        onPlay={() => {
          setPlaying(true);
          playingRef.current = true;
        }}
        onPause={() => {
          setPlaying(false);
          playingRef.current = false;
        }}
        onEnded={() => {
          setPlaying(false);
          playingRef.current = false;
        }}
        onTimeUpdate={() => {
          const a = audioRef.current;
          if (a) {
            setPosition(a.currentTime);
            keepPosRef.current = a.currentTime;
          }
        }}
      />
    </section>
  );
}
