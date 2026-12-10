"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { getMemberTimeline } from "@/lib/panel-db/member-timeline/member-timeline";
import type { MemberTimeline } from "@/lib/panel-db/member-timeline/member-timeline-schema";

export type TimelinePage = Readonly<{ ok: true; timeline: MemberTimeline }> | Readonly<{ ok: false }>;

/** The next (older) page of a member's timeline. The database decides who may read it; this refuses malformed input early. */
export async function loadTimeline(guildId: string, memberId: string, before: string): Promise<TimelinePage> {
  const id = guildIdOrNotFound(guildId);

  if (typeof memberId !== "string" || !/^\d{5,25}$/.test(memberId) || typeof before !== "string" || Number.isNaN(Date.parse(before))) {
    return { ok: false };
  }

  try {
    return { ok: true, timeline: await getMemberTimeline(id, memberId, before) };
  } catch {
    return { ok: false };
  }
}
