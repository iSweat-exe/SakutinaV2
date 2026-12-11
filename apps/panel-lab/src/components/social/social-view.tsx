"use client";

import { useEffect, useRef, useState } from "react";
import { addGif, changeAction, findMembers, removeGif, resetCounts, saveSocialSettings } from "@/app/servers/[guildId]/social/actions";
import { Person } from "@/components/dashboard/person";
import { StatStrip } from "@/components/dashboard/stat-strip";
import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import { SOCIAL_LIMITS, gifProblem, type Social, type SocialAction, type SocialActionName, type SocialMemberHit } from "@/lib/panel-db/social/social-schema";
import { ACTION_LABELS, useSocialAction } from "./social-helpers";

const StatusLine = ({ notice }: Readonly<{ notice: { tone: "ok" | "error"; text: string } | null }>) => (
  <span role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
    {notice?.text ?? ""}
  </span>
);

function ActionRow({ guildId, action, onSocial }: Readonly<{ guildId: string; action: SocialAction; onSocial: (social: Social) => void }>) {
  const { pending, notice, run } = useSocialAction();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const problem = url.trim() ? gifProblem(url) : null;
  const full = action.gifs.length >= SOCIAL_LIMITS.gifsPerAction;

  return (
    <li className="flex flex-col gap-3 border-b px-5 py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1">
          <span className="font-medium">{ACTION_LABELS[action.action]}</span>
          <span className="ml-2 text-xs text-muted-foreground">/interact {action.action}</span>
        </div>
        <span className="text-sm text-muted-foreground tabular-nums">{number(action.received)} received</span>
        <Badge variant="outline">{action.gifs.length} GIF{action.gifs.length === 1 ? "" : "s"}</Badge>
        <Button size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Hide GIFs" : "GIFs"}
        </Button>
        <Switch aria-label={`${ACTION_LABELS[action.action]} is ${action.enabled ? "open" : "closed"}`} checked={action.enabled} disabled={pending} onCheckedChange={(enabled) => run(() => changeAction(guildId, action.action, enabled), onSocial, enabled ? "Action open." : "Action closed.")} />
      </div>
      {open ? (
        <div className="flex flex-col gap-3 border-t pt-3">
          {action.gifs.length === 0 ? <p className="text-sm text-muted-foreground">No GIF of your own: members see one from nekos.best.</p> : null}
          {action.gifs.map((gif) => (
            <div key={gif.id} className="flex items-center gap-2">
              <a href={gif.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate text-sm underline">
                {gif.url}
              </a>
              <Button size="sm" variant="outline" disabled={pending} aria-label={`Remove ${gif.url}`} onClick={() => run(() => removeGif(guildId, gif.id), onSocial, "GIF removed.")}>
                Remove
              </Button>
            </div>
          ))}
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (url.trim() && !problem && !full) run(() => addGif(guildId, action.action, url), (next) => { onSocial(next); setUrl(""); }, "GIF added.");
            }}
          >
            <Input aria-label={`New GIF address for ${ACTION_LABELS[action.action]}`} placeholder="https://…" maxLength={SOCIAL_LIMITS.urlMax} value={url} onChange={(event) => setUrl(event.target.value)} />
            <Button type="submit" disabled={pending || !url.trim() || problem !== null || full}>
              Add
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">{problem ?? (full ? `Ten GIFs at most per action.` : `${action.gifs.length} of ${SOCIAL_LIMITS.gifsPerAction} GIFs.`)}</p>
        </div>
      ) : null}
      {notice?.tone === "error" ? <StatusLine notice={notice} /> : null}
    </li>
  );
}

