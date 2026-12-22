"use client";

import { useState } from "react";
import { saveProgress } from "@/app/servers/[guildId]/progression/actions";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, short } from "@/lib/format";
import { PROGRESS_LIMITS, levelRewardFor, type Progress, type ProgressSettings } from "@/lib/panel-db/progress/progress-schema";
import { EmptyState, Icon, KpiStrip, PageHeader, SaveStatus, Section, Switch, useAutoSave } from "@/v2";

type NumberKey = { [K in keyof ProgressSettings]: ProgressSettings[K] extends number ? K : never }[keyof ProgressSettings];
type Form = Readonly<Record<NumberKey, string> & { enabled: boolean; announceLevelUp: boolean }>;

const NUMBER_KEYS: readonly NumberKey[] = [
  "messageXp",
  "messageCooldownSeconds",
  "voiceXp",
  "reactionXp",
  "decayPercent",
  "dailyXpCap",
  "levelRewardBp",
  "levelRewardMin",
  "levelRewardMax",
  "rewardBudgetPermille",
];

const parse = (text: string, key: NumberKey): number | null => {
  const value = Number(text);
  const { min, max } = PROGRESS_LIMITS[key];
  return text.trim() !== "" && Number.isInteger(value) && value >= min && value <= max ? value : null;
};

function NumRow({
  title,
  hint,
  unit,
  field,
  form,
  onChange,
  step = 1,
}: Readonly<{
  title: string;
  hint: string;
  unit: string;
  field: NumberKey;
  form: Form;
  onChange: (key: NumberKey, value: string) => void;
  step?: number;
}>) {
  const { min, max } = PROGRESS_LIMITS[field];
  const nudge = (direction: 1 | -1) => {
    const value = Math.trunc(Number(form[field])) || 0;
    onChange(field, String(Math.min(max, Math.max(min, value + direction * step))));
  };
  return (
    <div className="set">
      <span className="grow">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      <span className={parse(form[field], field) === null ? "stp xpstp err" : "stp xpstp"} role="group" aria-label={title}>
        <button type="button" aria-label={`Decrease ${title}`} onClick={() => nudge(-1)}>
          <Icon name="minus" />
        </button>
        <span className="v">
          <input
            type="number"
            inputMode="numeric"
            min={min}
            max={max}
            aria-label={title}
            aria-invalid={parse(form[field], field) === null || undefined}
            style={{ width: `${Math.max(2, form[field].length)}ch` }}
            value={form[field]}
            onChange={(event) => onChange(field, event.target.value)}
          />
          <small>{unit}</small>
        </span>
        <button type="button" aria-label={`Increase ${title}`} onClick={() => nudge(1)}>
          <Icon name="plus" />
        </button>
      </span>
    </div>
  );
}

