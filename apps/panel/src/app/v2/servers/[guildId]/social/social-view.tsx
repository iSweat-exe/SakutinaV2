"use client";

import { useEffect, useRef, useState } from "react";
import {
  addGif,
  changeAction,
  findMembers,
  removeGif,
  resetCounts,
  saveSocialSettings,
  type SocialResult,
} from "@/app/servers/[guildId]/social/actions";
import { ACTION_LABELS } from "@/components/social/social-helpers";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import {
  SOCIAL_LIMITS,
  gifProblem,
  type Social,
  type SocialAction,
  type SocialActionName,
  type SocialMemberHit,
  type SocialSettings,
} from "@/lib/panel-db/social/social-schema";
import { Button, ConfirmDialog, Icon, Input, KpiStrip, Section, Switch, useToast } from "@/v2";

const SETTINGS = [
  ["enabled", "Social module", "Off: /interact and /marry refuse."],
  ["marriageEnabled", "Marriage", "Members can /marry."],
  ["customGifsOnly", "Only my GIFs", "No nekos.best fallback."],
] as const;

/** Settings, actions and GIFs autosave: each change answers with a toast, and the switches can be undone. */
export function SocialView({ guildId, initial, members }: Readonly<{ guildId: string; initial: Social; members: SocialMemberHit[] }>) {
  const toast = useToast();
  const [social, setSocial] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [openGifs, setOpenGifs] = useState<SocialActionName | null>(null);

  /** Runs one server action; the toast says what changed or why not. */
  async function apply(work: () => Promise<SocialResult<Social>>, done: string, key: string, undo?: () => void) {
    setBusy(true);
    const result = await work();
    setBusy(false);
    if (result.ok) {
      setSocial(result.data);
      toast.ok(done, { key, undo });
    } else {
      toast.bad(result.message, { key });
    }
  }

  const total = social.actions.reduce((sum, action) => sum + action.received, 0);
  const open = social.actions.filter((action) => action.enabled).length;

  const toggle = (action: SocialAction) =>
    apply(
      () => changeAction(guildId, action.action, !action.enabled),
      `${ACTION_LABELS[action.action]} ${action.enabled ? "closed" : "opened"}`,
      `action-${action.action}`,
      () =>
        void apply(
          () => changeAction(guildId, action.action, action.enabled),
          `${ACTION_LABELS[action.action]} restored`,
          `action-${action.action}`,
        ),
    );

  const setting = (key: keyof SocialSettings, label: string) =>
    apply(
      () => saveSocialSettings(guildId, { [key]: !social.settings[key] }),
      `${label} ${social.settings[key] ? "turned off" : "turned on"}`,
      `setting-${key}`,
      () => void apply(() => saveSocialSettings(guildId, { [key]: social.settings[key] }), `${label} restored`, `setting-${key}`),
    );

  return (
    <div className="pg-social">
      <KpiStrip
        items={[
          { label: "Total interactions", value: number(social.totals.interactions), context: "received" },
          { label: "Members reached", value: number(social.totals.members), context: "received at least one" },
          { label: "Actions open", value: `${open} / ${social.actions.length}`, context: "each has its own switch" },
        ]}
      />
      <Section
        title="Interaction types"
        caption={`Turn each one on or off, and see how it is used · up to ${SOCIAL_LIMITS.gifsPerAction} GIFs each.`}
      >
        <div className="feed">
          <div className="shead">
            <span className="c0" />
            <span className="grow">Type</span>
            <span className="c1">Uses</span>
            <span className="c2">GIFs</span>
            <span className="c3">Share of all</span>
            <span className="c4" />
          </div>
          {social.actions.map((action) => (
            <div key={action.action}>
              <div className={action.enabled ? "row sx" : "row sx dim"}>
                <span className={action.enabled ? "tile ac" : "tile"}>
                  <Icon name="heart" />
                </span>
                <span className="grow">
                  <b>{ACTION_LABELS[action.action]}</b>
                  <small className="cmd">/interact {action.action} @member</small>
                </span>
                <span className="uses">{number(action.received)}</span>
                <button
                  type="button"
                  className="gifb"
                  aria-expanded={openGifs === action.action}
                  aria-label={`GIFs of ${ACTION_LABELS[action.action]}`}
                  onClick={() => setOpenGifs(openGifs === action.action ? null : action.action)}
                >
                  <Icon name="image" />
                  {action.gifs.length}
                </button>
                <span className="pb sh2">
                  <i style={{ width: `${total === 0 ? 0 : Math.round((action.received / total) * 100)}%` }} />
                </span>
                <Switch
                  checked={action.enabled}
                  onChange={() => void toggle(action)}
                  label={ACTION_LABELS[action.action]}
                  disabled={busy}
                />
              </div>
              {openGifs === action.action && <Gifs guildId={guildId} action={action} busy={busy} apply={apply} />}
            </div>
          ))}
        </div>
      </Section>
      <Section title="Settings" caption="The module as a whole.">
        <div className="feed">
          {SETTINGS.map(([key, label, hint]) => (
            <div className="row" key={key}>
              <span className="grow">
                <b>{label}</b>
                <small>{hint}</small>
              </span>
              <Switch checked={social.settings[key]} onChange={() => void setting(key, label)} label={label} disabled={busy} />
            </div>
          ))}
        </div>
      </Section>
      <Counters guildId={guildId} initial={members} onSocial={setSocial} />
    </div>
  );
}

