// Server-only trial_task settlement for this project's measurement policy.
//
// One row per logical boost job is written by the Worker itself into the
// existing shipsite_events table, keyed
//   id = "evs_" + first 16 lowercase hex of SHA-256 of the UTF-8 JSON array
//        ["trial_task", projectId, stableJobId]
// with INSERT OR IGNORE, so a replayed beacon or a duplicated callback can
// never add a second row for the same job. Browsers cannot write this event:
// /api/_site/events rejects the name outright (site-api.mjs), and the rows
// here are derived from the site's existing completion reporting plus what
// the server itself can verify.
//
// Field rules of the policy:
//   access       free/paid from the actual entitlement reserved (a granted
//                pass or pack row), never inferred from the lane, the page's
//                claims, a price or the visitor's current plan.
//   outcome      "ok" only for a usable delivery (the export beacon for the
//                job); "error" for a job that failed; a completion that has
//                not delivered yet stays null until delivery or failure.
//   cost_micros  actual total USD millionths incl. retries: processing is
//                in-browser, so the true cost is 0, not unknown.
//   allowance    the free limit per 30 days; this tool configures none, so
//                it stays null, and hit is always 0.
//   covered_from measurement under this policy is continuous and complete
//                only from this deploy onward.
// Unknowns stay null. Excluded: QA probes (they mark themselves with the
// platform's x-shipsite-qa-visit header) and sample runs (the demo-track
// jobs report demo: true). The owner's own browser carries no marker, so
// their manual runs are counted like any visitor's — a known gap, reported
// as such rather than guessed away.

import { passForRequest } from "./payments.mjs";

const COVERED_FROM = "2026-12-26T00:00:00Z";

async function trialTaskId(projectId, jobId) {
  const bytes = new TextEncoder().encode(JSON.stringify(["trial_task", projectId, jobId]));
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return `evs_${hex.slice(0, 16)}`;
}

export async function settleTrialTask(env, request, name, props, ctx) {
  if (!env.DB || !env.SHIPSITE_PROJECT_ID) return;
  if (name !== "task_complete" && name !== "task_error" && name !== "export") return;
  if (request.headers.get("x-shipsite-qa-visit")) return;
  if (props?.demo === true) return;
  const jobId = typeof props?.job_id === "string" ? props.job_id : "";
  if (!/^[a-f0-9-]{8,64}$/i.test(jobId)) return;

  const outcome = name === "export" ? "ok" : name === "task_error" ? "error" : null;
  let pass = null;
  try {
    pass = (await passForRequest(env, request)) || null;
  } catch {
    pass = null;
  }
  const occurredAt = new Date().toISOString();
  const propsJson = JSON.stringify({
    name: "trial_task",
    project_id: env.SHIPSITE_PROJECT_ID,
    job_id: jobId,
    access: pass ? "paid" : "free",
    tier: pass?.tier ?? null,
    outcome,
    cost_micros: 0,
    allowance: null,
    hit: 0,
    covered_from: COVERED_FROM,
    occurred_at: occurredAt,
  });
  const id = await trialTaskId(env.SHIPSITE_PROJECT_ID, jobId);
  const inserted = await env.DB
    .prepare(
      "INSERT OR IGNORE INTO shipsite_events (id, name, path, props, occurred_at) VALUES (?, 'trial_task', '/', ?, ?)",
    )
    .bind(id, propsJson, occurredAt)
    .run();
  // A completion that later delivers upgrades its own outcome to "ok"; the
  // keyed id makes every later delivery a no-op for an already-settled row.
  if (outcome === "ok" && (inserted?.meta?.changes ?? 0) === 0) {
    await env.DB.prepare("UPDATE shipsite_events SET props = ? WHERE id = ? AND name = 'trial_task'").bind(propsJson, id).run();
  }
}
