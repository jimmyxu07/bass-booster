"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/telemetry";

/** The pricing page's buy control for one paid tier. While /api/pay/status
 * has not confirmed this environment is ready to sell (test keys on the
 * preview, live keys on production, SALES_OPEN, a real product for the
 * tier) no checkout control is rendered at all: the button is a plain
 * non-interactive <span> that says the offer is coming soon, so nothing on
 * the page points at /api/pay/checkout before it can sell. The server
 * enforces the same: /api/pay/checkout 303s to /pricing/?checkout=closed
 * while sales are closed. When the status answers ready, the control
 * becomes the checkout anchor (data-shipsite-checkout) and every press
 * reports checkout_start. */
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

  if (state !== "ready") {
    // Not ready to sell: not a link, no checkout attributes, no click
    // target — nothing here can reach /api/pay/checkout.
    return (
      <span className="pp-buy pp-pending">
        {label}
        {note ? <span className="pp-buy-note">{` ${note}`}</span> : null}
        <span className="pp-buy-note">{` — coming soon`}</span>
      </span>
    );
  }

  return (
    <a
      className="pp-buy"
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
    </a>
  );
}
