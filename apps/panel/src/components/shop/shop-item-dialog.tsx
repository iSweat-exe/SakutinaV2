"use client";

import { useId, useState } from "react";
import { saveItem } from "@/app/servers/[guildId]/shop/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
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
import { KIND_LABELS, TARGET_LABELS, useShopAction } from "./shop-helpers";
import { SwapLabel } from "@/components/kit/swap-label";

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
const NONE = "none";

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

function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const date = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");

  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const fromLocalInput = (value: string): string | null => (value ? new Date(value).toISOString() : null);

function Field({
  label,
  hint,
  htmlFor,
  children,
}: Readonly<{ label: string; hint?: string; htmlFor?: string; children: React.ReactNode }>) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <Label htmlFor={htmlFor}>{label}</Label>
      {children}
      {hint ? <span className="text-xs text-muted-foreground">{hint}</span> : null}
    </div>
  );
}

function DurationField({
  label,
  value,
  onChange,
  hint,
}: Readonly<{ label: string; value: Duration; onChange: (next: Duration) => void; hint?: string }>) {
  const id = useId();

  return (
    <Field label={label} htmlFor={id} hint={hint}>
      <div className="flex gap-2">
        <Input
          id={id}
          type="number"
          min={1}
          inputMode="numeric"
          value={value.amount}
          onChange={(event) => onChange({ ...value, amount: event.target.value })}
        />
        <Select value={value.unit} onValueChange={(unit) => onChange({ ...value, unit: unit as Unit })}>
          <SelectTrigger aria-label={`${label} unit`} className="w-28">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="min">min</SelectItem>
            <SelectItem value="h">hours</SelectItem>
            <SelectItem value="d">days</SelectItem>
          </SelectContent>
        </Select>
      </div>
    </Field>
  );
}

