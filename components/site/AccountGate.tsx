"use client";

import { useCallback, useEffect, useState } from "react";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

// The account panel on /account/. It asks the site's own Worker who is signed
// in and shows the plan; the static sections below the card stay server-side.
type Acct = { email?: string; plan?: string; billing?: string; billing_ready?: boolean } | null;
type GateState = "loading" | "out" | "in" | "error";

export default function AccountGate({ uiStrings: t }: { uiStrings: UiStrings }) {
  const [state, setState] = useState<GateState>("loading");
  const [acct, setAcct] = useState<Acct>(null);

  const load = useCallback(() => {
    setState("loading");
    fetch("/api/account", { headers: { accept: "application/json" } })
      .then((r) => {
        if (r.status === 401) {
          setState("out");
          return null;
        }
        if (!r.ok) throw new Error(String(r.status));
        return r.json() as Promise<Acct>;
      })
      .then((data) => {
        if (data !== null) {
          setAcct(data);
          setState("in");
        }
      })
      .catch(() => setState("error"));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const signOut = () => {
    fetch("/api/auth/signout", { method: "POST" })
      .catch(() => {})
      .then(() => {
        setAcct(null);
        setState("out");
      });
  };

  return (
    <div className="acct-card" data-account-panel>
      {state === "loading" ? <p className="contact-status">{t.acctLoading}</p> : null}
      {state === "error" ? (
        <>
          <p className="contact-status">{t.acctError}</p>
          <p>
            <button className="btn btn-ghost btn-sm" onClick={load}>
              {t.acctRetry}
            </button>
          </p>
        </>
      ) : null}
      {state === "out" ? (
        <>
          <h3>{t.acctSignedOut}</h3>
          <p>{t.acctSignedOutBody}</p>
          <p>
            <a className="btn btn-primary btn-sm" href="/signin/" data-shipsite-google-login>
              {t.signinGoogleAria}
            </a>
          </p>
        </>
      ) : null}
      {state === "in" && acct ? (
        <>
          <h3>{acct.email ?? ""}</h3>
          <p>
            {acct.plan && acct.plan !== "Free"
              ? formatMessage(t.acctPaidLine, { plan: acct.plan })
              : t.acctFreeLine}
          </p>
          {acct.billing ? <p>{acct.billing}</p> : null}
          <p className="acct-actions">
            {acct.plan && acct.plan !== "Free" ? (
              // The billing portal is a live link only when the backend says it
              // can open; otherwise the control stays at rest — never a dead link.
              acct.billing_ready === false ? (
                <span className="btn btn-ghost btn-sm is-idle" aria-disabled="true">
                  {t.acctManageBilling}
                </span>
              ) : (
                <a className="btn btn-ghost btn-sm" href="/api/pay/billing">
                  {t.acctManageBilling}
                </a>
              )
            ) : (
              <a className="btn btn-ghost btn-sm" href="/pricing/">
                {t.ctaGetPro}
              </a>
            )}
            <button className="btn btn-ghost btn-sm" onClick={signOut}>
              {t.acctSignOut}
            </button>
          </p>
        </>
      ) : null}
    </div>
  );
}
