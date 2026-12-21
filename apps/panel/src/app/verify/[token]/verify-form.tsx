"use client";

import Link from "next/link";
import { useState } from "react";
import { ShieldCheck } from "runeicons-react";
import { Turnstile } from "@/app/login/turnstile";
import { IconTile } from "@/components/kit/icon-tile";
import { SwapLabel } from "@/components/kit/swap-label";
import { Button } from "@/components/ui/button";
import { Notice } from "./notice";

type Outcome = "passed" | "role-failed" | "expired" | null;

/** What this page sends besides the CAPTCHA, exactly as listed in the "What is recorded" table below. */
function declaredBrowser() {
  return {
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone ?? "",
    language: navigator.language ?? "",
    platform: navigator.platform ?? "",
    screen: `${screen.width}x${screen.height}x${screen.colorDepth}`,
    cores: navigator.hardwareConcurrency ?? 0,
  };
}

const ROWS: ReadonlyArray<readonly [string, string, string]> = [
  [
    "Your Discord account (the one that pressed the button)",
    "To know which member passed, and to give the role.",
    "Kept with the date and the result.",
  ],
  [
    "Your IP address",
    "To spot several accounts coming from the same connection, and accounts already known for a raid or a nuke.",
    "Never stored as is. It is turned into a keyed hash (HMAC with a secret only the bot holds) that cannot be read back; the address itself is used once in memory, then dropped. It is also sent to Cloudflare to check the CAPTCHA.",
  ],
  [
    "Your browser name and version (user-agent)",
    "To spot automated tools and scripts that pretend to be a browser.",
    "Stored as sent by your browser.",
  ],
  [
    "Time zone, language, platform, screen size and number of processor cores",
    "To tell whether several accounts use the very same browser.",
    "Stored as sent, and combined with the user-agent into a hash (a fingerprint).",
  ],
  [
    "Your country, deduced from your IP address by the hosting network",
    "To explain a risk score to the staff.",
    "Stored as a two-letter code.",
  ],
  [
    "A risk score from 0 to 100 and its reasons",
    "To warn the staff before anything happens, when your account or connection is linked to past raids, nukes or bans.",
    "Computed once, stored with the verification.",
  ],
];

