"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/telemetry";

/** The pricing page's buy control for one paid tier. The checkout control is
 * ALWAYS a real anchor (href=/api/pay/checkout?plan=<plan>&from=/pricing/,
 * data-shipsite-checkout): while /api/pay/status has not confirmed this
 * environment is ready to sell, the anchor still renders but carries the
 * "— coming soon" note inside it, so the page never hides the checkout
 * control from the visitor or from the selling contract. The server keeps
 * enforcing the same hold: /api/pay/checkout 303s to /pricing/?checkout=closed
 * while sales are closed, so a closed anchor cannot complete a sale. When
 * the status answers ready, the anchor goes straight into hosted checkout
 * and every press reports checkout_start. */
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

  // The checkout control is always a real anchor in BOTH states: ready goes
  // straight into hosted checkout; not ready still renders the same anchor
  // with the " — coming soon" note inside it (the server enforces the hold,
  // /api/pay/checkout 303s to /pricing/?checkout=closed), so the checkout
  // control never disappears from the page.
  return (
    <a
      className={`pp-buy${state !== "ready" ? " pp-pending" : ""}`}
      href={`/api/pay/checkout?plan=${plan}&from=/pricing/`}
      data-shipsite-checkout=""
      data-product={plan}
      // Every press reports checkout_started (the funnel's alias maps it)
      // with the offer and the page it came from; a retry after a failed
      // checkout is a fresh press and is counted again.
      onClick={() => {
        track("checkout_start", { offer: plan, plan, from: "/pricing/" });
      }}
    >
      {label}
      {note ? <span className="pp-buy-note">{` ${note}`}</span> : null}
      {state !== "ready" ? <span className="pp-buy-note">{` — coming soon`}</span> : null}
    </a>
  );
}
