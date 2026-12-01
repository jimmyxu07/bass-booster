"use client";

import { useEffect, useState } from "react";
import { formatMessage, formatPrice, type UiStrings } from "@/lib/ui-strings";
import { InlineText } from "@/components/native/inline";

// The three tiers of the pricing contract (PRD §2.4): Free, Pro $5/mo or
// $39/yr, Studio $12/mo or $89/yr. The billing toggle switches the figures;
// each tier keeps its own checkout link either way.
type TierItem = { title: string; body: string };

const TIERS: { id: string; monthly: number; yearly: number; recommended?: boolean }[] = [
  { id: "free", monthly: 0, yearly: 0 },
  { id: "pro", monthly: 5, yearly: 39, recommended: true },
  { id: "studio", monthly: 12, yearly: 89 },
];

export default function TiersPanel({ items, uiStrings }: { items: TierItem[]; uiStrings: UiStrings }) {
  const [billing, setBilling] = useState<"monthly" | "yearly">("monthly");
  // A paid tier renders as a live checkout link only when the backend says the
  // sale can complete (GET /api/pay/plan → checkout_ready). Until the owner's
  // payment keys exist, the button shows at rest with a coming-soon note —
  // never a link that opens an error page.
  const [checkoutReady, setCheckoutReady] = useState(false);
  useEffect(() => {
    let alive = true;
    fetch("/api/pay/plan", { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { checkout_ready?: boolean } | null) => {
        if (alive && data?.checkout_ready) setCheckoutReady(true);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);
  const money = (v: number) => formatPrice(v, "USD", "en-US");

  return (
    <div>
      <div className="billing" role="group" aria-label="Billing period">
        <button type="button" aria-pressed={billing === "monthly"} onClick={() => setBilling("monthly")}>
          {uiStrings.billingMonthly}
        </button>
        <button type="button" aria-pressed={billing === "yearly"} onClick={() => setBilling("yearly")}>
          {uiStrings.billingYearly}
        </button>
      </div>

      <div className="tiers">
        {TIERS.map((tier, i) => {
          const item = items[i] ?? { title: tier.id, body: "" };
          const [name, ...tag] = item.title.split(" — ");
          const showYear = billing === "yearly" && tier.yearly > 0;
          const eq = Math.round((tier.yearly / 12) * 100) / 100;
          const save = Math.round((1 - tier.yearly / (tier.monthly * 12)) * 100);
          const href =
            tier.id === "free" ? "/" : `/api/pay/checkout?plan=${tier.id}&billing=${billing}`;
          const label =
            tier.id === "free"
              ? uiStrings.ctaStartFree
              : tier.id === "pro"
                ? uiStrings.ctaGetPro
                : uiStrings.ctaGetStudio;
          return (
            <div className={"tier" + (tier.recommended ? " tier-recommended" : "")} key={tier.id}>
              {tier.recommended ? <span className="tier-badge">{uiStrings.tierBadge}</span> : null}
              <h2 className="tier-name">{name}</h2>
              {tag.length ? <p className="tier-tagline">{tag.join(" — ")}</p> : null}
              <p className="price-row">
                <span className="price">{money(showYear ? eq : tier.monthly)}</span>
                {tier.monthly > 0 ? <span className="price-unit">{uiStrings.pricePerMonth}</span> : null}
              </p>
              {showYear ? (
                <p className="price-sub">
                  <span className="price-was">{money(tier.monthly * 12)}</span>
                  <span className="price-save">{formatMessage(uiStrings.priceSave, { pct: save })}</span>
                  <span className="price-note">
                    {formatMessage(uiStrings.priceBilledYearly, { amount: money(tier.yearly) })}
                  </span>
                </p>
              ) : (
                <p className="price-note">
                  {tier.monthly === 0
                  ? uiStrings.priceFreeNote
                  : tier.id === "studio"
                    ? uiStrings.priceStudioNote
                    : uiStrings.priceMonthlyNote}
                </p>
              )}
              <p className="tier-body">
                <InlineText text={item.body} />
              </p>
              {tier.id === "free" ? (
                <a className="btn btn-ghost" href="/">
                  {label}
                </a>
              ) : checkoutReady ? (
                <a className="btn btn-primary" href={href} data-shipsite-checkout data-product={tier.id}>
                  {label}
                </a>
              ) : (
                <span className="btn btn-primary is-idle" aria-disabled="true">
                  {label}
                </span>
              )}
            </div>
          );
        })}
      </div>
      <p className="billing-note">
        {checkoutReady
          ? uiStrings.billingNote
          : `${uiStrings.tierComingSoon} ${uiStrings.tierNotReadyNote}`}
      </p>
    </div>
  );
}
