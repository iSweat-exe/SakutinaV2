"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { revoke, saveAutomod, type ActionError } from "@/app/servers/[guildId]/moderation/actions";
import { Person } from "@/components/dashboard/person";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { SaveBar } from "@/components/settings/save-bar";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number, timeUntil } from "@/lib/format";
import { AUTOMOD_LIMITS, type ActiveSanction, type Automod, type Moderation, type SanctionKind } from "@/lib/panel-db/moderation/moderation-schema";

type Filter = "all" | SanctionKind;
const ERRORS: Record<ActionError, string> = {
  forbidden: "Your Discord account cannot change this server's moderation.",
  invalid: "One of the values is out of range.",
  unavailable: "The change could not be saved right now. Try again in a moment.",
};

const parseWords = (text: string) => [...new Set(text.split(/[\n,]/).map((word) => word.trim().toLowerCase()).filter(Boolean))];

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
        <Badge variant={sanction.kind === "ban" ? "destructive" : "secondary"}>{sanction.kind}</Badge>
      </TableCell>
      <TableCell className="max-w-64 truncate" title={sanction.reason}>{sanction.reason}</TableCell>
      <TableCell>{sanction.by}</TableCell>
      <TableCell className="text-muted-foreground">{ends}</TableCell>
      <TableCell className="text-right">
        {error ? <span className="mr-2 text-sm text-danger">{error}</span> : null}
        {sanction.revokeStatus === "failed" ? <span className="mr-2 text-sm text-danger">The bot could not lift it</span> : null}
        <Button size="sm" variant="outline" disabled={pending || waiting} onClick={lift}>
          {waiting ? "Waiting for the bot…" : sanction.kind === "warn" ? "Remove" : "Lift"}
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
  const minutesValid = Number.isInteger(draftMinutes) && draftMinutes >= AUTOMOD_LIMITS.muteMinutes.min && draftMinutes <= AUTOMOD_LIMITS.muteMinutes.max;
  const wordsValid = draftWords.length <= AUTOMOD_LIMITS.bannedWords.count && draftWords.every((word) => word.length <= AUTOMOD_LIMITS.bannedWords.length);
  const dirty =
    (["spam", "links", "words", "mentions"] as const).some((key) => draft[key] !== saved[key]) ||
    draftMinutes !== saved.muteMinutes ||
    [...draftWords].sort().join("\n") !== [...saved.bannedWords].sort().join("\n");

  function save() {
    setNotice(null);
    start(async () => {
      const result = await saveAutomod(guildId, { spam: draft.spam, links: draft.links, words: draft.words, mentions: draft.mentions, muteMinutes: draftMinutes, bannedWords: draftWords });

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
    ["spam", "Spam", "Deletes repeated messages and mutes the author."],
    ["links", "Links", "Deletes links posted by members without a permission."],
    ["words", "Banned words", "Deletes messages containing a banned word."],
    ["mentions", "Mass mentions", "Deletes messages that mention too many members."],
  ] as const;

  return (
    <>
      <SettingGroup title="Auto-moderation" description="Rules the bot applies on its own. Every action is logged.">
        {toggles.map(([key, label, hint]) => (
          <SettingRow key={key} label={label} hint={hint} htmlFor={`automod-${key}`}>
            <Switch id={`automod-${key}`} checked={draft[key]} onCheckedChange={(value) => setDraft((current) => ({ ...current, [key]: value }))} />
          </SettingRow>
        ))}
        <SettingRow label="Mute length" htmlFor="automod-minutes" hint={`In minutes, from ${AUTOMOD_LIMITS.muteMinutes.min} to ${number(AUTOMOD_LIMITS.muteMinutes.max)}.`}>
          <Input id="automod-minutes" type="number" min={AUTOMOD_LIMITS.muteMinutes.min} max={AUTOMOD_LIMITS.muteMinutes.max} value={minutes} onChange={(event) => setMinutes(event.target.value)} aria-invalid={!minutesValid} />
        </SettingRow>
        <SettingRow label="Banned words" htmlFor="automod-words" hint={`${draftWords.length} of ${AUTOMOD_LIMITS.bannedWords.count} words. One per line, whole words, any case.`} className="items-start">
          <textarea
            id="automod-words"
            rows={5}
            value={words}
            onChange={(event) => setWords(event.target.value)}
            aria-invalid={!wordsValid}
            className="min-h-24 w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
          />
        </SettingRow>
      </SettingGroup>
      <SaveBar dirty={dirty} busy={busy} notice={notice} canSave={minutesValid && wordsValid} onSave={save} onCancel={() => { setDraft(saved); setWords(saved.bannedWords.join("\n")); setMinutes(String(saved.muteMinutes)); setNotice(null); }} />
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
      <StatStrip
        stats={[
          { label: "Actions, last 24 h", value: moderation.actions24h, note: "Every moderation action logged" },
          { label: "By the bot", value: moderation.actionsByBot24h, note: "Auto-moderation, last 24 h" },
          { label: "Warnings, last 7 days", value: moderation.warnings7d, note: "Given to members" },
          { label: "Warned twice or more", value: moderation.warnedMembers2plus, note: "Members worth a look" },
        ]}
      />
      <Card>
        <CardHeader>
          <CardTitle>Active sanctions</CardTitle>
          <CardDescription>Mutes, bans and warnings while they last. Lifting a mute or a ban asks the bot, which does it within seconds.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <ToggleGroup type="single" variant="outline" value={filter} onValueChange={(value) => value && setFilter(value as Filter)} className="justify-start">
            <ToggleGroupItem value="all">All ({moderation.sanctions.length})</ToggleGroupItem>
            <ToggleGroupItem value="mute">Mute ({countOf("mute")})</ToggleGroupItem>
            <ToggleGroupItem value="ban">Ban ({countOf("ban")})</ToggleGroupItem>
            <ToggleGroupItem value="warn">Warn ({countOf("warn")})</ToggleGroupItem>
          </ToggleGroup>
          {shown.length === 0 ? (
            <p className="text-sm text-muted-foreground">{moderation.sanctions.length === 0 ? "No active sanction. Mutes, bans and warnings appear here while they last." : "Nothing of this type is active."}</p>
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
        </CardContent>
      </Card>
      <AutomodSettings guildId={guildId} initial={moderation.automod} />
    </>
  );
}
