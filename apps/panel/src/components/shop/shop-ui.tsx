"use client";

import { useState, useTransition } from "react";
import type { ShopResult } from "@/app/servers/[guildId]/manage/shop/actions";
import { number } from "@/lib/format";
import type { ItemEffect, ItemKind, ShopItem } from "@/lib/panel-db/shop/shop-schema";

/** Button looks shared by the shop sections (44 px tall, like the rest of the panel). */
export const BTN_PRIMARY =
  "min-h-11 cursor-pointer rounded-xl border border-transparent bg-accent px-5 text-sm font-semibold text-on-accent hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-45";
export const BTN_GHOST =
  "min-h-11 cursor-pointer rounded-xl border border-line-strong bg-transparent px-4 text-sm font-semibold text-fg-soft hover:border-accent disabled:cursor-not-allowed disabled:opacity-45";
export const BTN_DANGER =
  "min-h-11 cursor-pointer rounded-xl border border-line-strong bg-transparent px-4 text-sm font-semibold text-danger hover:border-danger disabled:cursor-not-allowed disabled:opacity-45";

export const KIND_LABELS: Record<ItemKind, string> = { role: "Role", boost: "Money boost", object: "Object", consumable: "Consumable" };

export const TARGET_LABELS = { work: "/economy work", daily: "/economy daily", interest: "Bank interest" } as const;

/** 90 → "1 min", 7200 → "2 h", 86400 → "1 d". */
export function formatSeconds(seconds: number): string {
  if (seconds % 86_400 === 0) return `${number(seconds / 86_400)} d`;
  if (seconds % 3_600 === 0) return `${number(seconds / 3_600)} h`;
  if (seconds % 60 === 0) return `${number(seconds / 60)} min`;

  return `${number(Math.round(seconds / 60))} min`;
}

/** "×1.5" for a percent of 150. */
/** What an active effect of a member's inventory is called (`member_effect.kind`). */
export const EFFECT_LABELS: Record<string, string> = {
  boost_work: `Boost on ${TARGET_LABELS.work}`,
  boost_daily: `Boost on ${TARGET_LABELS.daily}`,
  boost_interest: `Boost on ${TARGET_LABELS.interest}`,
  tax_shield: "Tax shield",
};

/** "Mar 4, 18:30 UTC". */
export const when = (iso: string) =>
  new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

export const multiplier = (percent: number) => `×${(percent / 100).toFixed(2).replace(/0$/, "").replace(/\.0$/, "")}`;

/** One line saying what an item does. */
export function effectSummary(effect: ItemEffect): string {
  switch (effect.type) {
    case "none":
      return "A collectible with no effect";
    case "role":
      return `Gives role ${effect.roleId} ${effect.durationSeconds === null ? "for good" : `for ${formatSeconds(effect.durationSeconds)}`}`;
    case "boost":
      return `${multiplier(effect.percent)} on ${effect.targets.map((target) => TARGET_LABELS[target]).join(", ")} for ${formatSeconds(effect.durationSeconds)}`;
    case "money":
      return effect.min === effect.max ? `Pays ${number(effect.min)}` : `Pays ${number(effect.min)} to ${number(effect.max)}`;
    case "work_reset":
      return "Resets the /economy work cooldown";
    case "tax_shield":
      return `Skips the weekly tax for ${formatSeconds(effect.durationSeconds)}`;
  }
}

export type Notice = Readonly<{ tone: "ok" | "error"; text: string }>;

/**
 * Runs a server action in a transition and keeps its outcome as a message. `done` says what happened on success;
 * the action's own message says why not.
 */
export function useShopAction() {
  const [pending, start] = useTransition();
  const [notice, setNotice] = useState<Notice | null>(null);

  function run<T>(action: () => Promise<ShopResult<T>>, onDone: (data: T) => void, done: string) {
    setNotice(null);
    start(async () => {
      const result = await action();

      if (result.ok) {
        onDone(result.data);
        setNotice({ tone: "ok", text: done });
      } else {
        setNotice({ tone: "error", text: result.message });
      }
    });
  }

  return { pending, notice, run, clear: () => setNotice(null) };
}

/** The outcome of the last action, announced to assistive technology. */
export function NoticeLine({ notice }: Readonly<{ notice: Notice | null }>) {
  return (
    <span role="status" className={`text-[13px] ${notice?.tone === "error" ? "text-danger" : "text-muted"}`}>
      {notice?.text ?? ""}
    </span>
  );
}

/** A label above a control. */
export function Field({ label, hint, htmlFor, children }: Readonly<{ label: string; hint?: string; htmlFor: string; children: React.ReactNode }>) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-[13px] font-semibold text-fg-soft">
        {label}
      </label>
      {children}
      {hint ? <span className="text-[12px] leading-snug text-muted">{hint}</span> : null}
    </div>
  );
}

/** The item's icon (a short text) or a placeholder, then its name. */
export function itemLabel(item: Pick<ShopItem, "icon" | "name">): string {
  return item.icon ? `${item.icon} ${item.name}` : item.name;
}
