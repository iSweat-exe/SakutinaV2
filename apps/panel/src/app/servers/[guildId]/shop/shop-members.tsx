"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { changeInventory, findMembers, loadMember } from "@/app/servers/[guildId]/shop/actions";
import { EFFECT_LABELS, KIND_LABELS, multiplier, when } from "@/components/shop/shop-helpers";
import { memberAvatarUrl } from "@/lib/discord-guilds";
import { number } from "@/lib/format";
import { SHOP_LIMITS, type Shop, type ShopMember, type ShopMemberHit } from "@/lib/panel-db/shop/shop-schema";
import { Button, Dropdown, EmptyState, Icon, Input, Tag, Tile, useToast } from "@/v2";

const initials = (name: string) =>
  name
    .replace(/[^A-Za-z0-9 ]/g, "")
    .slice(0, 2)
    .toUpperCase() || name.slice(0, 2).toUpperCase();

function Avatar({ id, avatar, name }: Readonly<{ id: string; avatar: string | null; name: string }>) {
  const url = memberAvatarUrl(id, avatar);
  return (
    <span className="pfp">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- Discord CDN avatar, size fixed by the tile
        <img src={url} alt="" />
      ) : (
        initials(name)
      )}
    </span>
  );
}

/** Who owns what: search a member, read their inventory, give or take copies (every change is logged under your name). */
export function ShopMembers({ guildId, shop, holders }: Readonly<{ guildId: string; shop: Shop; holders: ShopMemberHit[] }>) {
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState(holders);
  const [member, setMember] = useState<ShopMember | null>(null);
  const first = useRef(true);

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
      if (result.ok) setHits(result.data);
      else toast.bad(result.message, { key: "shop-find" });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [guildId, query, toast]);

  async function open(hit: ShopMemberHit) {
    const result = await loadMember(guildId, hit.memberId);
    if (result.ok) setMember(result.data);
    else toast.bad(result.message, { key: "shop-open-member" });
  }

  return (
    <div className="cols2">
      <section className="col colA shm" aria-label="Members">
        <div className="sh">
          <div>
            <h2 className="t">Members</h2>
            <p>{query.trim() ? `${number(hits.length)} found` : "Most items first."}</p>
          </div>
        </div>
        <Input
          icon="search"
          type="search"
          aria-label="Search members"
          placeholder="Search by name or ID"
          maxLength={64}
          autoComplete="off"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="feed">
          {hits.map((hit) => {
            const name = hit.name ?? `Member …${hit.memberId.slice(-4)}`;
            return (
              <button
                type="button"
                className="row sel-row"
                aria-pressed={member?.memberId === hit.memberId}
                key={hit.memberId}
                onClick={() => void open(hit)}
              >
                <Avatar id={hit.memberId} avatar={hit.avatar} name={name} />
                <span className="grow">
                  <b>{name}</b>
                </span>
                <Tag>{number(hit.units)}</Tag>
              </button>
            );
          })}
        </div>
        {hits.length === 0 && <p className="shnone">No member matches.</p>}
      </section>
      <section className="col colB" aria-label="Member items">
        {member ? (
          <Inventory key={member.memberId} guildId={guildId} shop={shop} member={member} onMember={setMember} />
        ) : (
          <div className="shemp">
            <Tile icon="users" accent />
            Pick a member.
          </div>
        )}
      </section>
    </div>
  );
}

function Inventory({
  guildId,
  shop,
  member,
  onMember,
}: Readonly<{ guildId: string; shop: Shop; member: ShopMember; onMember: (member: ShopMember) => void }>) {
  const toast = useToast();
  const [pending, start] = useTransition();
  const giveable = shop.items.filter((item) => item.kind === "object" || item.kind === "consumable");
  const [itemId, setItemId] = useState(giveable[0]?.id ?? null);
  const [quantity, setQuantity] = useState("1");
  const amount = Number(quantity);
  const validAmount = Number.isInteger(amount) && amount >= 1 && amount <= SHOP_LIMITS.giveMax;
  const name = member.name ?? `Member …${member.memberId.slice(-4)}`;

  function change(item: string, delta: number, label: string) {
    start(async () => {
      const result = await changeInventory(guildId, member.memberId, item, delta);
      if (result.ok) {
        onMember(result.data);
        toast.ok(label, { key: "shop-inv" });
      } else {
        toast.bad(result.message, { key: "shop-inv" });
      }
    });
  }

  return (
    <>
      <div className="shmh">
        <Avatar id={member.memberId} avatar={member.avatar} name={name} />
        <span>
          <b>{name}</b>
          <small>ID {member.memberId}</small>
        </span>
      </div>
      {member.stacks.length === 0 && <p className="shnone">No item.</p>}
      {member.stacks.map((stack) => (
        <div className="tbl" key={stack.itemId}>
          <span className="grow">
            <b>
              {stack.icon ? `${stack.icon} ` : ""}
              {stack.name}
            </b>
            <small>
              {KIND_LABELS[stack.kind]}
              {stack.archived ? " · removed from the shop" : ""}
            </small>
          </span>
          <span className="mono">× {number(stack.quantity)}</span>
          <Button
            variant="quiet"
            disabled={pending}
            aria-label={`Take one ${stack.name} from ${name}`}
            onClick={() => change(stack.itemId, -1, `Took one ${stack.name}`)}
          >
            Take 1
          </Button>
        </div>
      ))}
      {(member.effects.length > 0 || member.roleGrants.length > 0) && (
        <>
          <h3 className="shh3">Active</h3>
          {member.effects.map((effect) => (
            <p className="shline" key={effect.kind}>
              {EFFECT_LABELS[effect.kind] ?? effect.kind}
              {effect.kind === "tax_shield" ? "" : ` ${multiplier(effect.percent)}`} <span>until {when(effect.expiresAt)}</span>
            </p>
          ))}
          {member.roleGrants.map((grant) => (
            <p className="shline" key={grant.roleId}>
              Role {grant.roleId} <span>removed {when(grant.expiresAt)}</span>
            </p>
          ))}
        </>
      )}
      <h3 className="shh3">Give an item</h3>
      {giveable.length === 0 ? (
        <EmptyState icon="gift" title="No object or consumable" hint="Only objects and consumables can be given." />
      ) : (
        <form
          className="shgive"
          onSubmit={(event) => {
            event.preventDefault();
            const item = giveable.find((entry) => entry.id === itemId);
            if (item && validAmount) change(item.id, amount, `Gave ${amount} × ${item.name}`);
          }}
        >
          <Dropdown
            label="Item to give"
            value={itemId}
            onChange={setItemId}
            options={giveable.map((item) => ({ value: item.id, label: item.name }))}
          />
          <Input
            className="shqty"
            type="number"
            min={1}
            max={SHOP_LIMITS.giveMax}
            aria-label="Quantity"
            invalid={!validAmount}
            value={quantity}
            onChange={(event) => setQuantity(event.target.value)}
          />
          <Button type="submit" busy={pending} disabled={!validAmount || !itemId} icon="plus">
            Give
          </Button>
        </form>
      )}
      <p className="shnote">
        <Icon name="info" /> Gifts are logged under your name.
      </p>
    </>
  );
}
