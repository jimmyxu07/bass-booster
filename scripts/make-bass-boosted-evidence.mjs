// Generates the /bass-boosted/ before/after evidence by driving the site's
// own tool in a real browser — the copy on that page says the waveform pair
// and the A/B listen "come from this site's own tool, run on an authorized
// sample", so that is exactly how these files are made:
//
//   1. serve dist/ locally, open / in Chromium
//   2. load the demo track via the tool's own example button
//      ([data-shipsite-example], the CC BY-credited "Pamgaea" excerpt)
//   3. apply the tool's third preset (strong · car) with the anti-clipping
//      guard left on, press the tool's boost button
//   4. capture the tool's real WAV export (a[data-download="wav"])
//   5. write, from that capture:
//        public/audio/bass-boosted-before.wav  — the same 20 s excerpt of the
//                                                original, as the tool decodes it
//        public/audio/bass-boosted-after.wav   — the tool's output for that
//                                                excerpt (byte-sliced, no re-encode)
//        public/images/bass-boosted-before.svg — whole-track waveform, original
//        public/images/bass-boosted-after.svg  — whole-track waveform, boosted
//
// The 20 s A/B window is chosen deterministically: the highest-RMS 20 s of
// the track, so the pair is identical on every run for the same inputs.
//
// Run after `npm run build` (needs dist/):  node scripts/make-bass-boosted-evidence.mjs [port]

import { createServer } from "node:http";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { chromium } from "playwright";

const ROOT = resolve(import.meta.dirname, "..");
const DIST = join(ROOT, "dist");
const PORT = Number(process.argv[2] ?? 4173);
const BUCKETS = 256;
const WINDOW_SEC = 20;
const HOP_SEC = 0.5;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".json": "application/json",
  ".txt": "text/plain",
  ".xml": "application/xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".webmanifest": "application/manifest+json",
};

const server = createServer(async (req, res) => {
  try {
    let pathname = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    if (pathname.endsWith("/")) pathname += "index.html";
    let file = join(DIST, pathname);
    if (!existsSync(file) && statSync(join(DIST, pathname, "index.html"), { throwIfNoEntry: false })) {
      file = join(DIST, pathname, "index.html");
    }
    if (!existsSync(file)) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("not found");
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": MIME[extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch (error) {
    res.writeHead(500, { "content-type": "text/plain" });
    res.end(String(error));
  }
});

/** Peak envelope of an AudioBuffer-like set of channels, BUCKETS buckets. */
function envelopeFromChannels(channels, length) {
  const peaks = new Array(BUCKETS).fill(0);
  const per = Math.floor(length / BUCKETS) || 1;
  for (let b = 0; b < BUCKETS; b++) {
    const start = b * per;
    const end = Math.min(length, start + per);
    let peak = 0;
    for (let i = start; i < end; i++) {
      for (const ch of channels) {
        const v = ch[i] < 0 ? -ch[i] : ch[i];
        if (v > peak) peak = v;
      }
    }
    peaks[b] = peak;
  }
  return peaks;
}

/** Parse a RIFF/WAVE file: fmt fields + data chunk location. PCM16 expected. */
function parseWav(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error("not a RIFF/WAVE file");
  }
  let offset = 12;
  let fmt = null;
  let data = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString("ascii", offset, offset + 4);
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      fmt = {
        format: view.getUint16(offset + 8, true),
        channels: view.getUint16(offset + 10, true),
        sampleRate: view.getUint32(offset + 12, true),
        bits: view.getUint16(offset + 22, true),
      };
    } else if (id === "data") {
      data = { start: offset + 8, size };
    }
    offset += 8 + size + (size % 2);
  }
  if (!fmt || !data) throw new Error("WAV missing fmt/data chunk");
  if (fmt.format !== 1 || fmt.bits !== 16) {
    throw new Error(`unexpected WAV encoding: format=${fmt.format} bits=${fmt.bits}`);
  }
  return { fmt, data };
}

function wavChannels(buf, wav) {
  const { channels } = wav.fmt;
  const frames = Math.floor(wav.data.size / (channels * 2));
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const out = [];
  for (let c = 0; c < channels; c++) {
    const ch = new Float32Array(frames);
    for (let i = 0; i < frames; i++) {
      ch[i] = view.getInt16(wav.data.start + (i * channels + c) * 2, true) / 32768;
    }
    out.push(ch);
  }
  return { channels: out, frames };
}

