"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  audioContext,
  AudioDecodeError,
  BoostRenderError,
  computePeaks,
  decodeAudioFile,
  encodeMp3,
  encodeWav,
  formatBytes,
  formatLabelFor,
  formatTime,
  outputFileName,
  renderBoost,
  shelfResponseDb,
  type LoadedAudio,
} from "@/lib/bass-engine";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";
import { track } from "@/lib/telemetry";
// The selling funnel's one delegate (paywall_shown / cta_click for the
// marked upgrade note): a no-op on the server, installed once per load.
import { installShipsiteFunnel } from "@/lib/telemetry";
installShipsiteFunnel(track);

const DEMO_PATH = "/audio/demo-pamgaea.mp3";
// A stalled or very slow demo download must never leave the button greyed:
// the fetch gets ~18 s, then the tool lands in its visible error state with
// a working Try again (which re-runs the demo itself).
const DEMO_FETCH_TIMEOUT_MS = 18000;
const DEMO_CREDIT_HREF = "https://incompetech.com/music/royalty-free/index.html";
// The sample strip: real, bass-forward tracks from one licensed library
// (Kevin MacLeod, incompetech.com, CC BY 4.0 — credited at the chips and in
// .tool-extras). The first entry keeps the plain "#try-demo" hash: older
// links, saved proofs and the platform's real-use probe press that one.
const DEMOS = [
  { key: "pamgaea", path: DEMO_PATH, hash: "#try-demo", title: "Pamgaea" },
  { key: "electrodoodle", path: "/audio/demo-electrodoodle.mp3", hash: "#try-demo-electrodoodle", title: "Electrodoodle" },
  { key: "crypto", path: "/audio/demo-crypto.mp3", hash: "#try-demo-crypto", title: "Crypto" },
] as const;
const SETTINGS_KEY = "bb.settings.v1";
const PEAK_BARS = 96;
const BAR_UNIT = 7; // viewBox width units per bar (5 wide + 2 gap)
const LARGE_FILE_BYTES = 150 * 1024 * 1024;
const KNOWN_AUDIO_EXTS = ["mp3", "wav", "flac", "ogg", "oga", "opus", "m4a", "aac", "webm", "weba"];

type PanelState = "idle" | "working" | "success" | "error";
type StageKey = "reading" | "decoding" | "boosting" | "finishing" | "demo";
type ErrorInfo = { body: string };

const PRESETS = [
  { key: "gentle", intensity: 6, cutoff: 90 },
  { key: "warm", intensity: 6, cutoff: 120 },
  { key: "strong", intensity: 10, cutoff: 150 },
  { key: "deep", intensity: 14, cutoff: 80 },
  { key: "extreme", intensity: 18, cutoff: 120 },
] as const;

type PresetKey = (typeof PRESETS)[number]["key"];

const DEFAULT_SETTINGS = { intensity: 8, cutoff: 120, anticlip: true };

function readSavedSettings(): typeof DEFAULT_SETTINGS | null {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Partial<typeof DEFAULT_SETTINGS>;
    if (
      typeof saved.intensity !== "number" ||
      typeof saved.cutoff !== "number" ||
      typeof saved.anticlip !== "boolean"
    ) {
      return null;
    }
    return {
      intensity: Math.min(24, Math.max(0, Math.round(saved.intensity))),
      cutoff: Math.min(250, Math.max(40, Math.round(saved.cutoff))),
      anticlip: saved.anticlip,
    };
  } catch {
    return null;
  }
}

/* Session copy of the last successful boost. Contact is a full document
   load, so React state and blob URLs are gone on the way back and the
   homepage otherwise resets to "Add an audio file". The flag is
   sessionStorage (this tab only); the audio is IndexedDB. */
const RESULT_FLAG = "bb.result.v1";
const SESSION_ID_KEY = "bb.session.id";
const RESULT_DB = "bb-result-session";
const RESULT_STORE = "result";

type SessionSnapshot = {
  file: File;
  formatLabel: string;
  bytes: number;
  duration: number;
  buffer: AudioBuffer;
  boostedBuffer: AudioBuffer;
  beforeUrl: string;
  afterUrl: string;
  originalPeaks: number[];
  boostedPeaks: number[];
  intensity: number;
  cutoff: number;
  anticlip: boolean;
  resultBytes: number;
  limitedNote: string | null;
  demo: boolean;
  jobId: string;
};

type StoredSessionResult = {
  v: 1;
  sessionId: string;
  fileName: string;
  fileLastModified: number;
  formatLabel: string;
  bytes: number;
  duration: number;
  intensity: number;
  cutoff: number;
  anticlip: boolean;
  resultBytes: number;
  limitedNote: string | null;
  originalPeaks: number[];
  boostedPeaks: number[];
  beforeWav: Blob;
  afterWav: Blob;
  demo: boolean;
  jobId: string;
};

let memoryResult: SessionSnapshot | null = null;
let persistToken = 0;
let idbChain: Promise<void> = Promise.resolve();

function enqueueIdb(task: () => Promise<void>): Promise<void> {
  const run = idbChain.then(task, task);
  idbChain = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function sessionHasResult(): boolean {
  try {
    return sessionStorage.getItem(RESULT_FLAG) === "1";
  } catch {
    return false;
  }
}

function currentSessionId(): string | null {
  try {
    return sessionStorage.getItem(SESSION_ID_KEY);
  } catch {
    return null;
  }
}

function ensureSessionId(): string | null {
  try {
    const existing = sessionStorage.getItem(SESSION_ID_KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    sessionStorage.setItem(SESSION_ID_KEY, id);
    return id;
  } catch {
    return null;
  }
}

function isStoredResult(value: unknown): value is StoredSessionResult {
  if (!value || typeof value !== "object") return false;
  const r = value as StoredSessionResult;
  return (
    r.v === 1 &&
    typeof r.sessionId === "string" &&
    r.sessionId.length > 0 &&
    typeof r.fileName === "string" &&
    r.fileName.length > 0 &&
    typeof r.fileLastModified === "number" &&
    typeof r.formatLabel === "string" &&
    typeof r.bytes === "number" &&
    typeof r.duration === "number" &&
    Number.isFinite(r.duration) &&
    typeof r.intensity === "number" &&
    typeof r.cutoff === "number" &&
    typeof r.anticlip === "boolean" &&
    typeof r.resultBytes === "number" &&
    (r.limitedNote === null || typeof r.limitedNote === "string") &&
    Array.isArray(r.originalPeaks) &&
    Array.isArray(r.boostedPeaks) &&
    typeof r.demo === "boolean" &&
    typeof r.jobId === "string" &&
    typeof Blob !== "undefined" &&
    r.beforeWav instanceof Blob &&
    r.afterWav instanceof Blob &&
    r.beforeWav.size > 0 &&
    r.afterWav.size > 0
  );
}

function openResultDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(RESULT_DB, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(RESULT_STORE)) db.createObjectStore(RESULT_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("idb-open"));
  });
}

async function writeStoredResult(record: StoredSessionResult, token: number): Promise<void> {
  const db = await openResultDb();
  try {
    if (token !== persistToken) return;
    await new Promise<void>((resolve, reject) => {
      if (token !== persistToken) {
        resolve();
        return;
      }
      const tx = db.transaction(RESULT_STORE, "readwrite");
      tx.objectStore(RESULT_STORE).put(record, "current");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("idb"));
      tx.onabort = () => reject(tx.error ?? new Error("idb-abort"));
    });
  } finally {
    db.close();
  }
}

async function readStoredResult(): Promise<StoredSessionResult | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openResultDb();
  try {
    const value = await new Promise<unknown>((resolve, reject) => {
      const tx = db.transaction(RESULT_STORE, "readonly");
      const req = tx.objectStore(RESULT_STORE).get("current");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("idb"));
    });
    return isStoredResult(value) ? value : null;
  } finally {
    db.close();
  }
}

async function deleteStoredResult(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openResultDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(RESULT_STORE, "readwrite");
      tx.objectStore(RESULT_STORE).delete("current");
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("idb"));
      tx.onabort = () => reject(tx.error ?? new Error("idb-abort"));
    });
  } finally {
    db.close();
  }
}

function forgetSessionResult() {
  persistToken += 1;
  memoryResult = null;
  try {
    sessionStorage.removeItem(RESULT_FLAG);
  } catch {
    /* ignore */
  }
  void enqueueIdb(() => deleteStoredResult());
}

