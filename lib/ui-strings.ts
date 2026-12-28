// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.
//
// The site's to write and extend: the starter ships it empty.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // chrome
  skipToContent: "Skip to content",
  navAria: "Main",
  menuLabel: "Menu",
  footerCopyright: "© 2026 Bass Booster",
  madeWithShipsite: "Made with ShipSite.ai",
  footerUpdated: "Updated",
  faqContactLead: "Still stuck?",
  faqContactLink: "Write to us",
  faqContactTail: "Every message reaches the people who build this tool.",

  // home hero: the comp's display line and short lede (approved design copy)
  displayLine: "A free browser bass booster: lift the low end of any MP3, WAV, FLAC or OGG — no upload, no watermark.",
  heroLede:
    "Drop a song in, boost its low end, hear it against the original — nothing leaves your browser.",

  // tool: panel and import
  panelTitle: "Boost bass",
  formatsLine: "MP3 · WAV · FLAC · OGG",
  chooseFile: "Add an audio file",
  dropHint: "or drop it here",
  fileInputAria: "Choose an audio file",
  changeFile: "Choose a different file",
  fileMetaLine: "{duration} · {size} · {format}",

  // tool: presets and controls
  presetsLabel: "Boost level",
  presetGentle: "Gentle · headphones",
  presetWarm: "Warm · home",
  presetStrong: "Strong · car",
  presetDeep: "Deep · subwoofer",
  presetExtreme: "Extreme",
  intensityLabel: "Boost intensity",
  cutoffLabel: "Bass frequency",
  anticlipLabel: "Anti-clipping guard",
  anticlipHint: "keeps heavy bass from distorting",
  guardOffWarn: "Without the guard, loud boosted passages distort.",

  // tool: start button states
  boostReady: "Boost bass",
  boostNotReady: "Add an audio file",
  boostWorking: "Boosting bass…",
  hintNotReady: "Pick a file to enable the boost.",
  readyHint: "Your file never leaves this page.",

  // tool: working state
  stageReading: "Reading file…",
  stageDecoding: "Decoding audio…",
  stageBoosting: "Boosting lows…",
  stageFinishing: "Finishing…",
  stageDemo: "Loading demo track…",
  workingHint: "Usually a few seconds — it runs on your device.",
  estimateLeft: "≈{seconds}s left",
  chipLoad: "Load",
  chipDecode: "Decode",
  chipBoost: "Boost",
  chipFinish: "Finish",
  jobStepsLabel: "Boosting steps",
  cancel: "Cancel",

  // tool: result
  play: "Play",
  pause: "Pause",
  playAriaBefore: "Play the original",
  playAriaAfter: "Play the boosted track",
  pauseAriaBefore: "Pause the original",
  pauseAriaAfter: "Pause the boosted track",
  sideBefore: "Before",
  sideAfter: "After",
  abNowBefore: "Now playing: the original",
  abNowAfter: "Now playing: the boosted track",
  abGroupLabel: "Compare before and after",
  waveformAria: "Boosted waveform — click to jump",
  waveformBeforeAria: "Original waveform — click to jump",
  metaLine: "+{db} dB · {hz} Hz · WAV · {size}",
  guardNote: "guard trimmed peaks by {db} dB",
  settingsChanged: "Settings changed — press “Boost bass” to hear the new settings.",
  abHint: "Hearing little difference? Phone and laptop speakers cannot reproduce the boosted lows — compare on headphones.",
  downloadWav: "Download WAV",
  downloadMp3: "Download MP3",
  mp3Encoding: "Encoding MP3…",
  mp3Error: "MP3 encoding failed — the WAV download still works, or press again.",
  downloadAria: "Download the boosted track as a WAV file",

  // tool: warnings and errors
  sizeWarn: "Big file ({size}) — this runs on your device and can take a minute on some machines.",
  errorEmpty: "That file is empty (0 KB). Pick an audio file with sound in it.",
  errorUnknownExt: "That's a .{ext} file — drop an MP3, WAV, FLAC or OGG file.",
  errorDecodeNamed: "This {fmt} file couldn't be decoded — it may be damaged, or in a variant this browser can't read.",
  errorDecodeGeneric: "That file couldn't be decoded as audio.",
  errorFormatsLine: "Bass Booster reads MP3, WAV, FLAC or OGG files.",
  errorJob: "Something went wrong while boosting. Your file never left this page — try again.",
  errorDemo: "The demo track couldn't download — the connection dropped or timed out. Check your connection and try again.",
  tryAgain: "Try again",

  // tool: sample, credit and saved settings
  demoAsk: "No file handy?",
  demoTry: "Try the demo track",
  demoCreditBefore: "Demo tracks: “Pamgaea”, “Electrodoodle” and “Crypto” by",
  demoArtist: "Kevin MacLeod",
  demoCreditAfter: "(incompetech.com), CC BY 4.0.",
  demoCreditShortBefore: "\"Pamgaea\" by",
  demoCreditShortAfter: ", CC BY 4.0",
  demoMore: "More demo tracks:",
  demoMoreAria: "Play the {title} demo",
  shareLead: "Happy with the result?",
  shareAction: "Share this tool",
  shareCopied: "Link copied",
  shareText: "I boosted a track's bass in my browser with Bass Booster — free, no upload, no sign-up.",
  madeWith: "Made with",
  madeWithAria: "Back to the Bass Booster home page",
  pickInDialog: "Pick a song in the dialog…",
  pickingHint: "The file dialog just opened — choose your song there. Nothing is uploaded.",
  savedCleared: "Saved settings cleared.",
  resetSaved: "Reset saved settings",

  // contact form
  formTitle: "Send a message",
  emailLabel: "Your email",
  emailPlaceholder: "you@example.com",
  messageLabel: "Your message",
  messagePlaceholder: "What happened, and with which file?",
  send: "Send message",
  sending: "Sending…",
  sentOk: "Thanks — your message is saved. We read every message and reply by email.",
  sentError: "That didn't send. Check your connection and try again.",
  invalidEmail: "Enter a valid email address so we can reply.",
  emptyMessage: "Write a short message first.",

  // inner pages
  nameLabel: "Your name (optional)",
  namePlaceholder: "Name",
  faqHeading: "Common questions",

  // page figures (alt text and captions the pages render beside their copy)
  figureWorkflowAlt: "Hands working on a laptop with a phone beside them, seen from above.",
  figureWorkflowCaption: "The whole job runs in a browser tab: open the page, drop a song, download the boosted file.",
  figureLocalAlt: "A listener at home in over-ear headphones, holding one earcup.",
  figureLocalCaption: "Boosted at home, checked on headphones — the file never left the listener's device.",
  figureFormatsAlt: "A 3.5 mm audio jack plug and adapter on a dark wooden desk.",
  figureFormatsCaption: "The formats stereos and laptops actually take: MP3, WAV, FLAC or OGG in, WAV out.",
  figureWorkflowDiagramAlt: "Four-step flow diagram: choose a song, drop it in, set the boost, download the WAV.",
  figureWorkflowDiagramCaption: "The four steps from song to boosted WAV, drawn end to end.",
  figureFormatsBadgesAlt: "Badges for the MP3, WAV, FLAC and OGG audio formats.",
  figureFormatsBadgesCaption: "The four file formats Bass Booster reads, with WAV as the export.",
  figureEqCurveAlt: "Line chart of an EQ curve lifting the low end below 250 Hz while the mids and highs stay flat.",
  figureEqCurveCaption: "What the boost does to the curve: gain below the chosen bass frequency, mids untouched.",
  figureSpectrumAlt: "Two spectrum bars compared: a thin low end before the boost, a taller low end after it.",
  figureSpectrumCaption: "Before and after on the spectrum: only the bass band grows taller.",
  figureBassRangeChartAlt: "Bar chart of bass frequency ranges: sub-bass to 60 Hz, bass to 150 Hz, upper bass to 250 Hz.",
  figureBassRangeChartCaption: "Where each kind of bass lives, from sub-bass up to the upper bass band.",
  figurePresetCompareAlt: "Five preset panels side by side — Gentle, Warm, Strong, Deep and Extreme — each showing the boosted EQ curve for its dB gain and bass cutoff, with the scene it suits.",
  figurePresetCompareCaption: "What each one-tap preset sets: Gentle +6 dB/90 Hz, Warm +6/120, Strong +10/150, Deep +14/80, Extreme +18/120 — every value a slider can still fine-tune.",
  figureClippingGuardAlt: "Two waveform panels compared: the boosted signal without the guard has flat-cut peaks at the ceiling, while the guard-on version keeps smooth rounded peaks inside it.",
  figureClippingGuardCaption: "The same boost either way: untick the prevent-clipping guard and the tallest peaks are flat-cut into distortion; leave it on and they are pulled back inside the ceiling.",
  upgradeAsk: "Pro, $5 a month: your files render on our cloud lane in seconds, batches of up to 10 files, files up to 2 GB, 30 days of render history.",
  upgradeBuy: "Go Pro — $5/month",
  upgradeSee: "See Pro pricing",
  passActive: "Pro active — cloud rendering, batches and big files on every boost.",
  freeSampleLead: "Want to hear a finished boost first?",
  freeSampleAction: "Download a free boosted sample (20 s)",
  freeSampleAria: "Download a free 20-second bass-boosted sample as an MP3 file",
  contactFigureAlt: "A study desk at night under a clip lamp, with an open notebook.",
  contactFigureCaption: "Read by a person, answered by email.",
  chooseAnother: "Boost another song",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {
};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
