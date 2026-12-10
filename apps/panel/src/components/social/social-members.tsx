"use client";

import { useEffect, useRef, useState } from "react";
import { findMembers, resetCounts } from "@/app/servers/[guildId]/manage/social/actions";
import { BTN_DANGER, BTN_GHOST, NoticeLine } from "@/components/shop/shop-ui";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardTitle } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Tag } from "@/components/ui/tag";
import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { SOCIAL_ACTIONS, type Social, type SocialMemberHit } from "@/lib/panel-db/social/social-schema";
import { ACTION_LABELS, useSocialAction } from "./social-ui";

/** One member's counters, with a reset that asks for a second click. */
function Member({ guildId, hit, onReset }: Readonly<{ guildId: string; hit: SocialMemberHit; onReset: (social: Social, memberId: string) => void }>) {
  const { pending, notice, run } = useSocialAction();
  const [confirming, setConfirming] = useState(false);
  const name = hit.name ?? `Member …${hit.memberId.slice(-4)}`;
  const entries = SOCIAL_ACTIONS.flatMap((action) => (hit.counts[action] ? [[action, hit.counts[action]] as const] : []));

  return (
    <li className="flex flex-col gap-2 border-t border-divider pt-3 first:border-0 first:pt-0">
      <div className="flex flex-wrap items-center gap-3">
        <Avatar src={hit.avatar} size={36} />
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-sm font-semibold">{name}</span>
          <span className="text-[12px] text-muted">
            ID {hit.memberId} · {number(hit.total)} received
          </span>
        </div>
        {confirming ? (
          <>
            <button
              type="button"
              disabled={pending}
              className={BTN_DANGER}
              onClick={() => run(() => resetCounts(guildId, { memberId: hit.memberId }), (social) => onReset(social, hit.memberId), `Counters of ${name} reset.`)}
            >
              Confirm reset
            </button>
            <button type="button" className={BTN_GHOST} onClick={() => setConfirming(false)}>
              Cancel
            </button>
          </>
        ) : (
          <button type="button" className={BTN_GHOST} aria-label={`Reset the counters of ${name}`} onClick={() => setConfirming(true)}>
            Reset counters
          </button>
        )}
      </div>
      <ul className="m-0 flex list-none flex-wrap gap-1.5 p-0">
        {entries.map(([action, count]) => (
          <li key={action}>
            <Tag>
              {ACTION_LABELS[action]} ×{number(count)}
            </Tag>
          </li>
        ))}
      </ul>
      <NoticeLine notice={notice?.tone === "error" ? notice : null} />
    </li>
  );
}

/** Find who received interactions and reset their counters (all of them, or those of one member). */
export function SocialMembers({ guildId, initial, onSocial }: Readonly<{ guildId: string; initial: SocialMemberHit[]; onSocial: (social: Social) => void }>) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const first = useRef(true);

  // Search as the administrator types, after a short pause; the first render keeps the server's list.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    let current = true;
    setWaiting(true);

    const timer = setTimeout(async () => {
      const result = await findMembers(guildId, query);

      if (!current) return;

      setWaiting(false);

      if (result.ok) {
        setHits(result.data);
        setError(null);
      } else {
        setError(result.message);
      }
    }, 250);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [guildId, query]);

  return (
    <Card labelledBy="h-counters" className="gap-3.5 px-5 py-[18px]">
      <div className="flex items-baseline justify-between gap-3">
        <CardTitle id="h-counters" size={19}>
          Counters
        </CardTitle>
        <span className="text-[12.5px] text-muted">{query.trim() ? `${number(hits.length)} found` : "Most received"}</span>
      </div>
      <div className="relative max-w-[460px]">
        <Icon name="search" size={17} strokeWidth={2} className="absolute top-3.5 left-3.5 text-muted" />
        <label htmlFor="social-q" className="sr-clip">
          Search members
        </label>
        <input id="social-q" className="field pl-10" type="search" placeholder="Search by name or ID" maxLength={64} autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>
      <p aria-live="polite" className={cn("m-0 text-[12.5px]", error ? "text-danger" : "text-muted")}>
        {error ?? (waiting ? "Searching…" : hits.length === 0 ? "No member with counters." : "")}
      </p>
      <ul className="m-0 flex max-h-[640px] list-none flex-col gap-3 overflow-y-auto p-0">
        {hits.map((hit) => (
          <Member
            key={hit.memberId}
            guildId={guildId}
            hit={hit}
            onReset={(social, memberId) => {
              onSocial(social);
              setHits((current) => current.filter((entry) => entry.memberId !== memberId));
            }}
          />
        ))}
      </ul>
    </Card>
  );
}
