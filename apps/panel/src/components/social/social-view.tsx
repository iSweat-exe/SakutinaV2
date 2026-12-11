"use client";

import { useEffect, useRef, useState } from "react";
import { addGif, changeAction, findMembers, removeGif, resetCounts, saveSocialSettings } from "@/app/servers/[guildId]/social/actions";
import { Person } from "@/components/dashboard/person";
import { CountUp } from "@/components/dashboard/count-up";
import { StatTiles } from "@/components/kit/stat-tiles";
import { Heart, Users, Zap } from "runeicons-react";

import { SettingGroup, SettingRow } from "@/components/settings/setting-row";
import { Heart as HeartIcon, Image as ImageIcon, Settings as Cog, History, Search } from "runeicons-react";

import { IconTile } from "@/components/kit/icon-tile";
import { Pill } from "@/components/kit/pill";
import { Section } from "@/components/kit/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import {
  SOCIAL_LIMITS,
  gifProblem,
  type Social,
  type SocialAction,
  type SocialActionName,
  type SocialMemberHit,
} from "@/lib/panel-db/social/social-schema";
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
    <li className={`flex flex-col gap-3 rounded-lg border p-3 ${open ? "col-span-full" : ""} ${action.enabled ? "" : "opacity-60"}`}>
      <div className="flex items-center gap-3">
        <IconTile icon={HeartIcon} tint={action.enabled ? "rose" : "neutral"} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{ACTION_LABELS[action.action]}</div>
          <div className="text-xs text-muted-foreground tabular-nums">{number(action.received)} received</div>
        </div>
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={open}
          aria-label={`GIFs of ${ACTION_LABELS[action.action]}`}
          onClick={() => setOpen((value) => !value)}
        >
          <ImageIcon size={14} /> {action.gifs.length}
        </Button>
        <Switch
          aria-label={`${ACTION_LABELS[action.action]} is ${action.enabled ? "open" : "closed"}`}
          checked={action.enabled}
          disabled={pending}
          onCheckedChange={(enabled) =>
            run(() => changeAction(guildId, action.action, enabled), onSocial, enabled ? "Action open." : "Action closed.")
          }
        />
      </div>
      {open ? (
        <div className="flex flex-col gap-3 border-t pt-3">
          {action.gifs.length === 0 ? <p className="text-xs text-muted-foreground">No GIF of your own: nekos.best is used.</p> : null}
          {action.gifs.map((gif) => (
            <div key={gif.id} className="flex items-center gap-2">
              <a href={gif.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate text-sm underline">
                {gif.url}
              </a>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                aria-label={`Remove ${gif.url}`}
                onClick={() => run(() => removeGif(guildId, gif.id), onSocial, "GIF removed.")}
              >
                Remove
              </Button>
            </div>
          ))}
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (url.trim() && !problem && !full)
                run(
                  () => addGif(guildId, action.action, url),
                  (next) => {
                    onSocial(next);
                    setUrl("");
                  },
                  "GIF added.",
                );
            }}
          >
            <Input
              aria-label={`New GIF address for ${ACTION_LABELS[action.action]}`}
              placeholder="https://…"
              maxLength={SOCIAL_LIMITS.urlMax}
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />
            <Button type="submit" disabled={pending || !url.trim() || problem !== null || full}>
              Add
            </Button>
          </form>
          <p className="text-sm text-muted-foreground">
            {problem ?? (full ? `Ten GIFs at most per action.` : `${action.gifs.length} of ${SOCIAL_LIMITS.gifsPerAction} GIFs.`)}
          </p>
        </div>
      ) : null}
      {notice?.tone === "error" ? <StatusLine notice={notice} /> : null}
    </li>
  );
}

function MemberCounts({
  guildId,
  hit,
  onReset,
}: Readonly<{ guildId: string; hit: SocialMemberHit; onReset: (social: Social, memberId: string) => void }>) {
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
            <Button
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() =>
                run(
                  () => resetCounts(guildId, { memberId: hit.memberId }),
                  (social) => onReset(social, hit.memberId),
                  "Counters reset.",
                )
              }
            >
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
          <Pill key={action} tint="rose">
            {ACTION_LABELS[action]} ×{number(count)}
          </Pill>
        ))}
      </div>
      {notice?.tone === "error" ? <StatusLine notice={notice} /> : null}
    </li>
  );
}

