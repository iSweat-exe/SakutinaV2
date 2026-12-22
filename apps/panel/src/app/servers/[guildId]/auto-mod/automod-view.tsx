"use client";

import { useRef, useState, type CSSProperties } from "react";
import type { RulePatch } from "@/lib/panel-db/automod/automod";
import { RULES, filterInput } from "@/lib/panel-db/automod/automod-format";
import type { AutomodPage, Filter, FilterInput, RuleKey, Step } from "@/lib/panel-db/automod/automod-schema";
import { Icon, KpiStrip, useToast } from "@/v2";
import { loadAutomod, removeFilter, saveFilter, saveGeneral, saveLadder, saveRule, type AutomodResult } from "./actions";
import { FilterDrawer } from "./filter-drawer";
import { Filters } from "./filters";
import { General } from "./general";
import { Ladder } from "./ladder";
import { Recent } from "./recent";
import { RuleDetail, RuleList } from "./rules";
import "../moderation/moderation.css";
import "./auto-mod.css";

/** Thin-space thousands, as in the mockup. */
const count = (value: number) => value.toLocaleString("en-US").replaceAll(",", "\u202f");
const rise = (delay: number) => ({ "--d": `${delay}ms` }) as CSSProperties;

type Toast = Readonly<{ message: string; key: string; undo?: () => void }>;
type Drawer = Readonly<{ filter: FilterInput; sample: string }>;

