import "server-only";
import { callGuildFunction } from "../rpc";
import { parseAutomodPage, type AutomodPage, type FilterInput, type Rule, type RuleKey, type Step } from "./automod-schema";

/**
 * One server's auto-moderation, with the signed-in user's session. Every write is validated by the database (deleted roles
 * and channels are dropped), logged in the audit trail, and returns the page as it is now.
 */
export const getAutomodPage = (guildId: string): Promise<AutomodPage> => callGuildFunction("panel_automod", guildId, {}, parseAutomodPage);

export type RulePatch = Partial<Omit<Rule, "hits">>;

export const setAutomodRule = (guildId: string, rule: RuleKey, patch: RulePatch): Promise<AutomodPage> =>
  callGuildFunction(
    "panel_set_automod_rule",
    guildId,
    {
      p_rule: rule,
      p_settings: {
        ...(patch.enabled !== undefined ? { enabled: patch.enabled } : {}),
        ...(patch.action !== undefined ? { action: patch.action } : {}),
        ...(patch.threshold !== undefined ? { threshold: patch.threshold } : {}),
        ...(patch.exemptRoleIds !== undefined ? { exempt_role_ids: [...patch.exemptRoleIds] } : {}),
        ...(patch.exemptChannelIds !== undefined ? { exempt_channel_ids: [...patch.exemptChannelIds] } : {}),
      },
    },
    parseAutomodPage,
  );

export const setAutomodLadder = (guildId: string, steps: readonly Step[], windowHours: number): Promise<AutomodPage> =>
  callGuildFunction(
    "panel_set_automod_ladder",
    guildId,
    { p_steps: steps.map(({ at, action, minutes }) => ({ at, action, minutes })), p_window_hours: windowHours },
    parseAutomodPage,
  );

export const saveAutomodFilter = (guildId: string, filter: FilterInput): Promise<AutomodPage> =>
  callGuildFunction(
    "panel_save_automod_filter",
    guildId,
    {
      p_filter: {
        id: filter.id,
        name: filter.name,
        pattern: filter.pattern,
        channel_mode: filter.channelMode,
        channel_ids: [...filter.channelIds],
        role_mode: filter.roleMode,
        role_ids: [...filter.roleIds],
        action: filter.action,
        enabled: filter.enabled,
      },
    },
    parseAutomodPage,
  );

export const deleteAutomodFilter = (guildId: string, id: number): Promise<AutomodPage> =>
  callGuildFunction("panel_delete_automod_filter", guildId, { p_id: id }, parseAutomodPage);

export const setAutomodGeneral = (guildId: string, logChannelId: string | null, exemptRoleIds: readonly string[]): Promise<AutomodPage> =>
  callGuildFunction(
    "panel_set_automod_general",
    guildId,
    { ...(logChannelId !== null ? { p_log_channel_id: logChannelId } : {}), p_exempt_role_ids: [...exemptRoleIds] },
    parseAutomodPage,
  );
