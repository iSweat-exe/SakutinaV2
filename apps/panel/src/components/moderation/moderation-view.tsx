"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { revoke, saveAutomod, type ActionError } from "@/app/servers/[guildId]/moderation/actions";
import { Person } from "@/components/dashboard/person";
import { CountUp } from "@/components/dashboard/count-up";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Hand, ServerCog, ShieldCheck, TriangleAlert, Users } from "runeicons-react";
import { Empty } from "@/components/kit/empty";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";

import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";

import { Button } from "@/components/ui/button";

import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, timeUntil } from "@/lib/format";
import {
  AUTOMOD_LIMITS,
  type ActiveSanction,
  type Automod,
  type Moderation,
  type SanctionKind,
} from "@/lib/panel-db/moderation/moderation-schema";
import { SwapLabel } from "@/components/kit/swap-label";

type Filter = "all" | SanctionKind;
const ERRORS: Record<ActionError, string> = {
  forbidden: "Your Discord account cannot change this server's moderation.",
  invalid: "One of the values is out of range.",
  unavailable: "The change could not be saved right now. Try again in a moment.",
};

const parseWords = (text: string) => [
  ...new Set(
    text
      .split(/[\n,]/)
      .map((word) => word.trim().toLowerCase())
      .filter(Boolean),
  ),
];

function SanctionRow({ guildId, sanction, now }: Readonly<{ guildId: string; sanction: ActiveSanction; now: number }>) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [asked, setAsked] = useState(false);
  const waiting = asked || sanction.revokeStatus === "pending";

  // The bot lifts a mute or a ban within seconds: look again until it has.
  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => router.refresh(), 4000);

    return () => clearInterval(timer);
  }, [waiting, router]);

  const name = sanction.name ?? `Member …${sanction.memberId.slice(-4)}`;
  const ends = sanction.kind === "ban" || sanction.endsAt === null ? "Until lifted" : `Ends ${timeUntil(sanction.endsAt, now)}`;

  function lift() {
    setError(null);
    start(async () => {
      const result = await revoke(guildId, sanction.kind, Number(sanction.id.split(":")[1]));

      if (result.ok) {
        setAsked(result.status === "pending");
        router.refresh();
      } else {
        setError(ERRORS[result.error]);
      }
    });
  }

  return (
    <TableRow>
      <TableCell>
        <Person name={name} avatarUrl={memberAvatarUrl(sanction.memberId, sanction.avatar)} />
      </TableCell>
      <TableCell>
        <Status tint={sanction.kind === "ban" ? "rose" : sanction.kind === "mute" ? "amber" : "blue"} dot>
          {sanction.kind}
        </Status>
      </TableCell>
      <TableCell className="max-w-64 truncate" title={sanction.reason}>
        {sanction.reason}
      </TableCell>
      <TableCell>{sanction.by}</TableCell>
      <TableCell className="text-muted-foreground">{ends}</TableCell>
      <TableCell className="text-right">
        {error ? <span className="mr-2 text-sm text-danger">{error}</span> : null}
        {sanction.revokeStatus === "failed" ? <span className="mr-2 text-sm text-danger">The bot could not lift it</span> : null}
        <Button size="sm" variant="outline" disabled={pending || waiting} onClick={lift}>
          <SwapLabel active={waiting} idle={sanction.kind === "warn" ? "Remove" : "Lift"} busy="Waiting for the bot…" />
        </Button>
      </TableCell>
    </TableRow>
  );
}

