"use client";

import { useState } from "react";
import { resetCounts, saveSocialSettings } from "@/app/servers/[guildId]/manage/social/actions";
import { BTN_DANGER, BTN_GHOST, NoticeLine } from "@/components/shop/shop-ui";
import { Card, CardTitle } from "@/components/ui/card";
import { SettingRow } from "@/components/ui/setting-row";
import { Switch } from "@/components/ui/switch";
import type { Social } from "@/lib/panel-db/social/social-schema";
import { useSocialAction } from "./social-ui";

/** Switch the module, marriage and the GIF source, and reset every counter of the server. */
export function SocialSettingsView({ guildId, social, onSocial }: Readonly<{ guildId: string; social: Social; onSocial: (social: Social) => void }>) {
  const { settings } = social;
  const { pending, notice, run } = useSocialAction();
  const [confirming, setConfirming] = useState(false);
  const save = (change: Parameters<typeof saveSocialSettings>[1], done: string) => !pending && run(() => saveSocialSettings(guildId, change), onSocial, done);

  return (
    <Card labelledBy="h-settings" className="gap-4 px-5 pt-[18px] pb-[22px]">
      <CardTitle id="h-settings">Social settings</CardTitle>

      <SettingRow
        label={settings.enabled ? "Social is on" : "Social is off"}
        description="Off, /interact and /marry answer with a private message. Counters, GIFs and marriages are kept; ending a marriage stays possible."
      >
        <Switch label={settings.enabled ? "Social on" : "Social off"} checked={settings.enabled} onChange={(next) => save({ enabled: next }, next ? "Social is on." : "Social is off.")} />
      </SettingRow>

      <SettingRow
        label={settings.marriageEnabled ? "Marriage is open" : "Marriage is closed"}
        description="Closed, members cannot propose or look up a marriage here, and married members lose the +10% on /economy daily on this server. Marriages themselves are shared by every server: nobody here can end one, only the two spouses with /marry divorce."
      >
        <Switch label={settings.marriageEnabled ? "Marriage open" : "Marriage closed"} checked={settings.marriageEnabled} onChange={(next) => save({ marriageEnabled: next }, next ? "Marriage is open." : "Marriage is closed.")} />
      </SettingRow>

      <SettingRow
        label="Only my own GIFs"
        description="When an action has at least one GIF of yours, members only see yours. Without it, yours and nekos.best's are mixed. Actions without a GIF of yours still use nekos.best."
      >
        <Switch label="Only my own GIFs" checked={settings.customGifsOnly} onChange={(next) => save({ customGifsOnly: next }, next ? "Only your GIFs are used." : "Your GIFs and nekos.best's are mixed.")} />
      </SettingRow>

      <div className="flex flex-col gap-2 border-t border-divider pt-4">
        <span className="text-[14.5px] font-semibold">Reset every counter</span>
        <span className="text-[12.5px] leading-snug text-muted">
          Sets the “received” counters of all your members back to zero, for every interaction. It cannot be undone. Other servers are not touched.
        </span>
        <div className="flex flex-wrap items-center gap-3">
          {confirming ? (
            <>
              <button
                type="button"
                disabled={pending}
                className={BTN_DANGER}
                onClick={() => {
                  run(() => resetCounts(guildId, {}), onSocial, "All counters reset.");
                  setConfirming(false);
                }}
              >
                Yes, reset everything
              </button>
              <button type="button" className={BTN_GHOST} onClick={() => setConfirming(false)}>
                Cancel
              </button>
            </>
          ) : (
            <button type="button" disabled={pending || social.totals.interactions === 0} className={BTN_DANGER} onClick={() => setConfirming(true)}>
              Reset all counters
            </button>
          )}
          <NoticeLine notice={notice} />
        </div>
      </div>
    </Card>
  );
}
