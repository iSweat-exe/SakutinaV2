"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { loadTimeline } from "@/app/servers/[guildId]/history/actions";
import { MemberPicker } from "@/components/balance/pay-out-form";
import { CircleUser, Hand, History, Search, Sparkles, Wallet, Star, type IconComponent } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { IconTile } from "@/components/kit/icon-tile";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import type { Tint } from "@/components/kit/tint";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { number } from "@/lib/format";
import {
  TIMELINE_CATEGORIES,
  describeEntry,
  type MemberTimeline,
  type TimelineCategory,
  type TimelineEntry,
} from "@/lib/panel-db/member-timeline/member-timeline-schema";
import type { MemberHit } from "@/lib/panel-db/treasury/treasury-schema";
import { SwapLabel } from "@/components/kit/swap-label";

const CATEGORY_LABELS: Record<TimelineCategory, string> = { economy: "Money", xp: "XP", progress: "Progress", moderation: "Moderation" };

const CATEGORY_STYLE: Record<TimelineCategory, Readonly<{ icon: IconComponent; tint: Tint }>> = {
  economy: { icon: Wallet, tint: "amber" },
  xp: { icon: Sparkles, tint: "violet" },
  progress: { icon: Star, tint: "teal" },
  moderation: { icon: Hand, tint: "rose" },
};

const when = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`;

/** Signed amount: "+120", "−40", or a dash when nothing moves. */
const signed = (value: number | null) => (value === null || value === 0 ? "–" : value > 0 ? `+${number(value)}` : `−${number(-value)}`);

function balanceAfter(entry: TimelineEntry): string | null {
  const wallet = entry.detail.wallet_after;
  const bank = entry.detail.bank_after;

  return typeof wallet === "number" && typeof bank === "number" ? `${number(wallet)} wallet · ${number(bank)} bank` : null;
}

/** A member's timeline for administrators: pick a member, read what they did, newest first, filter by kind, page back. */
export function HistoryView({ guildId, timeline }: Readonly<{ guildId: string; timeline: MemberTimeline | null }>) {
  const router = useRouter();
  const [chosen, setChosen] = useState<MemberHit | null>(null);
  const [entries, setEntries] = useState<readonly TimelineEntry[]>(timeline?.entries ?? []);
  const [hasMore, setHasMore] = useState(timeline?.hasMore ?? false);
  const [kinds, setKinds] = useState<readonly TimelineCategory[]>(TIMELINE_CATEGORIES);
  const [loading, startLoading] = useTransition();
  const [failed, setFailed] = useState(false);

  function choose(member: MemberHit | null) {
    setChosen(member);
    if (member) router.push(`/servers/${guildId}/history?member=${member.memberId}`);
  }

  function more() {
    const last = entries.at(-1);
    if (!timeline || !last) return;

    setFailed(false);
    startLoading(async () => {
      const page = await loadTimeline(guildId, timeline.memberId, last.at);

      if (!page.ok) {
        setFailed(true);
        return;
      }

      setEntries((current) => [...current, ...page.timeline.entries]);
      setHasMore(page.timeline.hasMore);
    });
  }

  const shown = entries.filter((entry) => kinds.includes(entry.category));

  return (
    <div className="flex flex-col gap-4">
      <Section
        icon={Search}
        tint="blue"
        title={timeline ? "Another member" : "Find a member"}
        hint="Reading a history is logged under your name"
      >
        <MemberPicker guildId={guildId} chosen={chosen} onChoose={choose} />
      </Section>

      {timeline ? (
        <Section
          icon={History}
          tint="violet"
          title={timeline.memberName ?? `Member …${timeline.memberId.slice(-4)}`}
          hint={`${entries.length} entries`}
          flush
          action={
            <ToggleGroup
              type="multiple"
              variant="outline"
              size="sm"
              value={[...kinds]}
              onValueChange={(value) => setKinds(value as TimelineCategory[])}
              aria-label="Kinds of entry"
            >
              {TIMELINE_CATEGORIES.map((category) => (
                <ToggleGroupItem key={category} value={category}>
                  {CATEGORY_LABELS[category]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          }
        >
          {shown.length === 0 ? (
            <Empty
              icon={History}
              tint="violet"
              title="Nothing recorded"
              hint={kinds.length < TIMELINE_CATEGORIES.length ? "Try other kinds." : undefined}
            />
          ) : (
            <ol className="divide-y">
              {shown.map((entry, index) => {
                const style = CATEGORY_STYLE[entry.category];
                const note = balanceAfter(entry) ?? (typeof entry.detail.reason === "string" ? entry.detail.reason : "");

                return (
                  <li key={`${entry.at}-${index}`} className="flex items-center gap-3 px-4 py-2.5">
                    <IconTile icon={style.icon} tint={style.tint} size="sm" />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium">{describeEntry(entry)}</span>
                      <span className="truncate text-xs text-muted-foreground">
                        {when(entry.at)}
                        {note ? ` · ${note}` : ""}
                      </span>
                    </div>
                    {entry.coins ? <Status tint={entry.coins > 0 ? "green" : "rose"}>{signed(entry.coins)}</Status> : null}
                    {entry.xp ? <Status tint="violet">{signed(entry.xp)} XP</Status> : null}
                  </li>
                );
              })}
            </ol>
          )}
          <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
            <p role="status" className={`text-xs ${failed ? "text-danger" : "text-muted-foreground"}`}>
              {failed ? "Could not load the next page." : hasMore ? "Older entries available." : "That is everything."}
            </p>
            {hasMore ? (
              <Button variant="outline" size="sm" disabled={loading} onClick={more}>
                <SwapLabel active={loading} idle="Load older" busy="Loading…" />
              </Button>
            ) : null}
          </div>
        </Section>
      ) : (
        <Empty icon={CircleUser} tint="blue" title="Pick a member to read their history" />
      )}
    </div>
  );
}
