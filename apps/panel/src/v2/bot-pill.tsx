"use client";

import { useState } from "react";
import type { BotHealth } from "@/lib/bot-health";
import { formatUptime } from "@/lib/format";

const LABEL = { operational: "Bot online", degraded: "Bot degraded", unreachable: "Bot unreachable" } as const;

/** The bot's state in the page header: a dot and a word, with the details in a small card on hover or focus. */
export function BotPill({ health }: Readonly<{ health: BotHealth }>) {
  const [open, setOpen] = useState(false);
  const label = LABEL[health.state];
  const tone = health.state === "operational" ? "" : health.state === "degraded" ? " warn" : " bad";

  return (
    <span className="bot" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="pill"
        aria-expanded={open}
        aria-describedby="v2-bot-tip"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <i className={`dot${tone}`} />
        {label}
      </button>
      {open && (
        <div className="btip" id="v2-bot-tip" role="tooltip">
          <div className="hd">
            <i className={`dot${tone}`} />
            <b>{label}</b>
          </div>
          {health.state === "unreachable" ? (
            <p>The bot&apos;s health endpoint does not answer.</p>
          ) : (
            <dl>
              <dt>Gateway latency</dt>
              <dd>{health.pingMs === null ? "—" : `${health.pingMs} ms`}</dd>
              <dt>Commands p95</dt>
              <dd>{health.commandP95Ms === null ? "—" : `${health.commandP95Ms} ms`}</dd>
              <dt>Uptime</dt>
              <dd>{formatUptime(health.uptimeSeconds)}</dd>
              <dt>Discord</dt>
              <dd>{health.discordConnected ? "Connected" : "Disconnected"}</dd>
            </dl>
          )}
        </div>
      )}
    </span>
  );
}
