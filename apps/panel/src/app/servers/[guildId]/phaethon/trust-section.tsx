"use client";

import { useEffect, useState } from "react";
import { memberHistory } from "@/app/servers/[guildId]/phaethon/actions";
import { number } from "@/lib/format";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import type {
  MemberHistory,
  PhaethonTrust,
  Profile,
  TrustFactorId,
  TrustMember,
} from "@/lib/panel-db/phaethon-trust/phaethon-trust-schema";
import { EmptyState, Modal, Tag } from "@/v2";

const PROFILE_LABEL: Record<Profile, string> = {
  newcomer: "Newcomer",
  ghost: "Ghost",
  chameleon: "Chameleon",
  voice: "Voice regular",
  talker: "Talker",
  social: "Social",
  regular: "Regular",
  lurker: "Lurker",
};

const FACTOR_LABEL: Record<TrustFactorId, string> = {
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
function MemberDetail({ guildId, member, onClose }: Readonly<{ guildId: string; member: TrustMember; onClose: () => void }>) {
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

/** Members whose reliability score is under the threshold, least reliable first, with what weighs on each score. */
export function TrustSection({ guildId, trust }: Readonly<{ guildId: string; trust: PhaethonTrust }>) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = trust.members.find((member) => member.memberId === openId) ?? null;

  return (
    <section aria-label="Low reliability">
      <div className="sh">
        <div>
          <h2 className="t">Low reliability</h2>
          <p>
            Reliability score under {trust.below}/100 (100 is very reliable), recomputed every 30 minutes from account age, tenure, activity
            and name changes. A hint to check, never a verdict.
          </p>
        </div>
      </div>
      {trust.members.length === 0 ? (
        <EmptyState icon="check" title={`Nobody under ${trust.below}/100`} hint="Members with a low reliability score show up here." />
      ) : (
        <>
          {trust.total > trust.members.length && (
            <p className="phline">
              Showing {number(trust.members.length)} of {number(trust.total)}.
            </p>
          )}
          <div className="feed">
            {trust.members.map((member) => {
              const avatarUrl = memberAvatarUrl(member.memberId, member.avatar);
              const name = member.name ?? member.memberId;
              const reasons = member.factors
                .filter((factor) => factor.points < 0)
                .sort((a, b) => a.points - b.points)
                .map((factor) => FACTOR_LABEL[factor.id]);

              return (
                <button type="button" className="row phrow" key={member.memberId} onClick={() => setOpenId(member.memberId)}>
                  <span className="pfp">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
                      <img src={avatarUrl} alt="" />
                    ) : (
                      name.slice(0, 2).toUpperCase()
                    )}
                  </span>
                  <span className="grow">
                    <b>{name}</b>
                    <small>{reasons.length > 0 ? reasons.join(" · ") : "No negative signal"}</small>
                  </span>
                  <Tag tone="ac">{PROFILE_LABEL[member.profile]}</Tag>
                  <Tag tone="bad">{member.score}/100</Tag>
                </button>
              );
            })}
          </div>
        </>
      )}
      {open && <MemberDetail key={open.memberId} guildId={guildId} member={open} onClose={() => setOpenId(null)} />}
    </section>
  );
}
