// MEASURE: boosts the tool actually rendered, judged from their own WAV
// output. Runs the tool on the site's demo track at EVERY preset the tool
// offers, downloads each WAV, and checks — with the file's bytes — that the
// low end really got louder at every preset (the A/B preview plays exactly
// these buffers: Before = the source, After = the preset's render, so a
// preset whose low band does not move is one the owner cannot hear,
// orq_r12ggq915r), that the anti-clip guard kept every peak under 0 dBFS,
// and that the duration matches the source.
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "fs";

const URL_ = process.env.SHIPSITE_URL || "http://127.0.0.1:4317";
const OUT = ".cache/measure";
mkdirSync(OUT, { recursive: true });
const checks = [];
function measure(name, ok, value, unit, detail) {
  checks.push(ok);
  console.log(`MEASURE ${JSON.stringify({ name, ok, value, unit, detail })}`);
}

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(`${URL_}/`, { waitUntil: "networkidle" });

// Reference stats for the un-boosted source, computed in the page from the
// same-origin demo asset with a one-pole low-pass at 150 Hz. The decode tries
// the page's AudioContext first and falls back to an OfflineAudioContext:
// a fresh headless context can refuse the decode while the tool's own
// (hydrated, gesture-following) context accepts the same bytes.
const orig = await page.evaluate(async () => {
  const res = await fetch("/audio/demo-pamgaea.mp3");
  const bytes = await res.arrayBuffer();
  let audio;
  try {
    audio = await new AudioContext().decodeAudioData(bytes.slice(0));
  } catch (error) {
    audio = await new OfflineAudioContext(2, 44100, 44100).decodeAudioData(bytes.slice(0));
  }
  const sr = audio.sampleRate;
  const L = audio.getChannelData(0);
  const R = audio.numberOfChannels > 1 ? audio.getChannelData(1) : L;
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sr);
  let lp = 0, sum = 0, n = 0, peak = 0;
  for (let i = 0; i < L.length; i += 4) {
    const v = (L[i] + R[i]) / 2;
    if (Math.abs(v) > peak) peak = Math.abs(v);
    lp += a * (v - lp);
    sum += lp * lp;
    n++;
  }
  return { seconds: audio.duration, lowDb: 10 * Math.log10(sum / n), peakDb: 20 * Math.log10(peak) };
});

// Run the tool the way a visitor does: demo track in, then every preset,
// boost, download WAV. The demo boost itself has already produced the
// default render; the loop below re-renders at each preset chip.
await page.locator(".demo-line a[data-shipsite-example][href='#try-demo']").click();
await page.waitForSelector('[data-tool="bass-boost"][data-state="success"]', { timeout: 240000 });

const presets = await page.evaluate(() =>
  Array.from(document.querySelectorAll('[data-tool="bass-boost"] [data-preset]')).map((el) => ({
    key: el.getAttribute("data-preset"),
    label: (el.textContent || "").trim(),
  })),
);
measure(
  "presets offered",
  presets.length >= 5,
  presets.length,
  "",
  presets.map((p) => p.label).join(" | ").slice(0, 120),
);

for (const preset of presets) {
  await page.locator(`[data-tool="bass-boost"] [data-preset="${preset.key}"]`).click();
  // In success state the re-render control is the secondary "boost again"
  // button in .primaryrow; the a.primary there is the download anchor.
  await page.locator('[data-tool="bass-boost"] .primaryrow button.secondary').first().click();
  // the panel is already in success from the previous render: go through
  // working so this preset's own render is what we wait for
  await page
    .waitForSelector('[data-tool="bass-boost"][data-state="working"]', { timeout: 10000 })
    .catch(() => {});
  await page.waitForSelector('[data-tool="bass-boost"][data-state="success"]', { timeout: 240000 });
  const target = `${OUT}/boosted-${preset.key}.wav`;
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-download="wav"]').click(),
  ]);
  await download.saveAs(target);
  judgePreset(preset, target);
}
await browser.close();

function judgePreset(preset, file) {
  const tag = ` (${preset.label || preset.key})`;
  // Parse the WAV: RIFF header, fmt chunk, 16-bit data chunk.
  const wav = readFileSync(file);
  const riff = wav.toString("ascii", 0, 4);
  const wave = wav.toString("ascii", 8, 12);
  let off = 12, sampleRate = 0, channels = 0, dataStart = -1, dataBytes = 0;
  while (off + 8 <= wav.length) {
    const id = wav.toString("ascii", off, off + 4);
    const size = wav.readUInt32LE(off + 4);
    if (id === "fmt ") {
      channels = wav.readUInt16LE(off + 10);
      sampleRate = wav.readUInt32LE(off + 12);
    }
    if (id === "data") {
      dataStart = off + 8;
      dataBytes = size;
      break;
    }
    off += 8 + size + (size % 2);
  }
  measure("wav header" + tag, riff === "RIFF" && wave === "WAVE" && dataStart > 0 && sampleRate > 0, `${riff}/${wave}`, "", "downloaded file must be a real WAV with a data chunk");
  if (dataStart < 0 || sampleRate <= 0) return;

  const frames = dataBytes / (channels * 2);
  const seconds = frames / sampleRate;
  measure(
    "duration kept" + tag,
    Math.abs(seconds - orig.seconds) <= 0.5,
    Math.round(seconds * 10) / 10,
    "s",
    `source ${Math.round(orig.seconds * 10) / 10}s`,
  );

  // Peak after the guard: 16-bit samples.
  let peak = 0;
  for (let i = 0; i < frames * channels; i++) {
    const v = Math.abs(wav.readInt16LE(dataStart + i * 2)) / 32768;
    if (v > peak) peak = v;
  }
  const peakDb = 20 * Math.log10(peak);
  measure("peak under 0 dBFS" + tag, peakDb <= 0, Math.round(peakDb * 100) / 100, "dBFS", "anti-clip guard must keep the render out of clipping");

  // Same low-pass on the boosted data: the low end must actually be louder
  // than the source's — measurably, so the A/B alternation is audible —
  // but not so loud the boost collapsed into clipping mush.
  const a = 1 - Math.exp((-2 * Math.PI * 150) / sampleRate);
  const L = (i) => wav.readInt16LE(dataStart + (i * channels) * 2) / 32768;
  const R = (i) => (channels > 1 ? wav.readInt16LE(dataStart + (i * channels + 1) * 2) / 32768 : 0);
  let lp = 0, sum = 0, n = 0;
  for (let i = 0; i < frames; i += 4) {
    const v = (L(i) + R(i)) / 2;
    lp += a * (v - lp);
    sum += lp * lp;
    n++;
  }
  const lowDb = 10 * Math.log10(sum / n);
  const gain = lowDb - orig.lowDb;
  measure(
    "low end louder" + tag,
    gain >= 1.5 && gain <= 20,
    Math.round(gain * 10) / 10,
    "dB",
    `same 150 Hz low-pass on source (${Math.round(orig.lowDb * 10) / 10} dB) and this preset's render`,
  );
}

process.exit(checks.every(Boolean) ? 0 : 1);
