#!/usr/bin/env node
// The site's own real-use test. Runs the tool the way a visitor does —
// the real full-size fixture first, then every control, playback, seek,
// A/B, download — on a 1440x900 desktop and a 390 phone context, plus the
// contact form and the header/footer links. Prints one VERIFY_LIVE line
// and exits non-zero when anything failed.
import { chromium, webkit } from "playwright";
import { readFileSync, writeFileSync, mkdirSync, statSync } from "fs";
import path from "path";

const URL_ = process.env.SHIPSITE_URL || "http://127.0.0.1:8799";
const BROWSER = process.env.SHIPSITE_BROWSER || "chromium";
const IS_WEBKIT = BROWSER === "webkit";
mkdirSync(".cache/verify", { recursive: true });

const out = { controls: [], downloads: [], realInput: [], overflow: [], consoleErrors: [], failedRequests: [] };
const fails = [];
const note = (name, ok, detail) => {
  out.controls.push({ name, ok: !!ok, detail: String(detail).slice(0, 140) });
  if (!ok) fails.push(`${name}: ${detail}`);
};
const PANEL = '[data-tool="bass-boost"]';
const SUCCESS = `${PANEL}[data-state="success"]`;

// The platform's real fixture (a complete song), when provided.
let fixture = null;
if (process.env.SHIPSITE_FIXTURES) {
  try {
    const manifest = JSON.parse(readFileSync(process.env.SHIPSITE_FIXTURES, "utf8"));
    const a = (manifest.assignments || []).find((x) => x.tool === "bass-boost");
    if (a) {
      const fx = manifest.fixtures[a.fixture];
      fixture = { id: a.fixture, path: path.join(process.cwd(), manifest.dir, fx.file) };
    }
  } catch (e) {
    note("fixtures manifest", false, String(e));
  }
}

function wire(page) {
  page.on("console", (msg) => {
    const t = msg.text();
    if (msg.type() === "error" && !/Report Only|report-only|delivered in report-only/i.test(t)) {
      out.consoleErrors.push(t.slice(0, 200));
    }
  });
  page.on("requestfailed", (req) => {
    if (req.url().startsWith(URL_)) out.failedRequests.push(`FAILED ${req.url().slice(0, 160)}`);
  });
  page.on("response", (res) => {
    if (res.url().startsWith(URL_) && res.status() >= 400) {
      out.failedRequests.push(`${res.status()} ${res.url().slice(0, 160)}`);
    }
  });
}

const audioState = (page) =>
  page.evaluate(() => {
    const a = document.querySelector("audio");
    return a ? { paused: a.paused, t: a.currentTime, src: a.currentSrc.length } : null;
  });

const waitSuccess = (page, ms = 300000) =>
  page.waitForSelector(SUCCESS, { timeout: ms, state: "attached" });

async function boostVia(page, loadInput, { auto = false } = {}) {
  await page.waitForSelector(PANEL, { timeout: 30000 });
  const t0 = Date.now();
  if (!auto) {
    const primary = page.locator(`${PANEL} button.primary`).first();
    note("primary not ready", (await primary.getAttribute("aria-disabled")) === "true",
      await primary.innerText().catch(() => "?"));
    await loadInput();
    // the tool stays in its idle state with the file meta shown until the
    // visitor presses Boost, so readiness is the fileinfo line, not a state
    await page.waitForSelector(`${PANEL} .fileinfo`, { timeout: 180000 });
    const preMeta = await page.locator(`${PANEL} .fileinfo`).innerText().catch(() => "");
    note("file meta shown before processing", /\d+\s*:\s*\d\d/.test(preMeta) && /MP3/i.test(preMeta) && /MB/i.test(preMeta),
      preMeta.replace(/\n/g, " ").slice(0, 90));
    const ready = await primary.getAttribute("aria-disabled");
    note("primary ready after file", ready === null || ready === "false",
      `aria-disabled=${ready}, label="${(await primary.innerText()).trim()}"`);
    await primary.click();
    await page.waitForSelector(`${PANEL}[data-state="working"] .stage`, { timeout: 20000 });
  } else {
    // the demo track boosts itself: decode and render run without a click,
    // so only the working phase and the result are asserted here
    await loadInput();
    await page
      .waitForSelector(`${PANEL}[data-state="working"] .stage`, { timeout: 5000 })
      .then(async () => {
        note("working state shown", true,
          (await page.locator(`${PANEL} .stage`).innerText()).slice(0, 80));
        note("progress bar shown",
          await page.locator(`${PANEL} [role="progressbar"]`).isVisible(), "progressbar");
      })
      .catch(() => {});
  }
  note("progress bar shown", await page.locator(`${PANEL} [role="progressbar"]`).isVisible(), "progressbar");
  await waitSuccess(page);
  const meta = await page.locator(`${PANEL} .meta[data-tool-output]`).innerText();
  note("result meta", /\bdB\b/.test(meta) && /Hz/.test(meta) && /WAV/i.test(meta), meta.slice(0, 100));
  return (Date.now() - t0) / 1000;
}

