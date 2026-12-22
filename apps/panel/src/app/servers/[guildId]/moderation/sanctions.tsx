"use client";

import { useState } from "react";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { activeWhat, activeWhen, scheduledWhat, scheduledWhen } from "@/lib/panel-db/moderation/moderation-format";
import type { ActiveSanction, SanctionKind, ScheduledSanction } from "@/lib/panel-db/moderation/moderation-schema";
import { Icon, type IconName } from "@/v2";
import { Choice } from "./choice";
import { HoldButton } from "./hold-button";

type Filter = "all" | SanctionKind;

const KIND_ICON: Record<SanctionKind, IconName> = { mute: "mute", ban: "gavel", warn: "alert" };
const FILTERS = [
  ["all", "All"],
  ["mute", "Mute"],
  ["ban", "Ban"],
  ["warn", "Warn"],
] as const;

export const memberName = (sanction: Readonly<{ name: string | null; memberId: string }>) =>
  sanction.name ?? `Member …${sanction.memberId.slice(-4)}`;

/** The left column: what is in force, then what has not started yet. */
export function Sanctions({
  sanctions,
  scheduled,
  now,
  revoking,
  onRevoke,
  onCancel,
}: Readonly<{
  sanctions: ReadonlyArray<ActiveSanction>;
  scheduled: ReadonlyArray<ScheduledSanction>;
  now: number;
  /** Ids whose revoke was asked from this page and is not done yet. */
  revoking: ReadonlySet<string>;
  onRevoke: (sanction: ActiveSanction) => void;
  onCancel: (sanction: ScheduledSanction) => void;
}>) {
  const [filter, setFilter] = useState<Filter>("all");
  const count = (kind: Filter) => (kind === "all" ? sanctions.length : sanctions.filter((sanction) => sanction.kind === kind).length);
  const shown = sanctions.filter((sanction) => filter === "all" || sanction.kind === filter);

  return (
    <section className="col colA sanc" aria-label="Active sanctions">
      <div className="sh">
        <div>
          <h2 className="t">Active sanctions</h2>
          <p>Every action is logged.</p>
        </div>
        <Choice
          label="Type"
          value={filter}
          onChange={setFilter}
          options={FILTERS.map(([value, label]) => ({
            value,
            faded: count(value) === 0,
            label: (
              <>
                {label}
                <span className="n">{count(value)}</span>
              </>
            ),
          }))}
        />
      </div>
      {shown.length === 0 ? (
        <div className="empty2">
          <span className="tile">
            <Icon name="check" />
          </span>
          <b>All quiet</b>
          <p>Active sanctions show up here.</p>
        </div>
      ) : (
        <div className="feed">
          {shown.map((sanction) => (
            <Row
              key={sanction.id}
              sanction={sanction}
              now={now}
              waiting={sanction.revokeStatus === "pending" || revoking.has(sanction.id)}
              onRevoke={() => onRevoke(sanction)}
            />
          ))}
        </div>
      )}
      <div className="sh nxsched">
        <div>
          <h2 className="t">Scheduled</h2>
          <p>Temporary bans and mutes that have not started yet.</p>
        </div>
      </div>
      {scheduled.length === 0 ? (
        <p className="nxnote">Nothing scheduled.</p>
      ) : (
        <div className="nxlist">
          {scheduled.map((item) => (
            <div className="nxrow" key={item.id}>
              <span className="grow">
                <b>{memberName(item)}</b>
                <small>{scheduledWhat(item)}</small>
              </span>
              <span className={item.status === "pending" ? "when" : "when bad"}>{scheduledWhen(item, now)}</span>
              <button type="button" className="btn sm quiet" onClick={() => onCancel(item)}>
                {item.status === "pending" ? "Cancel" : "Dismiss"}
              </button>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function Row({
  sanction,
  now,
  waiting,
  onRevoke,
}: Readonly<{ sanction: ActiveSanction; now: number; waiting: boolean; onRevoke: () => void }>) {
  const name = memberName(sanction);
  const url = memberAvatarUrl(sanction.memberId, sanction.avatar);
  const what = `${activeWhat(sanction)}${sanction.revokeStatus === "failed" ? " · the bot could not revoke it" : ""}`;

  return (
    <div className="row">
      <span className={`pfp k-${sanction.kind}`} role="img" aria-label={`${name}, ${what}`}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
          <img src={url} alt="" />
        ) : (
          name.slice(0, 2).toUpperCase()
        )}
        <span className="sb">
          <Icon name={KIND_ICON[sanction.kind]} />
        </span>
      </span>
      <span className="grow">
        <b>{name}</b>
        <small>{what}</small>
      </span>
      <span className="when">{activeWhen(sanction, now)}</span>
      <HoldButton className="rev" hint="Hold to revoke" disabled={waiting} onConfirm={onRevoke}>
        {waiting ? "Waiting…" : "Revoke"}
      </HoldButton>
    </div>
  );
}
