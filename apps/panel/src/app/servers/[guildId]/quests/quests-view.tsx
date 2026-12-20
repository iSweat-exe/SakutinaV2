"use client";

import { useState } from "react";
import { saveQuestSettings } from "@/app/servers/[guildId]/quests/actions";
import { number, short } from "@/lib/format";
import { COMMUNITY_MINT_BP, type ProgressFeatures } from "@/lib/panel-db/achievements/achievements-schema";
import type { Quests } from "@/lib/panel-db/quests/quests-schema";
import { Dropdown, EmptyState, Flag, Input, KpiStrip, Meter, PageHeader, SaveStatus, Section, Switch, Tag, useAutoSave } from "@/v2";

const ZONES = [
  "Europe/Paris",
  "Europe/London",
  "Europe/Brussels",
  "Europe/Zurich",
  "America/Montreal",
  "America/New_York",
  "America/Los_Angeles",
  "Africa/Casablanca",
  "Africa/Abidjan",
  "Asia/Tokyo",
  "Australia/Sydney",
  "UTC",
];

/** Country shown beside a time zone; zones without one (UTC) show none. */
const FLAGS: Readonly<Record<string, string>> = {
  "Europe/Paris": "fr",
  "Europe/London": "gb",
  "Europe/Brussels": "be",
  "Europe/Zurich": "ch",
  "America/Montreal": "ca",
  "America/New_York": "us",
  "America/Los_Angeles": "us",
  "Africa/Casablanca": "ma",
  "Africa/Abidjan": "ci",
  "Asia/Tokyo": "jp",
  "Australia/Sydney": "au",
};

type Form = Readonly<{ enabled: boolean; timezone: string; bp: string }>;

/** Switch quests on, set the server time zone and the weekly creation cap; follow the community quest. Every change autosaves. */
export function QuestsView({
  guildId,
  serverName,
  features,
  quests,
}: Readonly<{ guildId: string; serverName: string; features: ProgressFeatures; quests: Quests }>) {
  const [form, setForm] = useState<Form>({
    enabled: features.questsEnabled,
    timezone: features.timezone,
    bp: String(features.communityMintBp),
  });
  const zones = ZONES.includes(features.timezone) ? ZONES : [features.timezone, ...ZONES];
  const bp = Number(form.bp);
  const bpOk = form.bp.trim() !== "" && Number.isInteger(bp) && bp >= COMMUNITY_MINT_BP.min && bp <= COMMUNITY_MINT_BP.max;

  // While the cap is out of range the last valid version is kept, so nothing the database would refuse is sent.
  const [sent, setSent] = useState(form);
  if (bpOk && sent !== form) setSent(form);
  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveQuestSettings(guildId, {
        questsEnabled: value.enabled,
        timezone: value.timezone,
        communityMintBp: Number(value.bp),
      });
      if (!result.ok) throw new Error(result.message);
    },
    { label: "quest settings" },
  );

  const cap = Math.floor((quests.moneySupply * (bpOk ? bp : features.communityMintBp)) / 10_000);
  const current = quests.current;

  return (
    <div className="pg-quests">
      <PageHeader title="Quests" description={`${serverName} · Goals that bring members back`}>
        <span className="qsw">
          {form.enabled ? "Open" : "Closed"}
          <Switch checked={form.enabled} label="Open quests" onChange={(enabled) => setForm({ ...form, enabled })} />
        </span>
        <SaveStatus state={state} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Money supply", value: short(quests.moneySupply), context: "coins in circulation" },
          { label: "Cap per week", value: short(cap), context: "community quests may create" },
          { label: "Created, 7 days", value: short(quests.minted7d), context: form.enabled ? "quests on" : "quests off" },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Community quest">
          <Section
            title="Community quest"
            caption={`Week of ${quests.weekStart}`}
            aside={
              current ? (
                <Tag tone={current.doneAt ? "ac" : "warn"}>{current.doneAt ? `Done +${short(current.minted)}` : "In progress"}</Tag>
              ) : undefined
            }
          >
            {current ? (
              <div className="cq">
                <div>
                  <b>{current.name ?? current.questId}</b>
                  <small>{current.description}</small>
                </div>
                <Meter value={Math.min(current.progress, current.goal)} max={current.goal} label="Community quest progress" />
                <span className="hn">{number(current.contributors)} contributors</span>
              </div>
            ) : (
              <EmptyState icon="target" title="No contribution yet" />
            )}
          </Section>
          <Section title="Previous weeks" caption="The community quests of the weeks before.">
            {quests.history.length === 0 ? (
              <EmptyState icon="clock" title="Nothing yet" />
            ) : (
              <div className="feed">
                {quests.history.map((row) => (
                  <div className="row" key={row.weekStart}>
                    <span className="wk mono">{row.weekStart}</span>
                    <span className="grow">
                      <b>{row.name ?? row.questId}</b>
                      <small>
                        {number(Math.min(row.progress, row.goal))} / {number(row.goal)}
                      </small>
                    </span>
                    <Tag tone={row.doneAt ? "ac" : undefined}>{row.doneAt ? `+${short(row.minted)}` : "Missed"}</Tag>
                  </div>
                ))}
              </div>
            )}
          </Section>
        </section>
        <section className="col colB" aria-label="Settings">
          <div className="sh">
            <div>
              <h2 className="t">Settings</h2>
              <p>When quests reset and how much money they may create.</p>
            </div>
          </div>
          <div className="fx">
            <div className="fld2">
              <span className="lb">Server time zone</span>
              <span className="hn">Daily at midnight, weekly on Monday.</span>
              <Dropdown
                label="Server time zone"
                value={form.timezone}
                options={zones.map((zone) => ({ value: zone, label: zone, lead: FLAGS[zone] ? <Flag code={FLAGS[zone]} /> : undefined }))}
                onChange={(timezone) => setForm({ ...form, timezone })}
              />
            </div>
            <div className="set">
              <span className="grow">
                <b>Weekly creation cap</b>
                <small>
                  Basis points of the supply, {COMMUNITY_MINT_BP.min}–{COMMUNITY_MINT_BP.max}.
                </small>
              </span>
              <span className="qunit">
                <Input
                  className="qin"
                  type="number"
                  inputMode="numeric"
                  min={COMMUNITY_MINT_BP.min}
                  max={COMMUNITY_MINT_BP.max}
                  aria-label="Weekly creation cap"
                  invalid={!bpOk}
                  value={form.bp}
                  onChange={(event) => setForm({ ...form, bp: event.target.value })}
                />
                <span>bp</span>
              </span>
            </div>
            <p className="hn">Counters run whether quests are open or closed.</p>
          </div>
        </section>
      </div>
    </div>
  );
}