function ItemForm({
  guildId,
  shop,
  item,
  onSaved,
  onCancel,
}: Readonly<{ guildId: string; shop: Shop; item: ShopItem | null; onSaved: (shop: Shop) => void; onCancel: () => void }>) {
  const uid = useId();
  const effect0 = item?.effect;
  const [name, setName] = useState(item?.name ?? "");
  const [icon, setIcon] = useState(item?.icon ?? "");
  const [description, setDescription] = useState(item?.description ?? "");
  const [imageUrl, setImageUrl] = useState(item?.imageUrl ?? "");
  const [categoryId, setCategoryId] = useState(item?.categoryId ?? NONE);
  const [kind, setKind] = useState<ItemKind>(item?.kind ?? "object");
  const [price, setPrice] = useState(item ? String(item.price) : "");
  const [consumable, setConsumable] = useState<ConsumableEffect>(
    item?.kind === "consumable" && effect0 && effect0.type !== "none" ? effect0.type : "money",
  );
  const [roleId, setRoleId] = useState(effect0?.type === "role" ? effect0.roleId : "");
  const [roleDuration, setRoleDuration] = useState(
    toDuration(effect0?.type === "role" ? effect0.durationSeconds : null, { amount: "", unit: "d" }),
  );
  const [targets, setTargets] = useState<readonly BoostTarget[]>(effect0?.type === "boost" ? effect0.targets : ["work"]);
  const [percent, setPercent] = useState(String(effect0?.type === "boost" ? effect0.percent : 150));
  const [boostDuration, setBoostDuration] = useState(
    toDuration(effect0?.type === "boost" ? effect0.durationSeconds : 3_600, { amount: "1", unit: "h" }),
  );
  const [min, setMin] = useState(String(effect0?.type === "money" ? effect0.min : 100));
  const [max, setMax] = useState(String(effect0?.type === "money" ? effect0.max : 500));
  const [shield, setShield] = useState(
    toDuration(effect0?.type === "tax_shield" ? effect0.durationSeconds : 604_800, { amount: "7", unit: "d" }),
  );
  const [stock, setStock] = useState(item?.stock == null ? "" : String(item.stock));
  const [perMember, setPerMember] = useState(item?.maxPerMember == null ? "" : String(item.maxPerMember));
  const [from, setFrom] = useState(toLocalInput(item?.availableFrom ?? null));
  const [until, setUntil] = useState(toLocalInput(item?.availableUntil ?? null));
  const [requiredRole, setRequiredRole] = useState(item?.requiredRoleId ?? "");
  const [requiredDays, setRequiredDays] = useState(item?.requiredDays == null ? "" : String(item.requiredDays));
  const [requiredItem, setRequiredItem] = useState(item?.requiredItemId ?? NONE);
  const [transferable, setTransferable] = useState(item?.transferable ?? false);
  const [sellable, setSellable] = useState(item?.sellable ?? false);
  const [active, setActive] = useState(item?.active ?? true);
  const { pending, notice, run } = useShopAction();
  const [problem, setProblem] = useState<string | null>(null);

  const effectType: ItemEffect["type"] = kind === "object" ? "none" : kind === "role" ? "role" : kind === "boost" ? "boost" : consumable;
  const stackable = kind === "object" || kind === "consumable";
  const unit = shop.currencyName.toLowerCase();
  const id = (part: string) => `${uid}-${part}`;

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
        effect = {
          type: "boost",
          targets: BOOST_TARGETS.filter((target) => targets.includes(target)),
          percent: Number(percent),
          durationSeconds: seconds(boostDuration) ?? Number.NaN,
        };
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
      categoryId: categoryId === NONE ? null : categoryId,
      kind,
      price: Number(price),
      effect,
      stock: optionalInt(stock),
      maxPerMember: optionalInt(perMember),
      availableFrom: fromLocalInput(from),
      availableUntil: fromLocalInput(until),
      requiredRoleId: requiredRole.trim() || null,
      requiredDays: optionalInt(requiredDays),
      requiredItemId: requiredItem === NONE ? null : requiredItem,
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

  const others = shop.items.filter((other) => other.id !== item?.id);

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" htmlFor={id("name")}>
          <Input id={id("name")} maxLength={SHOP_LIMITS.nameMax} value={name} onChange={(event) => setName(event.target.value)} />
        </Field>
        <Field label="Icon (optional)" htmlFor={id("icon")} hint="An emoji or short text before the name.">
          <Input id={id("icon")} maxLength={SHOP_LIMITS.iconMax} value={icon} onChange={(event) => setIcon(event.target.value)} />
        </Field>
        <Field label={`Price (${unit})`} htmlFor={id("price")}>
          <Input
            id={id("price")}
            type="number"
            min={1}
            max={SHOP_LIMITS.priceMax}
            inputMode="numeric"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
          />
        </Field>
        <Field label="Category">
          <Select value={categoryId} onValueChange={setCategoryId}>
            <SelectTrigger aria-label="Category">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>No category</SelectItem>
              {shop.categories.map((category) => (
                <SelectItem key={category.id} value={category.id}>
                  {category.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Type">
          <Select value={kind} onValueChange={(value) => setKind(value as ItemKind)}>
            <SelectTrigger aria-label="Type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ITEM_KINDS.map((value) => (
                <SelectItem key={value} value={value}>
                  {KIND_LABELS[value]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Image link (optional)" htmlFor={id("image")} hint="An https:// link.">
          <Input id={id("image")} maxLength={SHOP_LIMITS.urlMax} value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} />
        </Field>
      </div>
      <Field label="Description" htmlFor={id("description")}>
        <Input
          id={id("description")}
          maxLength={SHOP_LIMITS.descriptionMax}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </Field>

      <fieldset className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Effect</legend>
        {kind === "object" ? <p className="text-sm text-muted-foreground sm:col-span-2">A collectible with no effect.</p> : null}
        {kind === "consumable" ? (
          <Field label="What it does when used">
            <Select value={consumable} onValueChange={(value) => setConsumable(value as ConsumableEffect)}>
              <SelectTrigger aria-label="Consumable effect">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(CONSUMABLE_LABELS) as ConsumableEffect[]).map((value) => (
                  <SelectItem key={value} value={value}>
                    {CONSUMABLE_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        ) : null}
        {effectType === "role" ? (
          <>
            <Field label="Role id" htmlFor={id("role")} hint="The Discord id of the role.">
              <Input id={id("role")} inputMode="numeric" value={roleId} onChange={(event) => setRoleId(event.target.value)} />
            </Field>
            <DurationField label="Duration" value={roleDuration} onChange={setRoleDuration} hint="Empty: the role is kept for good." />
          </>
        ) : null}
        {effectType === "boost" ? (
          <>
            <Field label="Boosts" hint="At least one income.">
              <div className="flex flex-col gap-2">
                {BOOST_TARGETS.map((target) => (
                  <label key={target} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={targets.includes(target)}
                      onChange={(event) =>
                        setTargets((current) => (event.target.checked ? [...current, target] : current.filter((value) => value !== target)))
                      }
                    />
                    {TARGET_LABELS[target]}
                  </label>
                ))}
              </div>
            </Field>
            <Field label="Multiplier (percent)" htmlFor={id("percent")} hint="150 means ×1.5. From 101 to 1000.">
              <Input
                id={id("percent")}
                type="number"
                min={SHOP_LIMITS.boostPercentMin}
                max={SHOP_LIMITS.boostPercentMax}
                value={percent}
                onChange={(event) => setPercent(event.target.value)}
              />
            </Field>
            <DurationField label="Duration" value={boostDuration} onChange={setBoostDuration} />
          </>
        ) : null}
        {effectType === "money" ? (
          <>
            <Field label={`Minimum (${unit})`} htmlFor={id("min")}>
              <Input id={id("min")} type="number" min={1} value={min} onChange={(event) => setMin(event.target.value)} />
            </Field>
            <Field label={`Maximum (${unit})`} htmlFor={id("max")}>
              <Input id={id("max")} type="number" min={1} value={max} onChange={(event) => setMax(event.target.value)} />
            </Field>
          </>
        ) : null}
        {effectType === "tax_shield" ? <DurationField label="Shield duration" value={shield} onChange={setShield} /> : null}
        {effectType === "work_reset" ? (
          <p className="text-sm text-muted-foreground sm:col-span-2">Resets the /economy work cooldown of whoever uses it.</p>
        ) : null}
      </fieldset>

      <fieldset className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2">
        <legend className="px-1 text-sm font-medium">Availability</legend>
        <Field label="Stock" htmlFor={id("stock")} hint="Empty: unlimited.">
          <Input
            id={id("stock")}
            type="number"
            min={0}
            max={SHOP_LIMITS.stockMax}
            value={stock}
            onChange={(event) => setStock(event.target.value)}
          />
        </Field>
        <Field label="Limit per member" htmlFor={id("per")} hint="Empty: no limit.">
          <Input id={id("per")} type="number" min={1} value={perMember} onChange={(event) => setPerMember(event.target.value)} />
        </Field>
        <Field label="On sale from" htmlFor={id("from")}>
          <Input id={id("from")} type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} />
        </Field>
        <Field label="On sale until" htmlFor={id("until")}>
          <Input id={id("until")} type="datetime-local" value={until} onChange={(event) => setUntil(event.target.value)} />
        </Field>
        <Field label="Required role id" htmlFor={id("req-role")} hint="Optional.">
          <Input id={id("req-role")} inputMode="numeric" value={requiredRole} onChange={(event) => setRequiredRole(event.target.value)} />
        </Field>
        <Field label="Days in the server" htmlFor={id("req-days")} hint="Optional seniority.">
          <Input
            id={id("req-days")}
            type="number"
            min={1}
            max={SHOP_LIMITS.requiredDaysMax}
            value={requiredDays}
            onChange={(event) => setRequiredDays(event.target.value)}
          />
        </Field>
        <Field label="Required item">
          <Select value={requiredItem} onValueChange={setRequiredItem}>
            <SelectTrigger aria-label="Required item">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NONE}>None</SelectItem>
              {others.map((other) => (
                <SelectItem key={other.id} value={other.id}>
                  {other.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </fieldset>

      <div className="flex flex-wrap gap-6">
        {stackable ? (
          <>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={transferable} onCheckedChange={setTransferable} /> Members can give it
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={sellable} onCheckedChange={setSellable} /> Members can sell it back
            </label>
          </>
        ) : null}
        <label className="flex items-center gap-2 text-sm">
          <Switch checked={active} onCheckedChange={setActive} /> Shown in the shop
        </label>
      </div>

      {problem ? (
        <p role="alert" className="text-sm text-danger">
          {problem}
        </p>
      ) : null}
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          <SwapLabel active={pending} idle={item ? "Save item" : "Add item"} busy="Saving…" />
        </Button>
        <Button type="button" variant="outline" onClick={onCancel}>
          Close
        </Button>
        <span role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
          {notice?.text ?? ""}
        </span>
      </div>
    </form>
  );
}

/** Create or edit one item in a dialog; closes after a successful save. */
export function ShopItemDialog({
  guildId,
  shop,
  item,
  open,
  onOpenChange,
  onSaved,
}: Readonly<{
  guildId: string;
  shop: Shop;
  item: ShopItem | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (shop: Shop) => void;
}>) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{item ? `Edit ${item.name}` : "New item"}</DialogTitle>
          <DialogDescription>The database checks every value again and logs the change under your name.</DialogDescription>
        </DialogHeader>
        {open ? (
          <ItemForm
            key={item?.id ?? "new"}
            guildId={guildId}
            shop={shop}
            item={item}
            onSaved={(next) => {
              onSaved(next);
              onOpenChange(false);
            }}
            onCancel={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
