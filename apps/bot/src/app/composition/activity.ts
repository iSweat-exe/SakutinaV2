import type { ActivityContext } from "@/discord/handler-context.ts";
import { ActivityService } from "@/domain/activity/activity-service.ts";
import { ActivityTracker } from "@/domain/activity/activity-tracker.ts";
import { VoiceSessionTracker } from "@/domain/activity/voice-session-tracker.ts";
import { MemberService } from "@/domain/members/member-service.ts";
import type { Storage } from "../storage.ts";

/** Compteurs d'activité, fiches des membres et suivi du vocal. */
export function composeActivity(storage: Storage): ActivityContext {
  const activityTracker = new ActivityTracker();

  return {
    activityTracker,
    activityService: new ActivityService(activityTracker, storage.activityStore, storage.memberStore),
    memberService: new MemberService(storage.memberStore),
    memberFootprint: storage.memberFootprint,
    voiceSessionTracker: new VoiceSessionTracker((guildId, memberId, channelId, seconds, at) =>
      activityTracker.recordVoiceSeconds(guildId, memberId, channelId, seconds, at),
    ),
  };
}
