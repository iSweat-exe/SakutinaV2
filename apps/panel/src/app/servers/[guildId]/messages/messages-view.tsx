"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { removeCustomMessage, saveCustomMessage } from "@/app/servers/[guildId]/messages/actions";
import { LargeEditor } from "./large-editor";
import { MESSAGE_VARIABLES } from "@/lib/message-variables";
import type { CustomMessage, CustomMessageInput, CustomMessages } from "@/lib/panel-db/tools/tools-schema";
import { Button, EmptyState, Icon, Input, KpiStrip, Segmented, Switch, Tag, Textarea, Tile, useAutoSave, useToast } from "@/v2";

const MATCH: Record<CustomMessage["match"], string> = { exact: "is exactly", starts: "starts with", contains: "contains" };
const SAMPLE: Record<string, string> = {
  userMention: "@Aiko",
  userName: "Aiko",
  userId: "1234567890",
  userBalance: "1,250",
  userBank: "3,400",
  userTotal: "4,650",
  userLevel: "12",
  userXp: "8,420",
  userRank: "3",
  userMessages: "412",
  userVoice: "6 h",
  userInvites: "4",
  userInvitesTotal: "7",
  serverName: "Uwu Server",
  serverMembers: "1,284",
  serverReserve: "52,000",
  channelMention: "#general",
};
const variable = (name: string) => "$" + "{" + name + "}";
/** The reply as a member would read it, with a sample member filled in. */
const preview = (text: string) => text.replace(/\$\{(\w+)\}/g, (whole, name: string) => SAMPLE[name] ?? whole);

type Draft = Omit<CustomMessageInput, "id">;
const MAX = 50;
const NEW: Draft = { name: "", trigger: "", match: "contains", response: "", enabled: true, cooldownSeconds: 30 };
const validDraft = (d: Draft) =>
  /^[a-z0-9_-]{1,32}$/i.test(d.name) &&
  d.trigger.trim() !== "" &&
  d.response.trim() !== "" &&
  Number.isInteger(d.cooldownSeconds) &&
  d.cooldownSeconds >= 0 &&
  d.cooldownSeconds <= 3600;

/** Reply list on the left, the picked reply on the right. An existing reply autosaves. */
export function MessagesView({ guildId, data }: Readonly<{ guildId: string; data: CustomMessages }>) {
  const router = useRouter();
  const [items, setItems] = useState(data.items);
  const [sel, setSel] = useState<string>(data.items[0]?.id ?? "new");
  const current = items.find((item) => item.id === sel);
  const on = items.filter((item) => item.enabled).length;

  return (
    <div className="pg-messages">
      <KpiStrip
        items={[
          { label: "Replies on", value: on, context: `of ${items.length}` },
          { label: "Room left", value: MAX - items.length, context: `of ${MAX} replies` },
          { label: "Variables", value: MESSAGE_VARIABLES.length, context: "available in every reply" },
        ]}
      />
      <div className="cols2">
        <section className="col colA" aria-label="Replies">
          <div className="sh">
            <div>
              <h2 className="t">Replies</h2>
              <p>Pick one to edit its text.</p>
            </div>
            <Button variant="soft" icon="plus" disabled={items.length >= MAX} onClick={() => setSel("new")}>
              New reply
            </Button>
          </div>
          <div className="feed">
            {items.map((item) => (
              <button key={item.id} type="button" className="row sel-row" aria-pressed={sel === item.id} onClick={() => setSel(item.id)}>
                <Tile icon="message" accent={item.enabled} />
                <span className="grow">
                  <b>{item.name}</b>
                  <small>
                    {MATCH[item.match]} “{item.trigger}”
                  </small>
                </span>
                <Tag tone={item.enabled ? "ac" : undefined}>{item.enabled ? "On" : "Off"}</Tag>
                <Icon name="right" />
              </button>
            ))}
          </div>
          {items.length === 0 && sel !== "new" && (
            <EmptyState icon="message" title="No reply yet" hint="The bot answers when a message matches a trigger." />
          )}
        </section>
        <section className="col colB" aria-label="Editor">
          {sel === "new" || !current ? (
            <Editor key="new" guildId={guildId} onSaved={() => router.refresh()} />
          ) : (
            <Editor
              key={current.id}
              guildId={guildId}
              item={current}
              onChange={(draft) => setItems((list) => list.map((m) => (m.id === current.id ? { ...m, ...draft } : m)))}
              onSaved={() => router.refresh()}
            />
          )}
        </section>
      </div>
    </div>
  );
}

