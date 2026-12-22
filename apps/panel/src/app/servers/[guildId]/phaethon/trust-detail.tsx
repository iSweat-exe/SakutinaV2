"use client";

import { useEffect, useState } from "react";
import { memberHistory } from "@/app/servers/[guildId]/phaethon/actions";
import {
  TRAITS,
  type MemberHistory,
  type Profile,
  type Trait,
  type TrustFactorId,
  type TrustMember,
} from "@/lib/panel-db/phaethon-trust/phaethon-trust-schema";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { Icon, Segmented, useToast } from "@/v2";
import { useDialog } from "@/v2/modal";

export const PROFILE_LABEL: Record<Profile, string> = {
  newcomer: "New arrival",
  ghost: "Inactive",
  chameleon: "Unstable identity",
  voice: "Voice contributor",
  talker: "Text contributor",
  social: "Highly connected",
  regular: "Regular participant",
  lurker: "Observer",
  pillar: "Core member",
  "night-owl": "Nocturnal activity",
  reactor: "Reaction-driven",
  sharer: "Media contributor",
  sprinter: "Burst activity",
};

/** One line on what each profile means, shown beside it. */
export const PROFILE_HINT: Record<Profile, string> = {
  newcomer: "Joined in the last 7 days; too early to judge.",
  ghost: "No activity for over 30 days.",
  chameleon: "Frequent name or avatar changes over 30 days.",
  voice: "Activity is mostly in voice channels.",
  talker: "High volume of written messages, of above-average length.",
  social: "Exchanges with many different members, and gets replies.",
  regular: "Participates steadily without standing out.",
  lurker: "Present, with little visible activity.",
  pillar: "Steady, active and well connected: central to the server.",
  "night-owl": "Most messages fall between 22:00 and 04:59 UTC.",
  reactor: "Reacts far more often than writes.",
  sharer: "Posts many files and images.",
  sprinter: "Concentrated bursts of activity over a few days.",
};

const TRAIT_LABEL: Record<Trait, string> = {
  activity: "Activity",
  voice: "Voice",
  social: "Social reach",
  regularity: "Regularity",
  night: "Night activity",
  stability: "Identity stability",
  reaction: "Reactions",
  media: "Media sharing",
  verbosity: "Message length",
  burst: "Burstiness",
};

export const FACTOR_LABEL: Record<TrustFactorId, string> = {
  "account-new": "Discord account under 7 days old",
  "account-young": "Discord account under 30 days old",
  "account-old": "Discord account over a year old",
  "member-new": "Joined under 3 days ago",
  "member-veteran": "Member for over 90 days",
  active: "Active over 30 days",
  "some-activity": "Some activity",
  silent: "No activity in 30 days",
  recent: "Active this week",
  dormant: "Inactive for over 30 days",
  "identity-churn": "Several name or avatar changes",
  "identity-unstable": "Many name or avatar changes",
  rejoins: "Repeated joins and leaves",
  "no-avatar": "No profile picture",
};

const KIND_LABEL: Record<string, string> = {
  nickname: "Server nickname",
  username: "Username",
  "display-name": "Display name",
  avatar: "Profile picture",
  banner: "Banner",
  boost: "Boost",
  timeout: "Timeout",
  join: "Joined the server",
  leave: "Left the server",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }) + " UTC";

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium", timeZone: "UTC" });
const clock = (iso: string) => new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });

const NAME_KINDS = new Set(["nickname", "username", "display-name"]);
/** Below this score the ring turns red, as in the list. */
const LOW_SCORE = 25;
const BASE_SCORE = 50;

type Tab = "profile" | "score" | "history";

const TABS = [
  { value: "profile", label: "Profile", icon: "user" },
  { value: "score", label: "Score", icon: "chart" },
  { value: "history", label: "History", icon: "clock" },
] as const;

const clamp = (value: number) => Math.min(100, Math.max(0, value));