/** The explanation, the CAPTCHA and the single button that carries the acceptance. */
export function VerifyForm({
  token,
  guildName,
  guildIcon,
  title,
}: Readonly<{ token: string; guildName: string; guildIcon: string | null; title: string }>) {
  const [captcha, setCaptcha] = useState<string | null>(null);
  const [widgetKey, setWidgetKey] = useState(0);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);

  async function verify() {
    setPending(true);
    setError(null);

    try {
      const response = await fetch("/api/verification/complete", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, captcha, client: declaredBrowser() }),
      });
      const answer = (await response.json()) as { ok?: boolean; reason?: string; roleGiven?: boolean };

      if (answer.ok) {
        setOutcome(answer.roleGiven ? "passed" : "role-failed");
        return;
      }

      if (answer.reason === "invalid") {
        setOutcome("expired");
        return;
      }

      setError(
        answer.reason === "captcha"
          ? "The challenge was not accepted. Try again."
          : answer.reason === "limited"
            ? "Too many attempts from your connection. Wait a few minutes, then try again."
            : "Verification is unavailable right now. Try again in a few minutes.",
      );
    } catch {
      setError("Verification is unavailable right now. Try again in a few minutes.");
    } finally {
      setPending(false);
      // A CAPTCHA token works once: a fresh challenge for the next try.
      setCaptcha(null);
      setWidgetKey((key) => key + 1);
    }
  }

  if (outcome === "passed") {
    return (
      <Notice
        title="You are verified"
        text={`Welcome to ${guildName}. You can close this page and go back to Discord: your role is already there.`}
      />
    );
  }

  if (outcome === "role-failed") {
    return (
      <Notice
        title="You are verified, but the role is missing"
        text={`The bot could not give you the role on ${guildName}. The staff has been told: they will give it to you.`}
      />
    );
  }

  if (outcome === "expired") {
    return (
      <Notice
        title="This link no longer works"
        text="It was already used or it expired. Go back to Discord and press the verification button again."
      />
    );
  }

  return (
    <div className="flex w-full max-w-2xl flex-col gap-6 py-10">
      <header className="flex items-center gap-4">
        {guildIcon ? (
          // eslint-disable-next-line @next/next/no-img-element -- A Discord CDN icon, shown as is.
          <img src={guildIcon} alt="" width={48} height={48} className="size-12 rounded-xl" />
        ) : (
          <IconTile icon={ShieldCheck} tint="blue" size="lg" />
        )}
        <div>
          <h1 className="font-display text-2xl font-semibold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {guildName} asks you to prove you are a human. This link works once and expires 10 minutes after you pressed the button.
          </p>
        </div>
      </header>

      <section aria-labelledby="recorded" className="flex flex-col gap-3">
        <h2 id="recorded" className="text-base font-semibold">
          What is recorded, and why
        </h2>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th className="p-3 font-medium">Data</th>
                <th className="p-3 font-medium">Why</th>
                <th className="p-3 font-medium">How</th>
              </tr>
            </thead>
            <tbody>
              {ROWS.map(([data, why, how]) => (
                <tr key={data} className="border-t border-border align-top">
                  <td className="p-3 font-medium">{data}</td>
                  <td className="p-3 text-muted-foreground">{why}</td>
                  <td className="p-3 text-muted-foreground">{how}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-labelledby="readers" className="flex flex-col gap-2 text-sm">
        <h2 id="readers" className="text-base font-semibold">
          Who can read it
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>
            <strong className="text-foreground">The staff of {guildName}</strong> see your Discord account, the date, your risk score and
            its reasons, your country and whether you got the role. They never see your IP address (not even the hash), your browser or your
            fingerprint.
          </li>
          <li>
            <strong className="text-foreground">The staff of other servers that use Sakutina</strong> never see your data. Only if you later
            pass a verification there with a high risk score, they get an alert with the score and the kinds of past behaviour (raid, nuke,
            ban). It names no server and no account.
          </li>
          <li>
            <strong className="text-foreground">The Operator of the bot</strong> can read everything above, including the hashes and your
            browser. Because the Operator holds the secret of the hash, they could check whether a given address matches a stored one, but
            cannot list the addresses.
          </li>
          <li>
            <strong className="text-foreground">Cloudflare</strong> (the CAPTCHA) receives your IP address and the challenge result, and the{" "}
            <strong className="text-foreground">hosting and database providers</strong> process the data for us. Nothing is sold or used for
            advertising.
          </li>
        </ul>
      </section>

      <section aria-labelledby="rules" className="flex flex-col gap-2 text-sm">
        <h2 id="rules" className="text-base font-semibold">
          How long, and what happens with it
        </h2>
        <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
          <li>Everything is deleted automatically after one year.</li>
          <li>
            <code>/me forget</code> does <strong className="text-foreground">not</strong> erase it: otherwise an account known for a raid
            could wipe its history to avoid detection. For your rights of access, correction or erasure, see the Privacy Policy.
          </li>
          <li>
            A risk score only warns the staff. <strong className="text-foreground">Nobody is sanctioned automatically</strong>: the staff
            decides.
          </li>
        </ul>
      </section>

      <div className="flex flex-col gap-3 rounded-lg border border-border p-4">
        <Turnstile key={widgetKey} onToken={setCaptcha} />
        <p className="text-sm">
          By pressing <strong>Accept and verify</strong>, you confirm that you have read the{" "}
          <Link href="/docs/privacy-policy" target="_blank" className="underline">
            Privacy Policy
          </Link>{" "}
          and the{" "}
          <Link href="/docs/terms-of-service" target="_blank" className="underline">
            Terms of Service
          </Link>{" "}
          and that you accept the processing described on this page. If you do not agree, close this page: you will not get the role.
        </p>
        <Button size="lg" className="w-full" disabled={pending || !captcha} onClick={verify}>
          <SwapLabel active={pending} idle="Accept and verify" busy="Verifying…" />
        </Button>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
