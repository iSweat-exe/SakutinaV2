import { createKeyedQueue } from "@/shared/keyed-queue.ts";
import type { ToolsStore } from "@/domain/tools/tools-store.ts";
import { planPick, type PickAction, type PickRefusal } from "@/domain/tools/tools-rules.ts";
import type { RolePanel } from "@/domain/tools/tools-types.ts";
import type { RoleGrantService } from "./role-grant-service.ts";

export type PickRequest = Readonly<{
  menu: RolePanel;
  memberId: string;
  /** The entries gestured on, in order. */
  roleIds: readonly string[];
  action: PickAction;
  /** The roles the member holds right now; `null`: no longer a member. Read once it is this gesture's turn. */
  owned: () => Promise<ReadonlySet<string> | null>;
  /** Whether the role may still be handed out (it may have become sensitive since the menu was set up). */
  allowed: (roleId: string) => boolean;
}>;

export type PickResult = Readonly<{
  added: readonly Readonly<{ roleId: string; expiresAt: Date | null }>[];
  removed: readonly string[];
  refused: readonly Readonly<{ roleId: string; reason: PickRefusal | "unsafe" }>[];
  failed: readonly string[];
}>;

const REASON = "Menu de rôles";

/**
 * Members picking from self-role menus. One gesture at a time per member: two quick clicks must not both see the old
 * roles, or "one at a time" and the limit would let both through.
 */
export class RoleMenuService {
  private readonly lock = createKeyedQueue();

  constructor(
    private readonly grants: RoleGrantService,
    private readonly store: Pick<ToolsStore, "countRolePicks">,
    private readonly clock: () => Date = () => new Date(),
  ) {}

  pick(request: PickRequest): Promise<PickResult | null> {
    return this.lock(`${request.menu.guildId}:${request.memberId}`, () => this.pickLocked(request));
  }

  private async pickLocked({ menu, memberId, roleIds, action, owned, allowed }: PickRequest): Promise<PickResult | null> {
    const current = await owned();

    if (!current) {
      return null;
    }

    const held = new Set(current);
    const menuRoleIds = menu.items.map((item) => item.roleId);
    const added: { roleId: string; expiresAt: Date | null }[] = [];
    const removed: string[] = [];
    const refused: { roleId: string; reason: PickRefusal | "unsafe" }[] = [];
    const failed: string[] = [];

    for (const roleId of roleIds) {
      const item = menu.items.find((entry) => entry.roleId === roleId);

      if (!item) {
        continue;
      }

      const plan = planPick({ mode: menu.mode, maxRoles: menu.maxRoles, roleIds: menuRoleIds }, held, roleId, action);

      if (plan.refusal) {
        refused.push({ roleId, reason: plan.refusal });
        continue;
      }

      // Added first: a refusal from Discord must not leave a "one at a time" member with neither role.
      if (plan.add) {
        if (!allowed(plan.add)) {
          refused.push({ roleId, reason: "unsafe" });
          continue;
        }

        const result = await this.grants.grant({
          guildId: menu.guildId,
          memberId,
          roleId: plan.add,
          durationSeconds: item.durationSeconds,
          source: "menu",
          timing: "extend",
          held: false,
          reason: REASON,
        });

        if (result.status !== "granted") {
          failed.push(plan.add);
          continue;
        }

        held.add(plan.add);
        added.push({ roleId: plan.add, expiresAt: result.expiresAt });
      }

      for (const drop of plan.remove) {
        if ((await this.grants.revoke(menu.guildId, memberId, drop, REASON)) === "failed") {
          failed.push(drop);
          continue;
        }

        held.delete(drop);
        removed.push(drop);
      }
    }

    if (added.length > 0) {
      await this.store.countRolePicks(menu.guildId, this.clock().toISOString().slice(0, 10), added.length);
    }

    return { added, removed, refused, failed };
  }
}
