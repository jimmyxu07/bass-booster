"use client";

import { useEffect, useState } from "react";
import { track } from "@/lib/telemetry";

/** The pricing page's buy control. It shows a buy link only once
 * /api/pay/status reports this environment is actually ready to sell (test
 * keys on the preview, live keys on production); anywhere else it says so
 * instead of showing a dead checkout — a buy control that cannot sell is
 * never rendered. */
export function PayButton({ plan, label, note }: { plan: string; label: string; note?: string }) {
  const [state, setState] = useState<"checking" | "ready" | "down">("checking");

  useEffect(() => {
    let alive = true;
    fetch("/api/pay/status")
      .then((res) => res.json())
      .then((status) => {
        if (!alive) return;
        const ok =
          status?.salesOpen &&
          status?.ready &&
          status?.keysBound &&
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

  if (state === "checking") return null;
  if (state === "down") {
    return <p className="pp-down">Pro is not on sale here yet — it is coming soon. The free tool stays exactly as it is.</p>;
  }
  return (
    <a
      className="pp-buy"
      href={`/api/pay/checkout?plan=${plan}&from=/pricing/`}
      // Every press reports checkout_started (the funnel's alias maps it)
      // with the offer and the page it came from; a retry after a failed
      // checkout is a fresh press and is counted again.
      onClick={() => track("checkout_start", { offer: plan, plan, from: "/pricing/" })}
    >
      {label}
      {note ? <span className="pp-buy-note">{` ${note}`}</span> : null}
    </a>
  );
}
