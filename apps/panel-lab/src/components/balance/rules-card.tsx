"use client";

import { useState, useTransition } from "react";
import { saveEconomyRules } from "@/app/servers/[guildId]/manage/balance/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { number } from "@/lib/format";
import { RULE_LIMITS, type EconomyRules } from "@/lib/panel-db/economy/economy-schema";

const MESSAGES = {
  forbidden: "Your Discord account cannot change this server's rules.",
  invalid: "One of the values is out of range. Check them and try again.",
  unavailable: "The rules could not be saved right now. Try again in a moment.",
} as const;

const rate = (permille: number) => (permille === 0 ? "Off" : `${(permille / 10).toFixed(1)}%`);

const same = (a: EconomyRules, b: EconomyRules) => (Object.keys(a) as Array<keyof EconomyRules>).every((key) => a[key] === b[key]);

function Rule({ title, value, hint, children }: Readonly<{ title: string; value?: string; hint: React.ReactNode; children: React.ReactNode }>) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4">
      <div className="flex items-baseline justify-between gap-2">
        <Label>{title}</Label>
        {value ? <span className="font-medium tabular-nums">{value}</span> : null}
      </div>
      {children}
      <p className="text-sm text-muted-foreground">{hint}</p>
    </div>
  );
}

/** Les sept règles, enregistrées ensemble avec Save/Cancel explicites. Le bot les applique en moins d'une minute. */
export function RulesCard({ guildId, initial }: Readonly<{ guildId: string; initial: EconomyRules }>) {
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [pending, startSaving] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const set = <K extends keyof EconomyRules>(key: K, value: EconomyRules[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const dirty = !same({ ...draft, currencyName: draft.currencyName.trim() }, saved);
  const name = draft.currencyName.trim() || saved.currencyName;

  function save() {
    setNotice(null);
    startSaving(async () => {
      const result = await saveEconomyRules(guildId, { ...draft, currencyName: draft.currencyName.trim() });
      if (result.ok) {
        setSaved(result.rules);
        setDraft(result.rules);
        setNotice({ tone: "ok", text: "Saved. The bot applies the new rules within a minute." });
      } else {
        setNotice({ tone: "error", text: MESSAGES[result.error] });
      }
    });
  }

  const slider = (key: "salaryBudgetPermille" | "wealthTaxPermille" | "idleTaxPermille" | "bankInterestPermille" | "transferTaxPercent", max: number, label: string) => (
    <Slider min={0} max={max} step={1} value={[draft[key]]} onValueChange={([next]) => set(key, next ?? draft[key])} aria-label={label} />
  );

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>Economy rules</CardTitle>
          <CardDescription>Saved together, applied by the bot within a minute.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <Rule title="Currency" hint={<>Shown as <span className="font-medium text-foreground">1,250 {name}</span></>}>
            <Input aria-label="Currency name" maxLength={RULE_LIMITS.currencyName.max} value={draft.currencyName} onChange={(event) => set("currencyName", event.target.value)} />
          </Rule>
          <Rule title="Salary budget" value={rate(draft.salaryBudgetPermille)} hint={draft.salaryBudgetPermille === 0 ? "Off: work and daily pay nothing." : <>A 900,000 reserve pays <span className="font-medium text-foreground">{number(900 * draft.salaryBudgetPermille)}</span> a day, split between active members.</>}>
            {slider("salaryBudgetPermille", RULE_LIMITS.salaryBudgetPermille.max, "Daily salary budget")}
          </Rule>
          <Rule title="Starting balance" value={`${number(draft.startingBalance)} on join`} hint="Paid by the reserve, once per member, even if they leave and come back.">
            <Slider min={0} max={RULE_LIMITS.startingBalance.max} step={100} value={[draft.startingBalance]} onValueChange={([next]) => set("startingBalance", next ?? draft.startingBalance)} aria-label="Starting balance" />
          </Rule>
          <Rule title="Transfer tax" value={`${draft.transferTaxPercent}%`} hint={<>Sending 1,000 delivers <span className="font-medium text-foreground">{number(1000 - 10 * draft.transferTaxPercent)}</span>. The tax goes to the reserve.</>}>
            {slider("transferTaxPercent", RULE_LIMITS.transferTaxPercent.max, "Transfer tax rate")}
          </Rule>
          <Rule title="Bank interest" value={rate(draft.bankInterestPermille)} hint={draft.bankInterestPermille === 0 ? "Off: coins in the bank earn nothing." : <>10,000 kept for a day earns <span className="font-medium text-foreground">{number(10 * draft.bankInterestPermille)}</span>, never more than the reserve can pay.</>}>
            {slider("bankInterestPermille", RULE_LIMITS.bankInterestPermille.max, "Daily bank interest rate")}
          </Rule>
          <Rule title="Wealth tax" value={rate(draft.wealthTaxPermille)} hint="Every Sunday, on what an active member holds above 3 times the median (never below 10,000). Goes back to the reserve.">
            {slider("wealthTaxPermille", RULE_LIMITS.wealthTaxPermille.max, "Weekly wealth tax rate")}
          </Rule>
          <Rule title="Idle accounts tax" value={rate(draft.idleTaxPermille)} hint="Same tax for accounts with no activity for 14 days. Puts sleeping coins back into circulation.">
            {slider("idleTaxPermille", RULE_LIMITS.idleTaxPermille.max, "Weekly idle accounts tax rate")}
          </Rule>
        </CardContent>
      </Card>

      <div className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 data-[idle=true]:hidden" data-idle={!dirty && !notice}>
        <p role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
          {notice ? notice.text : "You have unsaved changes."}
        </p>
        <div className="flex gap-2">
          <Button variant="outline" disabled={!dirty || pending} onClick={() => { setDraft(saved); setNotice(null); }}>
            Cancel
          </Button>
          <Button disabled={!dirty || pending || !draft.currencyName.trim()} onClick={save}>
            {pending ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </div>
    </>
  );
}
