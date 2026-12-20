"use client";

import { Fragment, useMemo, useState, type ReactNode } from "react";
import { saveOnboarding } from "@/app/servers/[guildId]/onboarding/actions";
import type { Onboarding, OnboardingSettings } from "@/lib/panel-db/tools/tools-schema";
import { ChannelDropdown, Icon, PageHeader, RoleChips, SaveStatus, Switch, Textarea, useAutoSave, type IconName } from "@/v2";

type Moment = "welcome" | "dm" | "farewell";

const MOMENTS: Record<
  Moment,
  Readonly<{
    title: string;
    description: string;
    where: string;
    icon: IconName;
    max: number;
    enabled: keyof OnboardingSettings;
    channel?: keyof OnboardingSettings;
    message: keyof OnboardingSettings;
  }>
> = {
  welcome: {
    title: "Welcome message",
    description: "Posted in a channel when someone joins.",
    where: "Welcome channel",
    icon: "hash",
    max: 500,
    enabled: "welcomeEnabled",
    channel: "welcomeChannelId",
    message: "welcomeMessage",
  },
  dm: {
    title: "Direct message",
    description: "A private note to the newcomer: rules, links, what to do first.",
    where: "Direct message",
    icon: "message",
    max: 1000,
    enabled: "dmEnabled",
    message: "dmMessage",
  },
  farewell: {
    title: "Farewell message",
    description: "Posted in a channel when someone leaves.",
    where: "Farewell channel",
    icon: "hash",
    max: 500,
    enabled: "farewellEnabled",
    channel: "farewellChannelId",
    message: "farewellMessage",
  },
};

const TAB_TITLE: Record<Moment, string> = { welcome: "Welcome", dm: "Direct message", farewell: "Farewell" };

const VARIABLES = [
  ["{user}", "mentions the member"],
  ["{name}", "their name"],
  ["{server}", "the server"],
  ["{count}", "the member count"],
] as const;

/** Splits a message on its variables so the sample member can be shown highlighted in the preview. */
function preview(text: string, server: string): ReactNode {
  return text.split(/(\{user\}|\{name\}|\{server\}|\{count\})/).map((part, index) => {
    if (part === "{user}")
      return (
        <span key={index} className="men">
          @Aiko
        </span>
      );
    if (part === "{name}") return "Aiko";
    if (part === "{server}") return server;
    if (part === "{count}") return "1,284";
    return <Fragment key={index}>{part}</Fragment>;
  });
}

