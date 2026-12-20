"use client";

import { useRef, useState, useTransition } from "react";
import { askRaid, chooseAlertChannel, saveAntiRaid } from "@/app/servers/[guildId]/anti-raid/actions";
import { timeAgo } from "@/lib/format";
import {
  LIMITS,
  RAID_ACTIONS,
  type AntiRaid,
  type AntiRaidSettings,
  type RaidAction,
  type RaidRecord,
} from "@/lib/panel-db/anti-raid/anti-raid-schema";
import {
  AutoRefresh,
  BarChart,
  Banner,
  Button,
  ChannelDropdown,
  ConfirmDialog,
  EmptyState,
  KpiStrip,
  PageHeader,
  SaveStatus,
  Segmented,
  Switch,
  Tile,
  useAutoSave,
  useToast,
} from "@/v2";

const ACTION_LABELS: Record<RaidAction, string> = { watch: "Watch only", quarantine: "Quarantine", kick: "Kick", ban: "Ban" };
const ACTION_HINTS: Record<RaidAction, string> = {
  watch: "Report only, touch nobody.",
  quarantine: "Time out new joiners for 24 h.",
  kick: "Remove new joiners.",
  ban: "Ban new joiners, wipe the last hour.",
};
const PERMISSIONS: Record<RaidAction, string> = { watch: "", quarantine: "Timeout Members", kick: "Kick Members", ban: "Ban Members" };

type Tab = "live" | "settings" | "history";

