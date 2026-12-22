"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Icon } from "@/v2/icon";
import { createClient } from "@/lib/supabase/browser";
import { Turnstile } from "./turnstile";

/** Starts the Discord OAuth flow through Supabase; /auth/callback finishes it. */
export function LoginButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  // A Turnstile token is single-use: remounting the widget after a failure issues a fresh challenge.
  const [widgetKey, setWidgetKey] = useState(0);
  const callbackError = useSearchParams().get("error") === "auth";

  async function signIn() {
    setPending(true);
    setFailed(false);

    try {
      const check = await fetch("/api/turnstile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const verdict = (await check.json()) as { success?: boolean };
      if (!verdict.success) throw new Error("Turnstile refused");

      const { error } = await createClient().auth.signInWithOAuth({
        provider: "discord",
        options: { redirectTo: `${window.location.origin}/auth/callback`, scopes: "guilds" },
      });
      if (error) throw error;
    } catch {
      setPending(false);
      setFailed(true);
      setToken(null);
      setWidgetKey((key) => key + 1);
    }
  }

  const message = failed ? "Sign-in is unavailable right now. Try again." : callbackError ? "Discord sign-in did not complete." : null;

  return (
    <div className={`lgform${pending ? " busy" : ""}`}>
      <Turnstile key={widgetKey} onToken={setToken} />
      <button type="button" className="go" disabled={pending || !token} aria-busy={pending} onClick={signIn}>
        {pending ? <span className="spin" aria-hidden="true" /> : <Icon name="message" />}
        <span role="status">{pending ? "Opening Discord…" : "Continue with Discord"}</span>
      </button>
      {message ? <p role="alert">{message}</p> : null}
    </div>
  );
}