/** The three moments of a member's life on the server; edit one at a time, see it as Discord shows it. Every change autosaves. */
export function OnboardingView({
  guildId,
  serverName,
  onboarding,
}: Readonly<{ guildId: string; serverName: string; onboarding: Onboarding }>) {
  const [moment, setMoment] = useState<Moment>("welcome");
  const [settings, setSettings] = useState<OnboardingSettings>({
    welcomeEnabled: onboarding.welcomeEnabled,
    welcomeChannelId: onboarding.welcomeChannelId,
    welcomeMessage: onboarding.welcomeMessage,
    farewellEnabled: onboarding.farewellEnabled,
    farewellChannelId: onboarding.farewellChannelId,
    farewellMessage: onboarding.farewellMessage,
    dmEnabled: onboarding.dmEnabled,
    dmMessage: onboarding.dmMessage,
    autoRoleIds: onboarding.autoRoleIds,
  });
  const patch = (change: Partial<OnboardingSettings>) => setSettings((value) => ({ ...value, ...change }));

  const valid = useMemo(
    () =>
      settings.welcomeMessage.trim() !== "" &&
      settings.farewellMessage.trim() !== "" &&
      settings.dmMessage.trim() !== "" &&
      (!settings.welcomeEnabled || settings.welcomeChannelId !== null) &&
      (!settings.farewellEnabled || settings.farewellChannelId !== null),
    [settings],
  );
  // While something is missing the last complete version is kept, so nothing the database would refuse is ever sent.
  const [sent, setSent] = useState(settings);
  if (valid && sent !== settings) setSent(settings);

  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveOnboarding(guildId, value);
      if (!result.ok) throw new Error(result.message);
    },
    { label: "onboarding" },
  );

  const def = MOMENTS[moment];
  const on = settings[def.enabled] as boolean;
  const text = settings[def.message] as string;
  const channelId = def.channel ? (settings[def.channel] as string | null) : null;
  const missingChannel = def.channel !== undefined && on && channelId === null;
  const empty = text.trim() === "";
  const channelName = onboarding.channels.find((item) => item.id === channelId)?.name;

  return (
    <>
      <PageHeader title="Onboarding" description={`${serverName} · What members see when they arrive and leave`}>
        <SaveStatus state={state} />
      </PageHeader>
      <nav className="jr" role="tablist" aria-label="Moments" style={{ ["--x" as string]: Object.keys(MOMENTS).indexOf(moment) }}>
        <span className="jrbar" aria-hidden="true" />
        {(Object.keys(MOMENTS) as Moment[]).map((key, index) => {
          const item = MOMENTS[key];
          const isOn = settings[item.enabled] as boolean;
          const channel = item.channel ? (settings[item.channel] as string | null) : null;
          const warn = isOn && item.channel !== undefined && channel === null;
          const detail =
            key === "dm"
              ? "In private"
              : channel
                ? `#${onboarding.channels.find((c) => c.id === channel)?.name ?? "channel"}`
                : "No channel";
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={moment === key}
              className={`jn${moment === key ? " sel" : ""}${isOn ? " on" : ""}${warn ? " warn" : ""}`}
              onClick={() => setMoment(key)}
            >
              <span className="no">{String(index + 1).padStart(2, "0")}</span>
              <span className="tt">{TAB_TITLE[key]}</span>
              <span className="stt">
                <i className="dot" />
                {warn ? "Needs a channel" : isOn ? "On" : "Off"}
                <span className="dt">{isOn && !warn ? `· ${detail}` : ""}</span>
              </span>
            </button>
          );
        })}
      </nav>
      <div className="ob">
        <section className="ed" aria-label={def.title}>
          <div className="eh">
            <div>
              <h2>{def.title}</h2>
              <p>{def.description}</p>
            </div>
            <Switch checked={on} label={def.title} onChange={(next) => patch({ [def.enabled]: next })} />
          </div>
          <div className={`fz${on ? "" : " off"}`}>
            {def.channel && (
              <div className="f3">
                <div className="lr">
                  <span className="lb">Channel</span>
                  <span className="hn">Where it is posted</span>
                </div>
                <ChannelDropdown
                  label={def.where}
                  value={channelId}
                  channels={onboarding.channels}
                  invalid={missingChannel}
                  onChange={(next) => patch({ [def.channel as string]: next })}
                />
                {missingChannel && (
                  <span className="ferr" role="alert">
                    Choose a channel before turning this on.
                  </span>
                )}
              </div>
            )}
            <div className="f3">
              <div className="lr">
                <span className="lb">Message</span>
                <span className={`ct${text.length >= def.max ? " bad" : ""}`}>
                  {text.length}/{def.max}
                </span>
              </div>
              <Textarea
                aria-label={`${def.title} text`}
                maxLength={def.max}
                invalid={empty}
                value={text}
                onChange={(event) => patch({ [def.message]: event.target.value })}
              />
              <div className="vars">
                <span>Insert</span>
                {VARIABLES.map(([variable, meaning]) => (
                  <button
                    key={variable}
                    type="button"
                    title={meaning}
                    onClick={() => patch({ [def.message]: `${text}${variable}`.slice(0, def.max) })}
                  >
                    {variable}
                  </button>
                ))}
              </div>
              {empty && (
                <span className="ferr" role="alert">
                  The message cannot be empty.
                </span>
              )}
            </div>
            {moment === "welcome" && (
              <div className="f3">
                <div className="lr">
                  <span className="lb">Roles given on arrival</span>
                  <span className="ct">{settings.autoRoleIds.length}/5</span>
                </div>
                <span className="hn">Only roles the bot can give are offered.</span>
                <RoleChips
                  label="Roles given on arrival"
                  roles={onboarding.roles}
                  value={settings.autoRoleIds}
                  assignableOnly
                  max={5}
                  onChange={(autoRoleIds) => patch({ autoRoleIds })}
                />
              </div>
            )}
            {moment === "dm" && (
              <div className="note">
                <Icon name="info" />
                <span>A private note to the newcomer. It is skipped when the member closed their direct messages.</span>
              </div>
            )}
          </div>
        </section>
        <aside className="pv" aria-label="Preview">
          <div className="sh">
            <div>
              <h2 className="t">Preview</h2>
              <p>What the member sees, with a sample member.</p>
            </div>
          </div>
          <div className={`chat${on ? "" : " off"}`}>
            <div className="chh">
              <Icon name={def.icon} />
              {moment === "dm" ? "Direct message" : channelName ? `#${channelName}` : "No channel chosen"}
            </div>
            <div className="chm">
              <span className="bot">
                <Icon name="sparkle" />
              </span>
              <div>
                <div className="mh">
                  <b>Sakutina</b>
                  <i>BOT</i>
                  <time>Today at 20:41</time>
                </div>
                <p className="mb">{empty ? <span className="ph">Write a message to see it here.</span> : preview(text, serverName)}</p>
                {moment === "welcome" && settings.autoRoleIds.length > 0 && (
                  <div className="sys">
                    <Icon name="check" />
                    {settings.autoRoleIds.length === 1 ? "1 role given" : `${settings.autoRoleIds.length} roles given`}
                  </div>
                )}
              </div>
            </div>
            {!on && <div className="offv">Turned off. Nobody sees this message.</div>}
          </div>
        </aside>
      </div>
    </>
  );
}
