import packageJson from "../../../package.json" with { type: "json" };

import type { ProfessionContext } from "@/discord/handler-context.ts";
import { FishingBoard } from "@/discord/professions/fishing-board.ts";
import { BugService } from "@/domain/bugs/bug-service.ts";
import { FarmingService } from "@/domain/professions/farming-service.ts";
import { FishingService } from "@/domain/professions/fishing-service.ts";
import { ProfessionService } from "@/domain/professions/profession-service.ts";
import type { Storage } from "../storage.ts";

/** Métiers interactifs (ferme, pêche) et rapports de bug : tout se paie et se vend par la réserve de l'économie. */
export function composeProfessions(storage: Storage): ProfessionContext {
  return {
    professionService: new ProfessionService(storage.professionStore),
    farmingService: new FarmingService(storage.professionStore),
    fishingService: new FishingService(storage.professionStore),
    fishingBoard: new FishingBoard(),
    bugService: new BugService(storage.bugStore, packageJson.version),
  };
}
