import { expect, test } from "bun:test";

import { REEL_EMOJI, handleFishingReaction, onBite, onExpire, reel } from "@/discord/professions/fishing-flow.ts";
import type { LiveCast } from "@/discord/professions/fishing-board.ts";
import { FishingService } from "@/domain/professions/fishing-service.ts";
import { BAIT_ID, BITE_WINDOW_MS, MIN_REACTION_MS, REEL_GRACE_MS } from "@/domain/professions/fishing.ts";
import { createContext } from "../../support/fakes.ts";
import type { Panel } from "@/discord/ui/panels.ts";

const GUILD = "guild";

let now = new Date("2026-06-01T12:00:00Z");
const advance = (ms: number) => {
  now = new Date(now.getTime() + ms);
};

async function setup() {
  const fixture = createContext();
  const { economyService, professionStore } = fixture;
  // L'horloge de la pêche est celle du test : aucune attente réelle.
  const context = {
    ...fixture.context,
    fishingService: new FishingService(
      professionStore,
      () => now,
      () => 0,
    ),
  } as typeof fixture.context;

  await economyService.grantStartingBalance(GUILD, "me", 2_000);
  await context.professionService.unlock(GUILD, "me", "fishing", "unlock");
  await context.professionService.buy(GUILD, "me", BAIT_ID, 2, "bait");
  await context.fishingService.cast(GUILD, "me");
  await context.fishingService.attach(GUILD, "me", "chan", "msg");

  const edits: Panel[] = [];
  const reactions: string[] = [];
  const removals: string[] = [];
  const live: LiveCast = {
    guildId: GUILD,
    memberId: "me",
    channelId: "chan",
    messageId: "msg",
    name: "Moi",
    timers: [],
    edit: async (panel) => void edits.push(panel),
    remove: async () => void removals.push("msg"),
    react: async () => void reactions.push(REEL_EMOJI),
  };

  context.fishingBoard.put(live);

  return { ...fixture, context, edits, reactions, removals, live };
}

test("à la touche, le message est modifié et la réaction est ajoutée", async () => {
  const { context, edits, reactions, live } = await setup();

  await onBite(context, live);

  expect(edits).toHaveLength(1);
  expect(reactions).toEqual([REEL_EMOJI]);
  context.fishingBoard.clear();
});

test("la réaction du pêcheur remonte la ligne ; celle d'un autre, ou une autre icône, n'a aucun effet", async () => {
  const { context, edits, live } = await setup();

  await onBite(context, live);
  advance(MIN_REACTION_MS + 50);

  await handleFishingReaction(context, { messageId: "msg", emoji: REEL_EMOJI }, "intruder");
  await handleFishingReaction(context, { messageId: "msg", emoji: "x" }, "me");
  await handleFishingReaction(context, { messageId: "other", emoji: REEL_EMOJI }, "me");
  expect(edits).toHaveLength(1);

  await handleFishingReaction(context, { messageId: "msg", emoji: REEL_EMOJI }, "me");

  expect(edits).toHaveLength(2);
  expect(context.fishingBoard.of(GUILD, "me")).toBeUndefined();

  // Un second clic (bouton ou réaction) ne fait rien de plus.
  expect((await reel(context, GUILD, "me")).kind).toBe("none");
  expect(edits).toHaveLength(2);
});

test("sans réaction, le poisson s'échappe et le message le dit une seule fois", async () => {
  const { context, edits, live } = await setup();

  await onBite(context, live);
  advance(BITE_WINDOW_MS + REEL_GRACE_MS + 1);
  await onExpire(context, live);
  await onExpire(context, live);

  expect(edits).toHaveLength(2);
  expect(context.fishingBoard.of(GUILD, "me")).toBeUndefined();
});
