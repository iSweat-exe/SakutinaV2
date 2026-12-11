"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { searchMembers } from "@/app/servers/[guildId]/profiling/actions";
import { Person } from "@/components/dashboard/person";
import { CircleUser, MessageSquareText, Mic, TriangleAlert, Users, Wallet } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Pill } from "@/components/kit/pill";
import { Section } from "@/components/kit/section";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Input } from "@/components/ui/input";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { dayShort, dayTitle, number, timeAgo } from "@/lib/format";
import { PROFILING_QUERY_MAX, type MemberProfile, type ProfileDay, type Profiling } from "@/lib/panel-db/profiling/profiling-schema";
import { cn } from "@/lib/utils";
import { MemberInventory } from "./member-inventory";

/** From this many characters on, a search also asks the database (members beyond the most active ones). */
const REMOTE_FROM = 2;
const SEARCH_DELAY_MS = 300;

const SEARCH_ERRORS = {
  forbidden: "You no longer manage this server.",
  invalid: "That search is too long.",
  unavailable: "Search is unavailable right now. Try again in a moment.",
} as const;

type Remote = Readonly<{ query: string; members: ReadonlyArray<MemberProfile> }>;

/** "45 min", "3.5 h", "212 h". */
function voiceTime(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const hours = minutes / 60;

  return `${hours < 10 ? Math.round(hours * 10) / 10 : Math.round(hours)} h`;
}

const monthYear = (iso: string) => new Date(iso).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
const nameOf = (member: MemberProfile) => member.name ?? member.username ?? `Member …${member.memberId.slice(-4)}`;
const handleOf = (member: MemberProfile) => (member.username ? `@${member.username}` : member.memberId);

/** Same test as the database: the name shown, the username, or the exact id. */
const matches = (member: MemberProfile, q: string) =>
  !q || member.memberId === q || (member.name?.toLowerCase().includes(q) ?? false) || (member.username?.toLowerCase().includes(q) ?? false);

function MessagesPerDay({ name, days }: Readonly<{ name: string; days: ReadonlyArray<ProfileDay> }>) {
  const max = Math.max(...days.map((day) => day.messages), 1);

  return (
    <div role="img" aria-label={`Messages sent by ${name} on each of the last ${days.length} days`} className="flex h-40 items-end gap-2">
      {days.map((day, index) => (
        <div
          key={day.day}
          title={`${dayTitle(day.day)}: ${number(day.messages)} ${day.messages === 1 ? "message" : "messages"}, ${voiceTime(day.voiceMinutes)} in voice`}
          className="flex h-full min-w-0 flex-1 flex-col justify-end gap-1"
        >
          <span className="text-center text-xs font-medium tabular-nums">{number(day.messages)}</span>
          <div
            className={cn("min-h-1 rounded-t-sm", day.messages > 0 ? "bg-chart-1" : "bg-border")}
            style={{ height: `${Math.max(3, (day.messages / max) * 100)}%` }}
          />
          <span className="text-center text-xs text-muted-foreground">{index === days.length - 1 ? "Today" : dayShort(day.day)}</span>
        </div>
      ))}
    </div>
  );
}

function ProfileCard({ guildId, member, now }: Readonly<{ guildId: string; member: MemberProfile; now: Date }>) {
  const name = nameOf(member);
  const week = member.days.reduce((sum, day) => sum + day.messages, 0);

  return (
    <Section
      icon={CircleUser}
      tint="violet"
      title={name}
      hint={`${handleOf(member)} · Joined ${monthYear(member.joinedAt)} · ${member.lastActiveAt ? `Active ${timeAgo(new Date(member.lastActiveAt), now)}` : "Never active"}`}
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap gap-1.5">
          {member.roles.length === 0 ? <span className="text-sm text-muted-foreground">No roles</span> : null}
          {member.roles.map((role, index) => (
            <Pill key={`${role}-${index}`}>{role}</Pill>
          ))}
        </div>
        <StatTiles
          tiles={[
            {
              icon: MessageSquareText,
              tint: "blue",
              label: "Messages, 30 d",
              value: number(member.messages30d),
              note: `${number(member.messagesTotal)} total`,
            },
            {
              icon: Mic,
              tint: "teal",
              label: "Voice, 30 d",
              value: voiceTime(member.voiceMinutes30d),
              note: `${voiceTime(member.voiceMinutesTotal)} total`,
            },
            { icon: Wallet, tint: "amber", label: "Balance", value: number(member.balance) },
            { icon: TriangleAlert, tint: member.warnings > 0 ? "rose" : "neutral", label: "Warnings", value: number(member.warnings) },
          ]}
          className="xl:grid-cols-2 2xl:grid-cols-4"
        />
        <section className="flex flex-col gap-2">
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">Messages per day</h3>
            <span className="text-xs text-muted-foreground">{number(week)} this week · UTC</span>
          </div>
          <MessagesPerDay name={name} days={member.days} />
        </section>
        <MemberInventory key={member.memberId} guildId={guildId} memberId={member.memberId} />
      </div>
    </Section>
  );
}

