"use client";

import Link from "next/link";
import { useState } from "react";
import { Turnstile } from "@/app/login/turnstile";
import { Banner, Button } from "@/v2";
import { Icon } from "@/v2/icon";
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
        tone="ok"
        icon="check"
        title="Verified"
        text={`Welcome to ${guildName}. You can close this page and go back to Discord: your role is already there.`}
      />
    );
  }

  if (outcome === "role-failed") {
    return (
      <Notice
        tone="warn"
        icon="check"
        title="Verified, but the role is missing"
        text={`The bot could not give you the role on ${guildName}. The staff has been told: they will give it to you.`}
      />
    );
  }

  if (outcome === "expired") {
    return (
      <Notice
        icon="clock"
        title="This link no longer works"
        text="It was already used or it expired. Go back to Discord and press the verification button again."
      />
    );
  }

  return (
    <div className="vp-card">
      <header className="vp-head">
        {guildIcon ? (
          // eslint-disable-next-line @next/next/no-img-element -- A Discord CDN icon, shown as is.
          <img src={guildIcon} alt="" width={56} height={56} className="vp-icon" />
        ) : (
          <span className="vp-icon vp-icon-fallback">
            <Icon name="shield" size={26} />
          </span>
        )}
        <div>
          <h1>{title}</h1>
          <p>{guildName} asks you to prove you are a human. This link works once and expires 10 minutes after you pressed the button.</p>
        </div>
      </header>

      <section aria-labelledby="recorded" className="vp-sec">
        <h2 id="recorded">What is recorded, and why</h2>
        <dl className="vp-rows">
          {ROWS.map(([data, why, how]) => (
            <div key={data} className="vp-row">
              <dt>{data}</dt>
              <dd>
                <span>{why}</span>
                <small>{how}</small>
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="readers" className="vp-sec">
        <h2 id="readers">Who can read it</h2>
        <ul className="vp-list">
          <li>
            <b>The staff of {guildName}</b> see your Discord account, the date, your risk score and its reasons, your country and whether
            you got the role. They never see your IP address (not even the hash), your browser or your fingerprint.
          </li>
          <li>
            <b>The staff of other servers that use Sakutina</b> never see your data. Only if you later pass a verification there with a high
            risk score, they get an alert with the score and the kinds of past behaviour (raid, nuke, ban). It names no server and no
            account.
          </li>
          <li>
            <b>The Operator of the bot</b> can read everything above, including the hashes and your browser. Because the Operator holds the
            secret of the hash, they could check whether a given address matches a stored one, but cannot list the addresses.
          </li>
          <li>
            <b>Cloudflare</b> (the CAPTCHA) receives your IP address and the challenge result, and the <b>hosting and database providers</b>{" "}
            process the data for us. Nothing is sold or used for advertising.
          </li>
        </ul>
      </section>

      <section aria-labelledby="rules" className="vp-sec">
        <h2 id="rules">How long, and what happens with it</h2>
        <ul className="vp-list">
          <li>Everything is deleted automatically after one year.</li>
          <li>
            <code>/me forget</code> does <b>not</b> erase it: otherwise an account known for a raid could wipe its history to avoid
            detection. For your rights of access, correction or erasure, see the Privacy Policy.
          </li>
          <li>
            A risk score only warns the staff. <b>Nobody is sanctioned automatically</b>: the staff decides.
          </li>
        </ul>
      </section>

      <div className="vp-accept">
        <Turnstile key={widgetKey} onToken={setCaptcha} />
        <p>
          By pressing <b>Accept and verify</b>, you confirm that you have read the{" "}
          <Link href="/docs/privacy-policy" target="_blank">
            Privacy Policy
          </Link>{" "}
          and the{" "}
          <Link href="/docs/terms-of-service" target="_blank">
            Terms of Service
          </Link>{" "}
          and that you accept the processing described on this page. If you do not agree, close this page: you will not get the role.
        </p>
        <Button className="vp-go" busy={pending} disabled={pending || !captcha} onClick={verify}>
          {pending ? "Verifying…" : "Accept and verify"}
        </Button>
        {error ? <Banner tone="bad" title={error} /> : null}
      </div>
    </div>
  );
}
