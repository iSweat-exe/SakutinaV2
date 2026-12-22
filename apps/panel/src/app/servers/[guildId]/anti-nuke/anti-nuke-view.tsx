"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { askAntiNuke, saveAntiNuke } from "@/app/servers/[guildId]/anti-nuke/actions";
import { timeAgo } from "@/lib/format";
import {
  changes,
  LIMIT_RANGE,
  MAX_TRUSTED,
  type AntiNuke,
  type AntiNukeSettings,
  type LimitKey,
  type PartKey,
  type RequestAction,
  type ResponseMode,
} from "@/lib/panel-db/anti-nuke/anti-nuke-schema";
import { AutoRefresh, Banner, Button, Dropdown, EmptyState, Icon, KpiStrip, Switch, useAutoSave, useToast } from "@/v2";
import { HoldButton } from "./hold-button";
import { incidentSub, incidentTitle, logText, logTime, STATE_LABELS } from "./incident-text";
import "./anti-nuke.css";

const LIMITS: ReadonlyArray<readonly [LimitKey, string, string]> = [
  ["channels", "Channels deleted", "Or created in a burst"],
  ["roles", "Roles deleted", "Or given dangerous permissions"],
  ["members", "Members removed", "Bans and kicks"],
  ["webhooks", "Webhooks created", "Often used to spam after a takeover"],
  ["bots", "Bots added", "New bots with admin rights"],
];

const PARTS: ReadonlyArray<readonly [PartKey, string, string]> = [
  ["channels", "Channels", "With categories, order and permissions"],
  ["roles", "Roles", "With permissions and who had them"],
  ["bans", "Banned members", "Unban everyone removed by the actor"],
  ["server", "Server settings", "Name, icon and verification level"],
];

const RESPONSES: ReadonlyArray<readonly [ResponseMode, string]> = [
  ["strip", "Remove roles"],
  ["ban", "Ban"],
];

const FAILURES: Record<string, string> = {
  attack: "An attack is being handled: the last good snapshot is kept.",
  no_snapshot: "There is no snapshot yet.",
  not_owner: "Only the server owner can ask for it.",
  gone: "The bot is no longer in this server.",
};

