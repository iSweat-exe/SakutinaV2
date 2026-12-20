"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { removeRolePanel, saveRolePanel } from "@/app/servers/[guildId]/roles/actions";
import type { Role, RolePanel, RolePanelInput, RolePanels } from "@/lib/panel-db/tools/tools-schema";
import {
  Button,
  ChannelDropdown,
  ConfirmDialog,
  Dropdown,
  EmptyState,
  Icon,
  Input,
  KpiStrip,
  Segmented,
  Tag,
  Textarea,
  Tile,
  useAutoSave,
  useToast,
} from "@/v2";

const MAX_PANELS = 10;
const hex = (role: Role | undefined) => (role && role.color ? `#${role.color.toString(16).padStart(6, "0")}` : "var(--ink-3)");
const STATUS: Record<RolePanel["status"], string> = { pending: "Publishing…", posted: "Live", failed: "Failed" };

type Draft = Omit<RolePanelInput, "id">;
const draftOf = (panel: RolePanel): Draft => ({
  title: panel.title,
  description: panel.description,
  channelId: panel.channelId,
  mode: panel.mode,
  items: panel.items,
});
const validDraft = (d: Draft) =>
  d.title.trim() !== "" && d.channelId !== "" && d.items.length >= 1 && d.items.every((i) => i.label.trim() !== "");

