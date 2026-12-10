"use client";

import { useEffect, useState, useTransition } from "react";
import { loadMember } from "@/app/servers/[guildId]/manage/shop/actions";
import { EFFECT_LABELS, KIND_LABELS, multiplier, when } from "@/components/shop/shop-ui";
import { Tag } from "@/components/ui/tag";
import { number } from "@/lib/format";
import type { ShopMember } from "@/lib/panel-db/shop/shop-schema";

type State = Readonly<{ kind: "loading" }> | Readonly<{ kind: "error"; message: string }> | Readonly<{ kind: "ready"; member: ShopMember }>;

/**
 * What a member owns on this server: items, active boosts and shields, temporary roles. Read-only (giving and taking
 * items stays in Shop → Players). Loaded when a member is opened, with the signed-in user's session: the database
 * decides whether they manage this server. Render it with `key={memberId}` so each member starts from a clean state.
 */
export function MemberInventory({ guildId, memberId }: Readonly<{ guildId: string; memberId: string }>) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const [, startLoad] = useTransition();

  useEffect(() => {
    startLoad(async () => {
      const result = await loadMember(guildId, memberId);

      setState(result.ok ? { kind: "ready", member: result.data } : { kind: "error", message: result.message });
    });
  }, [guildId, memberId]);

  return (
    <section aria-labelledby="h-inv" aria-busy={state.kind === "loading"} className="flex flex-col gap-3 border-t border-divider pt-5">
      <h3 id="h-inv" className="m-0 text-[15px] font-semibold">
        Inventory
      </h3>

      {state.kind === "loading" ? (
        <p aria-live="polite" className="m-0 text-sm text-muted">
          Loading inventory…
        </p>
      ) : null}

      {state.kind === "error" ? (
        <p role="alert" className="m-0 text-sm text-danger">
          {state.message}
        </p>
      ) : null}

      {state.kind === "ready" ? <InventoryBody member={state.member} /> : null}
    </section>
  );
}

function InventoryBody({ member }: Readonly<{ member: ShopMember }>) {
  const empty = member.stacks.length === 0 && member.effects.length === 0 && member.roleGrants.length === 0;

  if (empty) {
    return <p className="m-0 text-sm text-muted">Nothing: no item, boost or temporary role.</p>;
  }

  return (
    <div className="flex flex-col gap-4">
      {member.stacks.length > 0 ? (
        <ul aria-label="Items" className="m-0 flex list-none flex-col gap-2 p-0">
          {member.stacks.map((stack) => (
            <li key={stack.itemId} className="flex flex-wrap items-center gap-2 border-t border-divider pt-2 first:border-0 first:pt-0">
              <span className="min-w-0 flex-1 truncate font-semibold">
                {stack.icon ? `${stack.icon} ` : ""}
                {stack.name}
                {stack.archived ? <span className="ml-2 text-[12px] font-normal text-muted">(removed from the shop)</span> : null}
              </span>
              <Tag>{KIND_LABELS[stack.kind]}</Tag>
              <span className="w-12 text-right font-semibold">×{number(stack.quantity)}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="m-0 text-sm text-muted">No item.</p>
      )}

      {member.effects.length > 0 || member.roleGrants.length > 0 ? (
        <ul aria-label="Active effects" className="m-0 flex list-none flex-col gap-1 p-0 text-[13.5px]">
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
      ) : null}
    </div>
  );
}
