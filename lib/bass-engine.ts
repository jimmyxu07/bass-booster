// The bass-boost engine. Everything here runs on the visitor's device: the
// file is decoded, boosted and re-encoded entirely in the browser. No network
// call, no upload, no server-side audio.

export type BoostSettings = {
  /** Low-shelf gain in dB (0–24). */
  intensityDb: number;
  /** Shelf corner frequency in Hz (40–250). */
  cutoffHz: number;
  /** Peak guard: limit the boosted signal's peaks so it stays under 0 dBFS. */
  anticlip: boolean;
};

export type LoadedAudio = {
  file: File;
  formatLabel: string;
  bytes: number;
  duration: number;
  buffer: AudioBuffer;
};

export type BoostResult = {
  buffer: AudioBuffer;
  /** True when the guard pulled the peaks back to keep them under 0 dBFS. */
  limited: boolean;
  /** How many dB the guard took off the top (0 when it did not engage). */
  limitReductionDb: number;
};

/** A decode that genuinely failed, with the reason the UI should name. */
export class AudioDecodeError extends Error {
  constructor(
    readonly reason: "empty" | "decode",
    readonly ext: string,
  ) {
    super(reason === "empty" ? `empty file: ${ext}` : `could not decode: ${ext}`);
    this.name = "AudioDecodeError";
  }
}

const FORMAT_LABELS: Record<string, string> = {
  mp3: "MP3",
  wav: "WAV",
  flac: "FLAC",
  ogg: "OGG",
  oga: "OGG",
  opus: "Opus",
  m4a: "M4A",
  mp4: "M4A",
  aac: "AAC",
  webm: "WebM",
  weba: "WebM",
};

export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot >= 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function formatLabelFor(name: string): string {
  const ext = extensionOf(name);
  return FORMAT_LABELS[ext] ?? (ext ? ext.toUpperCase() : "audio");
}

let sharedContext: AudioContext | null = null;

/** One AudioContext for the page; browsers cap how many may exist. */
export function audioContext(): AudioContext {
  if (!sharedContext || sharedContext.state === "closed") sharedContext = new AudioContext();
  return sharedContext;
}

function decodeInContext(ctx: BaseAudioContext, bytes: ArrayBuffer): Promise<AudioBuffer> {
  return new Promise((resolve, reject) => {
    const maybe = ctx.decodeAudioData(bytes, resolve, reject) as unknown;
    if (maybe && typeof (maybe as Promise<AudioBuffer>).then === "function") {
      (maybe as Promise<AudioBuffer>).then(resolve, reject);
    }
  });
}

/** Thrown when the offline render pipeline itself fails — the browser's
 * audio render worker could not build or run the shelf/limiter graph. */
export class BoostRenderError extends Error {
  constructor() {
    super("offline audio render failed");
    this.name = "BoostRenderError";
  }
}

/** Decode a visitor's file. Throws AudioDecodeError with a reason the panel
 * can name in place: "empty" for a 0-byte file, "decode" for anything the
 * browser's decoder refuses. */
export async function decodeAudioFile(file: File, ctx: BaseAudioContext): Promise<AudioBuffer> {
  if (file.size === 0) throw new AudioDecodeError("empty", extensionOf(file.name));
  const bytes = await file.arrayBuffer();
  try {
    return await decodeInContext(ctx, bytes);
  } catch {
    throw new AudioDecodeError("decode", extensionOf(file.name));
  }
}

/** Peak per bucket for waveform drawing, sampled from both channels. */
export function computePeaks(buffer: AudioBuffer, buckets: number): number[] {
  const left = buffer.getChannelData(0);
  const right = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
  const peaks = new Array<number>(buckets).fill(0);
  const bucketSize = left.length / buckets;
  const stride = Math.max(1, Math.floor(bucketSize / 512));
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * bucketSize);
    const end = Math.min(left.length, Math.floor((b + 1) * bucketSize));
    let peak = 0;
    for (let i = start; i < end; i += stride) {
      let v = Math.abs(left[i]);
      if (right) {
        const r = Math.abs(right[i]);
        if (r > v) v = r;
      }
      if (v > peak) peak = v;
    }
    peaks[b] = peak;
  }
  return peaks;
}

/** Render the boost: a low-shelf filter at the chosen frequency and gain,
 * then — when the guard is on and the boosted signal would clip — a limiter
 * that pulls only the overshooting peaks back under 0 dBFS. The boost itself
 * keeps its full weight: scaling the whole signal back down instead would
 * cancel the very bass the visitor asked to hear. limitReductionDb reports
 * how far the loudest peak was pulled down. */