function AutomodSettings({ guildId, initial }: Readonly<{ guildId: string; initial: Automod }>) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [draft, setDraft] = useState(initial);
  const [words, setWords] = useState(initial.bannedWords.join("\n"));
  const [minutes, setMinutes] = useState(String(initial.muteMinutes));
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState<{ tone: "ok" | "error"; text: string } | null>(null);

  const draftWords = parseWords(words);
  const draftMinutes = Number(minutes);
  const minutesValid =
    Number.isInteger(draftMinutes) && draftMinutes >= AUTOMOD_LIMITS.muteMinutes.min && draftMinutes <= AUTOMOD_LIMITS.muteMinutes.max;
  const wordsValid =
    draftWords.length <= AUTOMOD_LIMITS.bannedWords.count && draftWords.every((word) => word.length <= AUTOMOD_LIMITS.bannedWords.length);
  const dirty =
    (["spam", "links", "words", "mentions"] as const).some((key) => draft[key] !== saved[key]) ||
    draftMinutes !== saved.muteMinutes ||
    [...draftWords].sort().join("\n") !== [...saved.bannedWords].sort().join("\n");

  function save() {
    setNotice(null);
    start(async () => {
      const result = await saveAutomod(guildId, {
        spam: draft.spam,
        links: draft.links,
        words: draft.words,
        mentions: draft.mentions,
        muteMinutes: draftMinutes,
        bannedWords: draftWords,
      });

      if (result.ok) {
        setSaved(result.automod);
        setDraft(result.automod);
        setWords(result.automod.bannedWords.join("\n"));
        setMinutes(String(result.automod.muteMinutes));
        setNotice({ tone: "ok", text: "Saved. The bot applies it within seconds." });
        router.refresh();
      } else {
        setNotice({ tone: "error", text: ERRORS[result.error] });
      }
    });
  }

  const toggles = [
    ["spam", "Spam", "Repeated messages"],
    ["links", "Links", "From members without permission"],
    ["words", "Banned words", "Delete matching messages"],
    ["mentions", "Mass mentions", "Too many members tagged"],
  ] as const;

  return (
    <>
      <SettingGroup title="Auto-moderation" icon={ShieldCheck} tint="green" description="Every action is logged">
        {toggles.map(([key, label, hint]) => (
          <SettingRow key={key} label={label} hint={hint} htmlFor={`automod-${key}`}>
            <Switch
              id={`automod-${key}`}
              checked={draft[key]}
              onCheckedChange={(value) => setDraft((current) => ({ ...current, [key]: value }))}
            />
          </SettingRow>
        ))}
        <SettingRow
          label="Mute length"
          htmlFor="automod-minutes"
          hint={`Minutes, ${AUTOMOD_LIMITS.muteMinutes.min} to ${number(AUTOMOD_LIMITS.muteMinutes.max)}`}
        >
          <Input
            id="automod-minutes"
            type="number"
            min={AUTOMOD_LIMITS.muteMinutes.min}
            max={AUTOMOD_LIMITS.muteMinutes.max}
            value={minutes}
            onChange={(event) => setMinutes(event.target.value)}
            aria-invalid={!minutesValid}
          />
        </SettingRow>
        <SettingRow
          label="Banned words"
          htmlFor="automod-words"
          hint={`${draftWords.length}/${AUTOMOD_LIMITS.bannedWords.count} · one per line`}
          className="items-start"
        >
          <textarea
            id="automod-words"
            rows={5}
            value={words}
            onChange={(event) => setWords(event.target.value)}
            aria-invalid={!wordsValid}
            className="min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-base outline-none md:text-sm focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </SettingRow>
      </SettingGroup>
      <SaveBar
        dirty={dirty}
        busy={busy}
        notice={notice}
        canSave={minutesValid && wordsValid}
        onSave={save}
        onCancel={() => {
          setDraft(saved);
          setWords(saved.bannedWords.join("\n"));
          setMinutes(String(saved.muteMinutes));
          setNotice(null);
        }}
      />
    </>
  );
}

export function ModerationView({ guildId, moderation }: Readonly<{ guildId: string; moderation: Moderation }>) {
  const [filter, setFilter] = useState<Filter>("all");
  const now = Date.parse(moderation.generatedAt);
  const shown = moderation.sanctions.filter((sanction) => filter === "all" || sanction.kind === filter);
  const countOf = (kind: SanctionKind) => moderation.sanctions.filter((sanction) => sanction.kind === kind).length;

  return (
    <>
      <StatTiles
        tiles={[
          { icon: Hand, tint: "rose", label: "Actions, last 24 h", value: <CountUp value={moderation.actions24h} />, note: "logged" },
          { icon: ServerCog, tint: "blue", label: "By the bot", value: <CountUp value={moderation.actionsByBot24h} />, note: "auto-mod" },
          {
            icon: TriangleAlert,
            tint: "amber",
            label: "Warnings, last 7 days",
            value: <CountUp value={moderation.warnings7d} />,
            note: "given",
          },
          {
            icon: Users,
            tint: "violet",
            label: "Warned twice or more",
            value: <CountUp value={moderation.warnedMembers2plus} />,
            note: "worth a look",
          },
        ]}
      />
      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_24rem]">
        <Section icon={Hand} tint="rose" title="Active sanctions" hint={`${moderation.sanctions.length} in force`} flush>
          <div className="flex flex-col">
            <div className="border-b p-3">
              <ToggleGroup
                type="single"
                variant="outline"
                size="sm"
                value={filter}
                onValueChange={(value) => value && setFilter(value as Filter)}
                className="justify-start"
              >
                <ToggleGroupItem value="all">All {moderation.sanctions.length}</ToggleGroupItem>
                <ToggleGroupItem value="mute">Mute {countOf("mute")}</ToggleGroupItem>
                <ToggleGroupItem value="ban">Ban {countOf("ban")}</ToggleGroupItem>
                <ToggleGroupItem value="warn">Warn {countOf("warn")}</ToggleGroupItem>
              </ToggleGroup>
            </div>
            {shown.length === 0 ? (
              <Empty
                icon={ShieldCheck}
                tint="green"
                title={moderation.sanctions.length === 0 ? "All quiet" : "None of this type"}
                hint={moderation.sanctions.length === 0 ? "Active sanctions show up here." : undefined}
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Member</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Reason</TableHead>
                    <TableHead>By</TableHead>
                    <TableHead>Ends</TableHead>
                    <TableHead />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {shown.map((sanction) => (
                    <SanctionRow key={sanction.id} guildId={guildId} sanction={sanction} now={now} />
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
        </Section>
        <AutomodSettings guildId={guildId} initial={moderation.automod} />
      </div>
    </>
  );
}
