import { number } from "@/lib/format";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import type { PhaethonTrust, Profile, TrustFactorId } from "@/lib/panel-db/phaethon-trust/phaethon-trust-schema";
import { EmptyState, Tag } from "@/v2";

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

/** Members whose reliability score is under the threshold, least reliable first, with what weighs on each score. */
export function TrustSection({ trust }: Readonly<{ trust: PhaethonTrust }>) {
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
            <p>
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
                <div className="row" key={member.memberId}>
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
                </div>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
