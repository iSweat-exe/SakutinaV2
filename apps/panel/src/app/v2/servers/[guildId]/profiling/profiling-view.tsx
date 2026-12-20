"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { searchMembers } from "@/app/servers/[guildId]/profiling/actions";
import { loadMember } from "@/app/servers/[guildId]/shop/actions";
import { EFFECT_LABELS, KIND_LABELS, multiplier, when } from "@/components/shop/shop-helpers";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { dayShort, dayTitle, number, timeAgo } from "@/lib/format";
import type { ShopMember } from "@/lib/panel-db/shop/shop-schema";
import { PROFILING_QUERY_MAX, type MemberProfile, type ProfileDay, type Profiling } from "@/lib/panel-db/profiling/profiling-schema";
import { EmptyState, Icon, KpiStrip, Skeleton, Tag } from "@/v2";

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

function Avatar({ member }: Readonly<{ member: MemberProfile }>) {
  const url = memberAvatarUrl(member.memberId, member.avatar);
  return (
    <span className="pfp">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
        <img src={url} alt="" />
      ) : (
        nameOf(member).slice(0, 2).toUpperCase()
      )}
    </span>
  );
}

function MessagesPerDay({ name, days }: Readonly<{ name: string; days: ReadonlyArray<ProfileDay> }>) {
  const max = Math.max(...days.map((day) => day.messages), 1);
  return (
    <>
      <div className="mbars" role="img" aria-label={`Messages sent by ${name} on each of the last ${days.length} days`}>
        {days.map((day) => (
          <i
            key={day.day}
            title={`${dayTitle(day.day)}: ${number(day.messages)} ${day.messages === 1 ? "message" : "messages"}, ${voiceTime(day.voiceMinutes)} in voice`}
            style={{ height: `${Math.max(2, Math.round((day.messages / max) * 100))}%` }}
          />
        ))}
      </div>
      <div className="mbx">
        <span>{days.length > 0 ? dayShort(days[0].day) : ""}</span>
        <span>Today</span>
      </div>
    </>
  );
}

type State = Readonly<{ kind: "loading" }> | Readonly<{ kind: "error"; message: string }> | Readonly<{ kind: "ready"; member: ShopMember }>;