/** What activity earns, the brakes against farming, what a level pays and the best members. Every change autosaves. */
export function ProgressionView({ guildId, serverName, progress }: Readonly<{ guildId: string; serverName: string; progress: Progress }>) {
  const [form, setForm] = useState<Form>({
    enabled: progress.enabled,
    announceLevelUp: progress.announceLevelUp,
    messageXp: String(progress.messageXp),
    messageCooldownSeconds: String(progress.messageCooldownSeconds),
    voiceXp: String(progress.voiceXp),
    reactionXp: String(progress.reactionXp),
    decayPercent: String(progress.decayPercent),
    dailyXpCap: String(progress.dailyXpCap),
    levelRewardBp: String(progress.levelRewardBp),
    levelRewardMin: String(progress.levelRewardMin),
    levelRewardMax: String(progress.levelRewardMax),
    rewardBudgetPermille: String(progress.rewardBudgetPermille),
  });
  const set = (key: NumberKey, value: string) => setForm((current) => ({ ...current, [key]: value }));

  const values = NUMBER_KEYS.map((key) => parse(form[key], key));
  const settings: ProgressSettings | null = values.every((v) => v !== null)
    ? ({
        enabled: form.enabled,
        announceLevelUp: form.announceLevelUp,
        ...Object.fromEntries(NUMBER_KEYS.map((key, index) => [key, values[index]])),
      } as ProgressSettings)
    : null;
  const valid = settings !== null && settings.levelRewardMax >= settings.levelRewardMin;

  // While something is out of range the last complete version is kept, so nothing the database would refuse is sent.
  const [sent, setSent] = useState(form);
  if (valid && sent !== form) setSent(form);
  const state = useAutoSave(
    sent,
    async (value) => {
      const next = {
        enabled: value.enabled,
        announceLevelUp: value.announceLevelUp,
        ...Object.fromEntries(NUMBER_KEYS.map((key) => [key, Number(value[key])])),
      } as ProgressSettings;
      const result = await saveProgress(guildId, next);
      if (!result.ok) throw new Error(result.message);
    },
    { label: "XP settings" },
  );

  const reward = settings ? levelRewardFor(progress.reserve, settings) : 0;
  const budget =
    progress.budgetToday ?? Math.floor((progress.reserve * (settings?.rewardBudgetPermille ?? progress.rewardBudgetPermille)) / 1000);
  const topXp = Math.max(1, ...progress.top.map((member) => member.xp));
  const inverted = settings !== null && settings.levelRewardMax < settings.levelRewardMin;

  return (
    <div className="pg-progression">
      <PageHeader title="XP & levels" description={`${serverName} · How members earn XP and what levels pay`}>
        <span className="xpsw">
          {form.enabled ? "Earning" : "Paused"}
          <Switch checked={form.enabled} label="Earn XP automatically" onChange={(enabled) => setForm({ ...form, enabled })} />
        </span>
        <SaveStatus state={state} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Members with XP", value: number(progress.xpMembers), context: form.enabled ? "auto XP on" : "auto XP off" },
          { label: "Reserve", value: short(progress.reserve), context: "coins" },
          { label: "One level pays", value: short(reward), context: "from the reserve" },
          {
            label: "Reward budget today",
            value: `${short(progress.paidToday)} / ${short(budget)}`,
            context: "shared by levels, quests, jobs",
          },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Earning">
          <div className="sh">
            <div>
              <h2 className="t">Earning XP</h2>
              <p>What a member gets for being around. Events and quests give XP anyway.</p>
            </div>
          </div>
          <div className="feed">
            <NumRow title="Per message" hint="Counted at most once per cooldown." unit="XP" field="messageXp" form={form} onChange={set} />
            <NumRow
              title="Message cooldown"
              hint="Between counted messages."
              unit="s"
              field="messageCooldownSeconds"
              step={5}
              form={form}
              onChange={set}
            />
            <NumRow
              title="Per voice minute"
              hint="Per minute, with someone, not AFK."
              unit="XP"
              field="voiceXp"
              form={form}
              onChange={set}
            />
            <NumRow title="Per reaction" hint="At most every 30 s." unit="XP" field="reactionXp" form={form} onChange={set} />
            <div className="set">
              <span className="grow">
                <b>Announce level ups</b>
                <small>In the channel they wrote in.</small>
              </span>
              <Switch
                checked={form.announceLevelUp}
                label="Announce level ups"
                onChange={(announceLevelUp) => setForm({ ...form, announceLevelUp })}
              />
            </div>
          </div>
          <div className="sh">
            <div>
              <h2 className="t">Against farming</h2>
              <p>Brakes that keep XP fair.</p>
            </div>
          </div>
          <div className="feed">
            <NumRow title="Decay" hint="Each gain is worth less, floor 20%." unit="%" field="decayPercent" form={form} onChange={set} />
            <NumRow title="Daily cap" hint="Per day, 0 = no cap." unit="XP" field="dailyXpCap" step={50} form={form} onChange={set} />
          </div>
          <div className="sh">
            <div>
              <h2 className="t">What a level pays</h2>
              <p>Taken from the server reserve.</p>
            </div>
          </div>
          <div className="feed">
            <NumRow
              title="Share of the reserve"
              hint="Basis points, 2 = 0.02%."
              unit="bp"
              field="levelRewardBp"
              form={form}
              onChange={set}
            />
            <NumRow title="At least" hint="Minimum per level." unit="coins" field="levelRewardMin" step={10} form={form} onChange={set} />
            <NumRow title="At most" hint="Maximum per level." unit="coins" field="levelRewardMax" step={100} form={form} onChange={set} />
            <NumRow
              title="Daily reward budget"
              hint="Per day, shared by levels, quests, jobs."
              unit="‰"
              field="rewardBudgetPermille"
              form={form}
              onChange={set}
            />
            {inverted && (
              <p className="xperr" role="alert">
                The maximum cannot be below the minimum.
              </p>
            )}
          </div>
        </section>
        <section className="col colB" aria-label="Leaderboard">
          <Section title="Leaderboard" caption="Top members right now.">
            {progress.top.length === 0 ? (
              <EmptyState icon="star" title="Nobody has XP yet" />
            ) : (
              <div className="feed lb">
                {progress.top.map((member) => {
                  const name = member.name ?? `Member …${member.memberId.slice(-4)}`;
                  const avatar = memberAvatarUrl(member.memberId, member.avatar);
                  return (
                    <div className="row" key={member.memberId}>
                      <span className="pfp">
                        {avatar ? (
                          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
                          <img src={avatar} alt="" />
                        ) : (
                          name.slice(0, 2).toUpperCase()
                        )}
                      </span>
                      <span className="grow">
                        <b>{name}</b>
                        <small>{number(member.xp)} XP</small>
                      </span>
                      <span className="pb">
                        <i style={{ width: `${Math.round((member.xp / topXp) * 100)}%` }} />
                      </span>
                      <span className="lvn mono">Lvl {member.level}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Section>
        </section>
      </div>
    </div>
  );
}