function Editor({
  guildId,
  item,
  onChange,
  onSaved,
}: Readonly<{ guildId: string; item?: CustomMessage; onChange?: (draft: Draft) => void; onSaved: () => void }>) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(
    item
      ? {
          name: item.name,
          trigger: item.trigger,
          match: item.match,
          response: item.response,
          enabled: item.enabled,
          cooldownSeconds: item.cooldownSeconds,
        }
      : NEW,
  );
  const [cooldown, setCooldown] = useState(String(draft.cooldownSeconds));
  const [large, setLarge] = useState(false);
  const [busy, setBusy] = useState(false);
  const patch = (change: Partial<Draft>) => {
    const next = { ...draft, ...change };
    setDraft(next);
    onChange?.(next);
  };

  const valid = validDraft(draft);
  const [sent, setSent] = useState(draft);
  if (item && valid && sent !== draft) setSent(draft);
  useAutoSave(
    item ? sent : null,
    async (value) => {
      if (!item || !value) return;
      const result = await saveCustomMessage(guildId, { id: item.id, ...value });
      if (!result.ok) throw new Error(result.message);
    },
    { label: "the reply" },
  );

  async function create() {
    setBusy(true);
    const result = await saveCustomMessage(guildId, { id: null, ...draft });
    setBusy(false);
    if (!result.ok) return void toast.bad(result.message, { key: "reply" });
    toast.ok("Reply created", { key: "reply" });
    onSaved();
  }

  async function remove() {
    if (!item) return;
    setBusy(true);
    const result = await removeCustomMessage(guildId, item.id);
    setBusy(false);
    if (!result.ok) return void toast.bad(result.message, { key: "reply" });
    toast.ok("Reply deleted", { key: "reply" });
    onSaved();
  }

  const cooldownOk = Number.isInteger(Number(cooldown)) && cooldown.trim() !== "" && Number(cooldown) >= 0 && Number(cooldown) <= 3600;

  return (
    <div className="tdet">
      <div className="th">
        <Tile icon="message" accent />
        <span className="grow">
          <b>{draft.name.trim() || "New reply"}</b>
          <small>{draft.enabled ? "On" : "Off, kept but never sent"}</small>
        </span>
        <Switch checked={draft.enabled} label="Turn the reply on or off" onChange={(enabled) => patch({ enabled })} />
      </div>
      <div className="body">
        <div className="fld2">
          <div className="lr">
            <span className="lb">Name</span>
            <span className="hn">Letters, digits, - and _</span>
          </div>
          <Input
            aria-label="Name"
            maxLength={32}
            invalid={draft.name !== "" && !/^[a-z0-9_-]{1,32}$/i.test(draft.name)}
            value={draft.name}
            onChange={(event) => patch({ name: event.target.value })}
          />
        </div>
        <div className="fld2">
          <div className="lr">
            <span className="lb">Trigger</span>
            <span className="hn">Case and extra spaces are ignored</span>
          </div>
          <Input aria-label="Trigger" maxLength={100} value={draft.trigger} onChange={(event) => patch({ trigger: event.target.value })} />
          <Segmented
            label="How the trigger is compared"
            value={draft.match}
            onChange={(match) => patch({ match })}
            options={[
              { value: "contains", label: "Contains" },
              { value: "starts", label: "Starts with" },
              { value: "exact", label: "Exactly" },
            ]}
          />
        </div>
        <div className="fld2">
          <div className="lr">
            <span className="lb">Reply</span>
            <span className="hn">{draft.response.length} / 1500</span>
          </div>
          <Textarea
            className="auto"
            aria-label="Reply"
            maxLength={1500}
            value={draft.response}
            onChange={(event) => patch({ response: event.target.value })}
          />
          <button type="button" className="bx-open" onClick={() => setLarge(true)}>
            Open in large editor
          </button>
          <div className="vv">
            <span>Insert</span>
            {MESSAGE_VARIABLES.map((v) => (
              <button
                key={v.name}
                type="button"
                title={v.description}
                aria-label={`Add ${v.name}: ${v.description}`}
                onClick={() => patch({ response: (draft.response + variable(v.name)).slice(0, 1500) })}
              >
                {variable(v.name)}
              </button>
            ))}
          </div>
        </div>
        <div className="fld2">
          <span className="lb">Preview</span>
          <div className="msgp">
            <span className="pfp bot">SA</span>
            <span>
              <span className="who">
                Sakutina <span className="tag">BOT</span>
              </span>
              <p>{draft.response.trim() ? preview(draft.response) : "Write a reply to see it here."}</p>
            </span>
          </div>
        </div>
        <div className="set">
          <span className="grow">
            <b>Cooldown</b>
            <small>Minimum seconds between two replies on this server, 0 to 3600.</small>
          </span>
          <Input
            className="cdin"
            type="number"
            inputMode="numeric"
            min={0}
            max={3600}
            aria-label="Cooldown in seconds"
            invalid={!cooldownOk}
            value={cooldown}
            onChange={(event) => {
              setCooldown(event.target.value);
              const n = Number(event.target.value);
              if (event.target.value.trim() !== "" && Number.isInteger(n) && n >= 0 && n <= 3600) patch({ cooldownSeconds: n });
            }}
          />
        </div>
        <div className="rl-acts">
          {item ? (
            <Button variant="danger" icon="trash" hold="Hold to delete" disabled={busy} onClick={() => void remove()}>
              Delete reply
            </Button>
          ) : (
            <Button icon="enter" busy={busy} disabled={!valid} onClick={() => void create()}>
              Create reply
            </Button>
          )}
        </div>
      </div>
      {large && (
        <LargeEditor
          initial={draft.response}
          max={1500}
          preview={preview}
          onClose={() => setLarge(false)}
          onSave={(response) => {
            patch({ response });
            setLarge(false);
          }}
        />
      )}
    </div>
  );
}
