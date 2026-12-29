"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/telemetry";

/** The pricing page's buy control for one paid tier. The checkout anchor is
 * always in the markup (with data-shipsite-checkout / data-product), even
 * before /api/pay/status answers — a buy control that cannot sell yet still
 * shows its pending state, but no click can start a purchase until the
 * server reports this environment is ready to sell (test keys on the
 * preview, live keys on production, SALES_OPEN, a real product for the
 * tier). The server enforces the same: /api/pay/checkout 303s to
 * /pricing/?checkout=closed while sales are closed. */
export function PayButton({ plan, label, note }: { plan: string; label: string; note?: string }) {
  const [state, setState] = useState<"checking" | "ready" | "down">("checking");

  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status")
      .then((res) => res.json())
      .then((status) => {
        if (!alive) return;
        const ok =
          status?.ready &&
          status?.keysBound &&
          // Sales stay closed until the owner opens them (SALES_OPEN): while
          // salesOpen is false the button stays in its pending state, even
          // with keys bound and products listed.
          status?.salesOpen !== false &&
          Array.isArray(status?.products) &&
          status.products.some((product: { tier?: string; productId?: unknown }) => product?.tier === plan && product?.productId);
        setState(ok ? "ready" : "down");
      })
      .catch(() => {
        if (alive) setState("down");
      });
    return () => {
      alive = false;
    };
  }, [plan]);

  const pending = state !== "ready";
  return (
    <a
      className={pending ? "pp-buy pp-pending" : "pp-buy"}
      href={`/api/pay/checkout?plan=${plan}&from=/pricing/`}
      data-shipsite-checkout=""
      data-product={plan}
      aria-disabled={pending ? "true" : undefined}
      onClick={(e) => {
        if (pending) {
          // Not ready to sell: the click cannot reach the checkout. The
          // server's own closed-sales redirect is the second guard.
          e.preventDefault();
          return;
        }
        // Every press reports checkout_started (the funnel's alias maps it)
        // with the offer and the page it came from; a retry after a failed
        // checkout is a fresh press and is counted again.
        track("checkout_start", { offer: plan, plan, from: "/pricing/" });
      }}
    >
      {label}
      {note ? <span className="pp-buy-note">{` ${note}`}</span> : null}
      {state === "down" ? <span className="pp-buy-note">{` — coming soon`}</span> : null}
    </a>
  );
}