/** The rules, the server's own filters and the sanction ladder; every change is saved at once. */
export function AutomodView({ guildId, serverName, initial }: Readonly<{ guildId: string; serverName: string; initial: AutomodPage }>) {
  const toast = useToast();
  const [page, setPage] = useState(initial);
  const [saving, setSaving] = useState(0);
  const [selected, setSelected] = useState<RuleKey>("spam");
  const [drawer, setDrawer] = useState<Drawer | null>(null);
  // Writes go one after the other, so an older answer can never overwrite a newer change.
  const queue = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  const confirmed = useRef(initial);
  const now = Date.parse(page.generatedAt);

  const roles = page.roles.map((role) => ({ id: role.id, name: role.name }));
  const channels = page.channels.map((channel) => ({ id: channel.id, name: `#${channel.name}` }));

  /** Shows the change at once, saves it, and takes the page back from the database. */
  function commit(
    change: (current: AutomodPage) => AutomodPage,
    write: () => Promise<AutomodResult>,
    done: Toast | ((saved: AutomodPage) => Toast),
  ) {
    setPage(change);
    pending.current += 1;
    setSaving(pending.current);

    queue.current = queue.current.then(async () => {
      let result = await write().catch((): AutomodResult => ({ ok: false, error: "unavailable" }));
      pending.current -= 1;
      setSaving(pending.current);

      if (result.ok) {
        const previous = confirmed.current;
        confirmed.current = result.page;
        if (pending.current === 0) setPage(result.page);

        const { message, key, undo } =
          typeof done === "function" ? done({ ...result.page, filters: newSince(previous, result.page) }) : done;
        toast.ok(message, { key, ...(undo ? { undo } : {}) });
        return;
      }

      toast.bad(result.error === "forbidden" ? "You may not change auto-moderation" : "Could not save auto-moderation", { key: "am:save" });
      result = await loadAutomod(guildId).catch((): AutomodResult => ({ ok: false, error: "unavailable" }));
      if (result.ok) confirmed.current = result.page;
      setPage(confirmed.current);
    });
  }

  function patchRule(rule: RuleKey, patch: RulePatch, message: string, key: string, undo?: RulePatch) {
    commit(
      (current) => ({ ...current, rules: { ...current.rules, [rule]: { ...current.rules[rule], ...patch } } }),
      () => saveRule(guildId, rule, patch),
      { message, key, ...(undo ? { undo: () => patchRule(rule, undo, "Change undone", key) } : {}) },
    );
  }

  function changeLadder(steps: readonly Step[], windowHours: number, message: string, undoable = true) {
    const before = { steps: page.ladder, windowHours: page.windowHours };

    commit(
      (current) => ({ ...current, ladder: steps, windowHours }),
      () => saveLadder(guildId, steps, windowHours),
      {
        message,
        key: "am:ladder",
        ...(undoable ? { undo: () => changeLadder(before.steps, before.windowHours, "Change undone", false) } : {}),
      },
    );
  }

  function storeFilter(filter: FilterInput, message: string, undo?: () => void) {
    commit(
      (current) => ({
        ...current,
        filters: current.filters.map((item) => (item.id === filter.id ? { ...item, ...filter, id: item.id } : item)),
      }),
      () => saveFilter(guildId, filter),
      (saved) => {
        // A new filter gets its number from the database: undoing it deletes that one.
        const created = filter.id === null ? saved.filters[0] : undefined;
        const back = created ? () => deleteFilter(created, `${created.name} deleted`) : undo;

        return { message, key: `am:filter:${filter.id ?? "new"}`, ...(back ? { undo: back } : {}) };
      },
    );
  }

  function toggleFilter(filter: Filter, undoable = true) {
    const enabled = !filter.enabled;

    storeFilter(
      { ...filterInput(filter), enabled },
      `${filter.name} turned ${enabled ? "on" : "off"}`,
      undoable ? () => toggleFilter({ ...filter, enabled }, false) : undefined,
    );
  }

  function deleteFilter(filter: Filter, message: string) {
    commit(
      (current) => ({ ...current, filters: current.filters.filter((item) => item.id !== filter.id) }),
      () => removeFilter(guildId, filter.id),
      { message, key: "am:filter:del", undo: () => storeFilter({ ...filterInput(filter), id: null }, "Filter restored") },
    );
  }

  function changeGeneral(logChannelId: string | null, exemptRoleIds: readonly string[], message: string) {
    commit(
      (current) => ({ ...current, logChannelId, exemptRoleIds }),
      () => saveGeneral(guildId, logChannelId, exemptRoleIds),
      { message, key: "am:general" },
    );
  }

  const edited = drawer?.filter.id ?? null;
  const stored = page.filters.find((filter) => filter.id === edited) ?? null;

  return (
    <div className="pg-automod">
      <header className="head">
        <div>
          <h1 className="tt">
            <Icon name="bolt" />
            <span>Auto-Mod</span>
          </h1>
          <p className="sub">{serverName} · Rules that act on messages before a moderator has to</p>
        </div>
        <div className="tools">
          <span className={saving > 0 ? "saved busy" : "saved"} role="status">
            <Icon name="check" />
            {saving > 0 ? "Saving…" : "All changes saved"}
          </span>
        </div>
      </header>
      <div className="rise" style={rise(70)}>
        <KpiStrip
          items={[
            { label: "Actions, 7 d", value: count(page.actions7d), context: "messages handled by rules" },
            { label: "Messages checked", value: count(page.checked7d), context: "in the last 7 days" },
            {
              label: "Rules on",
              value: `${RULES.filter(({ key }) => page.rules[key].enabled).length} / ${RULES.length}`,
              context: "each one has its own switch",
            },
          ]}
        />
      </div>
      <div className="cols2 rise" style={rise(130)}>
        <RuleList rules={page.rules} selected={selected} onSelect={setSelected} />
        <RuleDetail
          ruleKey={selected}
          rule={page.rules[selected]}
          roles={roles}
          channels={channels}
          onPatch={(patch, message, key, undo) => patchRule(selected, patch, message, key, undo)}
        />
      </div>
      <div className="rise" style={rise(160)}>
        <Filters
          filters={page.filters}
          roles={roles}
          channels={channels}
          onOpen={(filter, sample = "") => setDrawer({ filter, sample })}
          onToggle={(filter) => toggleFilter(filter)}
        />
      </div>
      <div className="rise" style={rise(175)}>
        <Ladder steps={page.ladder} windowHours={page.windowHours} onChange={changeLadder} />
      </div>
      <div className="rise" style={rise(190)}>
        <Recent actions={page.recent} now={now} />
      </div>
      <div className="rise" style={rise(200)}>
        <General
          logChannelId={page.logChannelId}
          exemptRoleIds={page.exemptRoleIds}
          channels={page.channels}
          roles={roles}
          onChange={changeGeneral}
        />
      </div>
      {drawer && (
        <FilterDrawer
          initial={drawer.filter}
          sample={drawer.sample}
          botError={stored?.error ?? null}
          roles={roles}
          channels={channels}
          onClose={() => setDrawer(null)}
          onSave={(filter) => {
            setDrawer(null);
            storeFilter(
              filter,
              filter.id === null ? "Filter created" : "Filter saved",
              stored ? () => storeFilter(filterInput(stored), "Change undone") : undefined,
            );
          }}
          onDelete={() => {
            setDrawer(null);
            if (stored) deleteFilter(stored, `${stored.name} deleted`);
          }}
        />
      )}
    </div>
  );
}

/** The filters of `saved` that `before` did not have. */
function newSince(before: AutomodPage, saved: AutomodPage): readonly Filter[] {
  return saved.filters.filter((filter) => !before.filters.some((item) => item.id === filter.id));
}