function duration(from: string, to: string) {
  const seconds = Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${String(seconds % 60).padStart(2, "0")} s`;
}

type Form = Readonly<{ settings: AntiRaidSettings; channelId: string | null }>;

/** Live state and the lockdown button, the detection rules (autosaved) and the raid history. */
export function AntiRaidView({ guildId, serverName, antiRaid }: Readonly<{ guildId: string; serverName: string; antiRaid: AntiRaid }>) {
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("live");
  const [form, setForm] = useState<Form>({ settings: antiRaid.settings, channelId: antiRaid.alertChannelId });
  const [confirming, setConfirming] = useState(false);
  const [requesting, startRequest] = useTransition();
  // Page loads run on the server's clock; the history is read against it so "ago" never goes negative.
  const [now] = useState(() => Date.parse(antiRaid.generatedAt));
  const { active, pending, settings } = antiRaid;
  const draft = form.settings;
  const set = <K extends keyof AntiRaidSettings>(key: K, value: AntiRaidSettings[K]) =>
    setForm((current) => ({ ...current, settings: { ...current.settings, [key]: value } }));

  const savedChannel = useRef(antiRaid.alertChannelId);
  const state = useAutoSave(
    form,
    async (value) => {
      const result = await saveAntiRaid(guildId, value.settings);
      if (!result.ok) throw new Error(result.error);
      if (value.channelId !== savedChannel.current) {
        const channel = await chooseAlertChannel(guildId, value.channelId);
        if (!channel.ok) throw new Error(channel.error);
        savedChannel.current = value.channelId;
      }
    },
    { label: "Anti-Raid settings" },
  );

  function request(action: "start" | "end") {
    setConfirming(false);
    startRequest(async () => {
      const result = await askRaid(guildId, action);
      if (result.ok) {
        toast.ok(action === "start" ? "Lockdown requested" : "Ending the raid", { key: "raid" });
      } else if (result.error === "invalid") {
        toast.bad(action === "start" ? "A raid is already in progress" : "There is no raid to end", { key: "raid" });
      } else {
        toast.bad("The request could not be sent", { key: "raid" });
      }
    });
  }

  const needs = [
    draft.action !== "watch" ? PERMISSIONS[draft.action] : null,
    draft.lockChannels ? "Manage Roles (on every channel)" : null,
    draft.raiseVerification ? "Manage Server" : null,
  ].filter(Boolean);

  const verb =
    draft.action === "watch"
      ? "report a raid and touch nobody"
      : `${ACTION_LABELS[draft.action].toLowerCase()} every account that joins during the raid`;
  const extra = [draft.lockChannels ? "lock the channels" : null, draft.raiseVerification ? "raise the verification level" : null].filter(
    Boolean,
  );
  const rule = `If ${draft.joinThreshold} accounts join within ${draft.windowSeconds} s, the bot will ${verb}${draft.action === "watch" || extra.length === 0 ? "" : `, ${extra.join(" and ")}`}.`;

  const busy = requesting || pending !== null;
  const tone = active ? "lk" : settings.enabled ? "" : "off";
  const minutes = antiRaid.joinsPerMinute.map((joins, index) => ({
    label: index === antiRaid.joinsPerMinute.length - 1 ? "now" : `−${antiRaid.joinsPerMinute.length - 1 - index}`,
    value: joins,
    tip: `${index === antiRaid.joinsPerMinute.length - 1 ? "This minute" : `${antiRaid.joinsPerMinute.length - 1 - index} min ago`}: ${joins} joins`,
  }));

  return (
    <div className="pg-antiraid">
      <AutoRefresh ms={active || pending ? 3000 : 20000} />
      <PageHeader title="Anti-Raid" description={`${serverName} · Protection against bursts of new accounts`}>
        <SaveStatus state={state} />
      </PageHeader>
      <div className="artabs">
        <Segmented
          label="Anti-Raid view"
          value={tab}
          onChange={setTab}
          options={[
            { value: "live", label: "Live" },
            { value: "settings", label: "Settings" },
            { value: "history", label: "History" },
          ]}
        />
      </div>

      {antiRaid.lastFailure && (
        <Banner tone="bad" title={`The last ${antiRaid.lastFailure.action === "start" ? "lockdown" : "end of raid"} request failed`}>
          {antiRaid.lastFailure.error ?? "The bot could not run it."}
        </Banner>
      )}

      {tab === "live" && (
        <>
          <div className={`arb ${tone}`} role="status">
            <Tile icon="shield" accent />
            <span className="grow">
              <b>{active ? "Raid in progress" : settings.enabled ? "Protected" : "Protection is off"}</b>
              <small>
                {active
                  ? `Started ${timeAgo(new Date(active.startedAt), new Date(now))} · ${active.trigger === "manual" ? `by ${active.startedByName ?? "an admin"}` : "auto-detected"}`
                  : settings.enabled
                    ? `${draft.joinThreshold} joins in ${draft.windowSeconds} s · ${ACTION_LABELS[draft.action]}`
                    : "Joins are not being watched."}
              </small>
            </span>
            {pending && <span className="tag warn">{pending.action === "start" ? "Lockdown requested" : "Ending requested"}</span>}
            {active ? (
              <Button variant="soft" icon="check" busy={requesting} disabled={busy} onClick={() => request("end")}>
                End raid
              </Button>
            ) : (
              <Button variant="danger" icon="bolt" busy={requesting} disabled={busy} onClick={() => setConfirming(true)}>
                Lock down
              </Button>
            )}
          </div>
          <KpiStrip
            items={
              active
                ? [
                    { label: "Joins in this raid", value: String(active.joins) },
                    {
                      label: active.action === "watch" ? "Response" : ACTION_LABELS[active.action],
                      value: active.action === "watch" ? "Watch" : String(active.actioned),
                      context: active.failed > 0 ? `${active.failed} failed` : undefined,
                    },
                    { label: "Channels locked", value: String(active.lockedChannels) },
                    { label: "Verification", value: active.verificationRaised ? "Raised" : "Same" },
                  ]
                : [
                    { label: "Joins, 10 min", value: String(antiRaid.joins10m) },
                    { label: "Young accounts", value: String(antiRaid.youngJoins10m), context: `under ${settings.minAccountAgeDays} days` },
                    { label: "Raids, 30 d", value: String(antiRaid.raids30d) },
                    { label: "Alerts", value: antiRaid.alertChannel ? "On" : "Log only" },
                  ]
            }
          />
          <BarChart title="Joins per minute" caption="New members per minute, last 10 minutes" data={minutes} height={200} />
        </>
      )}

      {tab === "settings" && (
        <div className="cols2">
          <section className="col colA" aria-label="Settings">
            <div className="sh">
              <div>
                <h2 className="t">Detection</h2>
                <p>When a burst of joins counts as a raid.</p>
              </div>
            </div>
            <Setting title="Protection" hint="Watch joins for bursts">
              <Switch checked={draft.enabled} label="Protection" onChange={(value) => set("enabled", value)} />
            </Setting>
            <Setting title="Join threshold" hint="Joins that make a raid">
              <Range
                label="Join threshold"
                limit={LIMITS.joinThreshold}
                step={1}
                value={draft.joinThreshold}
                unit="joins"
                onChange={(v) => set("joinThreshold", v)}
              />
            </Setting>
            <Setting title="Time window" hint="Span the joins are counted in">
              <Range
                label="Time window"
                limit={LIMITS.windowSeconds}
                step={5}
                value={draft.windowSeconds}
                unit="s"
                onChange={(v) => set("windowSeconds", v)}
              />
            </Setting>
            <Setting title="Young account age" hint="Younger accounts are flagged">
              <Range
                label="Young account age"
                limit={LIMITS.minAccountAgeDays}
                step={1}
                value={draft.minAccountAgeDays}
                unit="days"
                onChange={(v) => set("minAccountAgeDays", v)}
              />
            </Setting>

            <div className="sh arsp">
              <div>
                <h2 className="t">Response</h2>
                <p>What the bot does once a raid starts.</p>
              </div>
            </div>
            <Setting title="Accounts that join" hint={ACTION_HINTS[draft.action]}>
              <div className="arseg">
                <Segmented
                  label="Response"
                  value={draft.action}
                  onChange={(value) => set("action", value)}
                  options={RAID_ACTIONS.map((value) => ({ value, label: ACTION_LABELS[value] }))}
                />
              </div>
            </Setting>
            <Setting title="Lock channels" hint="Nobody writes until it ends">
              <Switch checked={draft.lockChannels} label="Lock channels" onChange={(value) => set("lockChannels", value)} />
            </Setting>
            <Setting title="Raise verification" hint="Stricter Discord level">
              <Switch checked={draft.raiseVerification} label="Raise verification" onChange={(value) => set("raiseVerification", value)} />
            </Setting>

            <div className="sh arsp">
              <div>
                <h2 className="t">Alerts</h2>
                <p>Who hears about a raid.</p>
              </div>
            </div>
            <Setting title="Alert channel" hint="Where raids are reported">
              <div className="arch">
                <ChannelDropdown
                  label="Alert channel"
                  value={form.channelId}
                  channels={antiRaid.channels}
                  onChange={(channelId) => setForm((current) => ({ ...current, channelId }))}
                />
              </div>
            </Setting>
            <Setting title="Alert administrators" hint="Mention them in alerts">
              <Switch checked={draft.alertAdmins} label="Alert administrators" onChange={(value) => set("alertAdmins", value)} />
            </Setting>
          </section>
          <section className="col colB" aria-label="Your rule">
            <div className="sh">
              <div>
                <h2 className="t">Your rule</h2>
                <p>Updates as you change the settings.</p>
              </div>
            </div>
            <div className="arrule">
              <p>{rule}</p>
              {needs.length > 0 && (
                <div className="arneed">
                  <b>Bot needs</b>
                  <span>{needs.join(" · ")}</span>
                </div>
              )}
            </div>
          </section>
        </div>
      )}

      {tab === "history" && (
        <section aria-label="Raid history">
          <div className="sh">
            <div>
              <h2 className="t">Raid history</h2>
              <p>Last 30 days.</p>
            </div>
          </div>
          {antiRaid.history.length === 0 ? (
            <EmptyState icon="shield" title="No raid in the last 30 days" hint="Detected and manual lockdowns show up here." />
          ) : (
            <>
              <div className="arhh">
                <span>Started</span>
                <span>Trigger</span>
                <span>Joins</span>
                <span>Response</span>
                <span>Duration</span>
                <span className="e">Ended by</span>
              </div>
              {antiRaid.history.map((raid: RaidRecord) => (
                <div className="arhr" key={raid.id}>
                  <span>{timeAgo(new Date(raid.startedAt), new Date(now))}</span>
                  <span>{raid.trigger === "manual" ? `Lockdown${raid.startedByName ? ` by ${raid.startedByName}` : ""}` : "Detected"}</span>
                  <span className="mono">{raid.joins}</span>
                  <span>
                    {raid.action === "watch" ? "Watch only" : `${ACTION_LABELS[raid.action]} · ${raid.actioned}`}
                    {raid.failed > 0 ? ` · ${raid.failed} failed` : ""}
                  </span>
                  <span className="mono">{duration(raid.startedAt, raid.endedAt)}</span>
                  <span className="e">{raid.endedByName ?? "Ended by itself"}</span>
                </div>
              ))}
            </>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirming}
        danger
        title="Lock the server down?"
        description={`The bot starts a raid response now: ${draft.action === "watch" ? "it only watches and reports" : `${ACTION_LABELS[draft.action].toLowerCase()} for new joins`}${draft.lockChannels ? ", locks the channels" : ""}${draft.raiseVerification ? " and raises verification" : ""}. You can end it at any time.`}
        confirmLabel="Lock down"
        onConfirm={() => request("start")}
        onClose={() => setConfirming(false)}
      />
    </div>
  );
}

function Setting({ title, hint, children }: Readonly<{ title: string; hint: string; children: React.ReactNode }>) {
  return (
    <div className="arset">
      <span className="grow">
        <b>{title}</b>
        <small>{hint}</small>
      </span>
      {children}
    </div>
  );
}

function Range({
  label,
  limit,
  step,
  value,
  unit,
  onChange,
}: Readonly<{
  label: string;
  limit: { min: number; max: number };
  step: number;
  value: number;
  unit: string;
  onChange: (value: number) => void;
}>) {
  return (
    <span className="arsl">
      <input
        className="arr"
        type="range"
        aria-label={label}
        min={limit.min}
        max={limit.max}
        step={step}
        value={value}
        style={{ ["--p" as string]: `${Math.round(((value - limit.min) / (limit.max - limit.min)) * 100)}%` }}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <span className="v">
        {value} {unit}
      </span>
    </span>
  );
}
