"use client";

import { hitsText, ACTION_OPTIONS, RULES } from "@/lib/panel-db/automod/automod-format";
import { THRESHOLDS, type Rule, type RuleKey } from "@/lib/panel-db/automod/automod-schema";
import type { RulePatch } from "@/lib/panel-db/automod/automod";
import { Dropdown, Icon, Switch, Tile } from "@/v2";
import { Chips, type Named } from "./chips";
import { Stepper } from "./stepper";

export function RuleList({
  rules,
  selected,
  onSelect,
}: Readonly<{ rules: Readonly<Record<RuleKey, Rule>>; selected: RuleKey; onSelect: (key: RuleKey) => void }>) {
  return (
    <section className="col colA" aria-label="Rules">
      <div className="sh">
        <div>
          <h2 className="t">Rules</h2>
          <p>Pick one to set what happens when it triggers.</p>
        </div>
      </div>
      <div className="feed">
        {RULES.map(({ key, name, description, icon }) => {
          const { enabled, hits } = rules[key];
          const current = key === selected;

          return (
            <button
              key={key}
              type="button"
              className={`row sel-row${current ? " sel" : ""}${enabled ? "" : " off"}`}
              aria-pressed={current}
              onClick={() => onSelect(key)}
            >
              <Tile icon={icon} accent={current} />
              <span className="grow">
                <b>{name}</b>
                <small>{description}</small>
              </span>
              <span className="amhit">{hitsText(hits)}</span>
              <span className={enabled ? "tag ac" : "tag"}>{enabled ? "On" : "Off"}</span>
              <Icon name="right" className="chev-r" />
            </button>
          );
        })}
      </div>
    </section>
  );
}

export function RuleDetail({
  ruleKey,
  rule,
  roles,
  channels,
  onPatch,
}: Readonly<{
  ruleKey: RuleKey;
  rule: Rule;
  roles: readonly Named[];
  channels: readonly Named[];
  /** `message` is the confirmation shown once saved; `undo` restores what was there. */
  onPatch: (patch: RulePatch, message: string, key: string, undo?: RulePatch) => void;
}>) {
  const { name, icon, trigger } = RULES.find((item) => item.key === ruleKey)!;
  const limits = THRESHOLDS[ruleKey];
  const amount = (value: number) => (trigger ? `${value} ${trigger.unit}` : "");

  return (
    <section className="col colB" aria-label="Rule settings">
      <div className="amh">
        <Tile icon={icon} accent />
        <span className="grow">
          <b>{name}</b>
          <small>
            {rule.hits} {rule.hits === 1 ? "action" : "actions"} in the last 7 days
          </small>
        </span>
      </div>
      <div className="ambody" key={ruleKey}>
        <div className="set">
          <span className="grow">
            <b>Rule enabled</b>
            <small>{rule.enabled ? "Messages are being checked." : "This rule is paused."}</small>
          </span>
          <Switch
            checked={rule.enabled}
            label="Rule enabled"
            onChange={(enabled) => onPatch({ enabled }, `${name} turned ${enabled ? "on" : "off"}`, `ru-${ruleKey}`, { enabled: !enabled })}
          />
        </div>
        <div className="f2">
          <span className="fl2">When it triggers</span>
          <Dropdown
            label="When it triggers"
            value={rule.action}
            onChange={(action) =>
              onPatch(
                { action },
                `${name}: ${ACTION_OPTIONS.find((option) => option.value === action)!.label.toLowerCase()}`,
                `ac-${ruleKey}`,
                { action: rule.action },
              )
            }
            options={ACTION_OPTIONS}
          />
        </div>
        {trigger && limits && rule.threshold !== null && (
          <div className="set">
            <span className="grow">
              <b>{trigger.label}</b>
              <small>{trigger.help}</small>
            </span>
            <Stepper
              label="Trigger level"
              value={rule.threshold}
              {...limits}
              text={amount(rule.threshold)}
              onChange={(threshold) => onPatch({ threshold }, `${name}: ${amount(threshold)}`, `lv-${ruleKey}`)}
            />
          </div>
        )}
        <div className="amex">
          <div className="fl2">Skipped for</div>
          <Chips
            items={roles}
            value={rule.exemptRoleIds}
            add="Add role"
            onAdd={(role) =>
              onPatch({ exemptRoleIds: [...rule.exemptRoleIds, role.id] }, `${role.name} skipped by ${name}`, `ax-${role.id}`)
            }
            onRemove={(role) =>
              onPatch(
                { exemptRoleIds: rule.exemptRoleIds.filter((id) => id !== role.id) },
                `${role.name} no longer skipped`,
                `ex-${ruleKey}${role.id}`,
                { exemptRoleIds: rule.exemptRoleIds },
              )
            }
          />
        </div>
        <div className="amex">
          <div className="fl2">Skipped in channels</div>
          <Chips
            items={channels}
            value={rule.exemptChannelIds}
            add="Add channel"
            onAdd={(channel) =>
              onPatch({ exemptChannelIds: [...rule.exemptChannelIds, channel.id] }, `${channel.name} skipped by ${name}`, `xc-${ruleKey}`, {
                exemptChannelIds: rule.exemptChannelIds,
              })
            }
            onRemove={(channel) =>
              onPatch(
                { exemptChannelIds: rule.exemptChannelIds.filter((id) => id !== channel.id) },
                `${channel.name} checked again by ${name}`,
                `xc-${ruleKey}`,
                { exemptChannelIds: rule.exemptChannelIds },
              )
            }
          />
        </div>
      </div>
    </section>
  );
}
