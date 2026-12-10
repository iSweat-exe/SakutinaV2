"use client";

import { useState } from "react";
import { saveShopSettings } from "@/app/servers/[guildId]/manage/shop/actions";
import { Card, CardTitle } from "@/components/ui/card";
import { SettingRow } from "@/components/ui/setting-row";
import { Stepper } from "@/components/ui/stepper";
import { Switch } from "@/components/ui/switch";
import type { Shop } from "@/lib/panel-db/shop/shop-schema";
import { BTN_GHOST, BTN_PRIMARY, NoticeLine, multiplier, useShopAction } from "./shop-ui";

/** Open or close the shop, the share paid back on resale, and the highest boost multiplier. */
export function ShopSettingsView({ guildId, shop, onShop }: Readonly<{ guildId: string; shop: Shop; onShop: (shop: Shop) => void }>) {
  const { settings } = shop;
  const [resale, setResale] = useState(settings.resalePercent);
  const [boostMax, setBoostMax] = useState(settings.boostMaxPercent);
  const { pending, notice, run } = useShopAction();
  const dirty = resale !== settings.resalePercent || boostMax !== settings.boostMaxPercent;
  const valid = resale >= 0 && resale <= 100 && boostMax >= 100 && boostMax <= 1000;

  return (
    <Card labelledBy="h-settings" className="gap-4 px-5 pt-[18px] pb-[22px]">
      <CardTitle id="h-settings">Shop settings</CardTitle>

      <SettingRow label={settings.enabled ? "The shop is open" : "The shop is closed"} description="Closed, /shop view, /shop buy and /shop sell answer with a message. Inventories and boosts keep working.">
        <Switch
          label={settings.enabled ? "Shop open" : "Shop closed"}
          checked={settings.enabled}
          onChange={(next) => !pending && run(() => saveShopSettings(guildId, { enabled: next }), onShop, next ? "The shop is open." : "The shop is closed.")}
        />
      </SettingRow>

      <div className="flex flex-col gap-1.5 border-t border-divider pt-4">
        <span className="text-[14.5px] font-semibold">Resale: share of the price paid back</span>
        <Stepper label="Resale percentage" value={resale} step={5} max={100} unit="%" onChange={setResale} />
        <span className="text-[12.5px] leading-snug text-muted">What a member gets when they sell back an item marked sellable. It comes from the server reserve. 0 means resale pays nothing.</span>
      </div>

      <div className="flex flex-col gap-1.5 border-t border-divider pt-4">
        <span className="text-[14.5px] font-semibold">Highest boost multiplier</span>
        <Stepper label="Highest boost percentage" value={boostMax} step={25} max={1000} unit="%" onChange={setBoostMax} />
        <span className="text-[12.5px] leading-snug text-muted">
          Caps every money boost at {multiplier(boostMax)}, whatever the items say (100 means no boost at all). The bonus on top of the normal pay is paid by the server reserve, outside the salary budget.
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!dirty || !valid || pending}
          className={BTN_PRIMARY}
          onClick={() => run(() => saveShopSettings(guildId, { resalePercent: resale, boostMaxPercent: boostMax }), onShop, "Settings saved.")}
        >
          {pending ? "Saving…" : "Save settings"}
        </button>
        {dirty && !pending ? (
          <button
            type="button"
            className={BTN_GHOST}
            onClick={() => {
              setResale(settings.resalePercent);
              setBoostMax(settings.boostMaxPercent);
            }}
          >
            Discard
          </button>
        ) : null}
        <NoticeLine notice={notice} />
      </div>
    </Card>
  );
}
