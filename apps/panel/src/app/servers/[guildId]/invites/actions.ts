"use server";

import { guildIdOrNotFound } from "@/lib/guild-id";
import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import { resetInvites } from "@/lib/panel-db/invites/invites";
import type { Invites } from "@/lib/panel-db/invites/invites-schema";

export type InvitesResult = Readonly<{ ok: true; data: Invites }> | Readonly<{ ok: false; message: string }>;

const MEMBER = /^[0-9A-Za-z_-]{1,32}$/;

/** Resets one inviter's counter (`memberId`) or, with none, the whole server's: the interface asks for a confirmation first. */
export async function resetInviteCounts(guildId: string, memberId?: string): Promise<InvitesResult> {
  const id = guildIdOrNotFound(guildId);

  if (memberId !== undefined && !MEMBER.test(memberId)) {
    return { ok: false, message: "That member id is not valid." };
  }

  try {
    return { ok: true, data: await resetInvites(id, memberId) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, message: "Your Discord account cannot change this server's invites." };
    }

    if (error instanceof PanelDataError) {
      return { ok: false, message: "The counters could not be reset right now. Try again in a moment." };
    }

    throw error;
  }
}