async function runToolControls(page, tag) {
  // play / pause, twice through the toggle
  for (let round = 0; round < 2; round++) {
    const before = await audioState(page);
    await page.locator(`${PANEL} .playbtn`).click();
    await page.waitForTimeout(700);
    const mid = await audioState(page);
    const labelWhilePlaying = await page.locator(`${PANEL} .playbtn`).innerText();
    const moving = mid && before ? mid.t > before.t + 0.15 : !!mid && !mid.paused;
    note(`${tag} play ${round + 1}`, !!mid && !mid.paused && (moving || labelWhilePlaying.toLowerCase().includes("pause")),
      `paused=${mid?.paused} t=${mid?.t?.toFixed(1)} label="${labelWhilePlaying}"`);
    await page.locator(`${PANEL} .playbtn`).click();
    await page.waitForTimeout(300);
    const stopped = await audioState(page);
    note(`${tag} pause ${round + 1}`, !!stopped && stopped.paused, `paused=${stopped?.paused} t=${stopped?.t?.toFixed(1)}`);
  }
  // seek by mouse on the waveform display, then by keyboard
  const display = page.locator(`${PANEL} .display`);
  const box = await display.boundingBox();
  await display.click({ position: { x: box.width * 0.6, y: box.height / 2 } });
  await page.waitForTimeout(400);
  const afterClick = await audioState(page);
  note(`${tag} seek mouse`, !!afterClick && afterClick.t > 5, `t=${afterClick?.t?.toFixed(1)}s`);
  await display.focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(300);
  const afterKey = await audioState(page);
  note(`${tag} seek keyboard`, afterKey && afterClick ? afterKey.t >= afterClick.t : false,
    `t=${afterClick?.t?.toFixed(1)} -> ${afterKey?.t?.toFixed(1)}s`);
  // A/B switch keeps position and flips state — and really alternates the
  // two sources: Before must play the original file's blob, After the
  // boosted render's blob, and playback must continue through the swap
  // (orq_r12ggq915r: the display changed while the sound did not follow).
  // The tool restores the position when the other buffer's metadata has
  // loaded, so wait for that restore to land before reading the position.
  const fullState = (page) =>
    page.evaluate(() => {
      const tool = document.querySelector('[data-tool="bass-boost"]');
      const a = document.querySelector('[data-tool="bass-boost"] audio');
      const side = (name) => tool?.querySelector(`[data-ab-toggle="${name}"]`)?.getAttribute("aria-pressed") ?? null;
      return a && tool
        ? {
            src: a.currentSrc,
            t: a.currentTime,
            paused: a.paused,
            beforePressed: side("before"),
            afterPressed: side("after"),
            dataSide: tool.getAttribute("data-ab-side"),
          }
        : null;
    });
  const startState = await fullState(page);
  await page.locator(`${PANEL} .playbtn`).click();
  await page.waitForTimeout(600);
  const playState = await fullState(page);
  note(`${tag} plays before A/B`, !!playState && !playState.paused, `paused=${playState?.paused} t=${playState?.t?.toFixed(1)}`);
  await page.locator(`${PANEL} [data-ab-toggle="before"]`).click();
  await page
    .waitForFunction(
      (prev) => {
        const a = document.querySelector('[data-tool="bass-boost"] audio');
        return !!a && !!a.currentSrc && a.currentSrc !== prev;
      },
      startState?.src ?? "",
      { timeout: 5000 },
    )
    .catch(() => {});
  await page
    .waitForFunction(
      (t) => {
        const a = document.querySelector('[data-tool="bass-boost"] audio');
        return !!a && Math.abs(a.currentTime - t) < 1.5;
      },
      startState?.t ?? 0,
      { timeout: 5000 },
    )
    .catch(() => {});
  const beforeSide = await fullState(page);
  const kept = beforeSide && startState ? Math.abs(beforeSide.t - startState.t) < 1.5 : false;
  note(
    `${tag} A/B switch`,
    !!beforeSide &&
      !!startState &&
      beforeSide.src !== startState.src &&
      beforeSide.beforePressed === "true" &&
      beforeSide.afterPressed === "false" &&
      beforeSide.paused === false &&
      kept,
    `source changed=${beforeSide?.src !== startState?.src} before=${beforeSide?.beforePressed} after=${beforeSide?.afterPressed} still playing=${beforeSide ? !beforeSide.paused : null} t ${startState?.t?.toFixed(1)}->${beforeSide?.t?.toFixed(1)}`,
  );
  await page.locator(`${PANEL} [data-ab-toggle="after"]`).click();
  await page
    .waitForFunction(
      (prev) => {
        const a = document.querySelector('[data-tool="bass-boost"] audio');
        return !!a && a.currentSrc === prev;
      },
      startState?.src ?? "",
      { timeout: 5000 },
    )
    .catch(() => {});
  const backState = await fullState(page);
  note(
    `${tag} A/B back`,
    !!backState && backState.afterPressed === "true" && backState.src === startState?.src,
    `after=${backState?.afterPressed} source back=${backState?.src === startState?.src}`,
  );
}

