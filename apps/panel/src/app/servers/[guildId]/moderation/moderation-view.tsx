"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { cancelScheduled, revoke, saveAutomod, schedule } from "@/app/servers/[guildId]/moderation/actions";
import { number } from "@/lib/format";
import {
  AUTOMOD_LIMITS,
  type ActiveSanction,
  type Automod,
  type Moderation,
  type NewSanction,
  type ScheduledSanction,
} from "@/lib/panel-db/moderation/moderation-schema";
import { AutoRefresh, Icon, KpiStrip, useToast } from "@/v2";
import { AutomodColumn, type RuleKey } from "./automod-column";
import { NewSanctionDrawer } from "./new-sanction-drawer";
import { memberName, Sanctions } from "./sanctions";
import "./moderation.css";

const RULE_LABELS: Record<RuleKey, string> = {
  spam: "Spam filter",
  links: "Link filter",
  words: "Banned words filter",
  mentions: "Mass mention filter",
};
/** The mute length is saved once the typing stops. */
const TYPING_DELAY_MS = 700;

type Watched = Readonly<{ name: string; kind: "mute" | "ban" }>;

/** Sanctions in force and to come, and the automatic rules (each change saved at once). */
export function ModerationView({
  guildId,
  serverName,
  moderation,
}: Readonly<{ guildId: string; serverName: string; moderation: Moderation }>) {
  const toast = useToast();
  const router = useRouter();
  // The snapshot's own clock, so "ends in 52 min" agrees between server and browser.
  const now = Date.parse(moderation.generatedAt);
  const [automod, setAutomod] = useState<Automod>(moderation.automod);
  const [minutes, setMinutes] = useState(String(moderation.automod.muteMinutes));
  const [saving, setSaving] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [revoking, setRevoking] = useState<ReadonlyMap<string, string>>(new Map());
  const minutesTimer = useRef<number | null>(null);
  // Sanctions asked "right away" from this page: announced once the bot has applied them.
  const watched = useRef(new Map<number, Watched>());
  const revokingRef = useRef(revoking);
  const announced = useRef(moderation.generatedAt);
  const waiting =
    revoking.size > 0 ||
    moderation.sanctions.some((sanction) => sanction.revokeStatus === "pending") ||
    moderation.scheduled.some((item) => item.status === "pending" && Date.parse(item.startsAt) <= now + 15_000);

  useEffect(() => {
    revokingRef.current = revoking;
  }, [revoking]);

  useEffect(
    () => () => {
      if (minutesTimer.current !== null) window.clearTimeout(minutesTimer.current);
    },
    [],
  );

  // Each newer snapshot says what became of what this page asked the bot for.
  useEffect(() => {
    if (announced.current === moderation.generatedAt) return;
    announced.current = moderation.generatedAt;

    for (const [id, { name, kind }] of watched.current) {
      const item = moderation.scheduled.find((candidate) => candidate.id === id);

      if (item?.status === "pending") continue;

      watched.current.delete(id);

      if (item) toast.bad(`Could not ${kind} ${name}`, { key: `sd:${id}` });
      else toast.ok(`${name} ${kind === "ban" ? "banned" : "muted"}`, { key: `sd:${id}` });
    }

    let changed = false;
    const still = new Map(revokingRef.current);

    for (const [id, name] of still) {
      const sanction = moderation.sanctions.find((candidate) => candidate.id === id);

      if (sanction && sanction.revokeStatus !== "failed") continue;

      still.delete(id);
      changed = true;

      if (sanction) toast.bad(`The bot could not revoke the sanction for ${name}`, { key: `rev:${id}` });
      else toast.ok(`Sanction revoked for ${name}`, { key: `rev:${id}` });
    }

    if (changed) setRevoking(still);
  }, [moderation, toast]);

  async function save(patch: Partial<Automod>, previous: Partial<Automod>) {
    setSaving((count) => count + 1);
    const result = await saveAutomod(guildId, patch);
    setSaving((count) => count - 1);

    if (!result.ok) {
      setAutomod((current) => ({ ...current, ...previous }));
      if (previous.muteMinutes !== undefined) setMinutes(String(previous.muteMinutes));
      toast.bad(result.error === "forbidden" ? "You may not change auto-moderation" : "Could not save auto-moderation", {
        key: "save:automod",
      });
    }

    return result.ok;
  }

  function toggle(key: RuleKey, on: boolean) {
    setAutomod((current) => ({ ...current, [key]: on }));
    void save({ [key]: on }, { [key]: !on });
    (on ? toast.ok : toast.info)(`${RULE_LABELS[key]} turned ${on ? "on" : "off"}`, {
      key: `rule:${key}`,
      undo: () => toggle(key, !on),
    });
  }

  function changeMinutes(value: string) {
    setMinutes(value);

    if (minutesTimer.current !== null) window.clearTimeout(minutesTimer.current);

    const next = Number(value);
    const { min, max } = AUTOMOD_LIMITS.muteMinutes;

    if (!/^\d+$/.test(value.trim()) || next < min || next > max || next === automod.muteMinutes) return;

    const previous = automod.muteMinutes;
    minutesTimer.current = window.setTimeout(() => {
      setAutomod((current) => ({ ...current, muteMinutes: next }));
      void save({ muteMinutes: next }, { muteMinutes: previous }).then((ok) => {
        if (ok) toast.ok("Mute length saved", { key: "mute" });
      });
    }, TYPING_DELAY_MS);
  }

  function changeWords(words: string[]) {
    const previous = automod.bannedWords;
    setAutomod((current) => ({ ...current, bannedWords: words }));
    void save({ bannedWords: words }, { bannedWords: previous }).then((ok) => {
      if (ok) toast.ok("Banned words saved", { key: "words" });
    });
  }

  async function lift(sanction: ActiveSanction) {
    const name = memberName(sanction);
    const key = `rev:${sanction.id}`;
    const result = await revoke(guildId, sanction.kind, Number(sanction.id.split(":")[1]));

    if (!result.ok) {
      toast.bad("Could not revoke the sanction", { key });
      return;
    }

    if (result.status === "pending") {
      setRevoking((current) => new Map(current).set(sanction.id, name));
      toast.info(`Revoking the sanction for ${name}…`, { key });
    } else {
      toast.ok(`Sanction revoked for ${name}`, { key });
    }

    router.refresh();
  }

  async function submit(sanction: NewSanction, name: string, undone = false) {
    setDrawer(false);
    const result = await schedule(guildId, sanction);

    if (!result.ok) {
      toast.bad(result.error === "forbidden" ? "You may not sanction members" : "Could not save the sanction", { key: "sd" });
      return;
    }

    const key = `sd:${result.id}`;

    if (sanction.startsAt === null) {
      watched.current.set(result.id, { name, kind: sanction.kind });
      toast.info(`Asked the bot to ${sanction.kind} ${name}…`, { key });
    } else if (!undone) {
      toast.ok(`${sanction.kind === "ban" ? "Ban" : "Mute"} scheduled for ${name}`, {
        key,
        undo: () => void cancelScheduled(guildId, result.id).then(() => router.refresh()),
      });
    }

    router.refresh();
  }

  async function cancel(item: ScheduledSanction) {
    const name = memberName(item);
    const result = await cancelScheduled(guildId, item.id);

    if (!result.ok) {
      toast.bad("Could not cancel the sanction", { key: `plan:${item.id}` });
      router.refresh();
      return;
    }

    watched.current.delete(item.id);
    router.refresh();

    if (item.status !== "pending") return;

    const start = Date.parse(item.startsAt);
    const duration = item.endsAt === null ? null : Math.round((Date.parse(item.endsAt) - start) / 1_000);

    toast.ok(`Scheduled ${item.kind} cancelled for ${name}`, {
      key: `plan:${item.id}`,
      undo: () =>
        void submit(
          {
            memberId: item.memberId,
            kind: item.kind,
            durationSeconds: duration,
            startsAt: start > Date.now() ? item.startsAt : null,
            reason: item.reason,
          },
          name,
          true,
        ),
    });
  }

  return (
    <div className="pg-moderation">
      {waiting && <AutoRefresh ms={4000} />}
      <header className="head">
        <div>
          <h1 className="tt">
            <Icon name="gavel" />
            <span>Moderation</span>
          </h1>
          <p className="sub">{serverName} · Sanctions and automatic rules</p>
        </div>
        <div className="tools">
          <button type="button" className="btn" onClick={() => setDrawer(true)}>
            <Icon name="plus" />
            New sanction
          </button>
          <span className={saving > 0 ? "saved busy" : "saved"} role="status">
            <Icon name="check" />
            {saving > 0 ? "Saving…" : "All changes saved"}
          </span>
        </div>
      </header>
      <KpiStrip
        items={[
          { label: "Actions, 24 h", value: number(moderation.actions24h), context: "logged" },
          { label: "By the bot", value: number(moderation.actionsByBot24h), context: "auto-mod" },
          { label: "Warnings, 7 d", value: number(moderation.warnings7d), context: "given" },
          { label: "Warned twice or more", value: number(moderation.warnedMembers2plus), context: "worth a look" },
        ]}
      />
      <div className="cols2">
        <Sanctions
          sanctions={moderation.sanctions}
          scheduled={moderation.scheduled}
          now={now}
          revoking={new Set(revoking.keys())}
          onRevoke={(sanction) => void lift(sanction)}
          onCancel={(item) => void cancel(item)}
        />
        <AutomodColumn automod={automod} minutes={minutes} onToggle={toggle} onMinutes={changeMinutes} onWords={changeWords} />
      </div>
      {drawer && (
        <NewSanctionDrawer guildId={guildId} onClose={() => setDrawer(false)} onSubmit={(sanction, name) => void submit(sanction, name)} />
      )}
    </div>
  );
}
