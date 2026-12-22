"use client";

import { useState } from "react";
import { resetInviteCounts } from "@/app/servers/[guildId]/invites/actions";
import type { Invites } from "@/lib/panel-db/invites/invites-schema";
import { Button, EmptyState, KpiStrip, PageHeader, Section, Tile, useToast } from "@/v2";

const n = (value: number) => value.toLocaleString("en-GB");

/** Leaderboard of inviters. A reset is press-and-hold, and the database logs who did it. */
export function InvitesView({
  guildId,
  serverName,
  initial,
  avatars,
}: Readonly<{ guildId: string; serverName: string; initial: Invites; avatars: Readonly<Record<string, string | null>> }>) {
  const toast = useToast();
  const [invites, setInvites] = useState(initial);
  const [busy, setBusy] = useState(false);
  const biggest = Math.max(1, ...invites.inviters.map((inviter) => inviter.present));
  const nameOf = (memberId: string, name: string | null) => name ?? `Member …${memberId.slice(-4)}`;
  const { joined, present, inviters, unattributed } = invites.totals;

  /** Without a member, every counter of the server is reset. */
  const reset = async (memberId?: string) => {
    setBusy(true);
    const result = await resetInviteCounts(guildId, memberId);
    setBusy(false);
    if (result.ok) {
      setInvites(result.data);
      toast.ok(memberId ? "Counter reset" : "Every counter was reset", { key: "invites-reset" });
    } else {
      toast.bad(result.message, { key: "invites-reset" });
    }
  };

  return (
    <>
      <PageHeader title="Invites" description={`${serverName} · Who brought members in`}>
        {invites.inviters.length > 0 && (
          <Button
            variant="danger"
            hold="Hold to reset all"
            title="Every member's count goes back to zero"
            disabled={busy}
            onClick={() => void reset()}
          >
            Reset all
          </Button>
        )}
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Members invited", value: n(joined), context: "Since counting began" },
          {
            label: "Still on the server",
            value: n(present),
            context: joined > 0 ? `${Math.round((present / joined) * 100)}% stayed` : undefined,
          },
          { label: "Inviters", value: n(inviters), context: "Members with arrivals" },
          { label: "Unknown invite", value: n(unattributed), context: "Joined with no identifiable invite" },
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
                          {n(inviter.present)} still here · {n(inviter.joined)} joined
                        </small>
                      </span>
                      <span className="lbar" role="img" aria-label={`${n(inviter.present)} still on the server`}>
                        <i style={{ width: `${(inviter.present / biggest) * 100}%` }} />
                      </span>
                      <span className="lval">{n(inviter.present)}</span>
                      <Button
                        variant="quiet"
                        hold="Hold to reset"
                        aria-label={`Reset the counter of ${name}`}
                        disabled={busy}
                        onClick={() => void reset(inviter.memberId)}
                      >
                        Reset
                      </Button>
                    </div>
                  );
                })}
                {unattributed > 0 && (
                  <div className="row unk">
                    <span className="rk" />
                    <Tile icon="link" />
                    <span className="grow">
                      <b>Unknown invite</b>
                      <small>Joined with no identifiable invite</small>
                    </span>
                    <span className="lval">{n(unattributed)}</span>
                  </div>
                )}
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
    </>
  );
}
