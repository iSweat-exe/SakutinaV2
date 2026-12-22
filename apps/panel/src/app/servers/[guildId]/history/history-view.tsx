"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { searchMembers } from "@/app/servers/[guildId]/balance/actions";
import { loadTimeline } from "@/app/servers/[guildId]/history/actions";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import {
  TIMELINE_CATEGORIES,
  describeEntry,
  type MemberTimeline,
  type TimelineCategory,
  type TimelineEntry,
} from "@/lib/panel-db/member-timeline/member-timeline-schema";
import type { MemberHit } from "@/lib/panel-db/treasury/treasury-schema";
import { Button, EmptyState, Icon, KpiStrip, PageHeader, Segmented } from "@/v2";

const LABEL: Record<TimelineCategory, string> = { economy: "Money", xp: "XP", progress: "Progress", moderation: "Sanctions" };
const COLOR: Record<TimelineCategory, string> = { economy: "#C9922E", xp: "#6B77D9", progress: "#3BA56F", moderation: "#D6584B" };
type Filter = "all" | TimelineCategory;

const when = (iso: string) => `${new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" })} UTC`;
/** "Dec 11"; the full date is in the tooltip. */
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", day: "2-digit", timeZone: "UTC" });
/** Signed amount: "+120", "−40". */
const signed = (value: number) => (value > 0 ? `+${number(value)}` : `−${number(-value)}`);

function note(entry: TimelineEntry): string {
  const wallet = entry.detail.wallet_after;
  const bank = entry.detail.bank_after;
  if (typeof wallet === "number" && typeof bank === "number") return `${number(wallet)} wallet · ${number(bank)} bank`;
  return typeof entry.detail.reason === "string" ? entry.detail.reason : "";
}

function Avatar({ member }: Readonly<{ member: MemberHit }>) {
  const url = memberAvatarUrl(member.memberId, member.avatar);
  return (
    <span className="pfp">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
        <img src={url} alt="" />
      ) : (
        member.name.slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

/** Pick a member on the left, read what happened to them on the right, newest first. Reading a history is logged under the administrator's name. */
export function HistoryView({
  guildId,
  serverName,
  memberId,
  timeline,
  suggested,
}: Readonly<{
  guildId: string;
  serverName: string;
  memberId: string | null;
  timeline: MemberTimeline | null;
  suggested: readonly MemberHit[];
}>) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<readonly MemberHit[] | null>(null);
  const [entries, setEntries] = useState<readonly TimelineEntry[]>(timeline?.entries ?? []);
  const [hasMore, setHasMore] = useState(timeline?.hasMore ?? false);
  const [filter, setFilter] = useState<Filter>("all");
  const [loading, startLoading] = useTransition();
  const [failed, setFailed] = useState(false);
  const text = query.trim();

  useEffect(() => {
    if (text.length < 2) return;
    let current = true;
    const timer = setTimeout(() => {
      searchMembers(guildId, text).then((found) => current && setHits(found));
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [guildId, text]);

  const list = text.length >= 2 ? (hits ?? []) : suggested;
  const choose = (id: string) => router.push(`/servers/${guildId}/history?member=${id}`);

  function more() {
    const last = entries.at(-1);
    if (!timeline || !last) return;
    setFailed(false);
    startLoading(async () => {
      const page = await loadTimeline(guildId, timeline.memberId, last.at);
      if (!page.ok) return setFailed(true);
      setEntries((current) => [...current, ...page.timeline.entries]);
      setHasMore(page.timeline.hasMore);
    });
  }

  const shown = entries.filter((entry) => filter === "all" || entry.category === filter);
  const count = (category: TimelineCategory) => entries.filter((entry) => entry.category === category).length;
  const coins = entries.reduce((sum, entry) => sum + (entry.coins ?? 0), 0);
  const xp = entries.reduce((sum, entry) => sum + (entry.xp ?? 0), 0);
  const name = timeline ? (timeline.memberName ?? `Member …${timeline.memberId.slice(-4)}`) : "";
  const avatar = timeline ? memberAvatarUrl(timeline.memberId, timeline.memberAvatar) : null;

  return (
    <div className="pg-history">
      <PageHeader title="Member history" description={`${serverName} · Everything that happened to a member, in order`} />
      {timeline && (
        <KpiStrip
          items={[
            { label: "Entries", value: number(entries.length), context: hasMore ? "loaded so far" : "everything recorded" },
            { label: "Coins", value: coins === 0 ? "0" : signed(coins), context: "net over these entries" },
            { label: "XP", value: xp === 0 ? "0" : signed(xp), context: "net over these entries" },
            { label: "Sanctions", value: count("moderation"), context: "moderation entries" },
          ]}
        />
      )}
      <div className="cols2">
        <section className="col colA" aria-label="Members">
          <div className="sh">
            <div>
              <h2 className="t">Members</h2>
              <p>{text.length >= 2 ? "Search results." : "Search, then open a history."}</p>
            </div>
          </div>
          <label className="sin">
            <Icon name="search" />
            <input
              type="search"
              autoComplete="off"
              maxLength={40}
              placeholder="Find a member"
              aria-label="Find a member"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <div className="feed mlist">
            {list.map((member) => (
              <button
                key={member.memberId}
                type="button"
                className="row sel-row mrow"
                aria-pressed={member.memberId === memberId}
                onClick={() => choose(member.memberId)}
              >
                <Avatar member={member} />
                <span className="grow">
                  <b>{member.name}</b>
                  <small>Open history</small>
                </span>
              </button>
            ))}
          </div>
          {list.length === 0 && (
            <p className="empty">
              {text.length >= 2
                ? hits === null
                  ? "Searching…"
                  : "No member of this server matches."
                : "The bot has not seen any member of this server yet."}
            </p>
          )}
        </section>
        <section className="col colB" aria-label="History">
          {timeline ? (
            <>
              <div className="mh-h">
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
                  <small>{number(entries.length)} events recorded</small>
                </span>
              </div>
              <Segmented
                label="Kind of entry"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: "All" },
                  ...TIMELINE_CATEGORIES.map((category) => ({ value: category, label: LABEL[category] })),
                ]}
              />
              {shown.length === 0 ? (
                <EmptyState icon="clock" title="Nothing recorded" hint={filter === "all" ? undefined : "Try another kind."} />
              ) : (
                <ul className="tl">
                  {shown.map((entry, index) => {
                    const extra = note(entry);
                    return (
                      <li key={`${entry.at}-${index}`}>
                        <span className="dot">
                          <i style={{ ["--c" as string]: COLOR[entry.category] }} />
                        </span>
                        <b>
                          {describeEntry(entry)}
                          <span className="when mono" title={when(entry.at)}>
                            {day(entry.at)}
                          </span>
                        </b>
                        <small>
                          {[entry.coins ? `${signed(entry.coins)} coins` : "", entry.xp ? `${signed(entry.xp)} XP` : "", extra]
                            .filter(Boolean)
                            .join(" · ") || LABEL[entry.category]}
                        </small>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="more">
                <span role="status" className={failed ? "bad" : undefined}>
                  {failed ? "Could not load the next page." : hasMore ? "Older entries available." : "That is everything."}
                </span>
                {hasMore && (
                  <Button variant="soft" busy={loading} onClick={more}>
                    Load older
                  </Button>
                )}
              </div>
            </>
          ) : (
            <EmptyState icon="user" title="Pick a member to read their history" hint="Reading a history is logged under your name." />
          )}
        </section>
      </div>
    </div>
  );
}
