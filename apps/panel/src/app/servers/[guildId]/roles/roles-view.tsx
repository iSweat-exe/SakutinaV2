"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { postRoleMenu, removeRoleMenu, saveArrivalRoles, saveRoleMenu } from "@/app/servers/[guildId]/roles/actions";
import {
  ROLE_MENU_EMOJIS,
  type Role,
  type RoleMenuKind,
  type RoleMenuMode,
  type RolePanel,
  type RolePanelInput,
  type RolePanelItem,
  type RolePanels,
} from "@/lib/panel-db/tools/tools-schema";
import { Button, ConfirmDialog, Dropdown, Icon, Input, KpiStrip, Modal, Textarea, useToast, type IconName } from "@/v2";
import "./roles.css";

const MAX_MENUS = 10;
const MAX_ARRIVAL_ROLES = 5;
const MENU_ICONS: readonly IconName[] = ["dice", "bolt", "star"];
const KINDS: ReadonlyArray<{ value: RoleMenuKind; label: string }> = [
  { value: "reaction", label: "Reactions" },
  { value: "button", label: "Buttons" },
  { value: "select", label: "Dropdown" },
];
const MODES: Record<RoleMenuMode, { label: string; hint: string }> = {
  toggle: { label: "Add or remove", hint: "Picking gives the role, picking again removes it." },
  add: { label: "Add only", hint: "Picking gives the role. It cannot be removed here." },
  remove: { label: "Remove only", hint: "Picking takes the role away." },
  single: { label: "One at a time", hint: "Picking a role removes the other one from this menu." },
};
const DURATIONS = [
  { value: "0", label: "Permanent" },
  { value: "3600", label: "For 1 hour" },
  { value: "86400", label: "For 24 hours" },
  { value: "604800", label: "For 7 days" },
  { value: "2592000", label: "For 30 days" },
];

type Draft = Omit<RolePanelInput, "id">;
const draftOf = ({ title, description, channelId, mode, kind, maxRoles, items }: RolePanel): Draft => ({
  title,
  description,
  channelId,
  mode,
  kind,
  maxRoles,
  items,
});

const hex = (role: Role | undefined) => (role?.color ? `#${role.color.toString(16).padStart(6, "0")}` : "var(--ink-3)");
const dot = (role: Role | undefined) => ({ ["--c" as string]: hex(role) });
const count = (n: number) => `${n} ${n === 1 ? "role" : "roles"}`;

/** A reaction menu needs one distinct emoji per role: the ones already chosen stay, the others get the next free one. */
function withEmojis(draft: Draft): Draft {
  if (draft.kind !== "reaction") return draft;

  const taken = new Set<string>();
  const kept = draft.items.map((item) => (item.emoji && !taken.has(item.emoji) && taken.add(item.emoji) ? item.emoji : ""));
  const items = draft.items.map((item, index) => {
    const emoji = kept[index] || ROLE_MENU_EMOJIS.find((candidate) => !taken.has(candidate))!;
    taken.add(emoji);
    return { ...item, emoji };
  });

  return { ...draft, items };
}

/** Counts the writes in flight and chains them, so two quick changes reach the database in order. */
function useSaves() {
  const [pending, setPending] = useState(0);
  const tail = useRef<Promise<unknown>>(Promise.resolve());
  const run = <T,>(write: () => Promise<T>): Promise<T> => {
    setPending((n) => n + 1);
    const next = tail.current.then(write, write).finally(() => setPending((n) => n - 1));
    tail.current = next.catch(() => undefined);
    return next;
  };

  return { saving: pending > 0, run };
}