export async function renderBoost(original: AudioBuffer, settings: BoostSettings): Promise<BoostResult> {
  const ceiling = 0.98;
  const boosted = await renderShelf(original, settings.cutoffHz, settings.intensityDb, false);
  const peak = peakOf(boosted);
  if (!settings.anticlip || peak <= ceiling || peak === 0) {
    return { buffer: boosted, limited: false, limitReductionDb: 0 };
  }

  const limited = await renderShelf(original, settings.cutoffHz, settings.intensityDb, true);
  let out = limited;
  let limitedPeak = peakOf(limited);
  if (limitedPeak > ceiling) {
    // The limiter's attack can let a fast transient through: shave the rest.
    const scale = ceiling / limitedPeak;
    out = new AudioBuffer({
      length: limited.length,
      numberOfChannels: limited.numberOfChannels,
      sampleRate: limited.sampleRate,
    });
    for (let ch = 0; ch < limited.numberOfChannels; ch++) {
      const from = limited.getChannelData(ch);
      const to = out.getChannelData(ch);
      for (let i = 0; i < from.length; i++) to[i] = from[i] * scale;
    }
    limitedPeak = ceiling;
  }
  return { buffer: out, limited: true, limitReductionDb: 20 * Math.log10(peak / limitedPeak) };
}

/** The low-shelf stage alone, optionally followed by a transparent limiter
 * (untouched below its threshold; only peaks near 0 dBFS are pulled down). */
async function renderShelf(
  original: AudioBuffer,
  cutoffHz: number,
  intensityDb: number,
  limiter: boolean,
): Promise<AudioBuffer> {
  try {
    const offline = new OfflineAudioContext({
      numberOfChannels: original.numberOfChannels,
      length: original.length,
      sampleRate: original.sampleRate,
    });
    const source = offline.createBufferSource();
    source.buffer = original;
    const shelf = offline.createBiquadFilter();
    shelf.type = "lowshelf";
    shelf.frequency.value = cutoffHz;
    shelf.gain.value = intensityDb;
    source.connect(shelf);
    let tail: AudioNode = shelf;
    if (limiter) {
      const guard = offline.createDynamicsCompressor();
      guard.threshold.value = -0.6; // dBFS: a hair under the 0.98 ceiling
      guard.knee.value = 3; // soft entry, no hard edge on the waveform
      guard.ratio.value = 20;
      guard.attack.value = 0.002;
      guard.release.value = 0.12;
      shelf.connect(guard);
      tail = guard;
    }
    tail.connect(offline.destination);
    source.start(0);
    return await offline.startRendering();
  } catch {
    // A render failure is the render worker's, not the visitor's input:
    // name it so the failure lands in the funnel with its own reason.
    throw new BoostRenderError();
  }
}

/** Loudest sample of a buffer (every 4th sample, as the waveform peak scan). */
function peakOf(buffer: AudioBuffer): number {
  let peak = 0;
  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.abs(data[i]);
      if (v > peak) peak = v;
    }
  }
  return peak;
}

/** Encode an AudioBuffer as 16-bit PCM WAV (RIFF). */
export function encodeWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const frames = buffer.length;
  const sampleRate = buffer.sampleRate;
  const blockAlign = channels * 2;
  const dataSize = frames * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };
  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < channels; ch++) channelData.push(buffer.getChannelData(ch));
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let ch = 0; ch < channels; ch++) {
      const s = channelData[ch][i];
      const clamped = s < -1 ? -1 : s > 1 ? 1 : s;
      view.setInt16(offset, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: "audio/wav" });
}

/** The true magnitude response of the very low-shelf filter the boost uses:
 * the biquad the Web Audio spec defines for "lowshelf", evaluated analytically
 * (the same math getFrequencyResponse runs), sampled on a log-frequency axis.
 * Pure math, so the curve renders on the server too — no OfflineAudioContext. */
