"use client";

import { useState } from "react";
import { resetInviteCounts } from "@/app/servers/[guildId]/invites/actions";
import type { Invites } from "@/lib/panel-db/invites/invites-schema";
import { Button, EmptyState, KpiStrip, PageHeader, Section, Tile, useToast } from "@/v2";
import { ConfirmDialog } from "@/v2/modal";

const n = (value: number) => value.toLocaleString("en-GB");

/** Leaderboard of inviters. A reset is confirmed in a dialog first, and the database logs who did it. */
export function InvitesView({
  guildId,
  serverName,
  initial,
  avatars,
}: Readonly<{ guildId: string; serverName: string; initial: Invites; avatars: Readonly<Record<string, string | null>> }>) {
  const toast = useToast();
  const [invites, setInvites] = useState(initial);
  const [confirming, setConfirming] = useState<string | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const biggest = Math.max(1, ...invites.inviters.map((inviter) => inviter.present));
  const target = invites.inviters.find((inviter) => inviter.memberId === confirming);
  const nameOf = (memberId: string, name: string | null) => name ?? `Member …${memberId.slice(-4)}`;

  const reset = async () => {
    if (confirming === null) return;
    setBusy(true);
    const result = await resetInviteCounts(guildId, confirming === "all" ? undefined : confirming);
    setBusy(false);
    if (result.ok) {
      setInvites(result.data);
      setConfirming(null);
      toast.ok(confirming === "all" ? "Every counter was reset" : "Counter reset", { key: "invites-reset" });
    } else {
      toast.bad(result.message, { key: "invites-reset" });
    }
  };

  return (
    <>
      <PageHeader title="Invites" description={`${serverName} · Who brought members in`}>
        {invites.inviters.length > 0 && (
          <Button variant="danger" onClick={() => setConfirming("all")}>
            Reset all
          </Button>
        )}
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Members invited", value: n(invites.totals.joined) },
          { label: "Still on the server", value: n(invites.totals.present) },
          { label: "Inviters", value: n(invites.totals.inviters) },
          { label: "Unknown invite", value: n(invites.totals.unattributed), context: "Joined with no identifiable invite" },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Invite leaderboard">
          <Section title="Invite leaderboard" caption="Members who still are on the server rank first.">
            {invites.inviters.length === 0 ? (
              <EmptyState
                icon="link"
                title="No invite counted yet"
                hint="Arrivals are counted from now on. The bot needs the Manage Server permission to see which invite was used."
              />
            ) : (
              <div className="feed">
                {invites.inviters.map((inviter, index) => {
                  const name = nameOf(inviter.memberId, inviter.name);
                  const avatar = avatars[inviter.memberId];
                  return (
                    <div className="row" key={inviter.memberId}>
                      <span className="rk">{index + 1}</span>
                      <span className="pfp">
                        {avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
                          <img src={avatar} alt="" />
                        ) : (
                          name.slice(0, 2).toUpperCase()
                        )}
                      </span>
                      <span className="grow">
                        <b>{name}</b>
                        <small>
                          {n(inviter.joined)} total · {n(inviter.left)} left
                        </small>
                      </span>
                      <span className="lbar" role="img" aria-label={`${n(inviter.present)} still on the server`}>
                        <i style={{ width: `${(inviter.present / biggest) * 100}%` }} />
                      </span>
                      <span className="lval">{n(inviter.present)}</span>
                      <button
                        type="button"
                        className="cfg"
                        aria-label={`Reset the counter of ${name}`}
                        onClick={() => setConfirming(inviter.memberId)}
                      >
                        Reset
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>
        </section>
        <section className="col colB" aria-label="How it counts">
          <Section title="How it counts" caption="The rules behind the numbers.">
            <div className="feed">
              {[
                { icon: "user" as const, accent: true, title: "Once per member", text: "A member counts once, even if they come back." },
                {
                  icon: "shield" as const,
                  accent: false,
                  title: "Needs a permission",
                  text: "The bot needs Manage Server to see which invite was used.",
                },
                {
                  icon: "clock" as const,
                  accent: false,
                  title: "Counted from now on",
                  text: "Arrivals before the bot started counting are not included.",
                },
              ].map((rule) => (
                <div className="row" key={rule.title}>
                  <Tile icon={rule.icon} accent={rule.accent} />
                  <span className="grow">
                    <b>{rule.title}</b>
                    <small>{rule.text}</small>
                  </span>
                </div>
              ))}
            </div>
          </Section>
        </section>
      </div>
      <ConfirmDialog
        open={confirming !== null}
        danger
        busy={busy}
        title={
          confirming === "all"
            ? "Reset all invite counts?"
            : `Reset the counter of ${target ? nameOf(target.memberId, target.name) : "this member"}?`
        }
        description={
          confirming === "all"
            ? "Every member's count goes back to zero. Counting starts again from the next arrival."
            : "Their count goes back to zero. Counting starts again from the next arrival."
        }
        confirmLabel="Reset"
        onConfirm={reset}
        onClose={() => setConfirming(null)}
      />
    </>
  );
}
