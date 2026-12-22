import type { RoleGrantService } from "@/domain/roles/role-grant-service.ts";
import type { TemporaryRole } from "@/domain/shop/shop-types.ts";

export type ShopRoleGift =
  | Readonly<{ status: "given"; expiresAt: Date | null }>
  /** The member already holds the role for good: a temporary one would end up taking it away. */
  | Readonly<{ status: "owned" }>
  | Readonly<{ status: "failed" }>;

/** What the shop asks about Discord roles. */
export interface ShopRoles {
  /** `ok` si le rôle existe, se trouve sous le plus haut rôle du bot et ne porte aucune permission sensible. */
  check(guildId: string, roleId: string): Promise<"ok" | "missing" | "too_high" | "sensitive">;
  give(guildId: string, memberId: string, roleId: string, durationSeconds: number | null, reason: string): Promise<ShopRoleGift>;
  /** The member's roles that will be taken back. */
  temporaryOf(guildId: string, memberId: string): Promise<readonly TemporaryRole[]>;
}

/** The shop's roles go through the same temporary grants as `/role` and the menus. */
export function createShopRoles(check: ShopRoles["check"], grants: RoleGrantService): ShopRoles {
  return {
    check,

    async give(guildId, memberId, roleId, durationSeconds, reason) {
      const result = await grants.grant({ guildId, memberId, roleId, durationSeconds, reason, source: "shop", timing: "stack" });

      if (result.status === "granted") {
        return { status: "given", expiresAt: result.expiresAt };
      }

      return { status: result.status === "already_permanent" ? "owned" : "failed" };
    },

    async temporaryOf(guildId, memberId) {
      return (await grants.ofMember(guildId, memberId)).map(({ roleId, expiresAt }) => ({ roleId, expiresAt }));
    },
  };
}
