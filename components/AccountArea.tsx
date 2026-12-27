"use client";

import { useCallback, useEffect, useState } from "react";

type ConfigState =
  | { kind: "error" }
  | { kind: "ready"; signInReady: boolean }
  | { kind: "signed_in"; email: string };

/** The header's account area. It renders from GET /api/auth/config:
 * `sign_in_ready: true` keeps the Google sign-in link rendered (the site's own
 * /api/auth/google/start route, which sends the visitor to accounts.google.com
 * and returns them with a persisted session cookie); an explicit false keeps
 * a disabled control with no address to guess; a failed or invalid config
 * answer offers an in-place retry (plan/owner-accounts.md). A visitor who
 * already holds a session (GET /api/auth/me) sees the email it belongs to. */
export function AccountArea() {
  // The link is server-rendered so the control exists in the page's own HTML
  // (visible before hydration, and to every checker that reads the markup);
  // the config fetch then reconciles: an unconfigured sign-in becomes the
  // disabled control, a session swaps in the signed-in state. When sign-in is
  // unconfigured, /api/auth/google/start itself answers a navigation with a
  // not-ready redirect, never an error, so the rendered link is never dead.
  const [state, setState] = useState<ConfigState>({ kind: "ready", signInReady: true });

  const load = useCallback(() => {
    fetch("/api/auth/config")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(`config_${res.status}`))))
      .then((config: { sign_in_ready?: boolean }) => {
        if (typeof config?.sign_in_ready !== "boolean") throw new Error("config_shape");
        if (!config.sign_in_ready) {
          setState({ kind: "ready", signInReady: false });
          return null;
        }
        return fetch("/api/auth/me")
          .then((res) => res.json())
          .then((me: { signed_in?: boolean; email?: string }) => {
            setState(
              me?.signed_in && typeof me.email === "string" && me.email
                ? { kind: "signed_in", email: me.email }
                : { kind: "ready", signInReady: true },
            );
          });
      })
      .catch(() => setState({ kind: "error" }));
  }, []);

  useEffect(load, [load]);

  if (state.kind === "error") {
    return (
      <div className="ss-header-actions">
        <div data-shipsite-account="">
          <button
            type="button"
            data-shipsite-retry-config=""
            className="aa-link"
            onClick={load}
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }
  if (state.kind === "signed_in") {
    return (
      <div className="ss-header-actions">
        <div data-shipsite-account="" className="aa-signed-in">
          <span className="aa-email">{state.email}</span>
          <span className="aa-signed-note">Signed in</span>
        </div>
      </div>
    );
  }
  if (!state.signInReady) {
    return (
      <div className="ss-header-actions">
        <div data-shipsite-account="">
          <button type="button" className="aa-link" disabled aria-disabled="true">
            Sign-in coming soon
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className="ss-header-actions">
      <div data-shipsite-account="">
        <a className="aa-link" href="/api/auth/google/start" data-shipsite-google-login="">
          Sign in with Google
        </a>
      </div>
    </div>
  );
}