/** Menu list and arrival roles on the left, the picked menu on the right. Every change is saved at once. */
export function RolesView({ guildId, serverName, data }: Readonly<{ guildId: string; serverName: string; data: RolePanels }>) {
  const router = useRouter();
  const toast = useToast();
  const { saving, run } = useSaves();
  // What was changed here and not yet read back from the server, per menu; `saved` is what to fall back to.
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const saved = useRef<Record<string, Draft>>({});
  const [removed, setRemoved] = useState<readonly string[]>([]);
  const [arrival, setArrival] = useState(data.autoRoleIds);
  const [selected, setSelected] = useState(data.panels[0]?.id ?? "");
  const [editing, setEditing] = useState(false);

  const menus = data.panels.filter((panel) => !removed.includes(panel.id)).map((panel) => ({ ...panel, ...drafts[panel.id] }));
  const current = menus.find((menu) => menu.id === selected) ?? menus[0];
  const roles = new Map(data.roles.map((role) => [role.id, role]));
  const assignable = data.roles.filter((role) => role.assignable);
  const nameOf = (roleId: string) => roles.get(roleId)?.name ?? "Unknown role";
  const channelName = (id: string) => `#${data.channels.find((channel) => channel.id === id)?.name ?? "unknown"}`;
  const channels = data.channels.map((channel) => ({ value: channel.id, label: `#${channel.name}` }));

  /** Shows a change at once, saves it, and offers to put things back. */
  function change(menu: RolePanel, patch: Partial<Draft>, message: string, key: string) {
    const before = drafts[menu.id] ?? draftOf(menu);
    const next = withEmojis({ ...before, ...patch });
    const write = (draft: Draft) => {
      setDrafts((all) => ({ ...all, [menu.id]: draft }));
      return run(async () => {
        const result = await saveRoleMenu(guildId, { id: menu.id, ...draft });
        if (result.ok) {
          saved.current[menu.id] = draft;
          return true;
        }
        setDrafts((all) => ({ ...all, [menu.id]: saved.current[menu.id] ?? before }));
        toast.bad(result.message, { key: "roles" });
        return false;
      });
    };

    void write(next).then((ok) => {
      if (ok) toast.ok(message, { key, undo: () => void write(before) });
    });
  }

  function changeArrival(next: readonly string[], message: string) {
    const before = arrival;
    const write = (ids: readonly string[], fallback: readonly string[]) => {
      setArrival(ids);
      return run(async () => {
        const result = await saveArrivalRoles(guildId, ids);
        if (result.ok) return true;
        setArrival(fallback);
        toast.bad(result.message, { key: "roles" });
        return false;
      });
    };

    void write(next, before).then((ok) => {
      if (ok) toast.ok(message, { key: "arrival", undo: () => void write(before, next) });
    });
  }

  function createMenu() {
    const channelId = data.channels[0]?.id;
    if (!channelId) return void toast.bad("The bot does not see any text channel yet.", { key: "roles" });

    void run(async () => {
      const result = await saveRoleMenu(guildId, {
        id: null,
        title: "New menu",
        description: "",
        channelId,
        mode: "toggle",
        kind: "button",
        maxRoles: 0,
        items: [],
      });
      if (!result.ok) return void toast.bad(result.message, { key: "roles" });
      setSelected(result.id ?? "");
      toast.ok("Menu created", { key: "roles" });
      router.refresh();
    });
  }

  function post(menu: RolePanel) {
    void run(async () => {
      const result = await postRoleMenu(guildId, menu.id);
      if (!result.ok) return void toast.bad(result.message, { key: "roles" });
      toast.ok(`${menu.title} posted in ${channelName(menu.channelId)}`, { key: "post" });
      router.refresh();
    });
  }

  function remove(menu: RolePanel) {
    setEditing(false);
    void run(async () => {
      const result = await removeRoleMenu(guildId, menu.id);
      if (!result.ok) return void toast.bad(result.message, { key: "roles" });
      setRemoved((ids) => [...ids, menu.id]);
      toast.ok(`${menu.title} deleted`, { key: "roles" });
      router.refresh();
    });
  }

  return (
    <div className="rlx">
      <header className="head rise">
        <div>
          <h1 className="tt">
            <Icon name="users" />
            <span>Roles</span>
          </h1>
          <p className="sub">{serverName} · Let members pick their own roles</p>
        </div>
        <div className="tools">
          <span className={saving ? "saved busy" : "saved"} role="status">
            <Icon name="check" />
            {saving ? "Saving…" : "All changes saved"}
          </span>
        </div>
      </header>
      <KpiStrip
        items={[
          { label: "Menus", value: `${menus.filter((menu) => menu.posted).length}`, context: "posted in channels" },
          {
            label: "Self-assignable",
            value: `${menus.reduce((sum, menu) => sum + menu.items.length, 0)}`,
            context: "roles across menus",
          },
          { label: "Picks, 7 d", value: `${data.picks7d}`, context: "roles taken by members" },
          { label: "On arrival", value: `${arrival.length}`, context: "given automatically" },
        ]}
      />
      {assignable.length === 0 && (
        <p className="nxnote bad">
          The bot cannot give any role yet. Give it the Manage Roles permission and place its role above the roles members may take.
        </p>
      )}
      <div className="cols2 rise">
        <section className="col colA" aria-label="Menus">
          <div className="sh">
            <div>
              <h2 className="t">Role menus</h2>
              <p>A message members react to, press a button on, or pick from.</p>
            </div>
            <Button variant="soft" icon="plus" disabled={menus.length >= MAX_MENUS} onClick={createMenu}>
              New menu
            </Button>
          </div>
          <div className="feed">
            {menus.map((menu, index) => (
              <button
                key={menu.id}
                type="button"
                className={menu.id === current?.id ? "row sel-row sel" : "row sel-row"}
                aria-pressed={menu.id === current?.id}
                onClick={() => setSelected(menu.id)}
              >
                <span className={menu.id === current?.id ? "tile ac" : "tile"}>
                  <Icon name={MENU_ICONS[index % MENU_ICONS.length]} />
                </span>
                <span className="grow">
                  <b>{menu.title}</b>
                  <small>
                    {count(menu.items.length)} · {KINDS.find((kind) => kind.value === menu.kind)?.label}
                    {menu.status === "failed" && <span className="bad"> · Could not post</span>}
                  </small>
                </span>
                <span className="dots">
                  {menu.items.slice(0, 6).map((item) => (
                    <i key={item.roleId} style={dot(roles.get(item.roleId))} />
                  ))}
                </span>
                <Icon name="right" className="chev-r" />
              </button>
            ))}
          </div>
          <div className="sh arrival">
            <div>
              <h2 className="t">On arrival</h2>
              <p>Roles given to everyone who joins.</p>
            </div>
          </div>
          <div className="chps">
            {arrival.map((roleId) => (
              <span className="chp" key={roleId}>
                <i className="rd" style={dot(roles.get(roleId))} />
                {nameOf(roleId)}
                <button
                  type="button"
                  aria-label={`Remove ${nameOf(roleId)}`}
                  onClick={() =>
                    changeArrival(
                      arrival.filter((id) => id !== roleId),
                      `${nameOf(roleId)} removed from arrival`,
                    )
                  }
                >
                  <Icon name="x" />
                </button>
              </span>
            ))}
            {arrival.length < MAX_ARRIVAL_ROLES && (
              <span className="addrole">
                <Dropdown
                  small
                  label="Add role on arrival"
                  placeholder="Add role"
                  value={null}
                  options={assignable.filter((role) => !arrival.includes(role.id)).map((role) => ({ value: role.id, label: role.name }))}
                  onChange={(roleId) => changeArrival([...arrival, roleId], `${nameOf(roleId)} given on arrival`)}
                />
              </span>
            )}
          </div>
        </section>
        <section className="col colB" aria-label="Menu settings">
          {!current ? (
            <p className="nxnote">No menu yet. Create one and post it in a channel.</p>
          ) : (
            <MenuSettings
              key={current.id}
              menu={current}
              icon={MENU_ICONS[menus.indexOf(current) % MENU_ICONS.length]}
              roles={roles}
              channels={channels}
              change={(patch, message, key) => change(current, patch, message, key)}
              channelName={channelName}
              onEdit={() => setEditing(true)}
              onPost={() => post(current)}
            />
          )}
        </section>
      </div>
      {current && editing && (
        <EditMenu
          menu={current}
          onClose={() => setEditing(false)}
          onDelete={() => remove(current)}
          onSave={(title, description) => {
            setEditing(false);
            change(current, { title, description }, `${title} updated`, "title");
          }}
        />
      )}
    </div>
  );
}

