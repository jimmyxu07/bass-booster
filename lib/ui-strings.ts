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
  footerUpdated: "Updated",
  faqContactLead: "Still stuck?",
  faqContactLink: "Write to us",
  faqContactTail: "Every message reaches the people who build this tool.",

  // home hero: the comp's display line and short lede (approved design copy)
  displayLine: "Bass Booster: feel the low end, keep the song.",
  heroLede:
    "Drop a song in, boost its low end, hear it against the original — nothing leaves your browser.",

  // tool: panel and import
  panelTitle: "Boost bass",
  formatsLine: "MP3, WAV, FLAC and OGG",
  chooseFile: "Choose file",
  dropTitle: "Drop your song here",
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
  anticlipLabel: "Anti-clipping protection",
  anticlipHint: "keeps heavy bass from distorting",
  guardOffWarn: "Without the guard, loud boosted passages distort.",

  // tool: start button states
  boostReady: "Boost bass",
  boostNotReady: "Choose an audio file first",
  boostWorking: "Boosting bass…",
  hintNotReady: "Pick a file to enable the boost.",
  readyHint: "Your file never leaves your device — everything runs in this browser.",

  // tool: working state
  stageReading: "Reading file…",
  stageDecoding: "Decoding audio…",
  stageBoosting: "Boosting bass…",
  stageBoostingDetail: "Boosting bass (+{db} dB at {hz} Hz)…",
  stageFinishing: "Writing WAV…",
  stageDemo: "Loading demo track…",
  workingHint: "Usually a few seconds — it runs on your device.",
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
  playingBefore: "Playing before",
  playingAfter: "Playing after",
  abGroupLabel: "Compare before and after",
  waveformAria: "Boosted waveform — click to jump",
  waveformBeforeAria: "Original waveform — click to jump",
  metaLine: "+{db} dB · {hz} Hz · WAV · {size}",
  guardNote: "guard lowered level by {db} dB",
  settingsChanged: "Settings changed — press “Boost bass” to hear the new settings.",
  abHint: "Hearing little difference? Phone and laptop speakers cannot reproduce the boosted lows — compare on headphones.",
  downloadWav: "Download boosted WAV",
  downloadAria: "Download the boosted track as a WAV file",

  // tool: warnings and errors
  sizeWarn: "Big file ({size}) — this runs on your device and can take a minute on some machines.",
  errorEmpty: "That file is empty (0 KB). Pick an audio file with sound in it.",
  errorUnknownExt: "That's a .{ext} file — drop an MP3, WAV, FLAC or OGG file.",
  errorDecodeNamed: "This {fmt} file couldn't be decoded — it may be damaged, or in a variant this browser can't read.",
  errorDecodeGeneric: "That file couldn't be decoded as audio.",
  errorFormatsLine: "Bass Booster reads MP3, WAV, FLAC or OGG files.",
  errorJob: "Something went wrong while boosting. Your file never left this page — try again.",
  tryAgain: "Try again",

  // tool: sample, credit and saved settings
  demoAsk: "No file handy?",
  demoTry: "Try the demo track",
  demoCreditBefore: "Demo track: “Pamgaea” by",
  demoArtist: "Kevin MacLeod",
  demoCreditAfter: "(incompetech.com), CC BY 4.0.",
  demoCreditShortBefore: "\"Pamgaea\" by",
  demoCreditShortAfter: ", CC BY 4.0",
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
  contactFigureAlt: "A study desk at night under a clip lamp, with an open notebook.",
  contactFigureCaption: "Read by a person, answered by email.",
  figureFlowDiagramAlt: "Diagram of the boost workflow: drop an audio file, boost the low end, compare before and after, download the WAV.",
  figureFlowDiagramCaption: "Four steps, one page: drop a file, boost its lows, flip between before and after, save the WAV.",
  figureEqCurveAlt: "Diagram of a low-shelf EQ curve: the gain rises by the boost amount below the chosen bass frequency and stays flat above it.",
  figureEqCurveCaption: "A low-shelf lift: everything under the cutoff frequency gains the set decibels; the rest of the song keeps its balance.",
  figureSpectrumAlt: "Two low-frequency spectrum charts compared: before the boost the low end sits low; after, the same end is raised.",
  figureSpectrumCaption: "Before and after, seen: the boost lifts the low end under the cutoff; mids and highs stay where they were.",
  figureBadgesAlt: "Format badges for MP3, WAV, FLAC and OGG, the audio files the tool reads.",
  figureBadgesCaption: "MP3, WAV, FLAC and OGG in; a WAV file out. The file never leaves your browser.",
  figureBassRangeAlt: "Chart of the low-frequency range: sub-bass from 20 to 60 hertz, bass from 60 to 250 hertz, then the low mids above.",
  figureBassRangeCaption: "Where the tool works: sub-bass (20–60 Hz) and bass (60–250 Hz); the frequency slider sets the shelf's edge inside them.",
  chooseAnother: "Boost another song",
  anticlipOn: "On (recommended)",
  anticlipOff: "Off",
  resultStatusLine: "Boosted at intensity {intensity}, {hz} Hz",
  errorNoFile: "Choose an audio file to boost first.",
  waveBeforeLabel: "Before — original",
  waveAfterLabel: "After — boosted",
  intensityHint: "0–24 dB of low-shelf gain",
  cutoffHint: "40–320 Hz shelf corner",
  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  billingNote: "Checkout runs on Stripe. Yearly billing saves about a third against the monthly price. Cancel any time.",
  tierBadge: "Most popular",
  pricePerMonth: "/month",
  priceBilledYearly: "billed {amount} yearly",
  priceSave: "save {pct}%",
  priceFreeNote: "free forever",
  priceMonthlyNote: "billed monthly · cancel any time",
  priceStudioNote: "monthly billing · cancel any time",
  ctaGetPro: "Get Pro",
  ctaGetStudio: "Get Studio",
  ctaStartFree: "Start free",
  faqListHeading: "Common questions",
  signinSkip: "Continue without an account",
  seekAria: "Jump to a moment in the track",
  signinGoogleAria: "Sign in with Google",
  figWorkflowAlt: "Hands working on a laptop in a small home studio",
  figWorkflowCaption: "The whole job runs on the device in front of you.",
  figCarAlt: "A car audio build with subwoofers in an open trunk",
  figCarCaption: "Where a lot of boosted songs end up playing.",
  figLocalAlt: "Someone listening on headphones at a desk",
  figLocalCaption: "A private listen: the file was processed here, not on a server.",
  figFormatsAlt: "Close-up of a 3.5 mm audio jack",
  figFormatsCaption: "MP3, WAV, FLAC and OGG in, WAV out.",
  figEqCurveAlt: "A frequency curve rising below the corner frequency, flat above it",
  figEqCurveCaption: "The low shelf the tool applies: gain below the corner, untouched above.",
  figSpectrumAlt: "Two spectrum strips; the boosted one is taller under 150 Hz",
  figSpectrumCaption: "Before and after at intensity 10: the lows rise, the rest stays put.",
  figBassRangeAlt: "A chart of the 20–250 Hz range with sub-bass and bass bands marked",
  figBassRangeCaption: "Where the tool works: sub-bass (20–60 Hz) and bass (60–250 Hz).",
  figDeskAlt: "A quiet desk with headphones, a notebook and a laptop",
  figDeskCaption: "Mail reaches a person who reads it the same day.",
  acctLoading: "Checking your account…",
  acctSignedOut: "You are signed out.",
  acctSignedOutBody: "Sign in to see your plan, invoices and synced presets.",
  acctFreeLine: "You are on the Free plan — every boost, preview and WAV download stays free.",
  acctPaidLine: "You are on the {plan} plan.",
  acctManageBilling: "Manage billing",
  acctSignOut: "Sign out",
  acctError: "Couldn’t load your account — check your connection and try again.",
  acctRetry: "Try again",

  // tool: intensity readout, result facts, share card (the site's own words)
  intensityDbValue: "+{db} dB",
  deviceTime: "Processed on your device in {s}s",
  resultMetaLine: "Boosted at intensity {db}, {hz} Hz",
  moreOptions: "More options",
  resultPlaceholderTitle: "Your boosted file takes shape here",
  resultPlaceholderBody:
    "Pick a file (or a sample below), choose a boost level, and press “Boost bass”. Nothing uploads — it all runs in this tab.",
  readyFileHint: "This is your file's low end right now. Press “Boost bass” to hear it lifted.",
  playLabel: "Play",
  pauseLabel: "Pause",
  boostAgain: "Boost bass again",
  resetSavedLabel: "Reset saved settings",
  shareMade: "made with Bass Booster",
  shareCopy: "Copy link",
  shareCopied: "Link copied",

  // tool: in-tool upgrade prompt (freemium conversion): one quiet line shown
  // once per finished boost, pointing at the paid tiers on /pricing/
  upsellBody: "Need MP3 320, FLAC or batch boosting? Pro and Studio add them — this WAV stays free.",
  upsellCta: "See Pro & Studio",
  upsellDismissAria: "Hide the upgrade note",

  // tool: sample library (P18/P25: real, credited, CC BY 4.0)
  samplesLabel: "Sample library:",
  sampleCinematic: "Impact Lento · cinematic",
  sampleElectro: "Electrodoodle · electro",
  sampleFunk: "Digital Lemonade · funk",
  sampleJazz: "George Street Shuffle · jazz",
  libraryCreditBefore: "Samples:",
  libraryCreditArtist: "Kevin MacLeod",
  libraryCreditAfter: "(incompetech.com), CC BY 4.0.",
  errorDemoLoad: "The demo track wouldn't load — check your connection and try again.",
  exampleQueued: "Loading “{name}” — the boost starts the moment it decodes.",

  // sell / sign-in not-ready states: with the owner's keys absent the controls
  // say coming soon — they never render a link that answers an error page.
  tierComingSoon: "Checkout is coming soon.",
  tierNotReadyNote:
    "The paid tiers are being wired up. The free tool needs no account — every boost, preview and WAV download is free right now.",
  signinComingSoon: "Google sign-in is coming soon.",
  signinNotReadyNote:
    "You don't need an account to boost bass: the free tool runs entirely in your browser, with no sign-up.",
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
