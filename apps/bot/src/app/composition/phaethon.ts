import { DraftStore } from "@/discord/drafts.ts";
import type { ActivityContext, PhaethonContext } from "@/discord/handler-context.ts";
import { MAX_COPRESENCE_CHANNEL_SIZE } from "@/domain/phaethon/phaethon-rules.ts";
import { PhaethonService } from "@/domain/phaethon/phaethon-service.ts";
import { PhaethonTracker } from "@/domain/phaethon/phaethon-tracker.ts";
import { PresenceSessions } from "@/domain/phaethon/presence-sessions.ts";
import { VoiceCoPresence } from "@/domain/phaethon/voice-copresence.ts";
import type { Storage } from "../storage.ts";

/** Profilage : relations, rythme, présence, vocal commun. Lit l'activité et les fiches des membres. */
export function composePhaethon(
  storage: Storage,
  { activityService, memberService }: Pick<ActivityContext, "activityService" | "memberService">,
): PhaethonContext {
  const phaethonTracker = new PhaethonTracker();

  return {
    searchDrafts: new DraftStore(),
    phaethonTracker,
    phaethonService: new PhaethonService(phaethonTracker, storage.phaethonStore, activityService, memberService),
    presenceSessions: new PresenceSessions({
      status: (guildId, memberId, status, seconds, at) => phaethonTracker.recordStatusSeconds(guildId, memberId, status, seconds, at),
      game: (guildId, memberId, name, kind, seconds, at, applicationId) =>
        phaethonTracker.recordGameSeconds(guildId, memberId, name, kind, seconds, at, applicationId),
    }),
    voiceCoPresence: new VoiceCoPresence(
      (guildId, memberId, otherId, seconds, at) =>
        phaethonTracker.recordInteraction(guildId, memberId, otherId, at, { voiceSeconds: seconds }),
      MAX_COPRESENCE_CHANNEL_SIZE,
    ),
  };
}