function MenuSettings({
  menu,
  icon,
  roles,
  channels,
  change,
  channelName,
  onEdit,
  onPost,
}: Readonly<{
  menu: RolePanel;
  icon: IconName;
  roles: ReadonlyMap<string, Role>;
  channels: ReadonlyArray<{ value: string; label: string }>;
  change: (patch: Partial<Draft>, message: string, key: string) => void;
  channelName: (id: string) => string;
  onEdit: () => void;
  onPost: () => void;
}>) {
  const kindIndex = KINDS.findIndex((kind) => kind.value === menu.kind);
  const free = [...roles.values()].filter((role) => role.assignable && !menu.items.some((item) => item.roleId === role.id));
  const nameOf = (roleId: string) => roles.get(roleId)?.name ?? "Unknown role";
  const itemChange = (roleId: string, patch: Partial<RolePanelItem>, message: string, key: string) =>
    change({ items: menu.items.map((item) => (item.roleId === roleId ? { ...item, ...patch } : item)) }, message, key);
  const hasLimit = menu.mode === "toggle" || menu.mode === "add";
  const limit = (value: number) => change({ maxRoles: value }, value ? `Limit: ${value} per member` : "No limit per member", "limit");

  return (
    <>
      <div className="rl-h">
        <span className="tile ac">
          <Icon name={icon} />
        </span>
        <span className="grow">
          <b>{menu.title}</b>
          <small>
            {count(menu.items.length)} · {MODES[menu.mode].label.toLowerCase()}
          </small>
        </span>
        <button type="button" className="nxx" aria-label="Edit menu" onClick={onEdit}>
          <Icon name="pen" />
        </button>
      </div>
      <div className="rl-body">
        <div className="nxf">
          <span>How members pick</span>
          <div
            className="pickseg"
            role="group"
            aria-label="How members pick"
            style={{ ["--n" as string]: KINDS.length, ["--x" as string]: kindIndex }}
          >
            {KINDS.map((kind) => (
              <button
                key={kind.value}
                type="button"
                aria-pressed={kind.value === menu.kind}
                onClick={() =>
                  kind.value !== menu.kind && change({ kind: kind.value }, `${menu.title} uses ${kind.label.toLowerCase()}`, "kind")
                }
              >
                {kind.label}
              </button>
            ))}
            <span className="pickov" aria-hidden="true">
              {KINDS.map((kind) => (
                <span key={kind.value}>{kind.label}</span>
              ))}
            </span>
          </div>
        </div>
        <div className="nxf">
          <span>Assignment</span>
          <Dropdown
            label="Assignment"
            value={menu.mode}
            options={(Object.keys(MODES) as RoleMenuMode[]).map((mode) => ({ value: mode, label: MODES[mode].label }))}
            onChange={(mode) => change({ mode }, `${menu.title}: ${MODES[mode].label.toLowerCase()}`, "mode")}
          />
          <p className="nxnote">{MODES[menu.mode].hint}</p>
        </div>
        {hasLimit && (
          <div className="set">
            <span className="grow">
              <b>Limit per member</b>
              <small>Most roles one member can hold from this menu.</small>
            </span>
            <div className="stp" role="group" aria-label="Limit per member">
              <button type="button" aria-label="Decrease" disabled={menu.maxRoles <= 0} onClick={() => limit(menu.maxRoles - 1)}>
                −
              </button>
              <span className="sv">{menu.maxRoles || "None"}</span>
              <button
                type="button"
                aria-label="Increase"
                disabled={menu.maxRoles >= Math.max(1, menu.items.length)}
                onClick={() => limit(menu.maxRoles + 1)}
              >
                +
              </button>
            </div>
          </div>
        )}
        <div>
          {menu.items.map((item) => {
            const role = roles.get(item.roleId);
            const duration = String(item.durationSeconds ?? 0);
            return (
              <div className="nxrow nxrole" key={item.roleId}>
                <i className="rd" style={dot(role)} />
                <span className="grow">
                  <b
                    className={role?.assignable ? undefined : "bad"}
                    title={role?.assignable ? undefined : "The bot cannot give this role"}
                  >
                    {nameOf(item.roleId)}
                  </b>
                </span>
                {menu.kind === "reaction" && (
                  <div className="nxem">
                    <Dropdown
                      label={`Reaction for ${nameOf(item.roleId)}`}
                      value={item.emoji}
                      options={ROLE_MENU_EMOJIS.filter(
                        (emoji) => emoji === item.emoji || !menu.items.some((other) => other.emoji === emoji),
                      ).map((emoji) => ({ value: emoji, label: emoji }))}
                      onChange={(emoji) => itemChange(item.roleId, { emoji }, `${nameOf(item.roleId)}: ${emoji}`, `emoji-${item.roleId}`)}
                    />
                  </div>
                )}
                <div className="nxdd">
                  <Dropdown
                    label={`Duration of ${nameOf(item.roleId)}`}
                    value={duration}
                    options={DURATIONS}
                    onChange={(value) =>
                      itemChange(
                        item.roleId,
                        { durationSeconds: Number(value) || null },
                        `${nameOf(item.roleId)}: ${DURATIONS.find((d) => d.value === value)?.label.toLowerCase()}`,
                        `duration-${item.roleId}`,
                      )
                    }
                  />
                </div>
                <button
                  type="button"
                  className="nxx"
                  aria-label={`Remove ${nameOf(item.roleId)}`}
                  onClick={() =>
                    change(
                      { items: menu.items.filter((other) => other.roleId !== item.roleId) },
                      `${nameOf(item.roleId)} removed from ${menu.title}`,
                      `remove-${item.roleId}`,
                    )
                  }
                >
                  <Icon name="x" />
                </button>
              </div>
            );
          })}
          <div className="nxrow">
            <div className="nxdd">
              <Dropdown
                label="Add role"
                placeholder="Add role"
                value={null}
                disabled={menu.items.length >= 20 || free.length === 0}
                options={free.map((role) => ({ value: role.id, label: role.name }))}
                onChange={(roleId) =>
                  change(
                    {
                      items: [...menu.items, { roleId, label: nameOf(roleId).slice(0, 40), durationSeconds: null, emoji: "" }],
                    },
                    `${nameOf(roleId)} added to ${menu.title}`,
                    `add-${roleId}`,
                  )
                }
              />
            </div>
            {menu.items.length === 0 && <p className="nxnote">No roles yet.</p>}
          </div>
        </div>
        <div className="f2">
          <span className="fl2">Post menu in</span>
          <Dropdown
            label="Channel"
            value={menu.channelId}
            options={channels}
            onChange={(channelId) => change({ channelId }, `Menu posts in ${channelName(channelId)}`, "channel")}
          />
        </div>
        <div>
          {/* The mockup puts this icon before the label, which `Button` does not. */}
          <button type="button" className="btn sm" disabled={menu.items.length === 0} onClick={onPost}>
            <Icon name="enter" />
            Post menu
          </button>
        </div>
      </div>
    </>
  );
}