export function shelfResponseDb(cutoffHz: number, gainDb: number, sampleRate = 48000): { freqs: number[]; db: number[] } {
  const points = 140;
  const freqs: number[] = [];
  for (let i = 0; i < points; i++) freqs.push(20 * Math.pow(1000, i / (points - 1)));
  const A = Math.pow(10, gainDb / 40);
  const w0 = (2 * Math.PI * cutoffHz) / sampleRate;
  const cosW0 = Math.cos(w0);
  const alpha = (Math.sin(w0) / 2) * Math.SQRT2; // shelf slope S = 1, per spec
  const sqA = Math.sqrt(A);
  const b0 = A * (A + 1 - (A - 1) * cosW0 + 2 * sqA * alpha);
  const b1 = 2 * A * (A - 1 - (A + 1) * cosW0);
  const b2 = A * (A + 1 - (A - 1) * cosW0 - 2 * sqA * alpha);
  const a0 = A + 1 + (A - 1) * cosW0 + 2 * sqA * alpha;
  const a1 = -2 * (A - 1 + (A + 1) * cosW0);
  const a2 = A + 1 + (A - 1) * cosW0 - 2 * sqA * alpha;
  const db = freqs.map((f) => {
    const w = (2 * Math.PI * f) / sampleRate;
    const cosW = Math.cos(w);
    const cos2W = Math.cos(2 * w);
    const num = b0 * b0 + b1 * b1 + b2 * b2 + 2 * b1 * (b0 + b2) * cosW + 2 * b0 * b2 * cos2W;
    const den = a0 * a0 + a1 * a1 + a2 * a2 + 2 * a1 * (a0 + a2) * cosW + 2 * a0 * a2 * cos2W;
    return 20 * Math.log10(Math.max(Math.sqrt(num / Math.max(den, 1e-12)), 1e-6));
  });
  return { freqs, db };
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, "0")}`;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export function outputFileName(sourceName: string, ext = "wav"): string {
  const dot = sourceName.lastIndexOf(".");
  const stem = dot > 0 ? sourceName.slice(0, dot) : sourceName;
  return `${stem || "track"}-bass-boosted.${ext}`;
}

/** MP3 sample rates LAME accepts; a decoded AudioBuffer carries the audio
 * context's rate (44.1 or 48 kHz), but the check stays honest for odd ones. */
const MP3_SAMPLE_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

interface LameMp3Encoder {
  encodeBuffer(left: Int16Array, right?: Int16Array): Int8Array;
  flush(): Int8Array;
}

/** Encode an AudioBuffer as stereo MP3 (LAME, via @breezystack/lamejs),
 * loaded only when the visitor asks for MP3 and encoded in chunks that hand
 * the page back between blocks, so the tab stays responsive and the button
 * can show progress. 192 kbps keeps a boosted song at its source quality. */
export async function encodeMp3(
  buffer: AudioBuffer,
  opts: { kbps?: number; onProgress?: (fraction: number) => void } = {},
): Promise<Blob> {
  const { kbps = 192, onProgress } = opts;
  if (!MP3_SAMPLE_RATES.includes(buffer.sampleRate)) {
    throw new Error(`unsupported-mp3-rate:${buffer.sampleRate}`);
  }
  const mod = (await import("@breezystack/lamejs")) as unknown as {
    Mp3Encoder?: new (channels: number, sampleRate: number, kbps: number) => LameMp3Encoder;
    default?: { Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameMp3Encoder };
  };
  const Mp3Encoder = mod.Mp3Encoder ?? mod.default?.Mp3Encoder;
  if (!Mp3Encoder) throw new Error("mp3-encoder-missing");
  const channels = Math.min(2, buffer.numberOfChannels);
  const encoder = new Mp3Encoder(channels, buffer.sampleRate, kbps);
  const left = buffer.getChannelData(0);
  const right = channels > 1 ? buffer.getChannelData(1) : left;
  const total = buffer.length;
  const blockSize = 11520;
  const parts: Uint8Array[] = [];
  const toInt16 = (src: Float32Array, start: number, count: number): Int16Array => {
    const out = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      const s = src[start + i];
      out[i] = s < -1 ? -32768 : s > 1 ? 32767 : Math.round(s * (s < 0 ? 0x8000 : 0x7fff));
    }
    return out;
  };
  for (let start = 0; start < total; start += blockSize) {
    const count = Math.min(blockSize, total - start);
    const l = toInt16(left, start, count);
    const chunk =
      channels > 1
        ? encoder.encodeBuffer(l, toInt16(right, start, count))
        : encoder.encodeBuffer(l);
    if (chunk.length) {
      parts.push(new Uint8Array(chunk.buffer.slice(chunk.byteOffset, chunk.byteOffset + chunk.byteLength)));
    }
    onProgress?.(Math.min(1, (start + count) / total));
    // Hand the page back every four blocks (~1 s of audio): the visitor's
    // sliders, playback and the progress label keep working during the encode.
    if ((start / blockSize) % 4 === 0) await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const rest = encoder.flush();
  if (rest.length) {
    parts.push(new Uint8Array(rest.buffer.slice(rest.byteOffset, rest.byteOffset + rest.byteLength)));
  }
  return new Blob(parts as BlobPart[], { type: "audio/mpeg" });
}
