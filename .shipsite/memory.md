# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
_(none yet)_

## Open issues
- 2026-11-29 · bassbooster.online zone: GET bot_management and the http_request_firewall_custom ruleset answer 403 to the platform token (grant lacks Bot Management Write) — the AI-crawler openings (ai_bots_protection, ai_training/ai_s — why: Both reads refused with 403 on 2026-11-29, so per the brief nothing was written and no rule touched; a later run will hit the same 403 until the owner's grant changes. (from run_aca59aa2-747)

## Lessons
- 2026-12-01 · check_design 的「首屏对比前三」评审要求每个要点独立成条且以「（依据：…）」收尾；只认实际存在的 draft-render 编号（一次渲染 = render 1，其各时刻写作「draft-render 1 的 working/success 时刻」）；组件规范必须含 Secondary button / Text input / Slider 英文关键词条目，否则 components 检查不通过。 — why: 本轮三条 finding 均由此而来，改行拆分与补条目后 passes:true（run_dca2 后续设计轮）。 (from run_e8870a31-d5e-design)
- 2026-12-01 · The build check's add_page_link_missing / add_page_backlink_missing checks read each page's copy (content/*.json, rendered from it) — nav links and links hardcoded only in the page component don't count. When adding a pa (from run_d8799441-45f)
- 2026-12-01 · QA's content-site-fact-conflict check reads sentences that describe competitors ("Most upload your file to a server, process it there…") as the site's own claim and flags them against the site's value sentence ("nothing  — why: Turn-2 build check held 4 content-site-fact-conflict keys across /, /how-to-boost-bass/, /massively-bass-boost-mp3/ and /bass-booster/ from one sentence in content/bass-booster.json; rewriting that one paragraph cleared all four (run 1d82b-turn-3). (from run_dca2d61c-aa1)
- 2026-12-01 · BassBoosterTool: every async entry must set its busy state synchronously BEFORE the first await — loadDemo used to fetch the demo before any state change, so a press showed nothing for ~700 ms (owner finding). Pattern: + — why: QA measured zero visible change after the main-button press while work ran; a later run adding a new async path must repeat the pattern or the finding comes back. (from run_dca2d61c-aa1)
- 2026-12-01 · QA's funnel-events data line on this site requires the tool's failure paths to track task_error with short reason codes (empty_file, decode_failed, unsupported_format, boost_failed, demo_fetch_failed) via track() in Bass (from run_6755f883-722)
- 2026-11-30 · In app/globals.css the `.legal a` rule (specificity 0,1,1) overrides `.primary`'s `color: var(--accent-ink)` (0,1,0), so an `a.primary` CTA inside `article.legal` renders amber-on-amber (invisible label). Fixed with a `. — why: The first /massively-bass-boost-mp3/ build and /how-to-boost-bass/ both shipped CTA buttons with no visible label until this rule was added; only a screenshot caught it (computed color rgb(244,168,59) on the same background). (from run_80f9d3ea-e91)
- 2026-11-29 · worker.mjs canonicalRedirectFor moves a workers.dev host to the NEXT_PUBLIC_SITE_URL origin, and the fetch handler gates it on SHIPSITE_ENVIRONMENT === "production" only — a preview never leaves its own address, even whe (from run_a78654c7-d88)
- 2026-11-29 · worker.mjs canonicalRedirectFor (evaluated first in fetch) moves workers.dev hosts to the NEXT_PUBLIC_SITE_URL origin once the custom domain is bound; the production Worker's real NEXT_PUBLIC_SITE_URL is bound by the pla (from run_a78654c7-d88)
- 2026-11-29 · On this account a freshly created Worker's workers.dev hostname can stay NXDOMAIN from public DNS long after a successful deploy (the -dev Worker on 2026-11-29 never resolved while the same build served 200 on the previe — why: Two repair rounds were nearly spent re-deploying a working build because the dev hostname did not resolve; check_site_setup and direct probes of the deployed Workers are the real signal. (from run_aca59aa2-747)
- 2026-11-29 · The recipe design tokens live in two mirrors: components/native/recipe-styles.ts and the recipeCss string in lib/site-config.json — change both together; npm run build (prebuild) regenerates the hashed public/__shipsite/ — why: The token-cascade fix (—accent-ink retired to var(--on-accent)) had to be applied in both mirrors; editing one alone leaves them diverged and the stale literal reappears in the built sheet. (from run_25c68fa9-ce6)
- 2026-11-29 · content-keyword-placement gate matches the primary keyword as an exact contiguous word sequence in the <title>: articles and plurals break it ("How to Boost Bass in an Audio File" and "...Audio Files" both failed; "...Au — why: Two build-check rounds were spent on /how-to-boost-bass/ before the contiguous form matched; write new page titles with the keyword as an unbroken word sequence from the start. (from run_25c68fa9-ce6)
- 2026-11-29 · owner_request_met repro actions: assert-text takes {"contains":…} (not text/value), assert-count takes {"min":…} (min defaults 1; use min:0,max:0 for zero), assert-attr takes attr+equals, assert-box defaults inViewport:t — why: The repro validator rejects unknown/incomplete actions one at a time, so guessed field names burn a round trip each; the harness source sits readable on the runner. (from run_25c68fa9-ce6)
- 2026-11-29 · Header nav element uses className "site-nav", never "primary": the global .primary button class styled nav links cream-on-gold (~1.7:1) and failed axe contrast once a second nav link existed; at ≤640px plain nav links ar — why: Adding the guide's nav link surfaced the collision (new content pages add nav/footer links in lib/site-config.json; the rename lives in SiteChrome.tsx + 13 globals.css selectors). (from run_5959bacc-a6d)
- 2026-11-28 · 深色工具面板的控件边色用 #5a5140（不是 #3a3223），否则对表面底不到 3:1 被质检阻断；手机成功态结果必须替换面板内波形而不是堆叠在下方，否则主按钮被挤出 390 首屏。 — why: 首页首屏 render_draft 实测：控件边缘 1.1–1.3:1、手机成功态 Download 落在 1307px > 844px，均为阻断项；修复规则已写入契约"结果时刻与首屏纪律"。 (from run_40e21db6-a2e-design)
