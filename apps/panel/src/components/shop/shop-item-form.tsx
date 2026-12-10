"use client";

import { useId, useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { Switch } from "@/components/ui/switch";
import {
  BOOST_TARGETS,
  ITEM_KINDS,
  SHOP_LIMITS,
  itemProblem,
  type BoostTarget,
  type ItemEffect,
  type ItemInput,
  type ItemKind,
  type Shop,
  type ShopItem,
} from "@/lib/panel-db/shop/shop-schema";
import { saveItem } from "@/app/servers/[guildId]/manage/shop/actions";
import { BTN_GHOST, BTN_PRIMARY, Field, KIND_LABELS, NoticeLine, TARGET_LABELS, useShopAction } from "./shop-ui";

type Unit = "min" | "h" | "d";
const UNIT_SECONDS: Record<Unit, number> = { min: 60, h: 3_600, d: 86_400 };
type ConsumableEffect = "money" | "work_reset" | "tax_shield" | "role" | "boost";
const CONSUMABLE_LABELS: Record<ConsumableEffect, string> = {
  money: "Chest (pays a sum)",
  work_reset: "Resets /economy work",
  tax_shield: "Tax shield",
  role: "Gives a role",
  boost: "Money boost",
};

/** A duration as the form edits it: a number and a unit. */
type Duration = Readonly<{ amount: string; unit: Unit }>;

function toDuration(seconds: number | null, fallback: Duration): Duration {
  if (seconds === null) return { amount: "", unit: fallback.unit };

  const unit: Unit = seconds % 86_400 === 0 ? "d" : seconds % 3_600 === 0 ? "h" : "min";

  return { amount: String(seconds / UNIT_SECONDS[unit]), unit };
}

/** Seconds, `null` when empty, `NaN` when it is not a whole number (the validation then refuses it). */
function seconds(duration: Duration): number | null {
  if (!duration.amount.trim()) return null;

  const amount = Number(duration.amount);

  return Number.isInteger(amount) ? amount * UNIT_SECONDS[duration.unit] : Number.NaN;
}

const optionalInt = (text: string): number | null => (text.trim() === "" ? null : Number(text));

/** An ISO time as the value of a `datetime-local` input (the browser's own time zone). */
function toLocalInput(iso: string | null): string {
  if (!iso) return "";

  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

function DurationField({ label, value, onChange, hint, placeholder }: Readonly<{ label: string; value: Duration; onChange: (next: Duration) => void; hint?: string; placeholder?: string }>) {
  const id = useId();

  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="flex gap-2">
        <input id={id} className="field min-w-0 flex-1" type="number" min={1} inputMode="numeric" placeholder={placeholder} value={value.amount} onChange={(e) => onChange({ ...value, amount: e.target.value })} />
        <select aria-label={`${label} unit`} className="field w-24 flex-none" value={value.unit} onChange={(e) => onChange({ ...value, unit: e.target.value as Unit })}>
          <option value="min">min</option>
          <option value="h">hours</option>
          <option value="d">days</option>
        </select>
      </div>
    </Field>
  );
}

function Check({ label, checked, onChange, disabled }: Readonly<{ label: string; checked: boolean; onChange: (next: boolean) => void; disabled?: boolean }>) {
  return (
    <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[13.5px] text-fg-soft has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-50">
      <input type="checkbox" className="size-[18px] accent-[var(--color-accent)]" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Create or edit one item. The database checks every value again; this only says what is wrong before sending. */
export function ShopItemForm({
  guildId,
  shop,
  item,
  onSaved,
  onCancel,
}: Readonly<{ guildId: string; shop: Shop; item: ShopItem | null; onSaved: (shop: Shop) => void; onCancel: () => void }>) {
  const uid = useId();
  const initialEffect = item?.effect;
  const [name, setName] = useState(item?.name ?? "");
  const [icon, setIcon] = useState(item?.icon ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? "");
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? "object");
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [consumable, setConsumable] = useState<ConsumableEffect>(
    item?.kind === "consumable" && initialEffect && initialEffect.type !== "none" ? initialEffect.type : "money",
  );
  const [roleId, setRoleId] = useState(initialEffect?.type === "role" ? initialEffect.roleId : "");
  const [roleDuration, setRoleDuration] = useState(toDuration(initialEffect?.type === "role" ? initialEffect.durationSeconds : null, { amount: "", unit: "d" }));
  const [targets, setTargets] = useState<readonly BoostTarget[]>(initialEffect?.type === "boost" ? initialEffect.targets : ["work"]);
  const [percent, setPercent] = useState(String(initialEffect?.type === "boost" ? initialEffect.percent : 150));
  const [boostDuration, setBoostDuration] = useState(toDuration(initialEffect?.type === "boost" ? initialEffect.durationSeconds : 3_600, { amount: "1", unit: "h" }));
  const [min, setMin] = useState(String(initialEffect?.type === "money" ? initialEffect.min : 100));
  const [max, setMax] = useState(String(initialEffect?.type === "money" ? initialEffect.max : 500));
  const [shield, setShield] = useState(toDuration(initialEffect?.type === "tax_shield" ? initialEffect.durationSeconds : 604_800, { amount: "7", unit: "d" }));
  const [stock, setStock] = useState(item?.stock === null || item?.stock === undefined ? "" : String(item.stock));
  const [perMember, setPerMember] = useState(item?.maxPerMember === null || item?.maxPerMember === undefined ? "" : String(item.maxPerMember));
  const [from, setFrom] = useState(toLocalInput(item?.availableFrom ?? null));
  const [until, setUntil] = useState(toLocalInput(item?.availableUntil ?? null));
  const [requiredRole, setRequiredRole] = useState(item?.requiredRoleId ?? "");
  const [requiredDays, setRequiredDays] = useState(item?.requiredDays === null || item?.requiredDays === undefined ? "" : String(item.requiredDays));
  const [requiredItem, setRequiredItem] = useState(item?.requiredItemId ?? "");
  const [transferable, setTransferable] = useState(item?.transferable ?? false);
  const [sellable, setSellable] = useState(item?.sellable ?? false);
  const [active, setActive] = useState(item?.active ?? true);
  const { pending, notice, run } = useShopAction();
  const [problem, setProblem] = useState<string | null>(null);

  const effectType: ItemEffect["type"] = kind === "object" ? "none" : kind === "role" ? "role" : kind === "boost" ? "boost" : consumable;
  const stackable = kind === "object" || kind === "consumable";
  const unit = shop.currencyName.toLowerCase();

  function build(): ItemInput {
    let effect: ItemEffect;

    switch (effectType) {
      case "none":
      case "work_reset":
        effect = { type: effectType };
        break;
      case "role":
        effect = { type: "role", roleId: roleId.trim(), durationSeconds: seconds(roleDuration) };
        break;
      case "boost":
        effect = { type: "boost", targets: BOOST_TARGETS.filter((target) => targets.includes(target)), percent: Number(percent), durationSeconds: seconds(boostDuration) ?? Number.NaN };
        break;
      case "money":
        effect = { type: "money", min: Number(min), max: Number(max) };
        break;
      case "tax_shield":
        effect = { type: "tax_shield", durationSeconds: seconds(shield) ?? Number.NaN };
        break;
    }

    return {
      id: item?.id,
      name: name.trim(),
      description: description.trim(),
      icon: icon.trim() || null,
      imageUrl: imageUrl.trim() || null,
      categoryId: categoryId || null,
      kind,
      price: Number(price),
      effect,
      stock: optionalInt(stock),
      maxPerMember: optionalInt(perMember),
      availableFrom: fromLocalInput(from),
      availableUntil: fromLocalInput(until),
      requiredRoleId: requiredRole.trim() || null,
      requiredDays: optionalInt(requiredDays),
      requiredItemId: requiredItem || null,
      transferable: stackable && transferable,
      sellable: stackable && sellable,
      active,
    };
  }

  function submit(event: React.FormEvent) {
    event.preventDefault();

    const input = build();
    const found = itemProblem(input);

    setProblem(found);

    if (!found) {
      run(() => saveItem(guildId, input), onSaved, item ? "Item saved." : "Item added to the shop.");
    }
  }

  const id = (part: string) => `${uid}-${part}`;
  const others = shop.items.filter((other) => other.id !== item?.id);

  return (
    <form onSubmit={submit} className="flex flex-col gap-5" aria-label={item ? `Edit ${item.name}` : "New item"}>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
        <Field label="Name" htmlFor={id("name")}>
          <input id={id("name")} className="field" maxLength={SHOP_LIMITS.nameMax} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Icon (optional)" htmlFor={id("icon")} hint="An emoji or a short text shown before the name.">
          <input id={id("icon")} className="field" maxLength={SHOP_LIMITS.iconMax} value={icon} onChange={(e) => setIcon(e.target.value)} />
        </Field>
        <Field label={`Price (${unit})`} htmlFor={id("price")}>
          <input id={id("price")} className="field" type="number" min={1} max={SHOP_LIMITS.priceMax} inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <Field label="Category" htmlFor={id("category")}>
          <select id={id("category")} className="field" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            <option value="">No category</option>
            {shop.categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Description (optional)" htmlFor={id("description")}>
        <textarea id={id("description")} className="field min-h-20" maxLength={SHOP_LIMITS.descriptionMax} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Field label="Image link (optional)" htmlFor={id("image")} hint="An https:// link to a picture shown in the item's card.">
        <input id={id("image")} className="field" type="url" maxLength={SHOP_LIMITS.urlMax} value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
      </Field>

      <div className="flex flex-col gap-2">
        <span id={id("kind")} className="text-[13px] font-semibold text-fg-soft">
          Type
        </span>
        <Segmented
          labelledBy={id("kind")}
          options={ITEM_KINDS.map((value) => ({ value, label: KIND_LABELS[value] }))}
          value={kind}
          onChange={(next) => {
            setKind(next);
            if (next === "role" || next === "boost") {
              setSellable(false);
              setTransferable(false);
            }
          }}
        />
        <span className="text-[12px] text-muted">
          {kind === "role" && "Applied on purchase: the member gets the role right away."}
          {kind === "boost" && "Applied on purchase: a bonus on the member's income for a while."}
          {kind === "object" && "Goes to the member's inventory. No effect: a collectible or a pass for another item's requirement."}
          {kind === "consumable" && "Goes to the inventory; the member uses it with /player use."}
        </span>
      </div>

      {kind === "consumable" ? (
        <Field label="Effect when used" htmlFor={id("consumable")}>
          <select id={id("consumable")} className="field" value={consumable} onChange={(e) => setConsumable(e.target.value as ConsumableEffect)}>
            {(Object.keys(CONSUMABLE_LABELS) as ConsumableEffect[]).map((value) => (
              <option key={value} value={value}>
                {CONSUMABLE_LABELS[value]}
              </option>
            ))}
          </select>
        </Field>
      ) : null}

      {effectType === "role" ? (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
          <Field label="Discord role ID" htmlFor={id("role")} hint="Developer mode → right-click the role → Copy role ID. The bot needs a role above it.">
            <input id={id("role")} className="field" inputMode="numeric" value={roleId} onChange={(e) => setRoleId(e.target.value)} />
          </Field>
          <DurationField label="Role duration" value={roleDuration} onChange={setRoleDuration} placeholder="Permanent" hint="Leave empty to keep the role for good. A timed role is removed by the bot when it ends." />
        </div>
      ) : null}

      {effectType === "boost" ? (
        <div className="flex flex-col gap-4">
          <fieldset className="m-0 flex min-w-0 flex-col gap-1 border-0 p-0">
            <legend className="mb-1 p-0 text-[13px] font-semibold text-fg-soft">Boosts these incomes</legend>
            <div className="flex flex-wrap gap-x-5">
              {BOOST_TARGETS.map((target) => (
                <Check key={target} label={TARGET_LABELS[target]} checked={targets.includes(target)} onChange={(on) => setTargets(on ? [...targets, target] : targets.filter((other) => other !== target))} />
              ))}
            </div>
          </fieldset>
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr))]">
            <Field label="Multiplier (percent)" htmlFor={id("percent")} hint={`150 means ×1.5. The server caps boosts at ${shop.settings.boostMaxPercent}.`}>
              <input id={id("percent")} className="field" type="number" min={SHOP_LIMITS.boostPercentMin} max={SHOP_LIMITS.boostPercentMax} inputMode="numeric" value={percent} onChange={(e) => setPercent(e.target.value)} />
            </Field>
            <DurationField label="Boost duration" value={boostDuration} onChange={setBoostDuration} hint="Buying the same boost again adds its duration." />
          </div>
        </div>
      ) : null}

      {effectType === "money" ? (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr))]">
          <Field label={`Smallest sum (${unit})`} htmlFor={id("min")}>
            <input id={id("min")} className="field" type="number" min={1} inputMode="numeric" value={min} onChange={(e) => setMin(e.target.value)} />
          </Field>
          <Field label={`Largest sum (${unit})`} htmlFor={id("max")} hint="Drawn between the two, paid by the server reserve.">
            <input id={id("max")} className="field" type="number" min={1} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value)} />
          </Field>
        </div>
      ) : null}

      {effectType === "tax_shield" ? <DurationField label="Shield duration" value={shield} onChange={setShield} hint="The member skips the Sunday wealth tax while it lasts." /> : null}

      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr))]">
        <Field label="Stock (empty = unlimited)" htmlFor={id("stock")} hint="Copies left for the whole server.">
          <input id={id("stock")} className="field" type="number" min={0} max={SHOP_LIMITS.stockMax} inputMode="numeric" placeholder="Unlimited" value={stock} onChange={(e) => setStock(e.target.value)} />
        </Field>
        <Field label="Limit per member (empty = none)" htmlFor={id("per")} hint="Total a member may ever buy.">
          <input id={id("per")} className="field" type="number" min={1} inputMode="numeric" placeholder="None" value={perMember} onChange={(e) => setPerMember(e.target.value)} />
        </Field>
        <Field label="On sale from (your time)" htmlFor={id("from")}>
          <input id={id("from")} className="field" type="datetime-local" value={from} onChange={(e) => setFrom(e.target.value)} />
        </Field>
        <Field label="On sale until (your time)" htmlFor={id("until")}>
          <input id={id("until")} className="field" type="datetime-local" value={until} onChange={(e) => setUntil(e.target.value)} />
        </Field>
        <Field label="Required role ID" htmlFor={id("reqrole")} hint="Only members with this role can buy.">
          <input id={id("reqrole")} className="field" inputMode="numeric" placeholder="None" value={requiredRole} onChange={(e) => setRequiredRole(e.target.value)} />
        </Field>
        <Field label="Required days on the server" htmlFor={id("days")}>
          <input id={id("days")} className="field" type="number" min={1} max={SHOP_LIMITS.requiredDaysMax} inputMode="numeric" placeholder="None" value={requiredDays} onChange={(e) => setRequiredDays(e.target.value)} />
        </Field>
        <Field label="Required item" htmlFor={id("reqitem")} hint="The member must own it (it is not used up).">
          <select id={id("reqitem")} className="field" value={requiredItem} onChange={(e) => setRequiredItem(e.target.value)}>
            <option value="">None</option>
            {others.map((other) => (
              <option key={other.id} value={other.id}>
                {other.name}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <div className="flex flex-wrap gap-x-6">
        <Check label="Members can gift it (/player gift)" checked={stackable && transferable} disabled={!stackable} onChange={setTransferable} />
        <Check label="Members can sell it back" checked={stackable && sellable} disabled={!stackable} onChange={setSellable} />
        <div className="flex items-center gap-1">
          <Switch label="On sale" checked={active} onChange={setActive} />
          <span className="text-[13.5px] text-fg-soft">{active ? "On sale" : "Hidden"}</span>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending} className={BTN_PRIMARY}>
          {pending ? "Saving…" : item ? "Save item" : "Add item"}
        </button>
        <button type="button" onClick={onCancel} className={BTN_GHOST}>
          Cancel
        </button>
        <span role="alert" className="text-[13px] text-danger">
          {problem}
        </span>
        <NoticeLine notice={notice} />
      </div>
    </form>
  );
}