/** What a member owns: items, boosts, shields, temporary roles. Read-only; giving and taking stays in Shop. Render with `key={memberId}`. */
function Inventory({ guildId, memberId }: Readonly<{ guildId: string; memberId: string }>) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [, startLoad] = useTransition();

  useEffect(() => {
    startLoad(async () => {
      const result = await loadMember(guildId, memberId);
      setState(result.ok ? { kind: "ready", member: result.data } : { kind: "error", message: result.message });
    });
  }, [guildId, memberId]);

  const member = state.kind === "ready" ? state.member : null;
  const empty = member !== null && member.stacks.length === 0 && member.effects.length === 0 && member.roleGrants.length === 0;
  const count = member ? member.stacks.reduce((sum, stack) => sum + stack.quantity, 0) : 0;

  return (
    <>
      <div className="sh">
        <div>
          <h2 className="t">Inventory</h2>
          <p>{member ? `${number(count)} ${count === 1 ? "item" : "items"}` : "Items, boosts and temporary roles."}</p>
        </div>
      </div>
      {state.kind === "loading" && <Skeleton height={56} />}
      {state.kind === "error" && (
        <p role="alert" className="empty">
          {state.message}
        </p>
      )}
      {empty && <p className="empty">Nothing: no item, boost or temporary role.</p>}
      {member && !empty && (
        <div className="feed">
          {member.stacks.map((stack) => (
            <div className="row" key={stack.itemId}>
              <span className="tile">{stack.icon ? <span aria-hidden="true">{stack.icon}</span> : <Icon name="box" />}</span>
              <span className="grow">
                <b>{stack.name}</b>
                <small>
                  {KIND_LABELS[stack.kind]}
                  {stack.archived ? " · removed from the shop" : ""}
                </small>
              </span>
              <span className="qty mono">× {number(stack.quantity)}</span>
            </div>
          ))}
          {member.effects.map((effect) => (
            <div className="row" key={effect.kind}>
              <span className="tile">
                <Icon name="bolt" />
              </span>
              <span className="grow">
                <b>
                  {EFFECT_LABELS[effect.kind] ?? effect.kind}
                  {effect.kind === "tax_shield" ? "" : ` ${multiplier(effect.percent)}`}
                </b>
                <small>until {when(effect.expiresAt)}</small>
              </span>
            </div>
          ))}
          {member.roleGrants.map((grant) => (
            <div className="row" key={grant.roleId}>
              <span className="tile">
                <Icon name="users" />
              </span>
              <span className="grow">
                <b>Role {grant.roleId}</b>
                <small>removed {when(grant.expiresAt)}</small>
              </span>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

/** Pick a member in the list, read their numbers on the left. Read-only: nothing here is saved. */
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
    <div className="cols2 pg-profiling">
      <section className="col colA" aria-label="Member profile">
        {current ? (
          <>
            <div className="pf-h">
              <Avatar member={current} />
              <span className="grow">
                <b>{nameOf(current)}</b>
                <small>
                  {handleOf(current)} · Joined {monthYear(current.joinedAt)} ·{" "}
                  {current.lastActiveAt ? `Active ${timeAgo(new Date(current.lastActiveAt), now)}` : "Never active"}
                </small>
              </span>
            </div>
            {current.roles.length > 0 && (
              <div className="pf-roles">
                {current.roles.map((role) => (
                  <Tag key={role}>{role}</Tag>
                ))}
              </div>
            )}
            <div className="pf-k">
              <KpiStrip
                items={[
                  { label: "Messages", value: number(current.messages30d), context: `30 days · ${number(current.messagesTotal)} total` },
                  {
                    label: "Voice time",
                    value: voiceTime(current.voiceMinutes30d),
                    context: `30 days · ${voiceTime(current.voiceMinutesTotal)} total`,
                  },
                  { label: "Balance", value: number(current.balance), context: "coins" },
                  { label: "Warnings", value: number(current.warnings), context: current.warnings === 0 ? "clean record" : "on record" },
                ]}
              />
            </div>
            <div className="sh">
              <div>
                <h2 className="t">Messages per day</h2>
                <p>Last {current.days.length} days · UTC.</p>
              </div>
            </div>
            <MessagesPerDay name={nameOf(current)} days={current.days} />
            <Inventory key={current.memberId} guildId={guildId} memberId={current.memberId} />
          </>
        ) : (
          <EmptyState icon="user" title="Select a member" hint="Pick someone in the list to see their stats." />
        )}
      </section>
      <section className="col colB" aria-label="Members">
        <div className="sh">
          <div>
            <h2 className="t">Members</h2>
            <p>{q ? `${number(list.length)} found` : `${number(profiling.membersPresent)} · most active first`}</p>
          </div>
        </div>
        <label className="sin">
          <Icon name="search" />
          <input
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
        </label>
        <p aria-live="polite" className={error ? "sin-note bad" : waiting ? "sin-note" : "sr-only"}>
          {error ?? (waiting ? "Searching every member…" : `${number(list.length)} members shown`)}
        </p>
        <div className="feed" aria-label="Members">
          {list.map((member) => {
            const on = member.memberId === current?.memberId;
            return (
              <button
                key={member.memberId}
                type="button"
                aria-pressed={on}
                className="row sel-row mrow"
                onClick={() => setSelected(member.memberId)}
              >
                <Avatar member={member} />
                <span className="grow">
                  <b>{nameOf(member)}</b>
                  <small>{number(member.messages30d)} messages · 30 days</small>
                </span>
              </button>
            );
          })}
        </div>
        {list.length === 0 && !waiting && (
          <p className="empty">{q ? "No member matches that search." : "The bot has not seen any member of this server yet."}</p>
        )}
      </section>
    </div>
  );
}
