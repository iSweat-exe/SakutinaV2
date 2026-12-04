import type { SocialService } from "@/domain/social/social-service.ts";
import type { Anniversary } from "@/domain/social/anniversary.ts";
import { logger } from "@/shared/logger.ts";

type Dependencies = Readonly<{
  socialService: Pick<SocialService, "dueAnniversaries" | "markCelebrated">;
  notify: (anniversary: Anniversary) => Promise<void>;
  now?: () => Date;
}>;

/**
 * Souhaite les anniversaires de mariage du jour. Appelée régulièrement : chaque mariage n'est souhaité qu'une fois par an
 * (la base s'en souvient), les appels suivants ne font rien. Un échec n'empêche pas les autres mariages ; un mariage dont
 * l'envoi a échoué sera retenté au prochain passage, tant que la date reste récente (voir `ANNIVERSARY_GRACE_DAYS`).
 */
export function createAnniversaryRunner({ socialService, notify, now = () => new Date() }: Dependencies): () => Promise<number> {
  return async () => {
    let celebrated = 0;

    for (const anniversary of await socialService.dueAnniversaries(now())) {
      try {
        await notify(anniversary);
        await socialService.markCelebrated(anniversary);
        celebrated += 1;
      } catch (error) {
        logger.error("Marriage anniversary failed", {
          marriageId: anniversary.marriage.id,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    if (celebrated > 0) {
      logger.info("Marriage anniversaries celebrated", { celebrated });
    }

    return celebrated;
  };
}
