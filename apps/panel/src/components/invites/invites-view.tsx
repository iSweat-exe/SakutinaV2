"use client";

import { useState, useTransition } from "react";
import { UserPlus, Users, Wifi } from "runeicons-react";
import { resetInviteCounts } from "@/app/servers/[guildId]/invites/actions";
import { Person } from "@/components/dashboard/person";
import { Empty } from "@/components/kit/empty";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Button } from "@/components/ui/button";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import type { Invites } from "@/lib/panel-db/invites/invites-schema";

type Notice = Readonly<{ tone: "ok" | "error"; text: string }>;

/** Who invited how many members. A reset is confirmed first, and the database logs who did it. */
export function InvitesView({ guildId, invites: initial }: Readonly<{ guildId: string; invites: Invites }>) {
  const [invites, setInvites] = useState(initial);
  const [confirming, setConfirming] = useState<string | "all" | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, start] = useTransition();

  function reset(memberId?: string) {
    setNotice(null);
    start(async () => {
      const result = await resetInviteCounts(guildId, memberId);

      if (result.ok) {
        setInvites(result.data);
        setConfirming(null);
        setNotice({ tone: "ok", text: memberId ? "Counter reset." : "Every counter was reset." });
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <StatTiles
        tiles={[
          { icon: UserPlus, tint: "violet", label: "Members invited", value: number(invites.totals.joined) },
          { icon: Wifi, tint: "green", label: "Still on the server", value: number(invites.totals.present) },
          { icon: Users, tint: "blue", label: "Inviters", value: number(invites.totals.inviters) },
          {
            icon: Users,
            tint: "neutral",
            label: "Unknown invite",
            value: number(invites.totals.unattributed),
            note: "Joined with no identifiable invite",
          },
        ]}
      />
      <Section
        icon={UserPlus}
        tint="violet"
        title="Invite leaderboard"
        hint="Members who still are on the server first. A member counts once, even if they come back."
        flush
        action={
          confirming === "all" ? (
            <div className="flex gap-2">
              <Button size="sm" variant="destructive" disabled={pending} onClick={() => reset()}>
                Reset every counter
              </Button>
              <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                Cancel
              </Button>
            </div>
          ) : (
            <Button size="sm" variant="outline" disabled={invites.inviters.length === 0} onClick={() => setConfirming("all")}>
              Reset all…
            </Button>
          )
        }
      >
        {notice ? (
          <p
            role={notice.tone === "error" ? "alert" : "status"}
            className={`px-4 pt-3 text-sm ${notice.tone === "error" ? "text-destructive" : "text-muted-foreground"}`}
          >
            {notice.text}
          </p>
        ) : null}
        {invites.inviters.length === 0 ? (
          <Empty
            icon={UserPlus}
            tint="violet"
            title="No invite counted yet"
            hint="Arrivals are counted from now on. The bot needs the Manage Server permission to see which invite was used."
          />
        ) : (
          <ol className="divide-y">
            {invites.inviters.map((inviter, index) => {
              const name = inviter.name ?? `Member …${inviter.memberId.slice(-4)}`;

              return (
                <li key={inviter.memberId} className="flex flex-wrap items-center gap-3 px-4 py-3">
                  <span className="w-6 text-sm text-muted-foreground tabular-nums">{index + 1}</span>
                  <Person name={name} avatarUrl={memberAvatarUrl(inviter.memberId, inviter.avatar)} className="flex-1" />
                  <span className="text-sm tabular-nums">
                    <strong>{number(inviter.present)}</strong> present
                    <span className="text-muted-foreground">
                      {" "}
                      · {number(inviter.joined)} total · {number(inviter.left)} left
                    </span>
                  </span>
                  {confirming === inviter.memberId ? (
                    <>
                      <Button size="sm" variant="destructive" disabled={pending} onClick={() => reset(inviter.memberId)}>
                        Confirm reset
                      </Button>
                      <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                        Cancel
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="outline"
                      aria-label={`Reset the counter of ${name}`}
                      onClick={() => setConfirming(inviter.memberId)}
                    >
                      Reset
                    </Button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Section>
    </div>
  );
}