/** Detection rules and restore options (autosaved, owner only), the snapshot buttons and the incidents. */
export function AntiNukeView({ guildId, serverName, antiNuke }: Readonly<{ guildId: string; serverName: string; antiNuke: AntiNuke }>) {
  const toast = useToast();
  const router = useRouter();
  const [form, setForm] = useState<AntiNukeSettings>(antiNuke.settings);
  const [open, setOpen] = useState<string | null>(null);
  const [requesting, startRequest] = useTransition();
  const owner = antiNuke.isOwner;
  const settings = owner ? form : antiNuke.settings;
  const { pending, lastFailure, snapshot } = antiNuke;

  const saved = useRef(antiNuke.settings);
  const state = useAutoSave(
    form,
    async (value) => {
      const patch = changes(saved.current, value);
      if (!patch) return;
      const result = await saveAntiNuke(guildId, patch);
      if (!result.ok) throw new Error(result.error);
      saved.current = value;
    },
    { label: "Anti-Nuke settings" },
  );

  // The bot takes the snapshot a few seconds after the click: announce it once the request is gone without failing.
  const awaited = useRef(pending?.action === "snapshot");
  useEffect(() => {
    if (pending?.action === "snapshot") {
      awaited.current = true;
    } else if (awaited.current && !pending) {
      awaited.current = false;
      if (lastFailure?.action !== "snapshot") toast.ok("Snapshot taken", { key: "snap" });
    }
  }, [pending, lastFailure, toast]);

  function change(label: string, key: string, next: AntiNukeSettings) {
    const previous = form;
    setForm(next);
    toast.ok(label, { key, undo: () => setForm(previous) });
  }

  function request(action: RequestAction) {
    startRequest(async () => {
      const result = await askAntiNuke(guildId, action);
      // Shows the pending request at once: the buttons stay locked until the bot has run it.
      if (result.ok) router.refresh();
      if (!result.ok) {
        const text = result.error === "forbidden" ? "Only the server owner can do that" : "The request could not be sent";
        toast.bad(text, { key: action });
      } else if (action === "restore") {
        toast.warn("Restore started from the last snapshot", { key: action });
      } else {
        toast.ok("Snapshot requested", { key: "snap" });
      }
    });
  }

  const names = new Map<string, string>();
  for (const person of [...antiNuke.candidates, ...antiNuke.trusted]) {
    if (person.name) names.set(person.id, person.name);
  }
  const nameOf = (id: string) => names.get(id) ?? id;
  const addable = antiNuke.candidates.filter((candidate) => !settings.trustedIds.includes(candidate.id));

  const age = snapshot ? Date.parse(antiNuke.generatedAt) - Date.parse(snapshot.takenAt) : 0;
  const busy = requesting || pending !== null || antiNuke.restoring;

  return (
    <div className="pg-antinuke">
      <AutoRefresh ms={pending || antiNuke.restoring ? 3000 : 20000} />
      <header className="head rise">
        <div>
          <h1 className="tt">
            <LockMark />
            <span>Anti-Nuke</span>
          </h1>
          <p className="sub">{serverName} · Stops a compromised admin or bot, then puts the server back</p>
        </div>
        <div className="tools">
          {owner ? (
            <span className={`saved${state === "saving" ? " busy" : ""}`} role="status">
              <Icon name={state === "error" ? "alert" : "check"} />
              {state === "saving" ? "Saving…" : state === "error" ? "Not saved" : "All changes saved"}
            </span>
          ) : (
            <span className="saved ro">
              <Icon name="lock" />
              Only the server owner can change this
            </span>
          )}
        </div>
      </header>

      {antiNuke.missingPermissions.length > 0 && (
        <Banner tone="warn" title="The bot is missing permissions">
          {antiNuke.missingPermissions.join(", ")}. Without them some attacks go unseen or cannot be repaired.
        </Banner>
      )}
      {lastFailure && (
        <Banner tone="bad" title={`The last ${lastFailure.action} request failed`}>
          {FAILURES[lastFailure.error ?? ""] ?? "The bot could not run it."}
        </Banner>
      )}

      <section className="rise" style={{ ["--d" as string]: "70ms" }} aria-label="Key figures">
        <KpiStrip
          items={[
            { label: "Attacks stopped, 30 d", value: String(antiNuke.stopped30d), context: "actors cut off by the bot" },
            { label: "Items restored", value: String(antiNuke.restored30d), context: "channels and roles rebuilt" },
            {
              label: "Last snapshot",
              value: !snapshot ? "None" : age < 60_000 ? "Now" : timeAgo(new Date(snapshot.takenAt), new Date(antiNuke.generatedAt)),
              context: snapshot ? `${snapshot.channels} channels, ${snapshot.roles} roles` : "taken once protection is on",
            },
          ]}
        />
      </section>

      <div className="cols2 rise" style={{ ["--d" as string]: "130ms" }}>
        <section className="col colA" aria-label="Detection">
          <Heading title="Detection" text="Going past a limit within 60 seconds stops the actor." />
          <div className="set">
            <span className="grow">
              <b>Protection</b>
              <small>{settings.enabled ? "Admin actions are being watched." : "The server is not protected."}</small>
            </span>
            <Switch
              label="Protection"
              disabled={!owner}
              checked={settings.enabled}
              onChange={(enabled) => change(enabled ? "Anti-Nuke turned on" : "Anti-Nuke turned off", "prot", { ...form, enabled })}
            />
          </div>
          {LIMITS.map(([key, title, hint]) => {
            const value = settings.limits[key];
            const step = (by: number) =>
              change(`${title}: ${value + by}`, `lim:${key}`, { ...form, limits: { ...form.limits, [key]: value + by } });
            return (
              <div className="set" key={key}>
                <span className="grow">
                  <b>{title}</b>
                  <small>{hint}</small>
                </span>
                <div className="stp" role="group" aria-label={title}>
                  <button type="button" aria-label="Decrease" disabled={!owner || value <= LIMIT_RANGE.min} onClick={() => step(-1)}>
                    &minus;
                  </button>
                  <span className="sv">{value}</span>
                  <button type="button" aria-label="Increase" disabled={!owner || value >= LIMIT_RANGE.max} onClick={() => step(1)}>
                    +
                  </button>
                </div>
              </div>
            );
          })}

          <div className="sh nxgap2">
            <div>
              <h2 className="t">Response</h2>
              <p>What happens to whoever crosses a limit.</p>
            </div>
          </div>
          <div className="nxf">
            <ResponsePicker
              value={settings.response}
              disabled={!owner}
              onChange={(response, label) => change(`Response: ${label.toLowerCase()}`, "resp", { ...form, response })}
            />
            <p className="nxnote">
              {settings.response === "ban"
                ? "The actor is banned at once."
                : "The actor loses every role and stays in the server for review."}
            </p>
          </div>

          <div className="nxf nxtrust">
            <span>Trusted, never stopped</span>
            <div className="chps">
              <span className="chp">Server owner</span>
              {settings.trustedIds.map((id) => (
                <span className="chp" key={id}>
                  {nameOf(id)}
                  {owner && (
                    <button
                      type="button"
                      aria-label={`Remove ${nameOf(id)}`}
                      onClick={() =>
                        change(`${nameOf(id)} no longer trusted`, "tr", {
                          ...form,
                          trustedIds: form.trustedIds.filter((other) => other !== id),
                        })
                      }
                    >
                      <Icon name="x" />
                    </button>
                  )}
                </span>
              ))}
              {owner && (
                <div className="nxdd">
                  <Dropdown
                    label="Add trusted"
                    placeholder="Add trusted"
                    value={null}
                    disabled={addable.length === 0 || settings.trustedIds.length >= MAX_TRUSTED}
                    options={addable.map((person) => ({ value: person.id, label: person.name }))}
                    onChange={(id) => change(`${nameOf(id)} is now trusted`, "tr", { ...form, trustedIds: [...form.trustedIds, id] })}
                  />
                </div>
              )}
            </div>
          </div>
        </section>

        <section className="col colB" aria-label="Restore">
          <Heading title="Automatic restore" text="Rebuilds from the last snapshot once the actor is stopped." />
          <div className="set">
            <span className="grow">
              <b>Restore after an attack</b>
              <small>{settings.autoRestore ? "Starts by itself, no one to ask." : "You restore by hand with the button below."}</small>
            </span>
            <Switch
              label="Restore after an attack"
              disabled={!owner}
              checked={settings.autoRestore}
              onChange={(autoRestore) =>
                change(autoRestore ? "Automatic restore on" : "Automatic restore off", "auto", { ...form, autoRestore })
              }
            />
          </div>
          {PARTS.map(([key, title, hint]) => (
            <div className={`set${settings.autoRestore ? "" : " nxdim"}`} key={key}>
              <span className="grow">
                <b>{title}</b>
                <small>{hint}</small>
              </span>
              <Switch
                label={`Restore ${title.toLowerCase()}`}
                disabled={!owner}
                checked={settings.parts[key]}
                onChange={(on) =>
                  change(`${title} ${on ? "restored" : "not restored"}`, `part:${key}`, { ...form, parts: { ...form.parts, [key]: on } })
                }
              />
            </div>
          ))}
          <p className="nxnote">Deleted messages cannot be brought back. Keep the bot’s role above every role it must be able to stop.</p>
          <div className="nxacts">
            <Button
              variant="soft"
              className="sm"
              busy={pending?.action === "snapshot"}
              disabled={!owner || busy}
              onClick={() => request("snapshot")}
            >
              <Icon name="plus" />
              Take snapshot
            </Button>
            <HoldButton
              className="btn sm ghost"
              hint="Hold to restore"
              disabled={!owner || busy || !snapshot}
              onHeld={() => request("restore")}
            >
              <Icon name="rot" />
              Restore snapshot
            </HoldButton>
          </div>
        </section>
      </div>

      <section className="rise" style={{ ["--d" as string]: "190ms" }} aria-label="Incidents">
        <Heading title="Incidents" text="Every attack the bot stopped and what it put back." />
        {antiNuke.incidents.length === 0 && <EmptyState icon="shield" title="No attack so far" hint="Stopped attacks show up here." />}
        {antiNuke.incidents.map((incident) => {
          const expanded = open === incident.id;
          const label = STATE_LABELS[incident.state];
          return (
            <div className="nxinc" key={incident.id}>
              <button type="button" className="nxrow nxib" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : incident.id)}>
                <span className="tile">
                  <Icon name="alert" />
                </span>
                <span className="grow">
                  <b>{incidentTitle(incident)}</b>
                  <small>{incidentSub(incident)}</small>
                </span>
                <span className={`tag ${label.tone}`}>{label.text}</span>
                <Icon name="down" className="nxchev" />
              </button>
              {expanded && (
                <ul className="nxlog">
                  {incident.log.map((entry, index) => (
                    <li key={`${entry.at}:${index}`}>
                      <span className="nxmono">{logTime(entry.at)}</span>
                      <span>{logText(entry, incident)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </section>
    </div>
  );
}

function Heading({ title, text }: Readonly<{ title: string; text: string }>) {
  return (
    <div className="sh">
      <div>
        <h2 className="t">{title}</h2>
        <p>{text}</p>
      </div>
    </div>
  );
}

/** A pill whose accent thumb is a clipped copy of the labels, so that the text changes colour as it slides. */
function ResponsePicker({
  value,
  disabled,
  onChange,
}: Readonly<{ value: ResponseMode; disabled: boolean; onChange: (next: ResponseMode, label: string) => void }>) {
  const index = RESPONSES.findIndex(([id]) => id === value);

  return (
    <div className="segn" role="group" aria-label="Response" style={{ ["--x" as string]: index }}>
      {RESPONSES.map(([id, label]) => (
        <button key={id} type="button" aria-pressed={id === value} disabled={disabled} onClick={() => id !== value && onChange(id, label)}>
          {label}
        </button>
      ))}
      <span className="segov" aria-hidden="true">
        {RESPONSES.map(([id, label]) => (
          <span key={id}>{label}</span>
        ))}
      </span>
    </div>
  );
}

/** The filled padlock of the page title. */
function LockMark() {
  return (
    <svg className="ic" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        className="body"
        d="M8.2 10.5h7.6a3.2 3.2 0 0 1 3.2 3.2v3.6a3.2 3.2 0 0 1-3.2 3.2H8.2A3.2 3.2 0 0 1 5 17.3v-3.6a3.2 3.2 0 0 1 3.2-3.2z"
      />
      <path className="shackle" d="M8 10.5V8a4 4 0 0 1 8 0v2.5" />
      <path className="hole" d="M12 14.5v2" />
    </svg>
  );
}