/** Byte-slice a PCM16 WAV to [startByte, endByte), patching the sizes. */
function wavExcerpt(buf, wav, startByte, endByte) {
  const header = Buffer.from(buf.subarray(0, wav.data.start));
  const body = Buffer.from(buf.subarray(startByte, endByte));
  const out = Buffer.concat([header, body]);
  const view = new DataView(out.buffer, out.byteOffset, out.byteLength);
  view.setUint32(4, out.length - 8, true); // RIFF size
  view.setUint32(wav.data.start - 4, body.length, true); // data chunk size
  return out;
}

/** Highest-RMS window (the most representative, loudest stretch). */
function pickSpan(channels, frames, sampleRate) {
  const win = Math.round(WINDOW_SEC * sampleRate);
  const hop = Math.round(HOP_SEC * sampleRate);
  const ch0 = channels[0];
  const ch1 = channels[1] ?? channels[0];
  let best = -1;
  let bestStart = 0;
  for (let s = 0; s + win <= frames; s += hop) {
    let sum = 0;
    for (let i = s; i < s + win; i += 16) {
      const v = (ch0[i] + ch1[i]) / 2;
      sum += v * v;
    }
    if (sum > best) {
      best = sum;
      bestStart = s;
    }
  }
  return { startSec: bestStart / sampleRate, endSec: (bestStart + win) / sampleRate };
}

