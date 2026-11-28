"use client";

import { useState, type FormEvent } from "react";
import type { UiStrings } from "@/lib/ui-strings";

type FormState = "idle" | "sending" | "sent" | "error";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** The contact form. The site's contract: a form[data-shipsite-contact] with
 * an email field, a message field, a submit button and one status line
 * ([data-shipsite-status], role="status"). Posts JSON to the site's own
 * Worker, which stores the message in D1 and answers with whether it landed. */
export function ContactForm({ uiStrings }: { uiStrings: UiStrings }) {
  const t = uiStrings;
  const [state, setState] = useState<FormState>("idle");
  const [status, setStatus] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "sending") return;
    const form = event.currentTarget;
    const data = new FormData(form);
    const email = String(data.get("email") ?? "").trim();
    const message = String(data.get("message") ?? "").trim();
    const name = String(data.get("name") ?? "").trim();
    if (!EMAIL.test(email)) {
      setState("error");
      setStatus(t.invalidEmail);
      return;
    }
    if (!message) {
      setState("error");
      setStatus(t.emptyMessage);
      return;
    }
    setState("sending");
    setStatus(t.sending);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, message }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!response.ok) throw new Error(`status_${response.status}`);
      setState("sent");
      setStatus(t.sentOk);
      form.reset();
    } catch {
      clearTimeout(timer);
      setState("error");
      setStatus(t.sentError);
    }
  }

  return (
    <form className="contact-form" data-shipsite-contact onSubmit={onSubmit} noValidate>
      <h2>{t.formTitle}</h2>
      <div className="field">
        <label htmlFor="cf-name">{t.nameLabel}</label>
        <input id="cf-name" name="name" type="text" autoComplete="name" placeholder={t.namePlaceholder} />
      </div>
      <div className="field">
        <label htmlFor="cf-email">{t.emailLabel}</label>
        <input id="cf-email" name="email" type="email" autoComplete="email" placeholder={t.emailPlaceholder} />
      </div>
      <div className="field">
        <label htmlFor="cf-message">{t.messageLabel}</label>
        <textarea id="cf-message" name="message" rows={6} placeholder={t.messagePlaceholder} />
      </div>
      <button type="submit" className="primary" aria-disabled={state === "sending" || undefined}>
        {state === "sending" ? t.sending : t.send}
      </button>
      <p
        className={`contact-status${state === "sent" ? " ok" : ""}${state === "error" ? " bad" : ""}`}
        data-shipsite-status
        role="status"
        aria-live="polite"
      >
        {status}
      </p>
    </form>
  );
}