function Gifs({
  guildId,
  action,
  busy,
  apply,
}: Readonly<{
  guildId: string;
  action: SocialAction;
  busy: boolean;
  apply: (work: () => Promise<SocialResult<Social>>, done: string, key: string, undo?: () => void) => Promise<void>;
}>) {
  const [url, setUrl] = useState("");
  const problem = url.trim() ? gifProblem(url) : null;
  const full = action.gifs.length >= SOCIAL_LIMITS.gifsPerAction;
  const name = ACTION_LABELS[action.action];

  return (
    <div className="gifs">
      {action.gifs.length === 0 && <p className="note">No GIF of your own: nekos.best is used.</p>}
      {action.gifs.map((gif) => (
        <div className="gif" key={gif.id}>
          <a href={gif.url} target="_blank" rel="noreferrer noopener">
            {gif.url}
          </a>
          <Button
            variant="quiet"
            disabled={busy}
            aria-label={`Remove ${gif.url}`}
            onClick={() => void apply(() => removeGif(guildId, gif.id), "GIF removed", `gif-${gif.id}`)}
          >
            Remove
          </Button>
        </div>
      ))}
      <form
        className="gif-add"
        onSubmit={(event) => {
          event.preventDefault();
          if (url.trim() && !problem && !full) {
            void apply(() => addGif(guildId, action.action, url), "GIF added", `gif-${action.action}`).then(() => setUrl(""));
          }
        }}
      >
        <Input
          aria-label={`New GIF address for ${name}`}
          placeholder="https://…"
          maxLength={SOCIAL_LIMITS.urlMax}
          value={url}
          invalid={problem !== null}
          onChange={(event) => setUrl(event.target.value)}
        />
        <Button variant="soft" type="submit" disabled={busy || !url.trim() || problem !== null || full}>
          Add
        </Button>
      </form>
      <p className="note">
        {problem ?? (full ? "Ten GIFs at most per action." : `${action.gifs.length} of ${SOCIAL_LIMITS.gifsPerAction} GIFs.`)}
      </p>
    </div>
  );
}

function Counters({
  guildId,
  initial,
  onSocial,
}: Readonly<{ guildId: string; initial: SocialMemberHit[]; onSocial: (social: Social) => void }>) {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<SocialMemberHit | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const first = useRef(true);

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

  async function reset() {
    if (!confirm) return;
    const target = confirm;
    setBusy(true);
    const result = await resetCounts(guildId, target === "all" ? {} : { memberId: target.memberId });
    setBusy(false);
    setConfirm(null);
    if (!result.ok) return void toast.bad(result.message, { key: "reset" });
    onSocial(result.data);
    setHits((list) => (target === "all" ? [] : list.filter((hit) => hit.memberId !== target.memberId)));
    toast.ok(target === "all" ? "Every counter reset" : "Counters reset", { key: "reset" });
  }

  return (
    <Section
      title="Counters"
      caption={query.trim() ? `${number(hits.length)} found` : "Most received first."}
      aside={
        <Button variant="danger" onClick={() => setConfirm("all")}>
          Reset all
        </Button>
      }
    >
      <Input
        icon="search"
        type="search"
        aria-label="Search members"
        placeholder="Search by name or ID"
        maxLength={64}
        autoComplete="off"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <p aria-live="polite" className={error ? "note bad" : "note"}>
        {error ?? (hits.length === 0 ? "No member with counters." : "")}
      </p>
      <div className="feed">
        {hits.map((hit) => {
          const name = hit.name ?? `Member …${hit.memberId.slice(-4)}`;
          const avatar = memberAvatarUrl(hit.memberId, hit.avatar);
          const entries = Object.entries(hit.counts).filter(([action]) => action in ACTION_LABELS) as [SocialActionName, number][];
          return (
            <div className="row" key={hit.memberId}>
              <span className="pfp">
                {avatar ? (
                  // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
                  <img src={avatar} alt="" />
                ) : (
                  name.slice(0, 2).toUpperCase()
                )}
              </span>
              <span className="grow">
                <b>{name}</b>
                <small>{entries.map(([action, count]) => `${ACTION_LABELS[action]} ×${number(count)}`).join(" · ")}</small>
              </span>
              <span className="uses">{number(hit.total)}</span>
              <Button variant="quiet" aria-label={`Reset the counters of ${name}`} onClick={() => setConfirm(hit)}>
                Reset
              </Button>
            </div>
          );
        })}
      </div>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "all" ? "Reset every counter?" : "Reset these counters?"}
        description={
          confirm === "all"
            ? "Every member's received interactions go back to zero. This cannot be undone."
            : "This member's received interactions go back to zero. This cannot be undone."
        }
        confirmLabel="Reset"
        danger
        busy={busy}
        onConfirm={() => void reset()}
        onClose={() => setConfirm(null)}
      />
    </Section>
  );
}