function MemberCounts({ guildId, hit, onReset }: Readonly<{ guildId: string; hit: SocialMemberHit; onReset: (social: Social, memberId: string) => void }>) {
  const { pending, notice, run } = useSocialAction();
  const [confirming, setConfirming] = useState(false);
  const name = hit.name ?? `Member …${hit.memberId.slice(-4)}`;
  const entries = Object.entries(hit.counts).filter(([action]) => action in ACTION_LABELS) as [SocialActionName, number][];

  return (
    <li className="flex flex-col gap-2 border-b py-3 last:border-0">
      <div className="flex flex-wrap items-center gap-3">
        <Person name={name} avatarUrl={memberAvatarUrl(hit.memberId, hit.avatar)} className="flex-1" />
        <span className="text-sm text-muted-foreground tabular-nums">{number(hit.total)} received</span>
        {confirming ? (
          <>
            <Button size="sm" variant="destructive" disabled={pending} onClick={() => run(() => resetCounts(guildId, { memberId: hit.memberId }), (social) => onReset(social, hit.memberId), "Counters reset.")}>
              Confirm reset
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </>
        ) : (
          <Button size="sm" variant="outline" aria-label={`Reset the counters of ${name}`} onClick={() => setConfirming(true)}>
            Reset counters
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {entries.map(([action, count]) => (
          <Badge key={action} variant="secondary">
            {ACTION_LABELS[action]} ×{number(count)}
          </Badge>
        ))}
      </div>
      {notice?.tone === "error" ? <StatusLine notice={notice} /> : null}
    </li>
  );
}

function Counters({ guildId, initial, onSocial }: Readonly<{ guildId: string; initial: SocialMemberHit[]; onSocial: (social: Social) => void }>) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);
  const all = useSocialAction();
  const [confirmAll, setConfirmAll] = useState(false);

  // Search as the administrator types, after a short pause; the first render keeps the server's list.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    let current = true;
    const timer = setTimeout(async () => {
      const result = await findMembers(guildId, query);

      if (!current) return;

      if (result.ok) {
        setHits(result.data);
        setError(null);
      } else {
        setError(result.message);
      }
    }, 250);

    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [guildId, query]);

  return (
    <Card>
      <CardHeader className="flex-row items-center justify-between">
        <div className="flex flex-col gap-1.5">
          <CardTitle>Counters</CardTitle>
          <CardDescription>{query.trim() ? `${number(hits.length)} found` : "Members who received the most"}</CardDescription>
        </div>
        {confirmAll ? (
          <div className="flex gap-2">
            <Button variant="destructive" disabled={all.pending} onClick={() => all.run(() => resetCounts(guildId, {}), (social) => { onSocial(social); setHits([]); setConfirmAll(false); }, "Every counter was reset.")}>
              Reset every counter
            </Button>
            <Button variant="outline" onClick={() => setConfirmAll(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button variant="outline" onClick={() => setConfirmAll(true)}>
            Reset all…
          </Button>
        )}
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <Input type="search" aria-label="Search members" placeholder="Search by name or ID" maxLength={64} autoComplete="off" className="max-w-md" value={query} onChange={(event) => setQuery(event.target.value)} />
        <p aria-live="polite" className={`text-sm ${error ? "text-danger" : "text-muted-foreground"}`}>
          {error ?? (hits.length === 0 ? "No member with counters." : "")}
        </p>
        <StatusLine notice={all.notice} />
        <ul className="flex max-h-[640px] flex-col overflow-y-auto">
          {hits.map((hit) => (
            <MemberCounts key={hit.memberId} guildId={guildId} hit={hit} onReset={(social, memberId) => { onSocial(social); setHits((current) => current.filter((entry) => entry.memberId !== memberId)); }} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function SocialView({ guildId, social: initial, members }: Readonly<{ guildId: string; social: Social; members: SocialMemberHit[] }>) {
  const [social, setSocial] = useState(initial);
  const { pending, notice, run } = useSocialAction();
  const open = social.actions.filter((action) => action.enabled).length;
  const settings = social.settings;
  const toggles = [
    ["enabled", "Social module", "Off: /interact and /marry refuse everywhere on this server."],
    ["marriageEnabled", "Marriage", "Lets members marry with /marry. Marriages are global and not editable here."],
    ["customGifsOnly", "Only my GIFs", "Never show nekos.best GIFs: an action without a GIF of your own then has none."],
  ] as const;

  return (
    <>
      <StatStrip
        stats={[
          { label: "Interactions", value: social.totals.interactions, note: "Received by members of this server" },
          { label: "Members", value: social.totals.members, note: "Who received at least one" },
          { label: "Actions open", value: open, note: `of ${social.actions.length}` },
        ]}
      />
      <Tabs defaultValue="actions" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="actions">Actions</TabsTrigger>
          <TabsTrigger value="counters">Counters</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>
        <TabsContent value="actions">
          <Card className="gap-0 py-0">
            <CardHeader className="border-b py-4">
              <CardTitle>/interact actions</CardTitle>
              <CardDescription>Close an action to refuse it with a private message. Add up to {SOCIAL_LIMITS.gifsPerAction} GIFs of your own per action.</CardDescription>
            </CardHeader>
            <ul>
              {social.actions.map((action) => (
                <ActionRow key={action.action} guildId={guildId} action={action} onSocial={setSocial} />
              ))}
            </ul>
          </Card>
        </TabsContent>
        <TabsContent value="counters">
          <Counters guildId={guildId} initial={members} onSocial={setSocial} />
        </TabsContent>
        <TabsContent value="settings">
          <SettingGroup title="Social settings" description="Apply within seconds and are logged under your name.">
            {toggles.map(([key, label, hint]) => (
              <SettingRow key={key} label={label} htmlFor={`social-${key}`} hint={hint}>
                <Switch id={`social-${key}`} checked={settings[key]} disabled={pending} onCheckedChange={(value) => run(() => saveSocialSettings(guildId, { [key]: value }), setSocial, "Saved.")} />
              </SettingRow>
            ))}
          </SettingGroup>
          <StatusLine notice={notice} />
        </TabsContent>
      </Tabs>
    </>
  );
}
