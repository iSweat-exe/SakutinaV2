import { describe, expect, test } from "bun:test";

import { MemoryMemberStore } from "@/database/in-memory/memory-member-store.ts";
import { DEPARTED_PROFILE_RETENTION_DAYS, MemberService } from "@/domain/members/member-service.ts";

const DAY = 86_400_000;
const NOW = new Date("2026-12-10T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * DAY);
const identity = { displayName: "Ana", avatar: null, username: "ana", roleNames: ["Staff"] };

function setup() {
  const service = new MemberService(new MemoryMemberStore(), () => NOW);

  return { service };
}

describe("fiches des membres", () => {
  test("seed crée les fiches manquantes sans écraser une date d'arrivée connue", async () => {
    const { service } = setup();

    await service.seed("g", [{ memberId: "a", joinedAt: daysAgo(10), identity }]);
    await service.seed("g", [
      { memberId: "a", joinedAt: daysAgo(1) },
      { memberId: "b", joinedAt: null },
    ]);

    expect((await service.find("g", "a"))?.joinedAt).toEqual(daysAgo(10));
    expect((await service.find("g", "a"))?.displayName).toBe("Ana");
    expect((await service.find("g", "b"))?.firstSeenAt).toEqual(NOW);
    expect(await service.listPresent("g")).toHaveLength(2);
  });

  test("setIdentity ne crée pas de fiche pour un membre inconnu", async () => {
    const { service } = setup();

    await service.setIdentity("g", "ghost", identity);
    expect(await service.find("g", "ghost")).toBeNull();

    await service.seed("g", [{ memberId: "a", joinedAt: null }]);
    await service.setIdentity("g", "a", identity);
    expect((await service.find("g", "a"))?.roleNames).toEqual(["Staff"]);
  });

  test("un départ puis un retour remet le membre parmi les présents", async () => {
    const { service } = setup();

    await service.markJoined("g", "a");
    await service.markLeft("g", "a");
    expect(await service.listPresent("g")).toHaveLength(0);
    expect((await service.find("g", "a"))?.leftAt).toEqual(NOW);

    await service.markJoined("g", "a", daysAgo(0));
    expect(await service.listPresent("g")).toHaveLength(1);
    expect((await service.find("g", "a"))?.leftAt).toBeNull();
  });

  test("les membres partis ne sont dus à la purge qu'après la durée de conservation", async () => {
    const { service } = setup();

    await service.markLeft("g", "recent", daysAgo(DEPARTED_PROFILE_RETENTION_DAYS - 1));
    await service.markLeft("g", "old", daysAgo(DEPARTED_PROFILE_RETENTION_DAYS + 1));

    expect(await service.departedDue()).toEqual([{ guildId: "g", memberId: "old" }]);
    expect(await service.purgeDeparted()).toBe(1);
    expect(await service.find("g", "old")).toBeNull();
    expect(await service.find("g", "recent")).not.toBeNull();
  });

  test("les inactifs sont triés du plus ancien au plus récent, bornés, et sans les partis", async () => {
    let now = daysAgo(40);
    const service = new MemberService(new MemoryMemberStore(), () => now);

    await service.seed("g", [{ memberId: "older", joinedAt: null }]);
    now = daysAgo(20);
    await service.seed("g", [
      { memberId: "old", joinedAt: null },
      { memberId: "gone", joinedAt: null },
    ]);
    await service.markLeft("g", "gone");
    now = daysAgo(1);
    await service.seed("g", [{ memberId: "fresh", joinedAt: null }]);
    now = NOW;

    expect((await service.inactive("g", 10, 10)).map((m) => m.memberId)).toEqual(["older", "old"]);
    expect((await service.inactive("g", 10, 1)).map((m) => m.memberId)).toEqual(["older"]);
    expect(await service.inactive("g", 60, 10)).toEqual([]);
    expect(await service.inactive("autre", 10, 10)).toEqual([]);
  });

  test("forget supprime la fiche (/me forget)", async () => {
    const { service } = setup();

    await service.seed("g", [{ memberId: "a", joinedAt: null }]);
    await service.forget("g", "a");
    expect(await service.find("g", "a")).toBeNull();
  });
});
