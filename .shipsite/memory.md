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
_(none yet)_

## Lessons
- 2026-11-29 · owner_request_met repro actions: assert-text takes {"contains":…} (not text/value), assert-count takes {"min":…} (min defaults 1; use min:0,max:0 for zero), assert-attr takes attr+equals, assert-box defaults inViewport:t — why: The repro validator rejects unknown/incomplete actions one at a time, so guessed field names burn a round trip each; the harness source sits readable on the runner. (from run_25c68fa9-ce6)
- 2026-11-29 · Header nav element uses className "site-nav", never "primary": the global .primary button class styled nav links cream-on-gold (~1.7:1) and failed axe contrast once a second nav link existed; at ≤640px plain nav links ar — why: Adding the guide's nav link surfaced the collision (new content pages add nav/footer links in lib/site-config.json; the rename lives in SiteChrome.tsx + 13 globals.css selectors). (from run_5959bacc-a6d)
- 2026-11-28 · 深色工具面板的控件边色用 #5a5140（不是 #3a3223），否则对表面底不到 3:1 被质检阻断；手机成功态结果必须替换面板内波形而不是堆叠在下方，否则主按钮被挤出 390 首屏。 — why: 首页首屏 render_draft 实测：控件边缘 1.1–1.3:1、手机成功态 Download 落在 1307px > 844px，均为阻断项；修复规则已写入契约"结果时刻与首屏纪律"。 (from run_40e21db6-a2e-design)
