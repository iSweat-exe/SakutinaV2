"use client";

import { ArrowDownLeft, ArrowUpRight, Wallet } from "runeicons-react";
import { useState, useTransition } from "react";
import { saveEconomyRules } from "@/app/servers/[guildId]/balance/actions";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow, ValueText } from "@/components/settings/setting-row";
import { Input } from "@/components/ui/input";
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
const strong = (text: string) => <span className="font-medium text-foreground">{text}</span>;

type NumberKey = Exclude<keyof EconomyRules, "currencyName">;

/** Les règles de l'économie, groupées par ce qu'elles font. Enregistrées ensemble ; le bot les applique en moins d'une minute. */
export function RulesPanel({ guildId, initial }: Readonly<{ guildId: string; initial: EconomyRules }>) {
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
        setNotice({ tone: "ok", text: "Saved. Applied within a minute." });
      } else {
        setNotice({ tone: "error", text: MESSAGES[result.error] });
      }
    });
  }

  const slider = (key: NumberKey, max: number, label: string, text: string, step = 1) => (
    <>
      <Slider
        min={0}
        max={max}
        step={step}
        value={[draft[key]]}
        onValueChange={([next]) => set(key, next ?? draft[key])}
        aria-label={label}
      />
      <ValueText>{text}</ValueText>
    </>
  );

  return (
    <div className="flex flex-col gap-4">
      <SettingGroup title="Currency" icon={Wallet} tint="amber">
        <SettingRow label="Name" htmlFor="currency-name" hint={<>Shown as {strong(`1,250 ${name}`)}</>}>
          <Input
            id="currency-name"
            className="max-w-56"
            maxLength={RULE_LIMITS.currencyName.max}
            value={draft.currencyName}
            onChange={(event) => set("currencyName", event.target.value)}
          />
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="Income" icon={ArrowDownLeft} tint="green" description="Paid from the reserve">
        <SettingRow
          label="Salary budget"
          hint={
            draft.salaryBudgetPermille === 0 ? (
              "Off: work and daily pay nothing"
            ) : (
              <>Reserve share paid daily: {strong(number(900 * draft.salaryBudgetPermille))} on 900K</>
            )
          }
        >
          {slider("salaryBudgetPermille", RULE_LIMITS.salaryBudgetPermille.max, "Daily salary budget", rate(draft.salaryBudgetPermille))}
        </SettingRow>
        <SettingRow label="Starting balance" hint="Given once per new member">
          {slider("startingBalance", RULE_LIMITS.startingBalance.max, "Starting balance", number(draft.startingBalance), 100)}
        </SettingRow>
        <SettingRow
          label="Bank interest"
          hint={
            draft.bankInterestPermille === 0 ? (
              "Off: bank earns nothing"
            ) : (
              <>Daily: 10,000 earns {strong(number(10 * draft.bankInterestPermille))}</>
            )
          }
        >
          {slider(
            "bankInterestPermille",
            RULE_LIMITS.bankInterestPermille.max,
            "Daily bank interest rate",
            rate(draft.bankInterestPermille),
          )}
        </SettingRow>
      </SettingGroup>

      <SettingGroup title="Taxes" icon={ArrowUpRight} tint="rose" description="Taxed coins return to the reserve">
        <SettingRow label="Transfer tax" hint={<>Sending 1,000 delivers {strong(number(1000 - 10 * draft.transferTaxPercent))}</>}>
          {slider("transferTaxPercent", RULE_LIMITS.transferTaxPercent.max, "Transfer tax rate", `${draft.transferTaxPercent}%`)}
        </SettingRow>
        <SettingRow label="Wealth tax" hint="Sundays, above 3× the median">
          {slider("wealthTaxPermille", RULE_LIMITS.wealthTaxPermille.max, "Weekly wealth tax rate", rate(draft.wealthTaxPermille))}
        </SettingRow>
        <SettingRow label="Idle accounts tax" hint="Accounts idle for 14 days">
          {slider("idleTaxPermille", RULE_LIMITS.idleTaxPermille.max, "Weekly idle accounts tax rate", rate(draft.idleTaxPermille))}
        </SettingRow>
      </SettingGroup>

      <SaveBar
        dirty={dirty}
        busy={pending}
        notice={notice}
        canSave={draft.currencyName.trim().length > 0}
        onSave={save}
        onCancel={() => {
          setDraft(saved);
          setNotice(null);
        }}
      />
    </div>
  );
}
