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
import { Meter, Modal } from "@/v2";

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

function describe(kind: string, from: string | null, to: string | null): string {
  const label = KIND_LABEL[kind] ?? kind;

  if (kind === "join" || kind === "leave") return label;
  if (kind === "nickname" || kind === "username" || kind === "display-name") return `${label}: ${from ?? "none"} → ${to ?? "none"}`;

  return `${label} changed`;
}

/** What the bot kept about one member: the factors of the score, the identity timeline and the picture thumbnails. */
export function MemberDetail({ guildId, member, onClose }: Readonly<{ guildId: string; member: TrustMember; onClose: () => void }>) {
  const [history, setHistory] = useState<MemberHistory | "loading" | "error">("loading");

  useEffect(() => {
    let live = true;

    void memberHistory(guildId, member.memberId).then((result) => {
      if (live) setHistory(result.ok ? result.history : "error");
    });

    return () => {
      live = false;
    };
  }, [guildId, member.memberId]);

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={member.name ?? member.memberId}
      description={`${member.memberId} · ${PROFILE_LABEL[member.profile]} · ${member.score}/100`}
    >
      <div className="phdos">
        <h3>Behavioural profile</h3>
        <p className="phv">
          <b>{PROFILE_LABEL[member.profile]}</b>
          {member.secondary ? ` · secondary: ${PROFILE_LABEL[member.secondary]}` : ""}. {PROFILE_HINT[member.profile]}
        </p>
        <dl className="phfacts">
          <dt>Confidence</dt>
          <dd>{member.confidence}%</dd>
        </dl>
        {TRAITS.map((trait) => (
          <div className="phfac" key={trait}>
            <span>{TRAIT_LABEL[trait]}</span>
            <Meter value={Math.round(member.traits[trait] * 100)} max={100} label={TRAIT_LABEL[trait]} />
          </div>
        ))}
        <dl className="phfacts">
          <dt>Joined</dt>
          <dd>{member.joinedAt ? when(member.joinedAt) : "Unknown"}</dd>
          <dt>Last active</dt>
          <dd>{member.lastActiveAt ? when(member.lastActiveAt) : "Never seen"}</dd>
        </dl>
        <h3>Score factors (base 50)</h3>
        {member.factors.length === 0 && <p className="phline">No factor applies.</p>}
        {member.factors.map((factor) => (
          <p className="phline" key={factor.id}>
            {factor.points > 0 ? "+" : "−"}
            {Math.abs(factor.points)} · {FACTOR_LABEL[factor.id]}
          </p>
        ))}
        <h3>Profile pictures kept (90 days)</h3>
        {history === "loading" && <p className="phline">Loading…</p>}
        {history === "error" && <p className="phline">The history could not be loaded.</p>}
        {typeof history === "object" && (
          <>
            {history.avatars.length === 0 ? (
              <p className="phline">None kept yet.</p>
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
            <h3>Identity history (1 year)</h3>
            {history.identity.length === 0 && <p className="phline">Nothing recorded.</p>}
            {history.identity.map((event, index) => (
              <p className="phline" key={index}>
                {when(event.at)} · {describe(event.kind, event.oldValue, event.newValue)}
              </p>
            ))}
          </>
        )}
      </div>
    </Modal>
  );
}
