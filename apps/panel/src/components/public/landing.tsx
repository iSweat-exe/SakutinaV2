"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { Icon } from "@/v2/icon";
import { AttackDemo, CommunityDemo, FlowDemo, ProtectionCards } from "./landing-demos";
import { startMotion } from "./landing-motion";
import { PublicRoot, toggleTheme } from "./public-root";
import "./landing.css";

const Brand = () => (
  <span className="brand">
    <span className="mark">
      <Icon name="sparkle" />
    </span>
    Sakutina
  </span>
);

/** `invite` is null when the panel does not know the bot's application id: "Add to Discord" is then hidden. */
export function Landing({ invite }: Readonly<{ invite: string | null }>) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => (ref.current ? startMotion(ref.current) : undefined), []);

  return (
    <PublicRoot className="lp">
      <div ref={ref}>
        <div className="sprog" aria-hidden="true" />
        <div className="page">
          <div className="wrap">
            <header className="nav">
              <Brand />
              <nav className="links" aria-label="Main">
                <a href="#protection">Protection</a>
                <a href="#automation">Automation</a>
                <a href="#community">Community</a>
                <Link href="/docs/introduction">Docs</Link>
              </nav>
              <div className="acts">
                <button type="button" className="icb thm" aria-label="Switch theme" onClick={toggleTheme}>
                  <Icon name="sun" className="t-sun" />
                  <Icon name="moon" className="t-moon" />
                </button>
                <Link className="btn sec" href="/servers">
                  Open panel
                </Link>
                {invite && (
                  <a className="btn pri" href={invite}>
                    <Icon name="dc" />
                    <span>
                      Add<span className="long"> to Discord</span>
                    </span>
                  </a>
                )}
              </div>
            </header>

            <main>
              <div className="hero">
                <h1>
                  <span>Nuked at 3 a.m.</span>
                  <span>Rebuilt before you wake up.</span>
                </h1>
                <p className="lead">
                  Sakutina stops a compromised admin or bot, puts your channels and roles back, and runs the rest of your Discord server
                  from one web panel.
                </p>
                <div className="cta">
                  {invite && (
                    <a className="btn pri lg" href={invite}>
                      <Icon name="dc" />
                      Add to Discord
                    </a>
                  )}
                  <Link className="btn sec lg" href="/docs/introduction">
                    Read the docs
                  </Link>
                </div>
                <AttackDemo />
              </div>

              <section className="sec-b" id="protection">
                <h2>Trouble is stopped before your mods see it.</h2>
                <p className="h2s">Try each one. Nothing here touches a real server.</p>
                <ProtectionCards />
              </section>

              <section className="sec-b" id="automation">
                <h2>Build your own rules, without code.</h2>
                <p className="h2s">Pick a trigger, chain what happens next. Start from a template or a blank canvas.</p>
                <FlowDemo />
              </section>

              <section className="sec-b" id="community">
                <h2>Reasons to come back every day.</h2>
                <CommunityDemo />
              </section>

              <div className="end">
                <h2>Give your server a night watch.</h2>
                <p>Add Sakutina, then switch on only what you need.</p>
                <div className="cta">
                  {invite && (
                    <a className="btn pri lg" href={invite}>
                      <Icon name="dc" />
                      Add to Discord
                    </a>
                  )}
                  <Link className="btn sec lg" href="/servers">
                    Open panel
                  </Link>
                </div>
              </div>
            </main>
            <footer>
              <Brand />
              <Link href="/docs/introduction">Docs</Link>
              <Link href="/servers">Panel</Link>
            </footer>
            <div className="legal">
              <p>© 2026 Sakutina. Not affiliated with Discord Inc. Coins and casino winnings are virtual and have no monetary value.</p>
              <nav aria-label="Legal">
                <Link href="/legal-notice">Legal notice</Link>
                <Link href="/terms">Terms</Link>
                <Link href="/privacy">Privacy</Link>
              </nav>
            </div>
          </div>
        </div>
      </div>
    </PublicRoot>
  );
}
