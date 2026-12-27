"use client";

import { useEffect, useState } from "react";

type RestoreState =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "restored"; tier: string }
  | { kind: "missing" }
  | { kind: "error" };

/** The pricing page's restore control for guest sales: a buyer who paid
 * without an account recovers their Pro pass on another browser or device
 * with the email on their receipt. The server matches that email against the
 * granted order rows — a signed-in visitor's verified Google address is read
 * server-side instead, and the pass returns only as the real bb_pass cookie
 * the restore endpoint sets. A "not found" answer never guesses. */
export function RestorePurchase() {
  const [state, setState] = useState<RestoreState>({ kind: "idle" });
  const [email, setEmail] = useState("");
  const [signedInEmail, setSignedInEmail] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me")
      .then((res) => res.json())
      .then((me: { signed_in?: boolean; email?: string }) => {
        if (me?.signed_in && typeof me.email === "string" && me.email) setSignedInEmail(me.email);
      })
      .catch(() => {
        // without a session the typed-email path serves
      });
  }, []);

  useEffect(() => {
    if (state.kind !== "restored") return;
    // the pass cookie is set on this response — land on the pricing page the
    // reload renders, which now reads the pass server-side
    const timer = setTimeout(() => {
      window.location.href = "/pricing/?restored=1";
    }, 1500);
    return () => clearTimeout(timer);
  }, [state]);

  async function restore() {
    setState({ kind: "working" });
    try {
      const res = await fetch("/api/pay/restore", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(signedInEmail ? {} : { email }),
      });
      const data: { restored?: boolean; tier?: string } | null = await res.json().catch(() => null);
      if (res.ok && data?.restored) {
        setState({ kind: "restored", tier: String(data.tier ?? "pro") });
        return;
      }
      setState(res.ok ? { kind: "missing" } : { kind: "error" });
    } catch {
      setState({ kind: "error" });
    }
  }

  return (
    <form
      className="restore-purchase"
      onSubmit={(event) => {
        event.preventDefault();
        restore();
      }}
    >
      <p className="restore-title">Bought Pro in another browser or on another device?</p>
      {signedInEmail ? (
        <p className="restore-note">{`Restore it to this browser with your signed-in address (${signedInEmail}).`}</p>
      ) : (
        <div className="field">
          <label htmlFor="restore-email">Email on your receipt</label>
          <input
            id="restore-email"
            type="email"
            required
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
      )}
      <button type="submit" data-shipsite-restore-purchase="" disabled={state.kind === "working"}>
        {state.kind === "working" ? "Checking…" : "Restore my purchase"}
      </button>
      {state.kind === "restored" ? (
        <p className="restore-ok" role="status">{`${state.tier === "pro-annual" ? "Pro" : state.tier === "pro" ? "Pro" : state.tier} is restored in this browser — reloading…`}</p>
      ) : null}
      {state.kind === "missing" ? (
        <p className="restore-miss" role="status">
          No paid pass found for that address yet. Check the address on your receipt, or write to us with the order id
          from it.
        </p>
      ) : null}
      {state.kind === "error" ? (
        <p className="restore-miss" role="status">That check could not finish just now — please try again in a moment.</p>
      ) : null}
    </form>
  );
}
