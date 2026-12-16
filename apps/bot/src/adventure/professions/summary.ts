import type { ProfessionSummary } from "@sakutina/activity-protocol";
import type { ProfessionStatus } from "@/domain/professions/profession-service.ts";
import { MAX_LEVEL, xpForLevel } from "@/domain/professions/profession-rules.ts";
import type { AdventureTexts } from "../context.ts";

/** A profession as the interface lists it: access, level and the experience bounds of the level. */
export function summaryOf(status: ProfessionStatus, texts: AdventureTexts): ProfessionSummary {
  const { name, tagline } = texts.profession(status.professionId);

  return {
    id: status.professionId,
    name,
    tagline,
    unlocked: status.unlocked,
    level: status.level,
    xp: status.xp,
    levelXp: xpForLevel(status.level),
    nextLevelXp: status.level >= MAX_LEVEL ? null : xpForLevel(status.level + 1),
    unlockPrice: status.unlockPrice,
  };
}