/** One bar per factor, each starting where the previous one ended. */
function waterfall(factors: TrustMember["factors"]) {
  let total = BASE_SCORE;

  return factors.map((factor) => {
    const from = clamp(total);
    total += factor.points;
    const to = clamp(total);

    return { ...factor, left: Math.min(from, to), width: Math.abs(to - from) };
  });
}

function Bar({ value }: Readonly<{ value: number }>) {
  return (
    <span className="pfbar">
      <i style={{ width: `${clamp(value)}%` }} />
    </span>
  );
}

function ProfileTab({ member }: Readonly<{ member: TrustMember }>) {
  return (
    <div className="pftab">
      <div>
        <h3>Behavioural profile</h3>
        <p className="lead">
          <b>{PROFILE_LABEL[member.profile]}</b>
          {member.secondary ? ` · secondary: ${PROFILE_LABEL[member.secondary]}` : ""}. {PROFILE_HINT[member.profile]}
        </p>
      </div>
      <div className="conf">
        <span>Confidence</span>
        <Bar value={member.confidence} />
        <b>{member.confidence}%</b>
      </div>
      <ul className="traits">
        {TRAITS.map((trait) => {
          const value = Math.round(member.traits[trait] * 100);

          return (
            <li key={trait}>
              <span>{TRAIT_LABEL[trait]}</span>
              <Bar value={value} />
              <em>{value}/100</em>
            </li>
          );
        })}
      </ul>
      <dl className="mdl2">
        <div>
          <dt>Joined</dt>
          <dd>{member.joinedAt ? when(member.joinedAt) : "Unknown"}</dd>
        </div>
        <div>
          <dt>Last active</dt>
          <dd>{member.lastActiveAt ? when(member.lastActiveAt) : "Never seen"}</dd>
        </div>
      </dl>
    </div>
  );
}

function ScoreTab({ member }: Readonly<{ member: TrustMember }>) {
  return (
    <div className="pftab">
      <div>
        <h3>Score factors (base {BASE_SCORE})</h3>
        <ul className="wf">
          <li>
            <span>Base</span>
            <span className="wt">
              <i className="base" style={{ left: 0, width: `${BASE_SCORE}%` }} />
            </span>
            <em>{BASE_SCORE}</em>
          </li>
          {waterfall(member.factors).map((factor) => {
            const tone = factor.points > 0 ? "pos" : "neg";

            return (
              <li key={factor.id}>
                <span>{FACTOR_LABEL[factor.id]}</span>
                <span className="wt">
                  <i className={tone} style={{ left: `${factor.left}%`, width: `${factor.width}%` }} />
                </span>
                <em className={tone}>
                  {factor.points > 0 ? "+" : "−"}
                  {Math.abs(factor.points)}
                </em>
              </li>
            );
          })}
          <li className="tot">
            <span>Reliability score</span>
            <span className="wt">
              <i className="end" style={{ left: 0, width: `${clamp(member.score)}%` }} />
            </span>
            <em>{member.score}</em>
          </li>
        </ul>
      </div>
    </div>
  );
}

function IdentityHistory({ events }: Readonly<{ events: MemberHistory["identity"] }>) {
  if (events.length === 0) return <p className="none">No change recorded.</p>;

  const days = new Map<string, MemberHistory["identity"][number][]>();

  for (const event of events) {
    const key = day(event.at);
    days.set(key, [...(days.get(key) ?? []), event]);
  }

  return [...days].map(([date, items]) => (
    <div key={date}>
      <h4>{date}</h4>
      <ol className="tl">
        {items.map((event, index) => (
          <li key={index} className={NAME_KINDS.has(event.kind) ? "nm" : undefined}>
            <time dateTime={event.at}>{clock(event.at)}</time>
            <span>{KIND_LABEL[event.kind] ?? event.kind}</span>
            {NAME_KINDS.has(event.kind) && (
              <span className="chg">
                <s>{event.oldValue ?? "none"}</s>
                <Icon name="enter" />
                <b>{event.newValue ?? "none"}</b>
              </span>
            )}
          </li>
        ))}
      </ol>
    </div>
  ));
}

