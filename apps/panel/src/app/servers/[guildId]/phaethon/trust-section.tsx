"use client";

import { useState } from "react";
import { number } from "@/lib/format";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import type { PhaethonTrust, ProfileMix } from "@/lib/panel-db/phaethon-trust/phaethon-trust-schema";
import { EmptyState, Icon, Tag } from "@/v2";
import { FACTOR_LABEL, MemberDetail, PROFILE_HINT, PROFILE_LABEL } from "./trust-detail";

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
                  <Icon name="down" />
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

/** How the server's members split across behavioural profiles; a profile opens its surest members. */
export function ProfileMixSection({ guildId, mix }: Readonly<{ guildId: string; mix: ProfileMix }>) {
  const [profile, setProfile] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const total = mix.counts.reduce((sum, row) => sum + row.count, 0);
  const shown = mix.members.filter((member) => member.profile === profile);
  const open = mix.members.find((member) => member.memberId === openId) ?? null;

  return (
    <section aria-label="Member profiles">
      <div className="sh">
        <div>
          <h2 className="t">Member profiles</h2>
          <p>
            Each member is placed by ten measured traits (activity, voice, reach, regularity, night, stability, reactions, media, message
            length, bursts) compared with the rest of the server, over 30 days. A confidence says how much data stands behind it. Click a
            profile to see its surest members.
          </p>
        </div>
      </div>
      {total === 0 ? (
        <EmptyState icon="check" title="No profile yet" hint="Profiles appear after the bot's first scoring pass (every 30 minutes)." />
      ) : (
        <div className="prl">
          {mix.counts.map((row) => {
            const expanded = profile === row.profile;
            const share = Math.round((row.count / total) * 100);
            return (
              <div className={expanded ? "prg open" : "prg"} key={row.profile}>
                <button
                  type="button"
                  className="row phrow"
                  aria-expanded={expanded}
                  onClick={() => setProfile(expanded ? null : row.profile)}
                >
                  <span className="grow">
                    <b>{PROFILE_LABEL[row.profile]}</b>
                    <small>{PROFILE_HINT[row.profile]}</small>
                  </span>
                  <span className="phscore">
                    <span className="phbar">
                      <i style={{ width: `${share}%` }} />
                    </span>
                    <b>{number(row.count)}</b>
                    <small>{share}%</small>
                  </span>
                  <Icon name="down" />
                </button>
                {expanded && (
                  <div className="feed phmembers">
                    {shown.map((member) => {
                      const avatarUrl = memberAvatarUrl(member.memberId, member.avatar);
                      const name = member.name ?? member.memberId;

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
                            <small>
                              {member.secondary ? `Secondary: ${PROFILE_LABEL[member.secondary]} · ` : ""}Confidence {member.confidence}%
                            </small>
                          </span>
                          <Tag tone="ac">{member.score}/100</Tag>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {open && <MemberDetail key={open.memberId} guildId={guildId} member={open} onClose={() => setOpenId(null)} />}
    </section>
  );
}
