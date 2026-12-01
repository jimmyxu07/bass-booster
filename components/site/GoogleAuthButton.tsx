"use client";

import { useEffect, useState } from "react";
import type { UiStrings } from "@/lib/ui-strings";

// The one Google sign-in control. It renders as a live link only when the
// backend says sign-in is configured (GET /api/auth/config → sign_in_ready);
// while the owner's Google keys are absent the visitor sees the same button
// at rest with a coming-soon note — never a link that opens an error page.
export default function GoogleAuthButton({
  label,
  uiStrings: t,
}: {
  label: string;
  uiStrings: UiStrings;
}) {
  const [ready, setReady] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/config", { headers: { accept: "application/json" } })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { sign_in_ready?: boolean } | null) => {
        if (!alive) return;
        setReady(Boolean(data?.sign_in_ready));
        setChecked(true);
      })
      .catch(() => {
        if (alive) setChecked(true);
      });
    return () => {
      alive = false;
    };
  }, []);

  if (ready) {
    return (
      <a className="btn btn-primary" href="/api/auth/google/start" data-shipsite-google-login>
        {label}
      </a>
    );
  }

  return (
    <div className="signin-soon">
      <span className="btn btn-primary is-idle" aria-disabled="true">
        {checked ? t.signinComingSoon : label}
      </span>
      {checked ? (
        <p className="status-line" role="status">
          {t.signinNotReadyNote}
        </p>
      ) : null}
    </div>
  );
}