async function checkOverflow(browser, width, height, tag) {
  for (const route of ["/", "/contact/", "/privacy/", "/terms/"]) {
    const p = await browser.newPage({ viewport: { width, height } });
    await p.goto(`${URL_}${route}`, { waitUntil: "load" });
    const sw = await p.evaluate(() => document.documentElement.scrollWidth);
    if (sw > width + 1) {
      out.overflow.push(`${route}@${width}:${sw}px`);
      fails.push(`overflow ${route}@${width}: ${sw}px`);
    }
    await p.close();
  }
  note(`no horizontal overflow (${tag})`, true, out.overflow.length === 0 ? "all 4 routes" : `${out.overflow.length} overflow`);
}

async function desktop(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  wire(page);
  await page.goto(`${URL_}/`, { waitUntil: "networkidle" });

  // --- real full-size song first (verify_live supplies it through
  // SHIPSITE_FIXTURES); without it, the bundled demo track rehearses the
  // same decode -> boost -> result path at real audio size ---
  let seconds = null;
  if (fixture) {
    seconds = await boostVia(page, () =>
      page.setInputFiles('input[data-tool-input="source"]', fixture.path));
    // the file meta itself is noted inside boostVia, read before the click:
    // after the boost the success view has replaced that line
    out.realInput.push({ tool: "bass-boost", fixtures: [fixture.id || fixture.file], ok: true, finished: true,
      seconds: Math.round(seconds), detail: "song boosted locally, WAV result offered" });
  } else {
    seconds = await boostVia(page, async () => {
      await page.locator(".demo-line a[data-shipsite-example][href='#try-demo']", { hasText: /demo track/i }).first().click();
    }, { auto: true });
  }

  // --- whole loop inside the first desktop screen after the run ---
  const loop = await page.evaluate(() => {
    const bottoms = {};
    const pick = (name, el) => { if (el) bottoms[name] = Math.round(el.getBoundingClientRect().bottom); };
    pick("panel", document.querySelector('[data-tool="bass-boost"]'));
    pick("fileinfo", document.querySelector(".fileinfo"));
    pick("download", document.querySelector('[data-download="wav"]'));
    pick("meta", document.querySelector(".meta[data-tool-output]"));
    return bottoms;
  });
  const over = Object.entries(loop).filter(([, v]) => v > 900);
  note("desktop loop fits 1440x900", over.length === 0, JSON.stringify(loop));

  await runToolControls(page, "desktop");

  // --- settings persistence in this browser ---
  await page.locator('input[data-tool-input="intensity"]').fill("12");
  const shown = await page.locator(`${PANEL}`).innerText();
  note("intensity follows slider", /\+12 dB/.test(shown), "set 12 via slider");
  await page.reload({ waitUntil: "networkidle" });
  const restored = await page.locator('input[data-tool-input="intensity"]').inputValue();
  note("settings remembered", restored === "12", `intensity after reload = ${restored}`);
  await page.locator(".tool-extras button", { hasText: /reset/i }).first().click();
  const cleared = await page.locator('input[data-tool-input="intensity"]').inputValue();
  note("settings clearable", cleared === "6", `intensity after reset = ${cleared}`);

  // --- download the real result ---
  await page.locator(".demo-line a[data-shipsite-example][href='#try-demo']", { hasText: /demo track/i }).first().click();
  await waitSuccess(page, 240000);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-download="wav"]').click(),
  ]);
  const wavPath = ".cache/verify/boosted.wav";
  await download.saveAs(path.join(process.cwd(), wavPath));
  const head = readFileSync(wavPath).subarray(0, 4).toString("ascii");
  const bytes = statSync(wavPath).size;
  note("download opens", head === "RIFF" && bytes > 1000000, `${head}/WAVE, ${bytes} bytes`);
  out.downloads.push({ name: "wav", ok: head === "RIFF" && bytes > 1000000, type: "RIFF/WAVE", bytes });

  // --- a non-audio file is refused with a named error, never silently ---
  const bad = path.join(process.cwd(), ".cache/verify/not-audio.txt");
  writeFileSync(bad, "this is not an audio file");
  await page.setInputFiles('input[data-tool-input="source"]', bad);
  await page.waitForSelector(`${PANEL}[data-state="error"]`, { timeout: 30000 });
  const errText = await page.locator(`${PANEL} [data-tool-error]`).innerText();
  note("non-audio refused clearly", /\.txt/i.test(errText) || /audio/i.test(errText), errText.slice(0, 90));
  await page.locator(`${PANEL} button`, { hasText: /try again/i }).first().click();
  await page.waitForSelector(`${PANEL}[data-state="idle"]`, { timeout: 5000 });
  const dzBack = await page.getByText(/choose an audio file|drop it here/i).first().isVisible();
  const errGone = (await page.locator(`${PANEL} [data-tool-error]`).count()) === 0;
  note("error recovers", dzBack && errGone, dzBack && errGone ? "back to the empty drop zone" : "still in the error state");

  // --- contact form (retry once: a transient network stall must not fail the run) ---
  const sendContact = async () => {
    await page.goto(`${URL_}/contact/`, { waitUntil: "networkidle" });
    await page.locator('input[name="email"]').fill("verify-live@example.com");
    await page.locator('textarea[name="message"]').fill("verify-live smoke message — please ignore");
    await page.locator('form[data-shipsite-contact] button[type="submit"]').click();
    await page.waitForFunction(() => {
      const el = document.querySelector("[data-shipsite-status]");
      return el && el.textContent.trim().length > 0 && !/sending/i.test(el.textContent);
    }, { timeout: 45000 });
    return page.locator("[data-shipsite-status]").innerText();
  };
  let status = "";
  try {
    status = await sendContact();
  } catch {
    status = await sendContact();
  }
  note("contact form stores", /saved|thanks|sent/i.test(status) && !/fail|error/i.test(status), status.slice(0, 90));

  // --- header/footer reachability + active state ---
  for (const [route, mark] of [["/contact/", /contact/i], ["/privacy/", /privacy/i], ["/terms/", /terms/i]]) {
    await page.goto(`${URL_}${route}`, { waitUntil: "load" });
    const h1 = await page.locator("h1").first().innerText();
    const active = await page.evaluate((r) => {
      const links = [
        ...document.querySelectorAll(
          `header a[href="${r}"], header a[href="${r.replace(/\/$/, "")}"], footer a[href="${r}"], footer a[href="${r.replace(/\/$/, "")}"]`,
        ),
      ];
      if (!links.length) return "missing-link";
      return links.some((a) => a.getAttribute("aria-current") === "page") ? "page" : "unmarked";
    }, route);
    note(`nav ${route}`, mark.test(h1) && active === "page", `h1="${h1.slice(0, 50)}" aria-current=${active}`);
    const footerHas = await page.evaluate((r) => !!document.querySelector(`footer a[href="${r}"]`), route);
    note(`footer link ${route}`, footerHas, footerHas ? "present" : "missing");
  }
  await ctx.close();
}