async function commitSessionResult(input: {
  snap: SessionSnapshot;
  beforeWav: Blob;
  afterWav: Blob;
}): Promise<void> {
  memoryResult = input.snap;
  const sessionId = ensureSessionId();
  if (!sessionId || typeof indexedDB === "undefined") return;
  const token = ++persistToken;
  const record: StoredSessionResult = {
    v: 1,
    sessionId,
    fileName: input.snap.file.name,
    fileLastModified: input.snap.file.lastModified,
    formatLabel: input.snap.formatLabel,
    bytes: input.snap.bytes,
    duration: input.snap.duration,
    intensity: input.snap.intensity,
    cutoff: input.snap.cutoff,
    anticlip: input.snap.anticlip,
    resultBytes: input.snap.resultBytes,
    limitedNote: input.snap.limitedNote,
    originalPeaks: input.snap.originalPeaks,
    boostedPeaks: input.snap.boostedPeaks,
    beforeWav: input.beforeWav,
    afterWav: input.afterWav,
    demo: input.snap.demo,
    jobId: input.snap.jobId,
  };
  try {
    await enqueueIdb(async () => {
      if (token !== persistToken) return;
      await writeStoredResult(record, token);
    });
    if (token !== persistToken) return;
    try {
      sessionStorage.setItem(RESULT_FLAG, "1");
    } catch {
      /* this document still has the in-memory snapshot */
    }
  } catch {
    /* quota or IDB unavailable: in-tab snapshot still works until reload */
  }
}

async function snapshotFromRecord(record: StoredSessionResult): Promise<SessionSnapshot | null> {
  const file = new File([record.beforeWav], record.fileName, {
    type: "audio/wav",
    lastModified: record.fileLastModified,
  });
  let buffer: AudioBuffer;
  let boostedBuffer: AudioBuffer;
  try {
    const ctx = audioContext();
    buffer = await decodeAudioFile(file, ctx);
    try {
      boostedBuffer = await decodeAudioFile(
        new File([record.afterWav], "bass-boosted.wav", { type: "audio/wav" }),
        ctx,
      );
    } catch {
      boostedBuffer = buffer;
    }
  } catch {
    try {
      buffer = audioContext().createBuffer(1, 1, 8000);
      boostedBuffer = buffer;
    } catch {
      return null;
    }
  }
  return {
    file,
    formatLabel: record.formatLabel,
    bytes: record.bytes,
    duration: record.duration,
    buffer,
    boostedBuffer,
    beforeUrl: URL.createObjectURL(record.beforeWav),
    afterUrl: URL.createObjectURL(record.afterWav),
    originalPeaks: record.originalPeaks,
    boostedPeaks: record.boostedPeaks,
    intensity: record.intensity,
    cutoff: record.cutoff,
    anticlip: record.anticlip,
    resultBytes: record.resultBytes,
    limitedNote: record.limitedNote,
    demo: record.demo,
    jobId: record.jobId,
  };
}

/* The loaded-file waveform portrait, drawn on a real <canvas> so the
   tool's before/after strip is pixels, not vector nodes: before (the
   original mix, dim teal-green var(--original)) and after (the boosted
   mix, amber var(--accent)) each get one canvas with the same bars the
   SVG version drew — same peak scale, same rounding. */
function WaveBars({
  peaks,
  height,
  color,
}: {
  peaks: number[] | null;
  height: number;
  color: string;
}) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const style = getComputedStyle(canvas);
    const fill = color.startsWith("var(")
      ? style.getPropertyValue(color.slice(4, -1)).trim() || "#7cc7b2"
      : color;
    const draw = () => {
      const dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(canvas.clientWidth * dpr));
      const boxH = Math.max(1, Math.round(height * dpr));
      if (canvas.width !== width || canvas.height !== boxH) {
        canvas.width = width;
        canvas.height = boxH;
      }
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, width, boxH);
      ctx.fillStyle = fill;
      const bars = peaks ?? [];
      const unit = width / PEAK_BARS;
      bars.forEach((peak, index) => {
        const barH = Math.max(2.5 * dpr, Math.min(boxH - 4, peak * (boxH - 4)));
        ctx.fillRect(
          index * unit + dpr,
          (boxH - barH) / 2,
          Math.max(1, unit - 2 * dpr),
          barH,
        );
      });
    };
    draw();
    window.addEventListener("resize", draw);
    return () => window.removeEventListener("resize", draw);
  }, [peaks, height, color]);

  return <canvas ref={ref} className="wave" style={{ height }} aria-hidden="true" />;
}

function BoostCurve({ intensityDb, cutoffHz }: { intensityDb: number; cutoffHz: number }) {
  const response = useMemo(
    () => shelfResponseDb(cutoffHz, intensityDb),
    [cutoffHz, intensityDb],
  );
  const top = Math.max(intensityDb + 4, 10);
  const bottom = -6;
  const d = useMemo(() => {
    const points = response.db.map((db, index) => {
      const x = (index / (response.db.length - 1)) * PEAK_BARS * BAR_UNIT;
      const y = 63 - ((db - bottom) / (top - bottom)) * 58;
      return `${x.toFixed(1)},${Math.max(2, Math.min(62, y)).toFixed(1)}`;
    });
    return `M${points.join("L")}`;
  }, [response, top, bottom]);
  const baseY = Math.max(2, Math.min(62, 63 - ((0 - bottom) / (top - bottom)) * 58));
  return (
    <svg
      className="curve"
      viewBox={`0 0 ${PEAK_BARS * BAR_UNIT} 64`}
      preserveAspectRatio="none"
      aria-hidden="true"
      focusable="false"
    >
      <line
        x1={0}
        x2={PEAK_BARS * BAR_UNIT}
        y1={baseY}
        y2={baseY}
        className="curve-base"
        strokeDasharray="4 6"
      />
      <path d={d} className="curve-boost" />
    </svg>
  );
}

/** One finished job awaiting its tool_job report: set when the job ends
 * (result, failure or stop), consumed by the visitor's first action after
 * it — play, download, adjust, retry, another, or leave via pagehide. */
type PendingJob = {
  outcome: "ok" | "error" | "stopped";
  reason?: string;
  ms: number;
  durS?: number;
  fmt?: string;
  boostDb?: number;
  cutoffHz?: number;
  guard?: number;
};

/** Lowercase extension of a file name ("mp3"), or undefined without one. */
function extOf(name: string): string | undefined {
  const at = name.lastIndexOf(".");
  return at >= 0 && at + 1 < name.length ? name.slice(at + 1).toLowerCase() : undefined;
}

/** The same input again (a retry), not another file: name + size + mtime. */
function sameInput(file: File, last: { name: string; size: number; lastModified: number } | null): boolean {
  return !!last && file.name === last.name && file.size === last.size && file.lastModified === last.lastModified;
}

