"use client";

import { useState } from "react";
import { formatMessage, type UiStrings } from "@/lib/ui-strings";

// The contact form on /contact/. Posts JSON to the site's own Worker, which
// stores the message in D1 and returns ok; the status line reports the result.
export default function ContactForm({ uiStrings: t }: { uiStrings: UiStrings }) {
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const form = e.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    const name = String(data.get("name") ?? "").trim();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setError(t.invalidEmail);
      return;
    }
    if (!message) {
      setError(t.emptyMessage);
      return;
    }
    setBusy(true);
    setStatus(t.sending);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, message, name, path: "/contact/" }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setStatus(t.sentOk);
      form.reset();
    } catch {
      setStatus(t.sentError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit}>
      <h2>{t.formTitle}</h2>
      <label>
        {t.nameLabel}
        <input name="name" type="text" placeholder={t.namePlaceholder} autoComplete="name" />
      </label>
      <label>
        {t.emailLabel}
        <input name="email" type="email" placeholder={t.emailPlaceholder} autoComplete="email" required />
      </label>
      <label>
        {t.messageLabel}
        <textarea name="message" placeholder={t.messagePlaceholder} required />
      </label>
      <button className="btn btn-primary" type="submit" disabled={busy || undefined}>
        {busy ? t.sending : t.send}
      </button>
      {error ? (
        <p className="contact-status" role="alert">
          {error}
        </p>
      ) : null}
      <p className="contact-status" data-shipsite-status role="status" aria-live="polite">
        {status}
      </p>
    </form>
  );
}
