import "server-only";
import { callGuildFunction } from "../rpc";
import { TIMELINE_PAGE, parseMemberTimeline, type MemberTimeline } from "./member-timeline-schema";

/**
 * What one member did on a server, newest first: money moves (with the counterpart of a payment and the balance after),
 * XP by source and hour, progression milestones and moderation about them. `before` (an ISO instant) pages back. Reading
 * the first page is logged in the audit trail (who looked at whom). Throws PanelForbiddenError / PanelDataError.
 */
export const getMemberTimeline = (guildId: string, memberId: string, before?: string): Promise<MemberTimeline> =>
  callGuildFunction(
    "panel_member_timeline",
    guildId,
    { p_member_id: memberId, p_limit: TIMELINE_PAGE, ...(before ? { p_before: before } : {}) },
    parseMemberTimeline,
  );
