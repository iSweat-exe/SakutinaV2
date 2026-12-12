"use client";

import { useEffect, useRef, useState } from "react";
import { changeInventory, findMembers, loadMember } from "@/app/servers/[guildId]/shop/actions";
import { Person } from "@/components/dashboard/person";
import { CircleUser, Users } from "runeicons-react";
import { Status } from "@/components/kit/status";
import { Section } from "@/components/kit/section";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import { SHOP_LIMITS, type Shop, type ShopMember, type ShopMemberHit } from "@/lib/panel-db/shop/shop-schema";
import { EFFECT_LABELS, KIND_LABELS, multiplier, useShopAction, when } from "./shop-helpers";

function Inventory({
  guildId,
  shop,
  member,
  onMember,
}: Readonly<{ guildId: string; shop: Shop; member: ShopMember; onMember: (member: ShopMember) => void }>) {
  const { pending, notice, run } = useShopAction();
  const giveable = shop.items.filter((item) => item.kind === "object" || item.kind === "consumable");
  const [itemId, setItemId] = useState(giveable[0]?.id ?? "");
  const [quantity, setQuantity] = useState("1");
  const amount = Number(quantity);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= SHOP_LIMITS.giveMax;
  const name = member.name ?? `Member …${member.memberId.slice(-4)}`;

  return (
    <Section icon={CircleUser} tint="violet" title={name} hint={`ID ${member.memberId}`} className="flex-1">
      <div className="flex flex-col gap-5">
        <section aria-label="Items" className="flex flex-col gap-2">
          <h3 className="text-sm font-medium">Items</h3>
          {member.stacks.length === 0 ? <p className="text-sm text-muted-foreground">No item.</p> : null}
          {member.stacks.map((stack) => (
            <div key={stack.itemId} className="flex flex-wrap items-center gap-2 border-t pt-2 first:border-0 first:pt-0">
              <span className="min-w-0 flex-1 truncate font-medium">
                {stack.icon ? `${stack.icon} ` : ""}
                {stack.name}
                {stack.archived ? <span className="ml-2 text-xs font-normal text-muted-foreground">(removed from the shop)</span> : null}
              </span>
              <Status>{KIND_LABELS[stack.kind]}</Status>
              <span className="w-12 text-right font-medium tabular-nums">×{number(stack.quantity)}</span>
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                aria-label={`Take one ${stack.name} from ${name}`}
                onClick={() => run(() => changeInventory(guildId, member.memberId, stack.itemId, -1), onMember, `Took one ${stack.name}.`)}
              >
                Take 1
              </Button>
            </div>
          ))}
        </section>
        {member.effects.length > 0 || member.roleGrants.length > 0 ? (
          <section aria-label="Active effects" className="flex flex-col gap-1 text-sm">
            <h3 className="text-sm font-medium">Active</h3>
            {member.effects.map((effect) => (
              <p key={effect.kind}>
                {EFFECT_LABELS[effect.kind] ?? effect.kind}
                {effect.kind === "tax_shield" ? "" : ` ${multiplier(effect.percent)}`}{" "}
                <span className="text-muted-foreground">until {when(effect.expiresAt)}</span>
              </p>
            ))}
            {member.roleGrants.map((grant) => (
              <p key={grant.roleId}>
                Role {grant.roleId} <span className="text-muted-foreground">removed {when(grant.expiresAt)}</span>
              </p>
            ))}
          </section>
        ) : null}
        <form
          className="flex flex-wrap items-end gap-3 border-t pt-4"
          onSubmit={(event) => {
            event.preventDefault();
            const item = giveable.find((entry) => entry.id === itemId);

            if (item && validAmount)
              run(() => changeInventory(guildId, member.memberId, item.id, amount), onMember, `Gave ${amount} × ${item.name}.`);
          }}
        >
          <div className="flex min-w-48 flex-col gap-1.5">
            <Label>Give an item (logged as a gift from you)</Label>
            <Select value={itemId} onValueChange={setItemId} disabled={giveable.length === 0}>
              <SelectTrigger aria-label="Item to give">
                <SelectValue placeholder="No object or consumable" />
              </SelectTrigger>
              <SelectContent>
                {giveable.map((item) => (
                  <SelectItem key={item.id} value={item.id}>
                    {item.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="give-qty">Quantity</Label>
            <Input
              id="give-qty"
              className="w-28"
              type="number"
              min={1}
              max={SHOP_LIMITS.giveMax}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
            />
          </div>
          <Button type="submit" disabled={pending || !validAmount || !itemId}>
            Give
          </Button>
          <span role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
            {notice?.text ?? ""}
          </span>
        </form>
      </div>
    </Section>
  );
}

export function ShopPlayers({ guildId, shop, holders }: Readonly<{ guildId: string; shop: Shop; holders: ShopMemberHit[] }>) {
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState(holders);
  const [member, setMember] = useState<ShopMember | null>(null);
  const [error, setError] = useState<string | null>(null);
  const first = useRef(true);
  const open = useShopAction();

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

  return (
    <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
      <Section
        icon={Users}
        tint="blue"
        title="Members"
        hint={query.trim() ? `${number(hits.length)} found` : "Most items first"}
        className="lg:w-96"
      >
        <div className="flex flex-col gap-3">
          <Input
            type="search"
            aria-label="Search members"
            placeholder="Search by name or ID"
            maxLength={64}
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          {hits.length === 0 ? <p className="text-sm text-muted-foreground">No member found.</p> : null}
          <ul className="flex flex-col">
            {hits.map((hit) => (
              <li key={hit.memberId}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-2 text-left hover:bg-accent"
                  onClick={() => open.run(() => loadMember(guildId, hit.memberId), setMember, "")}
                >
                  <Person name={hit.name ?? `Member …${hit.memberId.slice(-4)}`} avatarUrl={memberAvatarUrl(hit.memberId, hit.avatar)} />
                  <span className="text-sm text-muted-foreground tabular-nums">{number(hit.units)}</span>
                </button>
              </li>
            ))}
          </ul>
          {open.notice?.tone === "error" ? <p className="text-sm text-danger">{open.notice.text}</p> : null}
        </div>
      </Section>
      {member ? (
        <Inventory key={member.memberId} guildId={guildId} shop={shop} member={member} onMember={setMember} />
      ) : (
        <p className="self-center text-sm text-muted-foreground">Pick a member.</p>
      )}
    </div>
  );
}
