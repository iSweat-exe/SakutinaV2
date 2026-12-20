import { expect, test } from "bun:test";
import { buildClientNav } from "@/v2/client-nav";
import { AREAS, areaOfPath, SLUG_AREA } from "./areas";
import { levelOf, parsePermissions, parseSupremePermissions, permissionList } from "./permissions-schema";

const levels = { moderation: "none", economy: "view", shop: "manage", community: "view", progression: "none", settings: "none" };

test("chaque page de gestion du menu a une zone, sauf le tableau de bord et les pages de membre", () => {
  const open = new Set(["dashboard"]);

  const nav = buildClientNav("123456", null);
  const slugs = [...nav.top, ...nav.groups.flatMap((group) => group.items), ...nav.bottom].map((item) =>
    item.href.replace("/servers/123456/", ""),
  );

  for (const slug of slugs) {
    const item = { slug };
    if (item.slug.startsWith("play/") || open.has(item.slug)) {
      expect(areaOfPath(`/servers/123456/${item.slug}`)).toBeNull();
    } else {
      expect(SLUG_AREA[item.slug], `${item.slug} : ajouter la page à SLUG_AREA (et sa fonction à panel_function_area)`).toBeDefined();
    }
  }

  expect(new Set(Object.values(SLUG_AREA))).toEqual(new Set(AREAS));
});

test("areaOfPath lit la page dans l'adresse", () => {
  expect(areaOfPath("/servers/123456/casino")).toBe("economy");
  expect(areaOfPath("/servers/123456/anti-raid")).toBe("moderation");
  expect(areaOfPath("/servers/123456/play/jobs")).toBeNull();
  expect(areaOfPath("/servers/123456")).toBeNull();
  expect(areaOfPath("/dev/shards")).toBeNull();
});

test("parsePermissions accepte la forme de la fonction SQL et refuse le reste", () => {
  expect(parsePermissions({ supreme: false, restricted: true, levels })).toEqual({ supreme: false, restricted: true, levels });
  expect(parsePermissions({ supreme: false, restricted: true, levels: { ...levels, economy: "write" } })).toBeNull();
  expect(parsePermissions({ supreme: false, restricted: true, levels: { economy: "view" } })).toBeNull();
  expect(parsePermissions({ restricted: true, levels })).toBeNull();
  expect(parsePermissions(null)).toBeNull();
});

test("levelOf et permissionList font l'aller-retour avec la liste stockée en base", () => {
  expect(levelOf(null, "economy")).toBe("manage");
  expect(levelOf(["economy"], "economy")).toBe("view");
  expect(levelOf(["shop", "shop.manage"], "shop")).toBe("manage");
  expect(levelOf(["shop"], "economy")).toBe("none");
  expect(
    permissionList({ moderation: "none", economy: "view", shop: "manage", community: "none", progression: "none", settings: "none" }),
  ).toEqual(["economy", "shop", "shop.manage"]);
});

test("parseSupremePermissions accepte la forme de la fonction SQL", () => {
  const parsed = parseSupremePermissions({
    areas: ["economy", "shop"],
    guilds: [{ id: "1317931106993180763", name: "Uwu Server", member_count: 80 }],
    guild_id: "1317931106993180763",
    admins: [
      { discord_id: "900000000000000001", role: "owner", name: "Mika", avatar: null, supreme: false, permissions: null },
      { discord_id: "900000000000000002", role: "admin", name: null, avatar: null, supreme: false, permissions: ["shop", "shop.manage"] },
    ],
  });

  expect(parsed?.admins.map((admin) => [admin.discordId, admin.permissions])).toEqual([
    ["900000000000000001", null],
    ["900000000000000002", ["shop", "shop.manage"]],
  ]);
  expect(parseSupremePermissions({ areas: ["casino"], guilds: [], guild_id: null, admins: [] })).toBeNull();
  expect(
    parseSupremePermissions({
      areas: [],
      guilds: [],
      guild_id: null,
      admins: [{ discord_id: "x", role: "admin", supreme: false, permissions: null }],
    }),
  ).toBeNull();
});
