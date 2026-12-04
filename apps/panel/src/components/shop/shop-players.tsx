"use client";

import { useEffect, useRef, useState } from "react";
import { changeInventory, findMembers, loadMember } from "@/app/servers/[guildId]/shop/actions";
import { Avatar } from "@/components/ui/avatar";
import { Card, CardTitle } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { Tag } from "@/components/ui/tag";
import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { SHOP_LIMITS, type Shop, type ShopMember, type ShopMemberHit } from "@/lib/panel-db/shop-schema";
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, Field, KIND_LABELS, NoticeLine, TARGET_LABELS, multiplier, useShopAction } from "./shop-ui";

const EFFECT_LABELS: Record<string, string> = {
  boost_work: `Boost on ${TARGET_LABELS.work}`,
  boost_daily: `Boost on ${TARGET_LABELS.daily}`,
  boost_interest: `Boost on ${TARGET_LABELS.interest}`,
  tax_shield: "Tax shield",
};

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";

/** One member's inventory with give / take, every change being logged with its author. */
function Inventory({ guildId, shop, member, onMember }: Readonly<{ guildId: string; shop: Shop; member: ShopMember; onMember: (member: ShopMember) => void }>) {
  const { pending, notice, run } = useShopAction();
  const giveable = shop.items.filter((item) => item.kind === "object" || item.kind === "consumable");
  const [itemId, setItemId] = useState(giveable[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");
  const amount = Number(quantity);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= SHOP_LIMITS.giveMax;

  return (
    <Card labelledBy="h-inv" className="min-w-[320px] flex-[2_1_480px] gap-4 px-5 py-[18px]">
      <div className="flex items-center gap-3">
        <Avatar src={member.avatar} size={40} />
        <div className="flex min-w-0 flex-col">
          <CardTitle id="h-inv" size={19}>
            {member.name ?? `Member …${member.memberId.slice(-4)}`}
          </CardTitle>
          <span className="text-[12px] text-muted">ID {member.memberId}</span>
        </div>
      </div>

      <section aria-label="Items" className="flex flex-col gap-2">
        <h3 className="m-0 text-[13px] font-semibold text-fg-soft">Items</h3>
        {member.stacks.length === 0 ? <p className="m-0 text-sm text-muted">No item.</p> : null}
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {member.stacks.map((stack) => (
            <li key={stack.itemId} className="flex flex-wrap items-center gap-2 border-t border-divider pt-2 first:border-0 first:pt-0">
              <span className="min-w-0 flex-1 truncate font-semibold">
                {stack.icon ? `${stack.icon} ` : ""}
                {stack.name}
                {stack.archived ? <span className="ml-2 text-[12px] font-normal text-muted">(removed from the shop)</span> : null}
              </span>
              <Tag>{KIND_LABELS[stack.kind]}</Tag>
              <span className="w-12 text-right font-semibold">×{number(stack.quantity)}</span>
              <button
                type="button"
                disabled={pending}
                aria-label={`Take one ${stack.name} from ${member.name ?? member.memberId}`}
                className={BTN_DANGER}
                onClick={() => run(() => changeInventory(guildId, member.memberId, stack.itemId, -1), onMember, `Took one ${stack.name}.`)}
              >
                Take 1
              </button>
            </li>
          ))}
        </ul>
      </section>

      {member.effects.length > 0 || member.roleGrants.length > 0 ? (
        <section aria-label="Active effects" className="flex flex-col gap-1.5">
          <h3 className="m-0 text-[13px] font-semibold text-fg-soft">Active</h3>
          <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[13.5px]">
            {member.effects.map((effect) => (
              <li key={effect.kind}>
                {EFFECT_LABELS[effect.kind] ?? effect.kind}
                {effect.kind === "tax_shield" ? "" : ` ${multiplier(effect.percent)}`} <span className="text-muted">until {when(effect.expiresAt)}</span>
              </li>
            ))}
            {member.roleGrants.map((grant) => (
              <li key={grant.roleId}>
                Role {grant.roleId} <span className="text-muted">removed {when(grant.expiresAt)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <form
        className="flex flex-wrap items-end gap-3 border-t border-divider pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          const item = giveable.find((entry) => entry.id === itemId);

          if (item && validAmount) {
            run(() => changeInventory(guildId, member.memberId, item.id, amount), onMember, `Gave ${amount} × ${item.name}.`);
          }
        }}
      >
        <Field label="Give an item" htmlFor="give-item" hint="No payment: it is logged as a gift from you.">
          <select id="give-item" className="field min-w-[200px]" value={itemId} onChange={(e) => setItemId(e.target.value)} disabled={giveable.length === 0}>
            {giveable.length === 0 ? <option value="">No object or consumable in the shop</option> : null}
            {giveable.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Quantity" htmlFor="give-qty">
          <input id="give-qty" className="field w-28" type="number" min={1} max={SHOP_LIMITS.giveMax} inputMode="numeric" value={quantity} onChange={(e) => setQuantity(e.target.value)} />
        </Field>
        <button type="submit" disabled={pending || !validAmount || !itemId} className={BTN_PRIMARY}>
          Give
        </button>
        <NoticeLine notice={notice} />
      </form>
    </Card>
  );
}

/** Find a member, open their inventory, give or take items. */
export function ShopPlayers({ guildId, shop, holders }: Readonly<{ guildId: string; shop: Shop; holders: ShopMemberHit[] }>) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState(holders);
  const [member, setMember] = useState<ShopMember | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const first = useRef(true);
  const open = useShopAction();

  // Search as the administrator types, after a short pause; the first render keeps the server's list.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }

    let current = true;
    setWaiting(true);

    const timer = setTimeout(async () => {
      const result = await findMembers(guildId, query);

      if (!current) return;

      setWaiting(false);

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
    <div className="flex flex-wrap items-start gap-4">
      <Card labelledBy="h-find" className="max-w-[460px] flex-[1_1_320px] gap-3.5 px-5 py-[18px]">
        <div className="flex items-baseline justify-between gap-3">
          <CardTitle id="h-find" size={19}>
            Players
          </CardTitle>
          <span className="text-[12.5px] text-muted">{query.trim() ? `${number(hits.length)} found` : "Most items"}</span>
        </div>
        <div className="relative">
          <Icon name="search" size={17} strokeWidth={2} className="absolute top-3.5 left-3.5 text-muted" />
          <label htmlFor="shop-q" className="sr-clip">
            Search members
          </label>
          <input id="shop-q" className="field pl-10" type="search" placeholder="Search by name or ID" maxLength={64} autoComplete="off" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <p aria-live="polite" className={cn("m-0 text-[12.5px]", error ? "text-danger" : "text-muted")}>
          {error ?? (waiting ? "Searching…" : hits.length === 0 ? "No member found." : "")}
        </p>
        <ul className="m-0 flex max-h-[560px] list-none flex-col gap-2 overflow-y-auto p-0">
          {hits.map((hit) => (
            <li key={hit.memberId}>
              <button
                type="button"
                aria-pressed={member?.memberId === hit.memberId}
                disabled={open.pending}
                onClick={() => open.run(() => loadMember(guildId, hit.memberId), setMember, "")}
                className={cn(
                  "flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-xl border bg-transparent px-3 py-2 text-left hover:border-accent",
                  member?.memberId === hit.memberId ? "border-accent bg-selected" : "border-line-strong",
                )}
              >
                <Avatar src={hit.avatar} size={32} />
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{hit.name ?? `Member …${hit.memberId.slice(-4)}`}</span>
                <span className="text-[12.5px] text-muted">{hit.units > 0 ? `${number(hit.units)} ${hit.units === 1 ? "item" : "items"}` : "No items"}</span>
              </button>
            </li>
          ))}
        </ul>
        <NoticeLine notice={open.notice?.tone === "error" ? open.notice : null} />
      </Card>

      {member ? (
        <Inventory key={member.memberId} guildId={guildId} shop={shop} member={member} onMember={setMember} />
      ) : (
        <Card className="min-w-[320px] flex-[2_1_480px] gap-2 px-5 py-[18px]" label="Inventory">
          <p className="m-0 text-sm text-muted">Pick a member to see their items, boosts and timed roles, and to give or take items.</p>
          <button type="button" className={cn(BTN_GHOST, "self-start")} onClick={() => setQuery("")} hidden={!query}>
            Clear search
          </button>
        </Card>
      )}
    </div>
  );
}
