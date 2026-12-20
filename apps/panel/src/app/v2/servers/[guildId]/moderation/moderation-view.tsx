"use client";

import { useState, useTransition } from "react";
import { revoke, saveAutomod } from "@/app/servers/[guildId]/moderation/actions";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, timeUntil } from "@/lib/format";
import {
  AUTOMOD_LIMITS,
  type ActiveSanction,
  type Automod,
  type Moderation,
  type SanctionKind,
} from "@/lib/panel-db/moderation/moderation-schema";
import {
  AutoRefresh,
  EmptyState,
  Icon,
  Input,
  KpiStrip,
  PageHeader,
  SaveStatus,
  Segmented,
  Switch,
  Textarea,
  Tile,
  useAutoSave,
  useToast,
  type IconName,
} from "@/v2";

type Filter = "all" | SanctionKind;

const KIND_ICON: Record<SanctionKind, IconName> = { mute: "mute", ban: "gavel", warn: "alert" };
const KIND_LABEL: Record<SanctionKind, string> = { mute: "Mute", ban: "Ban", warn: "Warn" };

const RULES = [
  ["spam", "Spam", "Repeated messages", "message"],
  ["links", "Links", "From members without permission", "link"],
  ["words", "Banned words", "Delete matching messages", "hash"],
  ["mentions", "Mass mentions", "Too many members tagged", "users"],
] as const satisfies ReadonlyArray<readonly [keyof Automod, string, string, IconName]>;

const parseWords = (text: string) => [
  ...new Set(
    text
      .split(/[\n,]/)
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean),
  ),
];