function waveformSvg(peaks, fill, opacity) {
  const W = 1200;
  const H = 160;
  const mid = H / 2;
  const step = W / peaks.length;
  const bars = peaks
    .map((p, i) => {
      const h = Math.max(2, Math.min(1, p) * (H - 14));
      const x = (i * step + step * 0.18).toFixed(2);
      const w = (step * 0.64).toFixed(2);
      const y = (mid - h / 2).toFixed(2);
      return `<rect x="${x}" y="${y}" width="${w}" height="${h.toFixed(2)}" rx="1.2"/>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" fill="${fill}" opacity="${opacity}" aria-hidden="true">${bars}</svg>`;
}

function formatBytes(n) {
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

await mkdir(join(CACHE_ROOT(), "evidence"), { recursive: true });
await mkdir(join(ROOT, "public", "audio"), { recursive: true });
await mkdir(join(ROOT, "public", "images"), { recursive: true });

function CACHE_ROOT() {
  return join(ROOT, ".cache");
}

await new Promise((resolveBind) => server.listen(PORT, "127.0.0.1", resolveBind));
console.log(`[evidence] serving dist/ on http://127.0.0.1:${PORT}/`);

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log(`[console] ${msg.text()}`);
  });
  page.on("pageerror", (err) => console.log(`[pageerror] ${err.message}`));
  page.on("requestfailed", (req) => console.log(`[requestfailed] ${req.url()} ${req.failure()?.errorText ?? ""}`));
  await page.goto(`http://127.0.0.1:${PORT}/`, { waitUntil: "load", timeout: 60000 });

  // 1. load the demo track through the tool's own example button. The button
  //    renders in the server HTML before React attaches, so the first click
  //    can land unhandled — click again until the tool reacts (the boost
  //    button stops being aria-disabled), and fall back to the real file
  //    input if the example path stays unresponsive.
  const boostReady = () =>
    page
      .waitForFunction(
        () => {
          const b = document.querySelector('[data-jtbd-action="boost"]');
          return !!b && b.getAttribute("aria-disabled") !== "true" && b.getAttribute("aria-busy") !== "true";
        },
        null,
        { timeout: 4000 },
      )
      .then(() => true, () => false);

  await page.waitForSelector('[data-shipsite-example]', { timeout: 30000 });
  let ready = await boostReady();
  for (let attempt = 0; !ready && attempt < 6; attempt += 1) {
    await page.click('[data-shipsite-example]', { timeout: 5000 }).catch((err) => {
      console.log(`[evidence] demo click ${attempt + 1} failed: ${err.message.split("\n")[0]}`);
    });
    ready = await boostReady();
  }
  if (!ready) {
    console.log("[evidence] example button unresponsive — loading the demo mp3 through the file input instead");
    await page.setInputFiles('input[type="file"]', join(ROOT, "public", "audio", "demo-pamgaea.mp3"));
    ready = await boostReady();
  }
  if (!ready) {
    const debug = await page.evaluate(() => ({
      example: document.querySelector("[data-shipsite-example]")?.outerHTML ?? null,
      boost: document.querySelector('[data-jtbd-action="boost"]')?.outerHTML ?? null,
    }));
    throw new Error(`tool never became ready after demo load: ${JSON.stringify(debug)}`);
  }

  // 3. the strong preset (third chip: gentle, warm, strong, deep, extreme),
  //    guard left on — assert both and record the state
  await page.evaluate(() => {
    const chips = document.querySelectorAll(".presets .chip");
    if (chips.length < 3) throw new Error(`expected >=3 preset chips, found ${chips.length}`);
    chips[2].click();
  });
  const toolState = await page.evaluate(() => ({
    intensity: document.querySelector('output[for="intensity"]')?.textContent ?? null,
    cutoff: document.querySelector('output[for="cutoff"]')?.textContent ?? null,
    guard: document.querySelector('.check input[type="checkbox"]')?.checked ?? null,
    presetPressed: Array.from(document.querySelectorAll(".presets .chip")).map((c) => c.getAttribute("aria-pressed")),
  }));
  console.log(`[evidence] tool state before boost: ${JSON.stringify(toolState)}`);
  if (toolState.guard !== true) {
    throw new Error(`anti-clipping guard is ${toolState.guard} — refusing to produce evidence with the guard off`);
  }

  // 4. boost, then capture the tool's own WAV export
  await page.click('[data-jtbd-action="boost"]');
  await page.waitForSelector('a[data-download="wav"]', { timeout: 120000 });
  await page.waitForFunction(
    () => {
      const a = document.querySelector('a[data-download="wav"]');
      return !!a && typeof a.href === "string" && a.href.startsWith("blob:");
    },
    null,
    { timeout: 30000 },
  );
  const [download] = await Promise.all([
    page.waitForEvent("download", { timeout: 60000 }),
    page.click('a[data-download="wav"]'),
  ]);
  const boostedPath = join(ROOT, ".cache", "evidence", "boosted-full.wav");
  await download.saveAs(boostedPath);
  console.log(`[evidence] captured tool export: ${boostedPath} (${formatBytes(statSync(boostedPath).size)})`);

  // 5. whole-track envelope of the original, decoded by the same Web Audio
  //    decoder the tool uses
  const before = await page.evaluate(async () => {
    const res = await fetch("/audio/demo-pamgaea.mp3");
    if (!res.ok) throw new Error(`demo fetch failed: ${res.status}`);
    const buf = await res.arrayBuffer();
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    const audio = await ctx.decodeAudioData(buf);
    const length = audio.length;
    const chans = [];
    for (let c = 0; c < audio.numberOfChannels; c++) chans.push(audio.getChannelData(c));
    const peaks = new Array(256).fill(0);
    const per = Math.floor(length / 256) || 1;
    for (let b = 0; b < 256; b++) {
      const s = b * per;
      const e = Math.min(length, s + per);
      let peak = 0;
      for (let i = s; i < e; i++) {
        for (const ch of chans) {
          const v = ch[i] < 0 ? -ch[i] : ch[i];
          if (v > peak) peak = v;
        }
      }
      peaks[b] = peak;
    }
    const out = { duration: audio.duration, sampleRate: audio.sampleRate, channels: audio.numberOfChannels, peaks };
    await ctx.close();
    return out;
  });
  console.log(
    `[evidence] original: ${before.duration.toFixed(2)} s, ${before.sampleRate} Hz, ${before.channels} ch`,
  );

  // 6. the tool's output: envelope, excerpt window, byte-exact excerpt
  const boostedBuf = await readFile(boostedPath);
  const boostedWav = parseWav(boostedBuf);
  const boosted = wavChannels(boostedBuf, boostedWav);
  console.log(
    `[evidence] boosted: ${(boosted.frames / boostedWav.fmt.sampleRate).toFixed(2)} s, ${boostedWav.fmt.sampleRate} Hz, ${boostedWav.fmt.channels} ch, ${boostedWav.fmt.bits}-bit`,
  );
  const afterPeaks = envelopeFromChannels(boosted.channels, boosted.frames);
  const span = pickSpan(boosted.channels, boosted.frames, boostedWav.fmt.sampleRate);
  console.log(`[evidence] A/B window: ${span.startSec.toFixed(2)} s – ${span.endSec.toFixed(2)} s`);

  const bytesPerFrame = boostedWav.fmt.channels * 2;
  const startByte = boostedWav.data.start + Math.round(span.startSec * boostedWav.fmt.sampleRate) * bytesPerFrame;
  const endByte = boostedWav.data.start + Math.round(span.endSec * boostedWav.fmt.sampleRate) * bytesPerFrame;
  const afterExcerpt = wavExcerpt(boostedBuf, boostedWav, startByte, endByte);
  const afterPath = join(ROOT, "public", "audio", "bass-boosted-after.wav");
  await writeFile(afterPath, afterExcerpt);

  // 7. the same window of the original, encoded from the decoded buffer in
  //    the page (identical decoder, identical span — a fair A/B pair)
  const beforeExcerpt = await page.evaluate(
    async ({ startSec, endSec }) => {
      const res = await fetch("/audio/demo-pamgaea.mp3");
      const buf = await res.arrayBuffer();
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = new Ctx();
      const audio = await ctx.decodeAudioData(buf);
      const sr = audio.sampleRate;
      const start = Math.round(startSec * sr);
      const end = Math.min(audio.length, Math.round(endSec * sr));
      const frames = end - start;
      const chs = Math.min(2, audio.numberOfChannels);
      const chans = [];
      for (let c = 0; c < chs; c++) chans.push(audio.getChannelData(c));
      const dataSize = frames * chs * 2;
      const out = new ArrayBuffer(44 + dataSize);
      const v = new DataView(out);
      const wstr = (o, s) => {
        for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i));
      };
      wstr(0, "RIFF");
      v.setUint32(4, 36 + dataSize, true);
      wstr(8, "WAVE");
      wstr(12, "fmt ");
      v.setUint32(16, 16, true);
      v.setUint16(20, 1, true);
      v.setUint16(22, chs, true);
      v.setUint32(24, sr, true);
      v.setUint32(28, sr * chs * 2, true);
      v.setUint16(32, chs * 2, true);
      v.setUint16(34, 16, true);
      wstr(36, "data");
      v.setUint32(40, dataSize, true);
      let o = 44;
      for (let i = start; i < end; i++) {
        for (let c = 0; c < chs; c++) {
          const s = Math.max(-1, Math.min(1, chans[c][i]));
          v.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
          o += 2;
        }
      }
      const meta = { duration: audio.duration, sampleRate: sr, channels: chs, frames };
      await ctx.close();
      let bin = "";
      const u8 = new Uint8Array(out);
      const chunk = 0x8000;
      for (let i = 0; i < u8.length; i += chunk) {
        bin += String.fromCharCode.apply(null, u8.subarray(i, i + chunk));
      }
      return { ...meta, b64: btoa(bin) };
    },
    { startSec: span.startSec, endSec: span.endSec },
  );
  const beforePath = join(ROOT, "public", "audio", "bass-boosted-before.wav");
  await writeFile(beforePath, Buffer.from(beforeExcerpt.b64, "base64"));

  // 8. whole-track waveform pair as SVGs in the site's palette
  await writeFile(join(ROOT, "public", "images", "bass-boosted-before.svg"), waveformSvg(before.peaks, "#7cc7b2", "0.9"));
  await writeFile(join(ROOT, "public", "images", "bass-boosted-after.svg"), waveformSvg(afterPeaks, "#f4a83b", "1"));

  const summary = {
    tool: toolState,
    original: { durationSec: Number(before.duration.toFixed(2)), sampleRate: before.sampleRate },
    boosted: { durationSec: Number((boosted.frames / boostedWav.fmt.sampleRate).toFixed(2)) },
    abWindow: { fromSec: Number(span.startSec.toFixed(2)), toSec: Number(span.endSec.toFixed(2)), seconds: WINDOW_SEC },
    files: {
      "public/audio/bass-boosted-before.wav": statSync(beforePath).size,
      "public/audio/bass-boosted-after.wav": statSync(afterPath).size,
      "public/images/bass-boosted-before.svg": statSync(join(ROOT, "public", "images", "bass-boosted-before.svg")).size,
      "public/images/bass-boosted-after.svg": statSync(join(ROOT, "public", "images", "bass-boosted-after.svg")).size,
    },
  };
  console.log(`[evidence] DONE ${JSON.stringify(summary, null, 2)}`);
} finally {
  await browser.close();
  server.close();
}