function EditMenu({
  menu,
  onClose,
  onSave,
  onDelete,
}: Readonly<{ menu: RolePanel; onClose: () => void; onSave: (title: string, description: string) => void; onDelete: () => void }>) {
  const [title, setTitle] = useState(menu.title);
  const [description, setDescription] = useState(menu.description);
  const [confirm, setConfirm] = useState(false);

  if (confirm) {
    return (
      <ConfirmDialog
        open
        title="Delete this menu?"
        description="The bot deletes its message in the channel. Members keep the roles they already took."
        confirmLabel="Delete"
        danger
        onConfirm={onDelete}
        onClose={() => setConfirm(false)}
      />
    );
  }

  return (
    <Modal open title="Edit menu" onClose={onClose}>
      <div className="rlx-form">
        <div className="f2">
          <span className="fl2">Title</span>
          <Input aria-label="Title" maxLength={80} invalid={title.trim() === ""} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="f2">
          <span className="fl2">Description (optional)</span>
          <Textarea aria-label="Description" maxLength={300} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="rlx-acts">
          <Button variant="danger" icon="trash" onClick={() => setConfirm(true)}>
            Delete menu
          </Button>
          <Button icon="check" disabled={title.trim() === ""} onClick={() => onSave(title.trim(), description.trim())}>
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}