export function ProfilingView({ guildId, profiling }: Readonly<{ guildId: string; profiling: Profiling }>) {
  const now = useMemo(() => new Date(profiling.generatedAt), [profiling.generatedAt]);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searching, startSearch] = useTransition();
  const q = query.trim().toLowerCase();

  // Beyond the members loaded with the page: ask the database once typing pauses.
  useEffect(() => {
    if (q.length < REMOTE_FROM || q.length > PROFILING_QUERY_MAX) return;

    const timer = setTimeout(() => {
      startSearch(async () => {
        const result = await searchMembers(guildId, q);

        if (result.ok) {
          setRemote({ query: result.query.toLowerCase(), members: result.members });
          setError(null);
        } else {
          setError(SEARCH_ERRORS[result.error]);
        }
      });
    }, SEARCH_DELAY_MS);

    return () => clearTimeout(timer);
  }, [guildId, q]);

  const list = useMemo(() => {
    const local = profiling.members.filter((member) => matches(member, q));

    if (q.length < REMOTE_FROM || remote?.query !== q) return local;

    const seen = new Set(local.map((member) => member.memberId));

    return [...local, ...remote.members.filter((member) => !seen.has(member.memberId))];
  }, [profiling.members, q, remote]);

  const current = list.find((member) => member.memberId === selected) ?? list[0];
  const waiting = q.length >= REMOTE_FROM && (searching || remote?.query !== q) && !error;

  return (
    <>
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
        <Section
          icon={Users}
          tint="blue"
          title="Members"
          hint={q ? `${number(list.length)} found` : `${number(profiling.membersPresent)} · most active first`}
          className="lg:w-96 lg:shrink-0"
        >
          <div className="flex flex-col gap-3">
            <Input
              type="search"
              aria-label="Search members"
              placeholder="Search name or ID"
              maxLength={PROFILING_QUERY_MAX}
              autoComplete="off"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setError(null);
              }}
            />
            <p
              aria-live="polite"
              className={cn("text-sm", error ? "text-danger" : "text-muted-foreground", !error && !waiting && "sr-only")}
            >
              {error ?? (waiting ? "Searching every member…" : `${number(list.length)} members shown`)}
            </p>
            <div role="radiogroup" aria-label="Members" className="flex max-h-[640px] flex-col gap-1 overflow-y-auto">
              {list.map((member) => {
                const on = member.memberId === current?.memberId;

                return (
                  <button
                    key={member.memberId}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => setSelected(member.memberId)}
                    className={cn("flex items-center gap-3 rounded-md px-2 py-2 text-left hover:bg-accent", on && "bg-accent")}
                  >
                    <Person name={nameOf(member)} avatarUrl={memberAvatarUrl(member.memberId, member.avatar)} className="flex-1" />
                    <span className="text-sm text-muted-foreground tabular-nums">{number(member.messages30d)} msgs</span>
                  </button>
                );
              })}
            </div>
            {list.length === 0 && !waiting ? (
              <p className="py-3 text-center text-sm text-muted-foreground">
                {q ? "No member matches that search." : "The bot has not seen any member of this server yet."}
              </p>
            ) : null}
          </div>
        </Section>
        <div className="min-w-0 flex-1">
          {current ? (
            <ProfileCard guildId={guildId} member={current} now={now} />
          ) : (
            <Empty icon={CircleUser} tint="violet" title="Select a member" />
          )}
        </div>
      </div>
    </>
  );
}
