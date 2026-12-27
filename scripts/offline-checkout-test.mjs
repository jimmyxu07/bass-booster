// Offline checkout harness for this site's own sales rail (backend/payments.mjs).
//
//   node scripts/offline-checkout-test.mjs
//
// Reads the plan's offline-checkout.json. That contract declares
// offlineOnly: true and an EMPTY plans list, so this run asserts rejections
// only: no checkout may be created, unknown plans are refused, and the
// tier-to-product join refuses wrong billing periods and missing USD prices.
// Waffo is replaced by a mock provider that captures every GraphQL request;
// fetch is disabled, so the harness cannot reach the network. No credentials
// are read, no real store is queried, nothing is shipped to the site pages.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { PAY_TIERS, matchesTierProduct, waffoBillingPeriod, listStoreProducts } from "../backend/payments.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const spec = JSON.parse(
  readFileSync(path.join(root, ".shipsite/plan/offline-checkout.json"), "utf8"),
);

if (spec.offlineOnly !== true) {
  console.error("FAIL offline-checkout.json is not offlineOnly; refusing to run");
  process.exit(1);
}

// No network, ever: any fetch attempt fails the harness.
globalThis.fetch = async (input) => {
  throw new Error(`network disabled in offline harness: ${String(input)}`);
};

const captured = [];
const FIXTURE_STORE = "STO_offline_fixture";

const fixtures = [
  // The two contract products, exactly as the pricing contract states them.
  { id: "p_monthly_5", name: "Pro monthly", billingPeriod: "monthly", status: "ACTIVE",
    prices: [{ currency: "USD", priceInfo: { amount: 5 } }] },
  { id: "p_yearly_50", name: "Pro annual", billingPeriod: "yearly", status: "ACTIVE",
    prices: [{ currency: "USD", priceInfo: { amount: 50 } }] },
  // wrong_interval: right price, wrong period.
  { id: "p_yearly_5", name: "Pro yearly at monthly price", billingPeriod: "yearly", status: "ACTIVE",
    prices: [{ currency: "USD", priceInfo: { amount: 5 } }] },
  { id: "p_monthly_50", name: "Pro monthly at yearly price", billingPeriod: "monthly", status: "ACTIVE",
    prices: [{ currency: "USD", priceInfo: { amount: 50 } }] },
  // missing_price: no USD price at all, and an empty price list.
  { id: "p_no_usd", name: "Pro monthly, EUR only", billingPeriod: "monthly", status: "ACTIVE",
    prices: [{ currency: "EUR", priceInfo: { amount: 5 } }] },
  { id: "p_no_prices", name: "Pro monthly, no prices", billingPeriod: "monthly", status: "ACTIVE",
    prices: [] },
  // unknown_plan: a product that belongs to no tier in the contract.
  { id: "p_lifetime", name: "Lifetime pass", billingPeriod: "monthly", status: "ACTIVE",
    prices: [{ currency: "USD", priceInfo: { amount: 99 } }] },
];

const mockClient = {
  graphql: {
    query: async (request) => {
      captured.push(request);
      return { data: { subscriptionProducts: fixtures } };
    },
  },
};

let failures = 0;
function check(name, ok, detail = "") {
  if (ok) console.log(`PASS ${name}${detail ? ` — ${detail}` : ""}`);
  else {
    failures += 1;
    console.error(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}

// 1. The offline gate: plans is empty, so NO plan may enter checkout offline.
check(
  "offline gate: plans list is empty",
  Array.isArray(spec.plans) && spec.plans.length === 0,
  `plans=${JSON.stringify(spec.plans)}`,
);
const allowedOffline = Object.keys(PAY_TIERS).filter((id) => spec.plans.includes(id));
check(
  "offline gate: every plan is rejected with an empty plans list",
  allowedOffline.length === 0,
  `allowed=${JSON.stringify(allowedOffline)}`,
);
check(
  "offline gate: unknown_plan has no tier row at all",
  !("premium" in PAY_TIERS) && !("lifetime" in PAY_TIERS),
  `tiers=${Object.keys(PAY_TIERS).join(", ")}`,
);

// 2. Exact mapping of the contract tiers, on the real join function.
for (const [tierId, tier] of Object.entries(PAY_TIERS)) {
  const period = waffoBillingPeriod(tier.period);
  const exact = fixtures.find(
    (p) => p.billingPeriod === period && p.prices.some((pr) => pr.currency === "USD" && pr.priceInfo.amount * 100 === tier.priceCents),
  );
  check(
    `mapping: ${tierId} -> ${period} USD ${(tier.priceCents / 100).toFixed(2)}`,
    Boolean(exact) && matchesTierProduct(exact, tier),
    exact ? exact.id : "no fixture",
  );
  // No other fixture may satisfy this tier.
  const wrong = fixtures.filter((p) => p !== exact && matchesTierProduct(p, tier));
  check(`mapping: ${tierId} accepts nothing else`, wrong.length === 0, wrong.map((p) => p.id).join(", ") || "none");
}

// 3. Rejections: wrong_interval, missing_price, unknown_plan.
const pro = PAY_TIERS["pro"];
check("reject wrong_interval: yearly product at $5 never matches the monthly tier", !matchesTierProduct(fixtures[2], pro));
check("reject wrong_interval: monthly product at $50 never matches the annual tier", !matchesTierProduct(fixtures[3], PAY_TIERS["pro-annual"]));
check("reject missing_price: EUR-only product never matches", !matchesTierProduct(fixtures[4], pro));
check("reject missing_price: empty price list never matches", !matchesTierProduct(fixtures[5], pro));
const unknown = fixtures[6];
check(
  "reject unknown_plan: a product outside the contract matches no tier",
  Object.values(PAY_TIERS).every((tier) => !matchesTierProduct(unknown, tier)),
);

// A store lookup through the site's own listing code, against the mock
// provider: this is the one captured catalog query, read-only, fixture-scoped.
const listed = await listStoreProducts(mockClient, FIXTURE_STORE);
check("listing: the site's own listing code reads the mock provider", listed.length === fixtures.length, `${listed.length} products`);

// 4. The mock provider captured the requests; all read-only, fixture-scoped.
check("capture: exactly one catalog query was captured", captured.length === 1, `${captured.length} captured`);
check(
  "capture: the query is a read (no mutation) against the fixture store",
  captured.every((q) => !String(q.query).includes("mutation") && q.variables?.id === FIXTURE_STORE),
);

if (failures > 0) {
  console.error(`offline checkout harness: ${failures} failure(s)`);
  process.exit(1);
}
console.log("offline checkout harness: all checks passed (no network, mock provider only)");
