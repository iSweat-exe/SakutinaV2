import "server-only";
import { callGuildFunction } from "../rpc";
import { parseInvites, type Invites } from "./invites-schema";

/** Who invited how many members on this server. Throws PanelForbiddenError / PanelDataError. */
export const getInvites = (guildId: string): Promise<Invites> => callGuildFunction("panel_invites", guildId, {}, parseInvites);

/** Resets one inviter's counter, or (no member given) the whole server's. Logged in the audit trail with its author. */
export const resetInvites = (guildId: string, memberId?: string): Promise<Invites> =>
  callGuildFunction("panel_reset_invites", guildId, memberId ? { p_member_id: memberId } : {}, parseInvites);
