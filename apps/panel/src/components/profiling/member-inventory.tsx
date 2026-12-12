"use client";

import { useEffect, useState, useTransition } from "react";
import { loadMember } from "@/app/servers/[guildId]/shop/actions";
import { EFFECT_LABELS, KIND_LABELS, multiplier, when } from "@/components/shop/shop-helpers";
import { Status } from "@/components/kit/status";
import { number } from "@/lib/format";
import type { ShopMember } from "@/lib/panel-db/shop/shop-schema";

type State = Readonly<{ kind: "loading" }> | Readonly<{ kind: "error"; message: string }> | Readonly<{ kind: "ready"; member: ShopMember }>;

/** What a member owns: items, boosts, shields, temporary roles. Read-only; giving and taking stays in Shop. Render with `key={memberId}`. */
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
    <section aria-label="Inventory" aria-busy={state.kind === "loading"} className="flex flex-col gap-3 border-t pt-5">
      <h3 className="font-medium">Inventory</h3>
      {state.kind === "loading" ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          Loading inventory…
        </p>
      ) : null}
      {state.kind === "error" ? (
        <p role="alert" className="text-sm text-danger">
          {state.message}
        </p>
      ) : null}
      {state.kind === "ready" ? <Body member={state.member} /> : null}
    </section>
  );
}

function Body({ member }: Readonly<{ member: ShopMember }>) {
  if (member.stacks.length === 0 && member.effects.length === 0 && member.roleGrants.length === 0) {
    return <p className="text-sm text-muted-foreground">Nothing: no item, boost or temporary role.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {member.stacks.map((stack) => (
        <div key={stack.itemId} className="flex flex-wrap items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-medium">
            {stack.icon ? `${stack.icon} ` : ""}
            {stack.name}
            {stack.archived ? <span className="ml-2 text-xs font-normal text-muted-foreground">(removed from the shop)</span> : null}
          </span>
          <Status>{KIND_LABELS[stack.kind]}</Status>
          <span className="w-12 text-right font-medium tabular-nums">×{number(stack.quantity)}</span>
        </div>
      ))}
      {member.effects.map((effect) => (
        <p key={effect.kind} className="text-sm">
          {EFFECT_LABELS[effect.kind] ?? effect.kind}
          {effect.kind === "tax_shield" ? "" : ` ${multiplier(effect.percent)}`}{" "}
          <span className="text-muted-foreground">until {when(effect.expiresAt)}</span>
        </p>
      ))}
      {member.roleGrants.map((grant) => (
        <p key={grant.roleId} className="text-sm">
          Role {grant.roleId} <span className="text-muted-foreground">removed {when(grant.expiresAt)}</span>
        </p>
      ))}
    </div>
  );
}
