"use client";

import { useState } from "react";
import { Mail, MessageCircle, UserPlus } from "runeicons-react";
import { saveOnboarding } from "@/app/servers/[guildId]/onboarding/actions";
import { ChannelSelect } from "@/components/settings/channel-select";
import { RoleChips } from "@/components/settings/role-chips";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { useSave } from "@/components/tools/use-save";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { Onboarding, OnboardingSettings } from "@/lib/panel-db/tools/tools-schema";

const settingsOf = (value: Onboarding): OnboardingSettings => ({
  welcomeEnabled: value.welcomeEnabled,
  welcomeChannelId: value.welcomeChannelId,
  welcomeMessage: value.welcomeMessage,
  farewellEnabled: value.farewellEnabled,
  farewellChannelId: value.farewellChannelId,
  farewellMessage: value.farewellMessage,
  dmEnabled: value.dmEnabled,
  dmMessage: value.dmMessage,
  autoRoleIds: value.autoRoleIds,
});

const VARIABLES = "{user} mentions the member, {name} is their name, {server} the server, {count} the member count";

/** What a newcomer sees: a message in a channel, a direct message, roles given on arrival, and a goodbye when they leave. */
export function OnboardingView({ guildId, onboarding }: Readonly<{ guildId: string; onboarding: Onboarding }>) {
  const saved = settingsOf(onboarding);
  const [draft, setDraft] = useState(saved);
  const { busy, notice, setNotice, run } = useSave();
  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const patch = (change: Partial<OnboardingSettings>) => setDraft((value) => ({ ...value, ...change }));
  const canSave =
    draft.welcomeMessage.trim() !== "" &&
    draft.farewellMessage.trim() !== "" &&
    draft.dmMessage.trim() !== "" &&
    (!draft.welcomeEnabled || draft.welcomeChannelId !== null) &&
    (!draft.farewellEnabled || draft.farewellChannelId !== null);

  return (
    <div className="flex flex-col gap-4">
      <SettingGroup title="Welcome message" icon={UserPlus} tint="green" description={VARIABLES}>
        <SettingRow label="Welcome new members" htmlFor="welcome-enabled" hint="Posted in a channel when someone joins">
          <Switch id="welcome-enabled" checked={draft.welcomeEnabled} onCheckedChange={(welcomeEnabled) => patch({ welcomeEnabled })} />
        </SettingRow>
        <ChannelSelect
          id="welcome-channel"
          label="Channel"
          hint="Where the welcome is posted"
          value={draft.welcomeChannelId}
          channels={onboarding.channels}
          required={draft.welcomeEnabled}
          onChange={(welcomeChannelId) => patch({ welcomeChannelId })}
        />
        <SettingRow label="Message" htmlFor="welcome-message" hint="Up to 500 characters">
          <Textarea
            id="welcome-message"
            maxLength={500}
            value={draft.welcomeMessage}
            onChange={(event) => patch({ welcomeMessage: event.target.value })}
          />
        </SettingRow>
        <SettingRow label="Roles given on arrival" hint="Only roles the bot can give are offered (up to 5)">
          <RoleChips
            label="Roles given on arrival"
            roles={onboarding.roles}
            value={draft.autoRoleIds}
            assignableOnly
            max={5}
            onChange={(autoRoleIds) => patch({ autoRoleIds })}
          />
        </SettingRow>
      </SettingGroup>
      <SettingGroup
        title="Direct message"
        icon={Mail}
        tint="blue"
        description="A private note to the newcomer; skipped if they closed their messages"
      >
        <SettingRow label="Send a direct message" htmlFor="dm-enabled" hint="Rules, links, what to do first">
          <Switch id="dm-enabled" checked={draft.dmEnabled} onCheckedChange={(dmEnabled) => patch({ dmEnabled })} />
        </SettingRow>
        <SettingRow label="Message" htmlFor="dm-message" hint="Up to 1000 characters">
          <Textarea
            id="dm-message"
            maxLength={1000}
            value={draft.dmMessage}
            onChange={(event) => patch({ dmMessage: event.target.value })}
          />
        </SettingRow>
      </SettingGroup>
      <SettingGroup title="Farewell message" icon={MessageCircle} tint="amber" description="Posted when someone leaves the server">
        <SettingRow label="Say goodbye" htmlFor="farewell-enabled" hint="Posted in a channel when someone leaves">
          <Switch id="farewell-enabled" checked={draft.farewellEnabled} onCheckedChange={(farewellEnabled) => patch({ farewellEnabled })} />
        </SettingRow>
        <ChannelSelect
          id="farewell-channel"
          label="Channel"
          hint="Where the goodbye is posted"
          value={draft.farewellChannelId}
          channels={onboarding.channels}
          required={draft.farewellEnabled}
          onChange={(farewellChannelId) => patch({ farewellChannelId })}
        />
        <SettingRow label="Message" htmlFor="farewell-message" hint="Up to 500 characters">
          <Textarea
            id="farewell-message"
            maxLength={500}
            value={draft.farewellMessage}
            onChange={(event) => patch({ farewellMessage: event.target.value })}
          />
        </SettingRow>
      </SettingGroup>
      <SaveBar
        dirty={dirty}
        busy={busy}
        notice={notice}
        canSave={canSave}
        onSave={() => run(() => saveOnboarding(guildId, draft))}
        onCancel={() => {
          setDraft(saved);
          setNotice(null);
        }}
      />
    </div>
  );
}