function human(minutes: number) {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${+(minutes / 60).toFixed(1)} h`;
  return `${+(minutes / 1440).toFixed(1)} d`;
}

/** Sanctions in force (lifting is explicit, never automatic) and the auto-moderation rules (autosaved). */
export function ModerationView({
  guildId,
  serverName,
  moderation,
}: Readonly<{ guildId: string; serverName: string; moderation: Moderation }>) {
  const [filter, setFilter] = useState<Filter>("all");
  // The snapshot's own clock, so "ends in 52 min" agrees between server and browser.
  const [now] = useState(() => Date.parse(moderation.generatedAt));
  const waiting = moderation.sanctions.some((sanction) => sanction.revokeStatus === "pending");
  const shown = moderation.sanctions.filter((sanction) => filter === "all" || sanction.kind === filter);
  const countOf = (kind: SanctionKind) => moderation.sanctions.filter((sanction) => sanction.kind === kind).length;

  const initial = moderation.automod;
  const [flags, setFlags] = useState({ spam: initial.spam, links: initial.links, words: initial.words, mentions: initial.mentions });
  const [minutes, setMinutes] = useState(String(initial.muteMinutes));
  const [text, setText] = useState(initial.bannedWords.join("\n"));

  const muteMinutes = Number(minutes);
  const minutesValid =
    minutes.trim() !== "" &&
    Number.isInteger(muteMinutes) &&
    muteMinutes >= AUTOMOD_LIMITS.muteMinutes.min &&
    muteMinutes <= AUTOMOD_LIMITS.muteMinutes.max;
  const words = parseWords(text);
  const wordsValid =
    words.length <= AUTOMOD_LIMITS.bannedWords.count && words.every((word) => word.length <= AUTOMOD_LIMITS.bannedWords.length);
  const valid = minutesValid && wordsValid;

  const form = { ...flags, muteMinutes, bannedWords: words };
  // While something is wrong the last complete version is kept, so nothing the database would refuse is ever sent.
  const [sent, setSent] = useState(form);
  const same = (Object.keys(form) as Array<keyof typeof form>).every((key) =>
    key === "bannedWords" ? form.bannedWords.join("\n") === sent.bannedWords.join("\n") : form[key] === sent[key],
  );
  if (valid && !same) setSent(form);

  const state = useAutoSave(
    sent,
    async (value) => {
      const result = await saveAutomod(guildId, value);
      if (!result.ok) throw new Error(result.error);
    },
    { label: "auto-moderation" },
  );

  return (
    <div className="pg-moderation">
      {waiting && <AutoRefresh ms={4000} />}
      <PageHeader title="Moderation" description={`${serverName} · Sanctions and automatic rules`}>
        <SaveStatus state={state} />
      </PageHeader>
      <KpiStrip
        items={[
          { label: "Actions, 24 h", value: number(moderation.actions24h), context: "logged" },
          { label: "By the bot", value: number(moderation.actionsByBot24h), context: "auto-mod" },
          { label: "Warnings, 7 d", value: number(moderation.warnings7d), context: "given" },
          { label: "Warned twice or more", value: number(moderation.warnedMembers2plus), context: "worth a look" },
        ]}
      />
      <div className="cols2">
        <section className="col colA sanc" aria-label="Active sanctions">
          <div className="sh">
            <div>
              <h2 className="t">Active sanctions</h2>
              <p>Every action is logged.</p>
            </div>
            <div className="mdseg">
              <Segmented
                label="Type"
                value={filter}
                onChange={setFilter}
                options={[
                  { value: "all", label: `All ${moderation.sanctions.length}` },
                  { value: "mute", label: `Mute ${countOf("mute")}` },
                  { value: "ban", label: `Ban ${countOf("ban")}` },
                  { value: "warn", label: `Warn ${countOf("warn")}` },
                ]}
              />
            </div>
          </div>
          {shown.length === 0 ? (
            <EmptyState
              icon="check"
              title={moderation.sanctions.length === 0 ? "All quiet" : "None of this type"}
              hint={moderation.sanctions.length === 0 ? "Active sanctions show up here." : undefined}
            />
          ) : (
            <div className="feed">
              {shown.map((sanction) => (
                <SanctionRow key={sanction.id} guildId={guildId} sanction={sanction} now={now} />
              ))}
            </div>
          )}
        </section>
        <section className="col colB" aria-label="Auto-moderation">
          <div className="sh">
            <div>
              <h2 className="t">Auto-moderation</h2>
              <p>Moderators and administrators are never affected.</p>
            </div>
          </div>
          {RULES.map(([key, name, description, icon]) => (
            <div className="mod" key={key}>
              <Tile icon={icon} accent={flags[key]} />
              <span className="grow">
                <b>{name}</b>
                <small>{description}</small>
              </span>
              <Switch checked={flags[key]} label={name} onChange={(value) => setFlags((current) => ({ ...current, [key]: value }))} />
            </div>
          ))}
          <div className="mdfld">
            <span className="fl">
              <b>Mute length</b>
              <small>
                {minutesValid
                  ? human(muteMinutes)
                  : `Minutes, ${AUTOMOD_LIMITS.muteMinutes.min} to ${number(AUTOMOD_LIMITS.muteMinutes.max)}`}
              </small>
            </span>
            <span className="mdmin">
              <Input
                type="number"
                inputMode="numeric"
                aria-label="Mute length in minutes"
                min={AUTOMOD_LIMITS.muteMinutes.min}
                max={AUTOMOD_LIMITS.muteMinutes.max}
                invalid={!minutesValid}
                value={minutes}
                onChange={(event) => setMinutes(event.target.value)}
              />
              <span>min</span>
            </span>
          </div>
          {!minutesValid && (
            <p className="ferr" role="alert">
              Enter a whole number from {AUTOMOD_LIMITS.muteMinutes.min} to {number(AUTOMOD_LIMITS.muteMinutes.max)}.
            </p>
          )}
          <div className="mdfld col">
            <span className="fl">
              <b>Banned words</b>
              <small>{flags.words ? "Matching messages are deleted" : "Turn on Banned words to use the list"}</small>
            </span>
            <Textarea
              aria-label="Banned words, one per line"
              rows={5}
              disabled={!flags.words}
              invalid={!wordsValid}
              value={text}
              onChange={(event) => setText(event.target.value)}
            />
            <div className="tft">
              <span>
                {wordsValid
                  ? "One per line"
                  : `Up to ${AUTOMOD_LIMITS.bannedWords.count} words of ${AUTOMOD_LIMITS.bannedWords.length} characters`}
              </span>
              <span>
                <b>{words.length}</b> / {AUTOMOD_LIMITS.bannedWords.count}
              </span>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

function SanctionRow({ guildId, sanction, now }: Readonly<{ guildId: string; sanction: ActiveSanction; now: number }>) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const [asked, setAsked] = useState(false);
  const waiting = asked || sanction.revokeStatus === "pending";
  const name = sanction.name ?? `Member …${sanction.memberId.slice(-4)}`;
  const url = memberAvatarUrl(sanction.memberId, sanction.avatar);
  const when = sanction.kind === "ban" || sanction.endsAt === null ? "until lifted" : `ends in ${timeUntil(sanction.endsAt, now)}`;

  function lift() {
    start(async () => {
      const result = await revoke(guildId, sanction.kind, Number(sanction.id.split(":")[1]));
      if (result.ok) {
        setAsked(result.status === "pending");
        toast.ok(result.status === "pending" ? "Asked the bot to lift it" : "Sanction lifted", { key: `rev:${sanction.id}` });
      } else {
        toast.bad("Could not lift the sanction", { key: `rev:${sanction.id}` });
      }
    });
  }

  return (
    <div className="row">
      <span className={`pfp k-${sanction.kind}`} role="img" aria-label={`${KIND_LABEL[sanction.kind]} on ${name}`}>
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
          <img src={url} alt="" />
        ) : (
          name.slice(0, 2).toUpperCase()
        )}
        <span className="sb">
          <Icon name={KIND_ICON[sanction.kind]} />
        </span>
      </span>
      <span className="grow">
        <b>{name}</b>
        <small>
          {KIND_LABEL[sanction.kind]} · {sanction.reason} · by {sanction.by}
          {sanction.revokeStatus === "failed" ? " · the bot could not lift it" : ""}
        </small>
      </span>
      <span className="when">{when}</span>
      <button type="button" className="rev" disabled={pending || waiting} onClick={lift}>
        {waiting ? "Waiting for the bot…" : sanction.kind === "warn" ? "Remove" : "Revoke"}
      </button>
    </div>
  );
}
