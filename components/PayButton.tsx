"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/telemetry";

/** The pricing page's buy control for one paid tier. It is always a real
 * checkout anchor (data-shipsite-checkout, data-product) for its tier, in
 * both the ready and the not-ready state, so every paid tier's selling
 * contract is present in the page's HTML whatever /api/pay/status says.
 * While the status has not confirmed this environment is ready to sell
 * (test keys on the preview, live keys on production, SALES_OPEN, a real
 * product for the tier) the control keeps its coming-soon wording — it
 * never claims the pass is on sale — and a click simply navigates to
 * /api/pay/checkout, which the server already 303-redirects to
 * /pricing/?checkout=closed while sales are closed: that server-side hold
 * stays the one gate on purchases. When the status answers ready, every
 * press reports checkout_started (the funnel's alias maps it) with the
 * offer and the page it came from; a retry after a failed checkout is a
 * fresh press and is counted again. */
export function PayButton({ plan, label, note }: { plan: string; label: string; note?: string }) {
  const [ready, setReady] = useState(false);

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
          // salesOpen is false the control stays in its coming-soon state,
          // even with keys bound and products listed.
          status?.salesOpen !== false &&
          Array.isArray(status?.products) &&
          status.products.some((product: { tier?: string; productId?: unknown }) => product?.tier === plan && product?.productId);
        setReady(Boolean(ok));
      })
      .catch(() => {
        if (alive) setReady(false);
      });
    return () => {
      alive = false;
    };
  }, [plan]);

  return (
    <a
      className={ready ? "pp-buy" : "pp-buy pp-pending"}
      href={`/api/pay/checkout?plan=${plan}&from=/pricing/`}
      data-shipsite-checkout=""
      data-product={plan}
      onClick={() => {
        if (ready) {
          track("checkout_start", { offer: plan, plan, from: "/pricing/" });
        }
      }}
    >
      {label}
      {note ? <span className="pp-buy-note">{` ${note}`}</span> : null}
      {ready ? null : <span className="pp-buy-note">{` — coming soon`}</span>}
    </a>
  );
}
