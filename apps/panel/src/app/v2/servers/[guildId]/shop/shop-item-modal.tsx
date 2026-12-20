"use client";

import { useState, useTransition } from "react";
import { saveItem } from "@/app/servers/[guildId]/shop/actions";
import { KIND_LABELS, TARGET_LABELS } from "@/components/shop/shop-helpers";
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
import { Button, Dropdown, Field, Input, Modal, Switch } from "@/v2";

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

function DurationField({
  label,
  value,
  onChange,
  hint,
}: Readonly<{ label: string; value: Duration; onChange: (next: Duration) => void; hint?: string }>) {
  return (
    <Field label={label} hint={hint}>
      {(id) => (
        <div className="shdur">
          <Input
            id={id}
            type="number"
            min={1}
            inputMode="numeric"
            value={value.amount}
            onChange={(event) => onChange({ ...value, amount: event.target.value })}
          />
          <Dropdown
            label={`${label} unit`}
            small
            value={value.unit}
            onChange={(unit) => onChange({ ...value, unit })}
            options={[
              { value: "min", label: "min" },
              { value: "h", label: "hours" },
              { value: "d", label: "days" },
            ]}
          />
        </div>
      )}
    </Field>
  );
}

/** Create or edit one item; the database checks every value again and logs the change under your name. */
export function ShopItemModal({
  guildId,
  shop,
  item,
  onSaved,
  onClose,
}: Readonly<{ guildId: string; shop: Shop; item: ShopItem | null; onSaved: (shop: Shop, name: string) => void; onClose: () => void }>) {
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
  const [pending, start] = useTransition();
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

  function submit() {
    const input = build();
    const found = itemProblem(input);
    setProblem(found);
    if (found) return;
    start(async () => {
      const result = await saveItem(guildId, input);
      if (result.ok) onSaved(result.data, input.name);
      else setProblem(result.message);
    });
  }

  const others = shop.items.filter((other) => other.id !== item?.id);

  return (
    <Modal
      open
      wide
      onClose={onClose}
      title={item ? `Edit ${item.name}` : "New item"}
      description="The database checks every value again and logs the change under your name."
      actions={
        <>
          <Button variant="quiet" onClick={onClose}>
            Close
          </Button>
          <Button busy={pending} onClick={submit}>
            {item ? "Save item" : "Add item"}
          </Button>
        </>
      }
    >
      <div className="shform">
        <div className="shgrid">
          <Field label="Name">
            {(id) => <Input id={id} maxLength={SHOP_LIMITS.nameMax} value={name} onChange={(event) => setName(event.target.value)} />}
          </Field>
          <Field label="Icon (optional)" hint="An emoji or short text before the name.">
            {(id) => <Input id={id} maxLength={SHOP_LIMITS.iconMax} value={icon} onChange={(event) => setIcon(event.target.value)} />}
          </Field>
          <Field label={`Price (${unit})`}>
            {(id) => (
              <Input
                id={id}
                type="number"
                min={1}
                max={SHOP_LIMITS.priceMax}
                inputMode="numeric"
                value={price}
                onChange={(event) => setPrice(event.target.value)}
              />
            )}
          </Field>
          <Field label="Category">
            {() => (
              <Dropdown
                label="Category"
                value={categoryId}
                onChange={setCategoryId}
                options={[
                  { value: NONE, label: "No category" },
                  ...shop.categories.map((category) => ({ value: category.id, label: category.name })),
                ]}
              />
            )}
          </Field>
          <Field label="Type">
            {() => (
              <Dropdown
                label="Type"
                value={kind}
                onChange={setKind}
                options={ITEM_KINDS.map((value) => ({ value, label: KIND_LABELS[value] }))}
              />
            )}
          </Field>
          <Field label="Image link (optional)" hint="An https:// link.">
            {(id) => (
              <Input id={id} maxLength={SHOP_LIMITS.urlMax} value={imageUrl} onChange={(event) => setImageUrl(event.target.value)} />
            )}
          </Field>
        </div>
        <Field label="Description">
          {(id) => (
            <Input
              id={id}
              maxLength={SHOP_LIMITS.descriptionMax}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          )}
        </Field>

        <h3 className="shh3">Effect</h3>
        <div className="shgrid">
          {kind === "object" && <p className="shnote">A collectible with no effect.</p>}
          {kind === "consumable" && (
            <Field label="What it does when used">
              {() => (
                <Dropdown
                  label="Consumable effect"
                  value={consumable}
                  onChange={setConsumable}
                  options={(Object.keys(CONSUMABLE_LABELS) as ConsumableEffect[]).map((value) => ({
                    value,
                    label: CONSUMABLE_LABELS[value],
                  }))}
                />
              )}
            </Field>
          )}
          {effectType === "role" && (
            <>
              <Field label="Role id" hint="The Discord id of the role.">
                {(id) => <Input id={id} inputMode="numeric" value={roleId} onChange={(event) => setRoleId(event.target.value)} />}
              </Field>
              <DurationField label="Duration" value={roleDuration} onChange={setRoleDuration} hint="Empty: the role is kept for good." />
            </>
          )}
          {effectType === "boost" && (
            <>
              <Field label="Boosts" hint="At least one income.">
                {() => (
                  <div className="shtg">
                    {BOOST_TARGETS.map((target) => (
                      <button
                        type="button"
                        key={target}
                        aria-pressed={targets.includes(target)}
                        onClick={() =>
                          setTargets((current) =>
                            current.includes(target) ? current.filter((value) => value !== target) : [...current, target],
                          )
                        }
                      >
                        {TARGET_LABELS[target]}
                      </button>
                    ))}
                  </div>
                )}
              </Field>
              <Field label="Multiplier (percent)" hint="150 means ×1.5. From 101 to 1000.">
                {(id) => (
                  <Input
                    id={id}
                    type="number"
                    min={SHOP_LIMITS.boostPercentMin}
                    max={SHOP_LIMITS.boostPercentMax}
                    value={percent}
                    onChange={(event) => setPercent(event.target.value)}
                  />
                )}
              </Field>
              <DurationField label="Duration" value={boostDuration} onChange={setBoostDuration} />
            </>
          )}
          {effectType === "money" && (
            <>
              <Field label={`Minimum (${unit})`}>
                {(id) => <Input id={id} type="number" min={1} value={min} onChange={(event) => setMin(event.target.value)} />}
              </Field>
              <Field label={`Maximum (${unit})`}>
                {(id) => <Input id={id} type="number" min={1} value={max} onChange={(event) => setMax(event.target.value)} />}
              </Field>
            </>
          )}
          {effectType === "tax_shield" && <DurationField label="Shield duration" value={shield} onChange={setShield} />}
          {effectType === "work_reset" && <p className="shnote">Resets the /economy work cooldown of whoever uses it.</p>}
        </div>

        <h3 className="shh3">Availability</h3>
        <div className="shgrid">
          <Field label="Stock" hint="Empty: unlimited.">
            {(id) => (
              <Input
                id={id}
                type="number"
                min={0}
                max={SHOP_LIMITS.stockMax}
                value={stock}
                onChange={(event) => setStock(event.target.value)}
              />
            )}
          </Field>
          <Field label="Limit per member" hint="Empty: no limit.">
            {(id) => <Input id={id} type="number" min={1} value={perMember} onChange={(event) => setPerMember(event.target.value)} />}
          </Field>
          <Field label="On sale from">
            {(id) => <Input id={id} type="datetime-local" value={from} onChange={(event) => setFrom(event.target.value)} />}
          </Field>
          <Field label="On sale until">
            {(id) => <Input id={id} type="datetime-local" value={until} onChange={(event) => setUntil(event.target.value)} />}
          </Field>
          <Field label="Required role id" hint="Optional.">
            {(id) => <Input id={id} inputMode="numeric" value={requiredRole} onChange={(event) => setRequiredRole(event.target.value)} />}
          </Field>
          <Field label="Days in the server" hint="Optional seniority.">
            {(id) => (
              <Input
                id={id}
                type="number"
                min={1}
                max={SHOP_LIMITS.requiredDaysMax}
                value={requiredDays}
                onChange={(event) => setRequiredDays(event.target.value)}
              />
            )}
          </Field>
          <Field label="Required item">
            {() => (
              <Dropdown
                label="Required item"
                value={requiredItem}
                onChange={setRequiredItem}
                options={[{ value: NONE, label: "None" }, ...others.map((other) => ({ value: other.id, label: other.name }))]}
              />
            )}
          </Field>
        </div>

        <div className="shsw">
          {stackable && (
            <>
              <label>
                <Switch checked={transferable} label="Members can give it" onChange={setTransferable} /> Members can give it
              </label>
              <label>
                <Switch checked={sellable} label="Members can sell it back" onChange={setSellable} /> Members can sell it back
              </label>
            </>
          )}
          <label>
            <Switch checked={active} label="Shown in the shop" onChange={setActive} /> Shown in the shop
          </label>
        </div>
        {problem && (
          <p className="shbad" role="alert">
            {problem}
          </p>
        )}
      </div>
    </Modal>
  );
}