/** Menu list on the left, the picked menu on the right. An existing menu autosaves; the bot edits its message within seconds. */
export function RolesView({ guildId, data }: Readonly<{ guildId: string; data: RolePanels }>) {
  const router = useRouter();
  const [panels, setPanels] = useState(data.panels);
  const [sel, setSel] = useState<string>(data.panels[0]?.id ?? "new");
  const assignable = data.roles.filter((role) => role.assignable);
  const current = panels.find((panel) => panel.id === sel);
  const roleOf = (id: string) => data.roles.find((role) => role.id === id);
  const offered = panels.reduce((sum, panel) => sum + panel.items.length, 0);
  const live = panels.filter((panel) => panel.status === "posted").length;

  return (
    <div className="pg-roles">
      <KpiStrip
        items={[
          { label: "Menus", value: `${panels.length}`, context: `of ${MAX_PANELS} allowed` },
          { label: "Roles offered", value: offered, context: "across menus" },
          { label: "Live", value: live, context: "posted in channels" },
        ]}
      />
      {assignable.length === 0 && (
        <p className="hint">
          The bot cannot give any role yet. Give it the Manage Roles permission and place its role above the roles members may take; this
          page updates within a few minutes.
        </p>
      )}
      <div className="cols2">
        <section className="col colA" aria-label="Menus">
          <div className="sh">
            <div>
              <h2 className="t">Role menus</h2>
              <p>A menu is a message with buttons members can press.</p>
            </div>
            <Button
              variant="soft"
              icon="plus"
              disabled={panels.length >= MAX_PANELS || assignable.length === 0}
              onClick={() => setSel("new")}
            >
              New menu
            </Button>
          </div>
          <div className="feed">
            {panels.map((panel) => (
              <button key={panel.id} type="button" className="row sel-row" aria-pressed={sel === panel.id} onClick={() => setSel(panel.id)}>
                <Tile icon="users" accent={sel === panel.id} />
                <span className="grow">
                  <b>{panel.title}</b>
                  <small>
                    {panel.items.length} {panel.items.length === 1 ? "role" : "roles"} · {STATUS[panel.status]}
                  </small>
                </span>
                <span className="dots">
                  {panel.items.slice(0, 6).map((item) => (
                    <i key={item.roleId} style={{ ["--c" as string]: hex(roleOf(item.roleId)) }} />
                  ))}
                </span>
                <Icon name="right" />
              </button>
            ))}
          </div>
          {panels.length === 0 && sel !== "new" && (
            <EmptyState icon="users" title="No menu yet" hint="Create one and the bot posts it in the channel you choose." />
          )}
        </section>
        <section className="col colB" aria-label="Menu settings">
          {sel === "new" || !current ? (
            <Editor key="new" guildId={guildId} data={data} onSaved={() => router.refresh()} />
          ) : (
            <Editor
              key={current.id}
              guildId={guildId}
              data={data}
              panel={current}
              onChange={(draft) => setPanels((list) => list.map((p) => (p.id === current.id ? { ...p, ...draft } : p)))}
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
  data,
  panel,
  onChange,
  onSaved,
}: Readonly<{ guildId: string; data: RolePanels; panel?: RolePanel; onChange?: (draft: Draft) => void; onSaved: () => void }>) {
  const toast = useToast();
  const [draft, setDraft] = useState<Draft>(
    panel ? draftOf(panel) : { title: "", description: "", channelId: data.channels[0]?.id ?? "", mode: "toggle", items: [] },
  );
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const patch = (change: Partial<Draft>) => {
    const next = { ...draft, ...change };
    setDraft(next);
    onChange?.(next);
  };

  const valid = validDraft(draft);
  const [sent, setSent] = useState(draft);
  if (panel && valid && sent !== draft) setSent(draft);
  const state = useAutoSave(
    panel ? sent : null,
    async (value) => {
      if (!panel || !value) return;
      const result = await saveRolePanel(guildId, { id: panel.id, ...value });
      if (!result.ok) throw new Error(result.message);
    },
    { label: "the menu" },
  );

  const assignable = data.roles.filter((role) => role.assignable);
  const used = new Set(draft.items.map((item) => item.roleId));
  const free = assignable.filter((role) => !used.has(role.id));

  async function create() {
    setBusy(true);
    const result = await saveRolePanel(guildId, { id: null, ...draft });
    setBusy(false);
    if (!result.ok) return void toast.bad(result.message, { key: "menu" });
    toast.ok("Menu created. The bot posts it within seconds", { key: "menu" });
    onSaved();
  }

  async function remove() {
    if (!panel) return;
    setBusy(true);
    const result = await removeRolePanel(guildId, panel.id);
    setBusy(false);
    setConfirm(false);
    if (!result.ok) return void toast.bad(result.message, { key: "menu" });
    toast.ok("Menu deleted. The bot removes the message within seconds", { key: "menu" });
    onSaved();
  }

  return (
    <>
      <div className="rl-h">
        <Tile icon="users" accent />
        <span className="grow">
          <b>{draft.title.trim() || (panel ? "Untitled menu" : "New menu")}</b>
          <small>
            {draft.items.length} {draft.items.length === 1 ? "role" : "roles"} · {draft.mode === "single" ? "one at a time" : "any number"}
            {panel ? ` · ${STATUS[panel.status]}${state === "saving" ? " · saving…" : ""}` : ""}
          </small>
        </span>
        {panel && <Tag tone={panel.status === "failed" ? "bad" : panel.status === "posted" ? "ac" : undefined}>{STATUS[panel.status]}</Tag>}
      </div>
      {panel?.status === "failed" && (
        <p className="hint bad">The bot cannot write in that channel. Pick another one or fix its permissions.</p>
      )}
      <div className="rl-body">
        <div className="fld2">
          <div className="lr">
            <span className="lb">Title</span>
            <span className="hn">{draft.title.length}/80</span>
          </div>
          <Input
            aria-label="Title"
            maxLength={80}
            invalid={draft.title.trim() === ""}
            value={draft.title}
            onChange={(event) => patch({ title: event.target.value })}
          />
        </div>
        <div className="fld2">
          <div className="lr">
            <span className="lb">Description</span>
            <span className="hn">Optional · {draft.description.length}/300</span>
          </div>
          <Textarea
            aria-label="Description"
            maxLength={300}
            value={draft.description}
            onChange={(event) => patch({ description: event.target.value })}
          />
        </div>
        <div className="fld2">
          <div className="lr">
            <span className="lb">Roles</span>
            <span className="hn">{draft.items.length} of 20 · only roles the bot can give</span>
          </div>
          <div className="chps">
            {draft.items.map((item) => (
              <span className="chp" key={item.roleId}>
                <i style={{ background: hex(data.roles.find((r) => r.id === item.roleId)) }} />
                <span>{item.label}</span>
                <button
                  type="button"
                  className="chx"
                  aria-label={`Remove ${item.label}`}
                  onClick={() => patch({ items: draft.items.filter((i) => i.roleId !== item.roleId) })}
                >
                  <Icon name="x" />
                </button>
              </span>
            ))}
            {draft.items.length < 20 && free.length > 0 && (
              <div className="chadd">
                <Dropdown
                  small
                  label="Add a role"
                  placeholder="Add role"
                  value={null}
                  options={free.map((role) => ({ value: role.id, label: role.name }))}
                  onChange={(roleId) => {
                    const role = free.find((r) => r.id === roleId);
                    if (role) patch({ items: [...draft.items, { roleId, label: role.name.slice(0, 40) }] });
                  }}
                />
              </div>
            )}
          </div>
          {draft.items.length === 0 && <p className="hn">No roles yet. Add one above.</p>}
        </div>
        <div className="fld2">
          <span className="lb">Mode</span>
          <Segmented
            label="Mode"
            value={draft.mode}
            onChange={(mode) => patch({ mode })}
            options={[
              { value: "toggle", label: "Any number" },
              { value: "single", label: "One at a time" },
            ]}
          />
          <span className="hn">One at a time: picking a new role removes the previous one.</span>
        </div>
        <div className="fld2">
          <span className="lb">Post menu in</span>
          <ChannelDropdown
            label="Channel"
            value={draft.channelId || null}
            channels={data.channels}
            invalid={draft.channelId === ""}
            onChange={(id) => patch({ channelId: id ?? "" })}
          />
        </div>
        <div className="rl-acts">
          {panel ? (
            <Button variant="danger" icon="trash" onClick={() => setConfirm(true)}>
              Delete menu
            </Button>
          ) : (
            <Button icon="enter" busy={busy} disabled={!valid} onClick={() => void create()}>
              Create menu
            </Button>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={confirm}
        title="Delete this menu?"
        description="The bot deletes its message in the channel. Members keep the roles they already took."
        confirmLabel="Delete"
        danger
        busy={busy}
        onConfirm={() => void remove()}
        onClose={() => setConfirm(false)}
      />
    </>
  );
}
