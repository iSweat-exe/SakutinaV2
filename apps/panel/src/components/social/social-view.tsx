"use client";

import { useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { StatCard, StatGrid } from "@/components/ui/stat-card";
import { number } from "@/lib/format";
import type { Social, SocialMemberHit } from "@/lib/panel-db/social/social-schema";
import { SocialInteractions } from "./social-interactions";
import { SocialMembers } from "./social-members";
import { SocialSettingsView } from "./social-settings";

const TABS = [
  { value: "interactions", label: "Interactions" },
  { value: "members", label: "Counters" },
  { value: "settings", label: "Settings" },
] as const;

type Tab = (typeof TABS)[number]["value"];

/** The social page: three sections behind one switcher, all sharing the data the last action returned. */
export function SocialView({ guildId, social: initial, members }: Readonly<{ guildId: string; social: Social; members: SocialMemberHit[] }>) {
  const [social, setSocial] = useState(initial);
  const [tab, setTab] = useState<Tab>("interactions");
  const open = social.actions.filter((action) => action.enabled).length;

  return (
    <>
      <StatGrid>
        <StatCard
          label="Social"
          value={social.settings.enabled ? "On" : "Off"}
          sub={social.settings.enabled ? "/interact and /marry answer on this server" : "Members get a private refusal instead"}
        />
        <StatCard label="Open interactions" value={`${number(open)} of ${number(social.actions.length)}`} sub="Closed ones answer with a private refusal" />
        <StatCard
          label="Interactions received"
          value={number(social.totals.interactions)}
          sub={`${number(social.totals.members)} ${social.totals.members === 1 ? "member" : "members"} on this server`}
        />
      </StatGrid>

      <Segmented label="Social section" options={TABS} value={tab} onChange={setTab} />

      {tab === "interactions" ? <SocialInteractions guildId={guildId} social={social} onSocial={setSocial} /> : null}
      {tab === "members" ? <SocialMembers guildId={guildId} initial={members} onSocial={setSocial} /> : null}
      {tab === "settings" ? <SocialSettingsView guildId={guildId} social={social} onSocial={setSocial} /> : null}
    </>
  );
}