export function BassBoosterTool({
  uiStrings: t,
  heroSlot,
  heroFoot,
  startSettings,
}: {
  uiStrings: UiStrings;
  /** When given, the component owns the hero section: the slot (the page's
   * claim) renders inside it, the panel beside it, and everything the first
   * screen must not carry (lede, quiet links, sample strip, licences) lands
   * below the section — outside the tool's bottom. */
  heroSlot?: ReactNode;
  /** Rendered below the hero section (and below the sample strip). */
  heroFoot?: ReactNode;
  /** The page's own opening numbers for the sliders (a variant page's
   * preset, e.g. the car page's 12/80): they seed the sliders and win over
   * the visitor's saved settings on this load, because the page's job
   * decides the numbers. A slider the visitor then moves is saved as
   * usual. */
  startSettings?: { intensity: number; cutoff: number };
}) {
  const [dataState, setDataState] = useState<PanelState>("idle");
  // Hides the empty "Add an audio file" zone while a same-tab result is read back.
  const [restorePending, setRestorePending] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const shareCopiedTimerRef = useRef<number | null>(null);
  // A press must answer on the page: the OS file dialog itself gives the page
  // nothing to show, so the primary's label changes and a status line appears
  // until a file is chosen or the dialog is cancelled.
  const [picking, setPicking] = useState(false);
  const pickingTimerRef = useRef<number>(0);
  const [loaded, setLoaded] = useState<LoadedAudio | null>(null);
  const [intensity, setIntensity] = useState(startSettings?.intensity ?? DEFAULT_SETTINGS.intensity);
  const [cutoff, setCutoff] = useState(startSettings?.cutoff ?? DEFAULT_SETTINGS.cutoff);
  const [anticlip, setAnticlip] = useState(DEFAULT_SETTINGS.anticlip);
  const [error, setError] = useState<ErrorInfo | null>(null);
  const [stage, setStage] = useState<StageKey | null>(null);
  const [progress, setProgress] = useState(0);
  // Seconds the working panel estimates are left; null falls back to the
  // static hint (unknown-length jobs, or the estimate has run out).
  const [estimateLeft, setEstimateLeft] = useState<number | null>(null);
  const [sizeWarn, setSizeWarn] = useState(false);
  const [originalPeaks, setOriginalPeaks] = useState<number[] | null>(null);
  const [boostedPeaks, setBoostedPeaks] = useState<number[] | null>(null);
  const [resultBytes, setResultBytes] = useState(0);
  // The MP3 copy: encoded on demand from the boosted render, so a visitor
  // who wants WAV never pays the encoder's cost. Each state is visible on
  // the button (label + aria-busy) or in the line under the controls.
  const [mp3Busy, setMp3Busy] = useState(false);
  const [mp3Progress, setMp3Progress] = useState(0);
  const [mp3Error, setMp3Error] = useState<string | null>(null);
  const [mp3Url, setMp3Url] = useState<string | null>(null);
  const [limitedNote, setLimitedNote] = useState<string | null>(null);
  // What the played result was actually rendered with, recorded by doBoost —
  // never the live sliders: the meta line and the stale note read this, so
  // the line always describes the audio the visitor hears right now.
  const [renderedSettings, setRenderedSettings] = useState<{
    intensity: number;
    cutoff: number;
    anticlip: boolean;
  } | null>(null);
  const [beforeUrl, setBeforeUrl] = useState<string | null>(null);
  const [afterUrl, setAfterUrl] = useState<string | null>(null);
  const [abSide, setAbSide] = useState<"before" | "after">("after");
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    let dead = false;
    fetch("/api/pay/plan")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!dead && d?.paid && d?.plan) setPassTier(String(d.plan));
      })
      .catch(() => {});
    // Whether this environment is actually selling (keys bound, the pro
    // product live): where no sale can complete, the upgrade note degrades
    // to nothing instead of a paywall ask that ends on a not-on-sale page.
    fetch("/api/pay/status")
      .then((r) => (r.ok ? r.json() : null))
      .then((s) => {
        if (dead) return;
        const pro = (s?.products ?? []).find(
          (p: { tier?: string; productId?: unknown }) => p?.tier === "pro",
        );
        setSellingReady(Boolean(s?.salesOpen && s?.ready && s?.keysBound && pro?.productId));
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);
  const [savedNote, setSavedNote] = useState(false);
  // The pass this visitor already holds (their own grant, read once on load
  // from the plan route): a paid visitor must not be shown the buy ask as a
  // paywall on every result — the note switches to a quiet pass-active line.
  const [passTier, setPassTier] = useState<string | null>(null);
  // Selling readiness from /api/pay/status (see the load effect): the
  // upgrade note renders only where the pass can actually be bought.
  const [sellingReady, setSellingReady] = useState(false);
  // The result-page buy button opens checkout from wherever the visitor is
  // (the paywall itself, /pricing/ or a guide that led here): the offer and
  // the source page ride on both the URL and the funnel event, so the funnel
  // can tell press buy → checkout page opens → paid apart. A retry after a
  // failed checkout is a fresh press and reports again.
  const paywallFrom = typeof window === "undefined" ? "/" : window.location.pathname;
  const checkoutHref = `/api/pay/checkout?plan=pro&from=${encodeURIComponent(paywallFrom)}`;
  const startCheckout = () =>
    track("checkout_start", { offer: "pro", plan: "pro", from: paywallFrom });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const displayRef = useRef<HTMLDivElement>(null);
  const generationRef = useRef(0);
  // The in-flight demo download's abort controller: a newer job (another
  // example, a cancel, the visitor's own file) aborts it at once, so the
  // winning job gets the whole link instead of racing it chunk for chunk.
  const demoAbortRef = useRef<AbortController | null>(null);
  const estimateTimerRef = useRef<number | null>(null);
  const pendingBoostRef = useRef(false);
  // The boosted render itself, kept for the on-demand MP3 encode; the MP3
  // blob URL's ref twin, so the unmount cleanup can revoke what the stale
  // closure cannot see.
  const boostedBufferRef = useRef<AudioBuffer | null>(null);
  const mp3UrlRef = useRef<string | null>(null);
  // Set when the demo track's own download failed, so the error state's
  // "Try again" re-runs the demo instead of handing back the drop zone.
  const demoFailedRef = useRef(false);
  const lastSrcRef = useRef<string | null>(null);
  const savedNoteTimerRef = useRef<number | null>(null);
  // Current settings for handlers whose closures may be older than a
  // settings change (loadFile records the job's settings from here).
  const settingsRef = useRef({ intensity, cutoff, anticlip });
  settingsRef.current = { intensity, cutoff, anticlip };
  // The benchmark's tool_job: the finished job waiting to be reported, the
  // moment it started, and what the last job ran with (retry vs adjust).
  const pendingJobRef = useRef<PendingJob | null>(null);
  const jobStartedAtRef = useRef(0);
  // The job's own settlement id (the server's trial_task row keys on it) and
  // whether the job's input came from the sample library (excluded there).
  const jobIdRef = useRef("");
  const demoJobRef = useRef(false);
  const lastJobSettingsRef = useRef<{ intensity: number; cutoff: number; anticlip: boolean } | null>(null);
  const lastJobFileRef = useRef<{ name: string; size: number; lastModified: number } | null>(null);

  const duration = loaded?.duration ?? 0;

  const stopEstimate = useCallback(() => {
    if (estimateTimerRef.current !== null) {
      window.clearInterval(estimateTimerRef.current);
      estimateTimerRef.current = null;
    }
    setEstimateLeft(null);
  }, []);

  const startEstimate = useCallback(
    (seconds: number, generation: number) => {
      stopEstimate();
      const total = Math.max(900, seconds * 1000);
      const startedAt = performance.now();
      setEstimateLeft(Math.max(1, Math.ceil(seconds)));
      estimateTimerRef.current = window.setInterval(() => {
        if (generationRef.current !== generation) {
          stopEstimate();
          return;
        }
        const left = Math.ceil((total - (performance.now() - startedAt)) / 1000);
        setEstimateLeft(left > 0 ? left : null);
        const ratio = Math.min(0.9, (performance.now() - startedAt) / total);
        setProgress(8 + ratio * 84);
      }, 120);
    },
    [stopEstimate],
  );

  useEffect(() => {
    // A page-set preset owns this load's opening numbers; the visitor's own
    // saved settings only restore where the page sets none.
    if (startSettings) return;
    const saved = readSavedSettings();
    if (saved) {
      setIntensity(saved.intensity);
      setCutoff(saved.cutoff);
      setAnticlip(saved.anticlip);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ intensity, cutoff, anticlip }),
      );
    } catch {
      /* private browsing: settings just do not persist */
    }
  }, [intensity, cutoff, anticlip]);

  const restoreSnapshot = (snap: SessionSnapshot) => {
    pendingBoostRef.current = false;
    stopEstimate();
    setLoaded({
      file: snap.file,
      formatLabel: snap.formatLabel,
      bytes: snap.bytes,
      duration: snap.duration,
      buffer: snap.buffer,
    });
    setIntensity(snap.intensity);
    setCutoff(snap.cutoff);
    setAnticlip(snap.anticlip);
    setOriginalPeaks(snap.originalPeaks);
    setBoostedPeaks(snap.boostedPeaks);
    setResultBytes(snap.resultBytes);
    setRenderedSettings({
      intensity: snap.intensity,
      cutoff: snap.cutoff,
      anticlip: snap.anticlip,
    });
    setLimitedNote(snap.limitedNote);
    setBeforeUrl((current) => {
      if (current && current !== snap.beforeUrl) URL.revokeObjectURL(current);
      return snap.beforeUrl;
    });
    setAfterUrl((current) => {
      if (current && current !== snap.afterUrl) URL.revokeObjectURL(current);
      return snap.afterUrl;
    });
    lastSrcRef.current = null;
    boostedBufferRef.current = snap.boostedBuffer;
    setMp3Error(null);
    setMp3Progress(0);
    setMp3Busy(false);
    setMp3Url((current) => {
      if (current) URL.revokeObjectURL(current);
      mp3UrlRef.current = null;
      return null;
    });
    setAbSide("after");
    setPosition(0);
    setPlaying(false);
    setError(null);
    setStage(null);
    setProgress(100);
    setSizeWarn(snap.bytes > LARGE_FILE_BYTES);
    demoJobRef.current = snap.demo;
    jobIdRef.current = snap.jobId;
    lastJobSettingsRef.current = {
      intensity: snap.intensity,
      cutoff: snap.cutoff,
      anticlip: snap.anticlip,
    };
    lastJobFileRef.current = {
      name: snap.file.name,
      size: snap.file.size,
      lastModified: snap.file.lastModified,
    };
    setDataState("success");
    setRestorePending(false);
  };

  useLayoutEffect(() => {
    if (memoryResult) {
      restoreSnapshot(memoryResult);
      return;
    }
    if (sessionHasResult()) setRestorePending(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (memoryResult) return;
    if (!sessionHasResult()) return;
    let cancelled = false;
    const generationAtStart = generationRef.current;
    void (async () => {
      try {
        const record = await readStoredResult();
        if (cancelled || generationRef.current !== generationAtStart) return;
        const sessionId = currentSessionId();
        if (!record || !sessionId || record.sessionId !== sessionId) {
          try {
            sessionStorage.removeItem(RESULT_FLAG);
          } catch {
            /* ignore */
          }
          if (!cancelled) setRestorePending(false);
          return;
        }
        const snap = await snapshotFromRecord(record);
        if (cancelled || generationRef.current !== generationAtStart) {
          if (snap) {
            URL.revokeObjectURL(snap.beforeUrl);
            URL.revokeObjectURL(snap.afterUrl);
          }
          return;
        }
        if (!snap) {
          setRestorePending(false);
          return;
        }
        memoryResult = snap;
        restoreSnapshot(snap);
      } catch {
        if (!cancelled) setRestorePending(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    return () => {
      stopEstimate();
      if (savedNoteTimerRef.current !== null) window.clearTimeout(savedNoteTimerRef.current);
      if (beforeUrl) URL.revokeObjectURL(beforeUrl);
      if (afterUrl) URL.revokeObjectURL(afterUrl);
      if (mp3UrlRef.current) URL.revokeObjectURL(mp3UrlRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** tool_job, once per job: the visitor's first action after the result
   * or the failure (leave comes from the pagehide listener). Never a file
   * name or anything the visitor gave — a format, a duration, the job's
   * own numbers. */
  const reportJob = useCallback((next: "play" | "download" | "adjust" | "retry" | "another" | "leave") => {
    const job = pendingJobRef.current;
    if (!job) return;
    pendingJobRef.current = null;
    const props: Record<string, unknown> = {
      next,
      outcome: job.outcome,
      ms: Math.max(0, Math.round(job.ms)),
      lane: "device",
    };
    if (job.reason) props.reason = job.reason;
    if (typeof job.durS === "number" && Number.isFinite(job.durS)) props.dur_s = Math.round(job.durS * 10) / 10;
    if (job.fmt) props.fmt = job.fmt;
    if (typeof job.boostDb === "number") props.boost_db = job.boostDb;
    if (typeof job.cutoffHz === "number") props.cutoff_hz = job.cutoffHz;
    if (job.guard === 0 || job.guard === 1) props.guard = job.guard;
    track("tool_job", props);
  }, []);

  // A leave with a job still unreported is the visitor's first action away:
  // track() already sends through sendBeacon when it is available.
  useEffect(() => {
    const onHide = () => reportJob("leave");
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, [reportJob]);

  // Playback position while playing.
  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const tick = () => {
      const audio = audioRef.current;
      if (audio) setPosition(audio.currentTime);
      raf = window.requestAnimationFrame(tick);
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [playing]);

  const activePreset: PresetKey | null =
    PRESETS.find((preset) => preset.intensity === intensity && preset.cutoff === cutoff)?.key ?? null;

  const doBoost = useCallback(
    async (source: LoadedAudio, generation: number, fromChain = false) => {
      if (!fromChain) {
        jobStartedAtRef.current = Date.now();
        jobIdRef.current = crypto.randomUUID();
      }
      // A job still unreported from before ends here: the visitor's first
      // action was to render again — retry on the same input and settings,
      // adjust when the settings moved.
      if (pendingJobRef.current) {
        const last = lastJobSettingsRef.current;
        const same =
          sameInput(source.file, lastJobFileRef.current) &&
          last !== null &&
          last.intensity === intensity &&
          last.cutoff === cutoff &&
          last.anticlip === anticlip;
        reportJob(same ? "retry" : "adjust");
      }
      setDataState("working");
      setStage("boosting");
      setProgress(8);
      setError(null);
      // A fresh job invalidates the last render's MP3: drop the old blob and
      // buffer, so a download pressed later encodes the audio just rendered.
      boostedBufferRef.current = null;
      setMp3Error(null);
      setMp3Progress(0);
      setMp3Url((current) => {
        if (current) URL.revokeObjectURL(current);
        mp3UrlRef.current = null;
        return null;
      });
      track("task_start", { capability: "bass-boost" });
      startEstimate(Math.min(12, Math.max(1.2, source.duration * 0.06)), generation);
      try {
        const boost = await renderBoost(source.buffer, { intensityDb: intensity, cutoffHz: cutoff, anticlip });
        if (generationRef.current !== generation) return;
        setStage("finishing");
        setProgress(94);
        const afterBlob = encodeWav(boost.buffer);
        const beforeBlob = encodeWav(source.buffer);
        const nextBefore = URL.createObjectURL(beforeBlob);
        const nextAfter = URL.createObjectURL(afterBlob);
        const nextBoostedPeaks = computePeaks(boost.buffer, PEAK_BARS);
        const nextOriginalPeaks = computePeaks(source.buffer, PEAK_BARS);
        const note = boost.limited
          ? formatMessage(t.guardNote, { db: boost.limitReductionDb.toFixed(1) })
          : null;
        const snap: SessionSnapshot = {
          file: source.file,
          formatLabel: source.formatLabel,
          bytes: source.bytes,
          duration: source.duration,
          buffer: source.buffer,
          boostedBuffer: boost.buffer,
          beforeUrl: nextBefore,
          afterUrl: nextAfter,
          originalPeaks: nextOriginalPeaks,
          boostedPeaks: nextBoostedPeaks,
          intensity,
          cutoff,
          anticlip,
          resultBytes: afterBlob.size,
          limitedNote: note,
          demo: demoJobRef.current,
          jobId: jobIdRef.current,
        };
        // Finish the session write before success, so leaving for Contact
        // cannot outrun the save. A failed write still shows the result.
        await commitSessionResult({ snap, beforeWav: beforeBlob, afterWav: afterBlob });
        if (generationRef.current !== generation) {
          if (memoryResult === snap) forgetSessionResult();
          URL.revokeObjectURL(nextBefore);
          URL.revokeObjectURL(nextAfter);
          return;
        }
        setBeforeUrl((current) => {
          if (current && current !== nextBefore) URL.revokeObjectURL(current);
          return nextBefore;
        });
        setAfterUrl((current) => {
          if (current && current !== nextAfter) URL.revokeObjectURL(current);
          return nextAfter;
        });
        lastSrcRef.current = null;
        setBoostedPeaks(nextBoostedPeaks);
        setOriginalPeaks(nextOriginalPeaks);
        boostedBufferRef.current = boost.buffer;
        setResultBytes(afterBlob.size);
        setRenderedSettings({ intensity, cutoff, anticlip });
        setLimitedNote(note);
        setAbSide("after");
        setPosition(0);
        setPlaying(false);
        stopEstimate();
        setProgress(100);
        setStage(null);
        setDataState("success");
        track("task_complete", {
          capability: "bass-boost",
          job_id: jobIdRef.current,
          demo: demoJobRef.current,
          intensity,
          cutoff,
          limited: boost.limited,
        });
        lastJobSettingsRef.current = { intensity, cutoff, anticlip };
        lastJobFileRef.current = {
          name: source.file.name,
          size: source.file.size,
          lastModified: source.file.lastModified,
        };
        pendingJobRef.current = {
          outcome: "ok",
          ms: Date.now() - jobStartedAtRef.current,
          durS: source.duration,
          fmt: extOf(source.file.name),
          boostDb: intensity,
          cutoffHz: cutoff,
          guard: anticlip ? 1 : 0,
        };
      } catch (jobError) {
        if (generationRef.current !== generation) return;
        // The failure's own family lands in the funnel: the offline audio
        // graph failing to build or render is a worker error, anything else
        // in the job is a plain boost failure.
        const reason = jobError instanceof BoostRenderError ? "worker_error" : "boost_failed";
        stopEstimate();
        setStage(null);
        setProgress(0);
        setError({ body: t.errorJob });
        setDataState("error");
        track("task_error", { capability: "bass-boost", job_id: jobIdRef.current, demo: demoJobRef.current, reason });
        lastJobSettingsRef.current = { intensity, cutoff, anticlip };
        lastJobFileRef.current = {
          name: source.file.name,
          size: source.file.size,
          lastModified: source.file.lastModified,
        };
        pendingJobRef.current = {
          outcome: "error",
          reason,
          ms: Date.now() - jobStartedAtRef.current,
          durS: source.duration,
          fmt: extOf(source.file.name),
          boostDb: intensity,
          cutoffHz: cutoff,
          guard: anticlip ? 1 : 0,
        };
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [intensity, cutoff, anticlip, startEstimate, stopEstimate],
  );

  const finishDecode = useCallback(
    (source: LoadedAudio, generation: number) => {
      setLoaded(source);
      setOriginalPeaks(computePeaks(source.buffer, PEAK_BARS));
      setSizeWarn(source.bytes > LARGE_FILE_BYTES);
      setStage(null);
      setProgress(0);
      if (pendingBoostRef.current) {
        pendingBoostRef.current = false;
        void doBoost(source, generation, true);
      } else {
        setDataState("idle");
      }
    },
    [doBoost],
  );

  const loadFile = useCallback(
    async (file: File, autoBoost: boolean, stageKey: StageKey = "decoding") => {
      const generation = ++generationRef.current;
      // A new file replaces the kept result, so leaving mid-read does not
      // bring back the audio the visitor just moved on from.
      forgetSessionResult();
      // The visitor's own file takes the link at once: any in-flight demo
      // download stops now, not at its next chunk.
      demoAbortRef.current?.abort();
      demoAbortRef.current = null;
      jobStartedAtRef.current = Date.now();
      jobIdRef.current = crypto.randomUUID();
      demoJobRef.current = stageKey === "demo";
      // New input while a previous job is unreported: the same file again
      // is a retry, a different one is another.
      if (pendingJobRef.current) {
        reportJob(sameInput(file, lastJobFileRef.current) ? "retry" : "another");
      }
      pendingBoostRef.current = autoBoost;
      // A real file takes over the panel: an earlier demo-download failure is
      // history — a later file error's "Try again" must re-run the file job,
      // never the demo.
      demoFailedRef.current = false;
      setError(null);
      setLoaded(null);
      setBoostedPeaks(null);
      setOriginalPeaks(null);
      setRenderedSettings(null);
      setBeforeUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return null;
      });
      setAfterUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return null;
      });
      setPlaying(false);
      setPosition(0);
      setDataState("working");
      setStage(stageKey);
      setProgress(5);
      startEstimate(Math.max(1.5, file.size / (12 * 1024 * 1024)), generation);
      try {
        const buffer = await decodeAudioFile(file, audioContext());
        if (generationRef.current !== generation) return;
        stopEstimate();
        setProgress(100);
        const source: LoadedAudio = {
          file,
          formatLabel: formatLabelFor(file.name),
          bytes: file.size,
          duration: buffer.duration,
          buffer,
        };
        finishDecode(source, generation);
      } catch (decodeError) {
        if (generationRef.current !== generation) return;
        stopEstimate();
        setStage(null);
        setProgress(0);
        pendingBoostRef.current = false;
        setDataState("error");
        // The core action failed for this file: the funnel's task_error
        // carries a short site reason, never the error's text or the name.
        const reason =
          decodeError instanceof AudioDecodeError
            ? decodeError.reason === "empty"
              ? "empty_file"
              : KNOWN_AUDIO_EXTS.includes(decodeError.ext)
                ? file.size > LARGE_FILE_BYTES
                  ? "file_too_large"
                  : "decode_failed"
                : "unsupported_format"
            : file.size > LARGE_FILE_BYTES
              ? "file_too_large"
              : "decode_failed";
        lastJobSettingsRef.current = { ...settingsRef.current };
        lastJobFileRef.current = {
          name: file.name,
          size: file.size,
          lastModified: file.lastModified,
        };
        pendingJobRef.current = {
          outcome: "error",
          reason,
          ms: Date.now() - jobStartedAtRef.current,
          fmt: extOf(file.name),
          boostDb: settingsRef.current.intensity,
          cutoffHz: settingsRef.current.cutoff,
          guard: settingsRef.current.anticlip ? 1 : 0,
        };
        track("task_error", { capability: "bass-boost", job_id: jobIdRef.current, demo: demoJobRef.current, reason });
        if (decodeError instanceof AudioDecodeError) {
          setError({
            body:
              decodeError.reason === "empty"
                ? t.errorEmpty
                : decodeError.ext && KNOWN_AUDIO_EXTS.includes(decodeError.ext)
                  ? formatMessage(t.errorDecodeNamed, { fmt: formatLabelFor(file.name) })
                  : decodeError.ext
                    ? formatMessage(t.errorUnknownExt, { ext: decodeError.ext })
                    : t.errorDecodeGeneric,
          });
        } else {
          setError({ body: t.errorDecodeGeneric });
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [finishDecode, startEstimate, stopEstimate],
  );

  // The one-step path: choosing or dropping a file IS the start — the boost
  // runs straight after the decode on the settings already on the panel, so
  // landing on the page costs one action to reach a result (a visitor who
  // wants other settings adjusts them and presses Boost bass again).
  const onInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void loadFile(file, true);
  };

  // Clear the picked name before the picker opens, so choosing the same file
  // again still fires a change event (the picker fires nothing on a no-op).
  const onInputActivate = () => {
    // Clear the picked name before the picker opens, so choosing the same file
    // again still fires a change event (the picker fires nothing on a no-op).
    if (fileInputRef.current) fileInputRef.current.value = "";
    // The drop-zone label reaches the picker through this input's own click:
    // arm the same picking state here, or a press on "Add an audio file" gives
    // no visible answer (the hint and the button's "pick in the dialog" state
    // only render while picking is true).
    openPicker();
  };

  const onDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void loadFile(file, true);
  };

  const pickerDone = () => {
    window.clearTimeout(pickingTimerRef.current);
    setPicking(false);
  };
  const openPicker = () => {
    const input = fileInputRef.current;
    setPicking(true);
    window.clearTimeout(pickingTimerRef.current);
    pickingTimerRef.current = window.setTimeout(pickerDone, 45000);
    input?.removeEventListener("change", pickerDone);
    input?.removeEventListener("cancel", pickerDone);
    input?.addEventListener("change", pickerDone, { once: true });
    input?.addEventListener("cancel", pickerDone, { once: true });
  };

  const onPrimary = () => {
    if (restorePending) return;
    if (dataState === "working") {
      if (stage === "decoding" || stage === "demo" || stage === "reading") {
        pendingBoostRef.current = true;
      }
      return;
    }
    if (!loaded) {
      openPicker();
      fileInputRef.current?.click();
      return;
    }
    void doBoost(loaded, ++generationRef.current);
  };

  const cancelJob = () => {
    generationRef.current += 1;
    // Cancel takes the link back at once: an in-flight demo download stops
    // now, not at its next chunk or its timeout.
    demoAbortRef.current?.abort();
    demoAbortRef.current = null;
    pendingBoostRef.current = false;
    stopEstimate();
    // The job the visitor stopped is its own outcome ("stopped"): the next
    // action reports it, or pagehide does as a leave.
    if (jobStartedAtRef.current) {
      // A job whose task_start already went out (boosting or finishing) gets
      // the task_error that pairs it, reason "cancelled" — without it the
      // funnel's failure step never sees a stopped job and start→result
      // becomes unmeasurable for every cancel.
      if (stage === "boosting" || stage === "finishing") {
        track("task_error", { capability: "bass-boost", job_id: jobIdRef.current, demo: demoJobRef.current, reason: "cancelled" });
      }
      lastJobSettingsRef.current = { ...settingsRef.current };
      if (loaded) {
        lastJobFileRef.current = {
          name: loaded.file.name,
          size: loaded.file.size,
          lastModified: loaded.file.lastModified,
        };
      }
      pendingJobRef.current = {
        outcome: "stopped",
        ms: Date.now() - jobStartedAtRef.current,
        ...(loaded ? { durS: loaded.duration, fmt: extOf(loaded.file.name) } : {}),
        boostDb: settingsRef.current.intensity,
        cutoffHz: settingsRef.current.cutoff,
        guard: settingsRef.current.anticlip ? 1 : 0,
      };
    }
    setStage(null);
    setProgress(0);
    setDataState(loaded ? "idle" : "idle");
  };

  // S5's share card: a copy of the tool's link the visitor can hand to
  // someone else, with the made-with backlink. Native share where it exists,
  // clipboard copy (with a visible confirmation) everywhere else.
  const shareResult = async () => {
    const url = `${window.location.origin}/`;
    let shared = false;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: document.title, text: t.shareText, url });
        shared = true;
      } catch {
        /* dismissed or unsupported target — fall through to the copy */
      }
    }
    if (!shared) {
      try {
        await navigator.clipboard.writeText(`${t.shareText} ${url}`);
        setShareCopied(true);
        if (shareCopiedTimerRef.current !== null) window.clearTimeout(shareCopiedTimerRef.current);
        shareCopiedTimerRef.current = window.setTimeout(() => setShareCopied(false), 2400);
      } catch {
        /* clipboard unavailable — the card stays, nothing breaks */
      }
    }
  };

  const tryAgain = () => {
    if (loaded) {
      void doBoost(loaded, ++generationRef.current);
    } else if (demoFailedRef.current) {
      // The demo's download itself failed: Try again re-runs the demo.
      demoFailedRef.current = false;
      void loadDemo();
    } else {
      // A refused file leaves the panel in its error state: Try again clears
      // the banner and hands the empty drop zone back to the visitor.
      setError(null);
      setDataState("idle");
      fileInputRef.current?.focus();
    }
  };

  const loadDemo = async (demo: (typeof DEMOS)[number] = DEMOS[0]) => {
    const generation = ++generationRef.current;
    // A newer job takes the link at once: the superseded demo download is
    // aborted here, not at its next chunk, so on a slow connection the job
    // the visitor asked for last gets the full bandwidth (three examples
    // pressed in a row otherwise race one download against three).
    demoAbortRef.current?.abort();
    demoAbortRef.current = null;
    jobStartedAtRef.current = Date.now();
    demoFailedRef.current = false;
    // Busy BEFORE the fetch: the ~2 MB demo file takes seconds on a slow
    // link, so a press must answer with the working panel — stage word,
    // progress bar, busy button — before the request starts, never after it
    // resolves. loadFile re-enters the same working state once the bytes land.
    pendingBoostRef.current = true;
    setError(null);
    setPlaying(false);
    setPosition(0);
    setDataState("working");
    setStage("demo");
    setProgress(4);
    // A timeout lands the stall in the visible error state instead of leaving
    // the button greyed forever; the bar follows the downloaded bytes when the
    // response carries a length, the time estimate fills in when it does not.
    const controller = new AbortController();
    demoAbortRef.current = controller;
    const timer = window.setTimeout(() => controller.abort(), DEMO_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(demo.path, { signal: controller.signal });
      if (!response.ok) throw new Error("demo fetch failed");
      const total = Number(response.headers.get("Content-Length") ?? 0);
      let blob: Blob;
      if (response.body && total > 0) {
        const reader = response.body.getReader();
        const chunks: Uint8Array[] = [];
        let received = 0;
        for (;;) {
          const { done, value } = await reader.read();
          if (generationRef.current !== generation) {
            // A newer job took the panel (their own file dropped in, a
            // cancel): drop the download quietly, leave that job's state.
            void reader.cancel().catch(() => {});
            window.clearTimeout(timer);
            return;
          }
          if (done) break;
          if (value) {
            chunks.push(value);
            received += value.byteLength;
            setProgress(Math.min(92, 4 + Math.round((received / total) * 88)));
          }
        }
        blob = new Blob(chunks as unknown as BlobPart[], {
          type: response.headers.get("Content-Type") ?? "audio/mpeg",
        });
      } else {
        startEstimate(3, generation);
        blob = await response.blob();
      }
      window.clearTimeout(timer);
      if (demoAbortRef.current === controller) demoAbortRef.current = null;
      if (generationRef.current !== generation) return;
      // A fixed lastModified makes a repeat demo run compare as the same
      // input (a retry), not a different one.
      const file = new File([blob], `${demo.title} (demo track).mp3`, {
        type: blob.type || "audio/mpeg",
        lastModified: 0,
      });
      await loadFile(file, true, "demo");
    } catch {
      window.clearTimeout(timer);
      if (demoAbortRef.current === controller) demoAbortRef.current = null;
      stopEstimate();
      // A newer job owns the panel: leave its state alone.
      if (generationRef.current !== generation) return;
      track("task_error", { capability: "bass-boost", job_id: jobIdRef.current, demo: true, reason: "demo_fetch_failed" });
      pendingJobRef.current = {
        outcome: "error",
        reason: "demo_fetch_failed",
        ms: Date.now() - jobStartedAtRef.current,
        fmt: "mp3",
        boostDb: settingsRef.current.intensity,
        cutoffHz: settingsRef.current.cutoff,
        guard: settingsRef.current.anticlip ? 1 : 0,
      };
      // The demo download itself failed: Try again re-runs the demo.
      demoFailedRef.current = true;
      setError({ body: t.errorDemo });
      setDataState("error");
    }
  };

  // The real-use probe (and an eager visitor) can press the example in the
  // instant between first paint and hydration, before React attaches this
  // handler — the click then lands nowhere and the tool sits greyed out. The
  // example is a real link, so the browser itself records such a press as the
  // "#try-demo" hash with no script at all; replay the recorded press once
  // the handlers exist and take the hash back off the URL.
  useEffect(() => {
    const hash = window.location.hash;
    if (!hash.startsWith("#try-demo")) return;
    const demo = DEMOS.find((entry) => entry.hash === hash) ?? DEMOS[0];
    history.replaceState(null, "", window.location.pathname + window.location.search);
    void loadDemo(demo);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resetSaved = () => {
    try {
      window.localStorage.removeItem(SETTINGS_KEY);
    } catch {
      /* ignore */
    }
    setIntensity(DEFAULT_SETTINGS.intensity);
    setCutoff(DEFAULT_SETTINGS.cutoff);
    setAnticlip(DEFAULT_SETTINGS.anticlip);
    setSavedNote(true);
    if (savedNoteTimerRef.current !== null) window.clearTimeout(savedNoteTimerRef.current);
    savedNoteTimerRef.current = window.setTimeout(() => setSavedNote(false), 2600);
  };

  // A/B switch really alternates the playback source: Before plays the
  // original file, After the boosted render (both as WAV blob URLs), and
  // the play position survives the swap. Setting src starts a new load,
  // so the position and playing state may only be restored once the NEW
  // resource has its metadata — the old readyState>=1 shortcut restored
  // into the outgoing resource, whose load then aborted the playback the
  // restore had just started, leaving the toggle silent: the waveform
  // display changed while the sound did not follow (orq_r12ggq915r).
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !beforeUrl || !afterUrl) return;
    const wanted = abSide === "after" ? afterUrl : beforeUrl;
    if (lastSrcRef.current === wanted) return;
    const first = lastSrcRef.current === null;
    lastSrcRef.current = wanted;
    if (first) return; // the element mounts with this src already
    const wasPlaying = !audio.paused;
    const at = audio.currentTime;
    audio.pause();
    audio.src = wanted;
    audio.load();
    audio.addEventListener(
      "loadedmetadata",
      () => {
        try {
          audio.currentTime = at;
        } catch {
          /* a different length: start from the top */
        }
        if (wasPlaying) void audio.play().catch(() => undefined);
      },
      { once: true },
    );
  }, [abSide, beforeUrl, afterUrl]);

  const seekTo = useCallback(
    (seconds: number) => {
      const audio = audioRef.current;
      if (!audio || duration <= 0) return;
      const clamped = Math.min(duration, Math.max(0, seconds));
      audio.currentTime = clamped;
      setPosition(clamped);
    },
    [duration],
  );

  const seekFromEvent = (event: MouseEvent<HTMLDivElement>) => {
    if (dataState !== "success" || !displayRef.current || duration <= 0) return;
    const rect = displayRef.current.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
    seekTo(ratio * duration);
  };

  const onSeekKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (dataState !== "success") return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      seekTo((audioRef.current?.currentTime ?? 0) + 5);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      seekTo((audioRef.current?.currentTime ?? 0) - 5);
    } else if (event.key === "Home") {
      event.preventDefault();
      seekTo(0);
    } else if (event.key === "End") {
      event.preventDefault();
      seekTo(duration);
    }
  };

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => undefined);
    else audio.pause();
  };

  const stageText =
    stage === null
      ? ""
      : stage === "reading"
        ? t.stageReading
        : stage === "decoding"
          ? t.stageDecoding
          : stage === "boosting"
            ? t.stageBoosting
            : stage === "finishing"
              ? t.stageFinishing
              : t.stageDemo;

  const ready = loaded !== null && dataState !== "working";
  const busy = dataState === "working";
  const showWave = loaded !== null && dataState !== "working";

  const panelNode = (
    <section
      className="panel"
      data-tool="bass-boost"
      data-capability="bass-boost"
      data-operation="tool-spec"
      data-state={dataState}
      data-ab-side={dataState === "success" ? abSide : undefined}
      aria-label={t.panelTitle}
    >
      <div className="panel-head">
        <h2>{t.panelTitle}</h2>
        <span className="fmt">{t.formatsLine}</span>
      </div>

      <input
        ref={fileInputRef}
        id="source"
        data-tool-input="source"
        className="file-input visually-hidden"
        type="file"
        accept="audio/*,.mp3,.wav,.flac,.ogg,.oga,.opus,.m4a"
        aria-label={t.fileInputAria}
        onClick={onInputActivate}
        onChange={onInputChange}
      />

      {picking && (
        <p className="pick-hint" role="status">
          {t.pickingHint}
        </p>
      )}

      {error && (
        <div className="error" role="alert" data-tool-error>
          <b>{error.body}</b>
          <span>{t.errorFormatsLine}</span>
          <span>
            <button type="button" className="quiet" onClick={tryAgain}>
              {t.tryAgain}
            </button>
          </span>
        </div>
      )}

      {!loaded && dataState !== "working" && !restorePending && (
        <div className="zone">
          <label
            className={`drop${dragging ? " dragover" : ""}`}
            htmlFor="source"
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            {/* The empty state's one solid-accent button: the primary action,
                sitting inside the drop target. preventDefault stops the
                label's htmlFor activation and stopPropagation its click
                handler, so one press opens exactly one picker. */}
            <button
              type="button"
              className="choose"
              data-tool-primary={error ? undefined : "true"}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                openPicker();
                fileInputRef.current?.click();
              }}
            >
              {t.chooseFile}
            </button>
            <p>{t.dropHint}</p>
          </label>
        </div>
      )}

      {loaded && dataState !== "success" && dataState !== "working" && (
        <div className="fileinfo">
          <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false" className="fileicon">
            <rect x="2" y="8" width="3" height="4" rx="1" />
            <rect x="7" y="4" width="3" height="12" rx="1" />
            <rect x="12" y="6" width="3" height="8" rx="1" />
            <rect x="17" y="9" width="3" height="4" rx="1" />
          </svg>
          <span className="fname">{loaded.file.name}</span>
          <span className="fmeta">
            {formatMessage(t.fileMetaLine, {
              duration: formatTime(loaded.duration),
              size: formatBytes(loaded.bytes),
              format: loaded.formatLabel,
            })}
          </span>
          <button
            type="button"
            className="btn-ghost change-file"
            onClick={() => { openPicker(); fileInputRef.current?.click(); }}
          >
            {t.changeFile}
          </button>
        </div>
      )}

      {sizeWarn && loaded && dataState !== "working" && (
        <p className="size-warn" role="status">
          {formatMessage(t.sizeWarn, { size: formatBytes(loaded.bytes) })}
        </p>
      )}

      <div
        className="display"
        ref={displayRef}
        onClick={seekFromEvent}
        role={dataState === "success" ? "slider" : undefined}
        tabIndex={dataState === "success" ? 0 : undefined}
        aria-label={dataState === "success" ? t.waveformAria : undefined}
        aria-valuemin={dataState === "success" ? 0 : undefined}
        aria-valuemax={dataState === "success" ? Math.round(duration) : undefined}
        aria-valuenow={dataState === "success" ? Math.round(position) : undefined}
        aria-valuetext={
          dataState === "success"
            ? `${formatTime(position)} / ${formatTime(duration)}`
            : undefined
        }
        onKeyDown={onSeekKey}
      >
        {dataState === "working" ? (
          <div className="working" data-stage={stage ?? undefined}>
            <p className="stage" aria-live="polite">
              {stageText}
            </p>
            <ol className="jobsteps" aria-label={t.jobStepsLabel}>
              {(() => {
                const stepIndex =
                  stage === "decoding"
                    ? 1
                    : stage === "boosting"
                      ? 2
                      : stage === "finishing"
                        ? 3
                        : 0;
                const labels = [t.chipLoad, t.chipDecode, t.chipBoost, t.chipFinish];
                return labels.map((label, i) => {
                  const done = i < stepIndex;
                  const active = i === stepIndex;
                  return (
                    <li
                      key={label}
                      data-done={done || undefined}
                      data-active={active || undefined}
                      aria-current={active ? "step" : undefined}
                    >
                      <span className="mark" aria-hidden="true">
                        {done ? "✓" : i + 1}
                      </span>
                      {label}
                    </li>
                  );
                });
              })()}
            </ol>
            <div
              className="bar"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
              aria-label={stageText}
            >
              <i style={{ width: `${Math.round(progress)}%` }} />
            </div>
            <p className="estimate">
              <span>
                {estimateLeft !== null
                  ? formatMessage(t.estimateLeft, { seconds: String(estimateLeft) })
                  : t.workingHint}
              </span>
              <button type="button" className="quiet" onClick={cancelJob}>
                {t.cancel}
              </button>
            </p>
          </div>
        ) : (
          <>
            <span className="tick" style={{ left: "23.3%" }}>
              100 Hz
            </span>
            <span className="tick" style={{ left: "56.6%" }}>
              1 kHz
            </span>
            <span className="tick" style={{ left: "90%" }}>
              10 kHz
            </span>
            {showWave ? (
              <div className="waves" data-ab-side={abSide}>
                {dataState === "success" && (
                  <WaveBars peaks={originalPeaks} height={24} color="var(--original)" />
                )}
                <div className="after-wrap">
                  <WaveBars
                    peaks={dataState === "success" ? boostedPeaks : originalPeaks}
                    height={dataState === "success" ? 54 : 64}
                    color={dataState === "success" ? "var(--accent)" : "var(--original)"}
                  />
                  <BoostCurve intensityDb={intensity} cutoffHz={cutoff} />
                </div>
                {dataState === "success" && duration > 0 && (
                  <span
                    className="playhead"
                    style={{ left: `${(position / duration) * 100}%` }}
                    aria-hidden="true"
                  />
                )}
              </div>
            ) : (
              <div className="curve-wrap">
                <BoostCurve intensityDb={intensity} cutoffHz={cutoff} />
              </div>
            )}
          </>
        )}
      </div>

      {dataState === "success" && loaded && (
        <div className="playrow">
          <button
            type="button"
            className="playbtn"
            onClick={togglePlay}
            aria-pressed={playing}
            aria-label={playing ? (abSide === "before" ? t.pauseAriaBefore : t.pauseAriaAfter) : abSide === "before" ? t.playAriaBefore : t.playAriaAfter}
          >
            {playing ? (
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <rect x="4" y="3" width="4" height="14" rx="1" />
                <rect x="12" y="3" width="4" height="14" rx="1" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
                <path d="M5 3.8v12.4c0 .9 1 1.4 1.7.9l9.1-6.2c.7-.5.7-1.5 0-2L6.7 2.9C6 2.4 5 2.9 5 3.8Z" />
              </svg>
            )}
            <span>{playing ? t.pause : t.play}</span>
          </button>
          <span className="time">
            <span>{formatTime(position)}</span> / <span>{formatTime(duration)}</span>
          </span>
          <div className="ab" role="group" aria-label={t.abGroupLabel}>
            <button
              type="button"
              data-ab-toggle="before"
              aria-pressed={abSide === "before"}
              onClick={() => setAbSide("before")}
            >
              {t.sideBefore}
            </button>
            <button
              type="button"
              data-ab-toggle="after"
              aria-pressed={abSide === "after"}
              onClick={() => setAbSide("after")}
            >
              {t.sideAfter}
            </button>
          </div>
          <span className="ab-now" role="status">
            {abSide === "before" ? t.abNowBefore : t.abNowAfter}
          </span>
        </div>
      )}

      {dataState === "success" && loaded && (
        <p className="hint" data-ab-hint>
          {t.abHint}
        </p>
      )}

      {dataState === "success" && (
        <div className="meta" data-tool-output>
          <span>
            {formatMessage(t.metaLine, {
              db: renderedSettings?.intensity ?? intensity,
              hz: renderedSettings?.cutoff ?? cutoff,
              size: formatBytes(resultBytes),
            })}
          </span>
          {limitedNote && <span className="limited-note">{limitedNote}</span>}
          {renderedSettings &&
            (renderedSettings.intensity !== intensity ||
              renderedSettings.cutoff !== cutoff ||
              renderedSettings.anticlip !== anticlip) && (
              <span className="stale-note" data-stale-note>
                {t.settingsChanged}
              </span>
            )}
        </div>
      )}

      {dataState === "success" && (
        /* One compact card: lead, share action, made-with credit and the
           upgrade note flow as a single wrapping row on desktop and stack
           as their own lines on a phone — the frozen one-screen rule needs
           the result state inside the first 900px of the viewport. */
        <div className="share-card" data-share-card>
          <p className="share-lead">{t.shareLead}</p>
          <button type="button" className="btn-ghost share-btn" onClick={() => void shareResult()}>
            {shareCopied ? t.shareCopied : t.shareAction}
          </button>
          <span className="made-with">
            {t.madeWith}{" "}
            <a href="/" aria-label={t.madeWithAria}>
              Bass Booster
            </a>
          </span>
          {/* A free, downloadable taste of a finished boost (owner ask):
              a 30-second excerpt of the demo's boosted render, standard MP3,
              so a visitor can hear an end result without paying. The click
              is reported as a download, like the visitor's own export. */}
          <a
            className="quiet"
            href="/audio/free-bass-boosted-sample.mp3"
            download="bass-booster-free-sample.mp3"
            title={t.freeSampleLead}
            aria-label={t.freeSampleAria}
            onClick={() => track("download", { kind: "free-sample", format: "mp3", seconds: 20 })}
          >
            {t.freeSampleAction}
          </a>
          {/* The pass state beside the result's share row: a paid visitor
              sees the pass is active; a free visitor sees the paywall — the
              benefits, a buy button that opens checkout from this page
              (owner ask: the paywall buys, not only /pricing/), and the
              quiet /pricing/ link as the second look. Every press of the buy
              button reports checkout_started (the funnel's alias maps it)
              with the offer and the page it came from; a retry after a failed
              checkout is a fresh press and counts again. */}
          {passTier ? (
            <span className="upgrade-note" data-shipsite-pass-active>{t.passActive}</span>
          ) : sellingReady ? (
            <span className="upgrade-note" data-shipsite-paywall data-shipsite-moment="result" data-shipsite-offer="pro">
              {t.upgradeAsk}{" "}
              <a className="btn-ghost paywall-buy" data-shipsite-cta href={checkoutHref} onClick={startCheckout}>
                {t.upgradeBuy}
              </a>{" "}
              <a href="/pricing/" className="quiet" data-shipsite-cta>{t.upgradeSee}</a>
            </span>
          ) : (
            /* Sales closed (SALES_OPEN false): the paywall renders as a
               coming-soon note — the offer stays described, but there is no
               buy control and no link into checkout, only the pricing page
               that explains the pass and its launch. */
            <span className="upgrade-note" data-shipsite-paywall data-shipsite-moment="result" data-shipsite-offer="pro" data-shipsite-sales-closed="true">
              {t.upgradeAsk}{" "}
              <a href="/pricing/" className="quiet" data-shipsite-cta>{t.upgradeSee}</a>
            </span>
          )}
        </div>
      )}

      <div className="controls">
        <div className="presets" role="group" aria-label={t.presetsLabel}>
          {PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              data-preset={preset.key}
              className="chip"
              aria-pressed={activePreset === preset.key}
              onClick={() => {
                setIntensity(preset.intensity);
                setCutoff(preset.cutoff);
              }}
            >
              {t[({ gentle: "presetGentle", warm: "presetWarm", strong: "presetStrong", deep: "presetDeep", extreme: "presetExtreme" } as const)[preset.key]]}
            </button>
          ))}
        </div>
        {/* Fine-tuning folded behind one disclosure (P5 / first-screen rule):
            the idle screen asks six decisions — a file and a preset — not
            nine. The sliders open on their own once a file is loaded, the
            adjust phase is when they matter, and on desktop the open
            summary hides so the one-screen success loop gains no row. */}
        <details className="more-options" open={Boolean(loaded)}>
          <summary>More options</summary>
          <div className="ctl">
            <div className="row">
              <label htmlFor="intensity">{t.intensityLabel}</label>
              <output htmlFor="intensity">+{intensity} dB</output>
            </div>
            <input
              id="intensity"
              data-tool-input="intensity"
              type="range"
              min={2}
              max={18}
              step={1}
              value={intensity}
              onChange={(event) => setIntensity(Number(event.target.value))}
            />
          </div>
          <div className="ctl">
            <div className="row">
              <label htmlFor="cutoff">{t.cutoffLabel}</label>
              <output htmlFor="cutoff">{cutoff} Hz</output>
            </div>
            <input
              id="cutoff"
              data-tool-input="cutoff"
              type="range"
              min={40}
              max={250}
              step={5}
              value={cutoff}
              onChange={(event) => setCutoff(Number(event.target.value))}
            />
          </div>
          <div className="checkline">
            <label className="check">
              <input
                type="checkbox"
                checked={anticlip}
                onChange={(event) => setAnticlip(event.target.checked)}
              />
              <span>
                {t.anticlipLabel} <small>{t.anticlipHint}</small>
              </span>
            </label>
            {!anticlip && <span className="guard-off">{t.guardOffWarn}</span>}
          </div>
        </details>
      </div>

      <div className="capability-actions primaryrow">
        {(busy || ready || error || dataState === "success" || restorePending) && (
          <div className="actions-row">
            {/* One persistent button node for the whole loaded life-cycle
                (working → success, and back on adjust/re-boost): the tool
                auto-starts the boost the moment a file lands, so a press
                aimed at the busy button can arrive after success — the node
                must survive that transition or the press is lost. Only its
                styling and flags change with the state; the download anchor
                takes data-tool-primary over in success, as before. */}
            <button
              type="button"
              className={dataState === "success" ? "secondary" : "primary"}
              data-tool-primary={dataState === "success" ? undefined : "true"}
              data-jtbd-action="boost"
              aria-busy={busy || restorePending || undefined}
              onClick={onPrimary}
            >
              {busy || restorePending ? stageText || t.boostWorking : t.boostReady}
            </button>
            {dataState === "success" && (
              <>
                {/* The download is a real anchor: href is the blob, download
                    is the filename. A hidden delegate anchor reads as a second
                    download control to the platform's real-use probe and
                    cannot be clicked (1x1 clipped element, hit-target check
                    never passes). */}
                <a
                  className="primary"
                  data-tool-primary="true"
                  data-download="wav"
                  href={afterUrl ?? "#"}
                  download={loaded ? outputFileName(loaded.file.name) : "bass-boosted.wav"}
                  onClick={() => {
                    reportJob("download");
                    track("export", { capability: "bass-boost", format: "wav", job_id: jobIdRef.current, demo: demoJobRef.current });
                  }}
                >
                  {t.downloadWav}
                </a>
                <button
                  type="button"
                  className="secondary"
                  data-download="mp3"
                  aria-busy={mp3Busy || undefined}
                  onClick={() => void downloadMp3()}
                >
                  {mp3Busy
                    ? mp3Progress > 0
                      ? `${t.mp3Encoding} ${Math.round(mp3Progress * 100)}%`
                      : t.mp3Encoding
                    : t.downloadMp3}
                </button>
                <button type="button" className="btn-ghost" onClick={() => { openPicker(); fileInputRef.current?.click(); }}>
                  {t.chooseAnother}
                </button>
              </>
            )}
          </div>
        )}
        {mp3Error && (
          <p className="guard-off" role="status">
            {mp3Error}
          </p>
        )}
        {dataState !== "success" && (busy || ready || error) && (
          <p className="hint">
            {t.readyHint}
          </p>
        )}
      </div>
    </section>
  );

  // The MP3 copy of the boosted render, encoded on demand: the first press
  // encodes (progress on the button), later presses reuse the blob. A
  // failure keeps the file, the result and the WAV download; the error
  // shows next to the button and the press can be retried in place.
  const downloadMp3 = async () => {
    if (mp3Busy || !boostedBufferRef.current) return;
    reportJob("download");
    track("export", { capability: "bass-boost", format: "mp3", job_id: jobIdRef.current, demo: demoJobRef.current });
    const save = (url: string) => {
      const link = document.createElement("a");
      link.href = url;
      link.download = loaded ? outputFileName(loaded.file.name, "mp3") : "bass-boosted.mp3";
      document.body.appendChild(link);
      link.click();
      link.remove();
    };
    if (mp3UrlRef.current) {
      save(mp3UrlRef.current);
      return;
    }
    setMp3Busy(true);
    setMp3Error(null);
    setMp3Progress(0);
    try {
      const blob = await encodeMp3(boostedBufferRef.current, {
        onProgress: (fraction) => setMp3Progress(fraction),
      });
      const url = URL.createObjectURL(blob);
      if (mp3UrlRef.current) URL.revokeObjectURL(mp3UrlRef.current);
      mp3UrlRef.current = url;
      setMp3Url(url);
      save(url);
    } catch {
      setMp3Error(t.mp3Error);
    } finally {
      setMp3Busy(false);
      setMp3Progress(0);
    }
  };

  const demoFoot = (
    <div className="panel-foot">
        <p className="demo-line">
          {t.demoAsk}{" "}
          {/* A real link, not a script-backed button: a press that lands before
              React hydrates still works — the browser records it as the
              "#try-demo" hash, and the mount effect replays it. Styled as a
              real button (border + fill, no underline cue): the owner could
              not find the switch-music control when it read as a quiet link. */}
          <a
            href="#try-demo"
            className="demo-btn"
            data-shipsite-example
            onClick={(event) => {
              event.preventDefault();
              void loadDemo();
            }}
          >
            {t.demoTry}
          </a>{" "}
          {/* full attribution at the example itself: quoted title, creator,
              source link — the fuller credit sits in .tool-extras below */}
          <span className="credit-note" data-shipsite-example-credit>
            {t.demoCreditShortBefore} <a href={DEMO_CREDIT_HREF} rel="noreferrer">{t.demoArtist}</a>
            {t.demoCreditShortAfter}
          </span>
        </p>
        <p className="demo-line demo-more">
          {t.demoMore}{" "}
          {DEMOS.slice(1).map((entry) => (
            <a
              key={entry.key}
              href={entry.hash}
              className="demo-btn demo-chip"
              data-shipsite-example
              data-demo={entry.key}
              aria-label={formatMessage(t.demoMoreAria, { title: entry.title })}
              onClick={(event) => {
                event.preventDefault();
                void loadDemo(entry);
              }}
            >
              “{entry.title}”
            </a>
          ))}
        </p>
    </div>
  );

  return (
    <>
      {heroSlot !== undefined ? (
        <section className="hero" id="tool">
          {heroSlot}
          {panelNode}
        </section>
      ) : (
        panelNode
      )}
      {demoFoot}
      {heroFoot}

      {afterUrl && beforeUrl && (
        <audio
          ref={audioRef}
          src={afterUrl}
          preload="auto"
          className="visually-hidden"
          onPlay={() => {
            reportJob("play");
            setPlaying(true);
          }}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onTimeUpdate={() => {
            if (!playing) setPosition(audioRef.current?.currentTime ?? 0);
          }}
        />
      )}

      <div className="tool-extras">
        <p className="demo-credit" id="demo-credit">
          {t.demoCreditBefore} <a href={DEMO_CREDIT_HREF} rel="noreferrer">{t.demoArtist}</a>{" "}
          {t.demoCreditAfter}
        </p>
        <button type="button" className="quiet" onClick={resetSaved}>
          {t.resetSaved}
        </button>
        <span className="visually-hidden" aria-live="polite">
          {savedNote ? t.savedCleared : ""}
        </span>
      </div>
    </>
  );
}