function HistoryTab({ history }: Readonly<{ history: MemberHistory | "loading" | "error" }>) {
  if (history === "loading") return <p className="none">Loading…</p>;
  if (history === "error") return <p className="none">The history could not be loaded.</p>;

  return (
    <div className="pftab">
      <div>
        <h3>Profile pictures kept (90 days)</h3>
        {history.avatars.length === 0 ? (
          <p className="none">None kept yet.</p>
        ) : (
          <div className="phthumbs">
            {history.avatars.map((avatar) => (
              <figure key={avatar.hash}>
                {/* eslint-disable-next-line @next/next/no-img-element -- small inline WebP thumbnail from the database */}
                <img
                  src={`data:image/webp;base64,${avatar.image}`}
                  alt={`Profile picture seen ${when(avatar.at)}`}
                  width={64}
                  height={64}
                />
                <figcaption>{when(avatar.at)}</figcaption>
              </figure>
            ))}
          </div>
        )}
      </div>
      <div>
        <h3>Identity history (1 year)</h3>
        <IdentityHistory events={history.identity} />
      </div>
    </div>
  );
}

/** What the bot kept about one member, in three tabs: the profile, the factors of the score and the identity history. */
export function MemberDetail({ guildId, member, onClose }: Readonly<{ guildId: string; member: TrustMember; onClose: () => void }>) {
  const [history, setHistory] = useState<MemberHistory | "loading" | "error">("loading");
  const [tab, setTab] = useState<Tab>("profile");
  const { dialog, onKeyDown } = useDialog(onClose);
  const toast = useToast();
  const name = member.name ?? member.memberId;
  const picture = memberAvatarUrl(member.memberId, member.avatar);

  useEffect(() => {
    let live = true;

    void memberHistory(guildId, member.memberId).then((result) => {
      if (live) setHistory(result.ok ? result.history : "error");
    });

    return () => {
      live = false;
    };
  }, [guildId, member.memberId]);

  const copy = () =>
    void navigator.clipboard.writeText(member.memberId).then(
      () => toast.ok("Member ID copied"),
      () => toast.bad("The ID could not be copied"),
    );

  return (
    <div className="ov pfov" onKeyDown={onKeyDown} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className="pfm" role="dialog" aria-modal="true" aria-label="Member profile" tabIndex={-1}>
        <header className="mh">
          <span className="pfp big">
            {picture ? (
              // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
              <img src={picture} alt="" />
            ) : (
              name.slice(0, 2).toUpperCase()
            )}
          </span>
          <div className="grow">
            <h2>{name}</h2>
            <button type="button" className="idc" aria-label="Copy member ID" onClick={copy}>
              {member.memberId}
              <Icon name="copy" />
            </button>
            <span className="tag ac">{PROFILE_LABEL[member.profile]}</span>
          </div>
          <div
            className={member.score < LOW_SCORE ? "pfring low" : "pfring"}
            role="img"
            aria-label={`Reliability ${member.score} out of 100`}
          >
            <svg viewBox="0 0 36 36" aria-hidden="true">
              <circle className="rt" cx="18" cy="18" r="15.9155" />
              <circle className="rv" cx="18" cy="18" r="15.9155" style={{ strokeDasharray: `${clamp(member.score)} 100` }} />
            </svg>
            <span>
              <b>{member.score}</b>
              <small>/100</small>
            </span>
          </div>
          <button type="button" className="icb mx" aria-label="Close" data-autofocus="" onClick={onClose}>
            <Icon name="x" />
          </button>
        </header>
        <div className="mt">
          <Segmented label="Sections" options={TABS} value={tab} onChange={setTab} />
        </div>
        <div className="mb">
          {tab === "profile" && <ProfileTab member={member} />}
          {tab === "score" && <ScoreTab member={member} />}
          {tab === "history" && <HistoryTab history={history} />}
        </div>
      </div>
    </div>
  );
}
