import "server-only";
import { callGuildFunction } from "../rpc";
import { parseChangelog, parseMyChangelog, type Changelog, type ChangelogPage } from "./changelog-schema";

/**
 * The changelog settings and one page (5 versions, newest first) of release notes with the date the bot announced each on
 * this server, for administrators. Throws PanelForbiddenError / PanelDataError. Reads cookies: call it behind <Suspense>.
 */
export const getChangelog = (guildId: string, page = 1): Promise<Changelog> =>
  callGuildFunction("panel_changelog", guildId, { p_page: page }, parseChangelog);

/** A page of release notes for a member of the server (read-only). */
export const getMyChangelog = (guildId: string, page = 1): Promise<ChangelogPage> =>
  callGuildFunction("panel_my_changelog", guildId, { p_page: page }, parseMyChangelog);

/** Turns the announcement on or off and chooses its channel; only the keys given change. The database checks the channel is known and logs the change with its author. */
export const setChangelog = (guildId: string, change: Readonly<{ enabled?: boolean; channelId?: string | null }>): Promise<Changelog> =>
  callGuildFunction(
    "panel_set_changelog",
    guildId,
    {
      p_settings: {
        ...(change.enabled !== undefined ? { enabled: change.enabled } : {}),
        ...(change.channelId !== undefined ? { channel_id: change.channelId } : {}),
      },
    },
    parseChangelog,
  );