async function phone(browser) {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await ctx.newPage();
  wire(page);
  await page.addInitScript(() => { delete Navigator.prototype.gpu; });
  await page.goto(`${URL_}/`, { waitUntil: "networkidle" });
  const drop = await page.getByText("or drop it here").first().boundingBox();
  note("phone first action in upper half", !!drop && drop.y < 422, `drop zone y=${drop?.y}`);
  // core job on the phone, via the site's demo track (short cut of the real input)
  await page.locator(".demo-line a[data-shipsite-example][href='#try-demo']", { hasText: /demo track/i }).first().click();
  await waitSuccess(page, 240000);
  const meta = await page.locator(`${PANEL} .meta[data-tool-output]`).innerText();
  note("phone result", /\bdB\b/.test(meta), meta.slice(0, 60));
  await runToolControls(page, "phone");
  const dl = page.locator('[data-download="wav"]');
  const dlBox = await dl.boundingBox();
  note("phone download visible", !!dlBox, dlBox ? `y=${Math.round(dlBox.y)}` : "not visible");
  await ctx.close();
}

async function webkitRun(engine) {
  const browser = await engine.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  wire(page);
  await page.goto(`${URL_}/`, { waitUntil: "load" });
  await page.locator(".demo-line a[data-shipsite-example][href='#try-demo']", { hasText: /demo track/i }).first().click();
  await waitSuccess(page, 240000);
  const meta = await page.locator(`${PANEL} .meta[data-tool-output]`).innerText();
  note("webkit core job", /\bdB\b/.test(meta), meta.slice(0, 60));
  const before = await audioState(page);
  await page.locator(`${PANEL} .playbtn`).click();
  await page.waitForTimeout(700);
  const mid = await audioState(page);
  note("webkit play", !!mid && !mid.paused, `paused=${mid?.paused}`);
  await page.locator(`${PANEL} .playbtn`).click();
  const stopped = await audioState(page);
  note("webkit pause", !!stopped && stopped.paused, `paused=${stopped?.paused}`);
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator('[data-download="wav"]').click(),
  ]);
  const wp = ".cache/verify/boosted-webkit.wav";
  await download.saveAs(path.join(process.cwd(), wp));
  const head = readFileSync(wp).subarray(0, 4).toString("ascii");
  note("webkit download", head === "RIFF", `${head}, ${statSync(wp).size} bytes`);
  out.downloads.push({ name: "wav-webkit", ok: head === "RIFF", type: "RIFF/WAVE", bytes: statSync(wp).size });
  const sw = await page.evaluate(() => document.documentElement.scrollWidth);
  note("webkit no overflow", sw <= 1441, `scrollWidth=${sw}`);
  await ctx.close();
  await browser.close();
}

const engine = IS_WEBKIT ? webkit : await chromium.launch();
if (IS_WEBKIT) {
  await webkitRun(engine);
} else {
  await desktop(engine);
  await phone(engine);
  await checkOverflow(engine, 1440, 900, "desktop");
  await checkOverflow(engine, 390, 844, "phone");
}
if (!IS_WEBKIT) await engine.close(); // webkit's browser is closed inside webkitRun()

out.consoleErrors = [...new Set(out.consoleErrors)].slice(0, 10);
out.failedRequests = [...new Set(out.failedRequests)].slice(0, 10);
if (out.consoleErrors.length) fails.push(`console errors: ${out.consoleErrors[0]}`);
if (out.failedRequests.length) fails.push(`failed requests: ${out.failedRequests[0]}`);
console.log("VERIFY_LIVE " + JSON.stringify(out));
process.exit(fails.length ? 1 : 0);