function Counters({
  guildId,
  initial,
  onSocial,
}: Readonly<{ guildId: string; initial: SocialMemberHit[]; onSocial: (social: Social) => void }>) {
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
    <Section
      icon={Search}
      tint="violet"
      title="Counters"
      hint={query.trim() ? `${number(hits.length)} found` : "Most received first"}
      action={
        confirmAll ? (
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="destructive"
              disabled={all.pending}
              onClick={() =>
                all.run(
                  () => resetCounts(guildId, {}),
                  (social) => {
                    onSocial(social);
                    setHits([]);
                    setConfirmAll(false);
                  },
                  "Every counter was reset.",
                )
              }
            >
              Reset every counter
            </Button>
            <Button size="sm" variant="outline" onClick={() => setConfirmAll(false)}>
              Cancel
            </Button>
          </div>
        ) : (
          <Button size="sm" variant="outline" onClick={() => setConfirmAll(true)}>
            Reset all…
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3">
        <Input
          type="search"
          aria-label="Search members"
          placeholder="Search by name or ID"
          maxLength={64}
          autoComplete="off"
          className="max-w-md"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <p aria-live="polite" className={`text-sm ${error ? "text-danger" : "text-muted-foreground"}`}>
          {error ?? (hits.length === 0 ? "No member with counters." : "")}
        </p>
        <StatusLine notice={all.notice} />
        <ul className="flex max-h-[640px] flex-col overflow-y-auto">
          {hits.map((hit) => (
            <MemberCounts
              key={hit.memberId}
              guildId={guildId}
              hit={hit}
              onReset={(social, memberId) => {
                onSocial(social);
                setHits((current) => current.filter((entry) => entry.memberId !== memberId));
              }}
            />
          ))}
        </ul>
      </div>
    </Section>
  );
}

export function SocialView({
  guildId,
  social: initial,
  members,
}: Readonly<{ guildId: string; social: Social; members: SocialMemberHit[] }>) {
  const [social, setSocial] = useState(initial);
  const { pending, notice, run } = useSocialAction();
  const open = social.actions.filter((action) => action.enabled).length;
  const settings = social.settings;
  const toggles = [
    ["enabled", "Social module", "Off: /interact and /marry refuse"],
    ["marriageEnabled", "Marriage", "Members can /marry"],
    ["customGifsOnly", "Only my GIFs", "No nekos.best fallback"],
  ] as const;

  return (
    <>
      <StatTiles
        tiles={[
          { icon: Heart, tint: "rose", label: "Interactions", value: <CountUp value={social.totals.interactions} />, note: "received" },
          { icon: Users, tint: "violet", label: "Members reached", value: <CountUp value={social.totals.members} /> },
          { icon: Zap, tint: "green", label: "Actions open", value: <CountUp value={open} />, note: `of ${social.actions.length}` },
        ]}
      />
      <Tabs defaultValue="actions" className="flex flex-col gap-4">
        <TabsList>
          <TabsTrigger value="actions">
            <HeartIcon size={14} /> Actions
          </TabsTrigger>
          <TabsTrigger value="counters">
            <History size={14} /> Counters
          </TabsTrigger>
          <TabsTrigger value="settings">
            <Cog size={14} /> Settings
          </TabsTrigger>
        </TabsList>
        <TabsContent value="actions">
          <Section
            icon={HeartIcon}
            tint="rose"
            title="/interact actions"
            hint={`Close one to refuse it · up to ${SOCIAL_LIMITS.gifsPerAction} GIFs each`}
          >
            <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
              {social.actions.map((action) => (
                <ActionRow key={action.action} guildId={guildId} action={action} onSocial={setSocial} />
              ))}
            </ul>
          </Section>
        </TabsContent>
        <TabsContent value="counters">
          <Counters guildId={guildId} initial={members} onSocial={setSocial} />
        </TabsContent>
        <TabsContent value="settings">
          <SettingGroup title="Social settings" icon={Cog} tint="violet">
            {toggles.map(([key, label, hint]) => (
              <SettingRow key={key} label={label} htmlFor={`social-${key}`} hint={hint}>
                <Switch
                  id={`social-${key}`}
                  checked={settings[key]}
                  disabled={pending}
                  onCheckedChange={(value) => run(() => saveSocialSettings(guildId, { [key]: value }), setSocial, "Saved.")}
                />
              </SettingRow>
            ))}
          </SettingGroup>
          <StatusLine notice={notice} />
        </TabsContent>
      </Tabs>
    </>
  );
}
