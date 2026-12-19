"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { MessageCircle } from "runeicons-react";
import { Button } from "@/components/ui/button";
import { createClient } from "@/lib/supabase/browser";
import { SwapLabel } from "@/components/kit/swap-label";

/** Starts the Discord OAuth flow through Supabase; /auth/callback finishes it. */
export function LoginButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const callbackError = useSearchParams().get("error") === "auth";

  async function signIn() {
    setPending(true);
    setFailed(false);

    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "discord",
        options: { redirectTo: `${window.location.origin}/auth/callback`, scopes: "guilds" },
      });
      if (error) throw error;
    } catch {
      setPending(false);
      setFailed(true);
    }
  }

  const message = failed ? "Sign-in is unavailable right now. Try again." : callbackError ? "Discord sign-in did not complete." : null;

  return (
    <div className="flex w-full flex-col gap-3">
      <Button size="lg" className="w-full" disabled={pending} onClick={signIn}>
        <MessageCircle size={18} /> <SwapLabel active={pending} idle="Continue with Discord" busy="Redirecting to Discord…" />
      </Button>
      {message ? (
        <p role="alert" className="text-sm text-danger">
          {message}
        </p>
      ) : null}
    </div>
  );
}
