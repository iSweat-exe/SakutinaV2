import { eq, notInArray, sql } from "drizzle-orm";

import { RAID_ACTIONS, type RaidAction } from "@/domain/anti-raid/anti-raid-rules.ts";
import { GAMES, type CasinoSettings, type Game } from "@/domain/casino/casino-rules.ts";
import type { GuildStore } from "@/domain/guilds/guild-store.ts";
import type { BotGuild, GuildChannelEntry, GuildSettings } from "@/domain/guilds/guild-types.ts";
import type { Database } from "../connection.ts";
import { parseLadder } from "@/domain/moderation/automod-ladder.ts";
import { parseRules, rulesToJson } from "@/domain/moderation/automod-rules.ts";
import {
  botGuild,
  guildChannel,
  guildManager,
  guildSettings,
  guildVoiceChannel,
  tempVoice,
  guildRole,
  guildCategory,
} from "../schema/index.ts";

type SettingsRow = typeof guildSettings.$inferSelect;
type EnabledColumn = `casino${Capitalize<Game>}Enabled`;

const capitalize = (game: Game) => game.charAt(0).toUpperCase() + game.slice(1);

/** Colonnes d'un jeu : `casino<Jeu>Enabled` (le typage échoue si une colonne manque à `schema/guild.ts`). */
const enabledColumn = (game: Game) => `casino${capitalize(game)}Enabled` as EnabledColumn;

const casinoSettingsOf = (row: SettingsRow): CasinoSettings =>
  Object.fromEntries(GAMES.map((game) => [game, { enabled: row[enabledColumn(game)] }])) as unknown as CasinoSettings;

const casinoColumnsOf = (casino: CasinoSettings): Pick<SettingsRow, EnabledColumn> =>
  Object.fromEntries(GAMES.map((game) => [enabledColumn(game), casino[game].enabled])) as Pick<SettingsRow, EnabledColumn>;

export class PostgresGuildStore implements GuildStore {
  constructor(private readonly db: Database) {}

  async upsertGuild(guild: BotGuild): Promise<void> {
    const values = {
      name: guild.name,
      icon: guild.icon,
      banner: guild.banner,
      ownerId: guild.ownerId,
      memberCount: guild.memberCount,
      humanCount: guild.humanCount ?? null,
      updatedAt: new Date(),
    };

    await this.db
      .insert(botGuild)
      .values({ guildId: guild.guildId, ...values })
      .onConflictDoUpdate({ target: botGuild.guildId, set: values });
  }

  async removeGuild(guildId: string): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(guildManager).where(eq(guildManager.guildId, guildId));
      await tx.delete(guildChannel).where(eq(guildChannel.guildId, guildId));
      await tx.delete(guildVoiceChannel).where(eq(guildVoiceChannel.guildId, guildId));
      await tx.delete(guildRole).where(eq(guildRole.guildId, guildId));
      await tx.delete(guildCategory).where(eq(guildCategory.guildId, guildId));
      // Les vocaux temporaires suivis n'ont plus de bot pour les supprimer : on les oublie (les salons restent sur Discord).
      await tx.delete(tempVoice).where(eq(tempVoice.guildId, guildId));
      await tx.delete(botGuild).where(eq(botGuild.guildId, guildId));
    });
  }

  async retainGuilds(guildIds: readonly string[]): Promise<number> {
    // `notInArray` sur une liste vide ne filtre rien : sans serveur, tout part.
    const condition = guildIds.length > 0 ? notInArray(botGuild.guildId, [...guildIds]) : sql`true`;
    const gone = await this.db.select({ guildId: botGuild.guildId }).from(botGuild).where(condition);

    for (const { guildId } of gone) {
      await this.removeGuild(guildId);
    }

    return gone.length;
  }

  async replaceManagers(guildId: string, memberIds: readonly string[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(guildManager).where(eq(guildManager.guildId, guildId));

      if (memberIds.length > 0) {
        await tx.insert(guildManager).values(memberIds.map((memberId) => ({ guildId, memberId })));
      }
    });
  }

  async replaceChannels(guildId: string, channels: readonly GuildChannelEntry[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(guildChannel).where(eq(guildChannel.guildId, guildId));

      if (channels.length > 0) {
        await tx.insert(guildChannel).values(channels.map((channel) => ({ guildId, ...channel })));
      }
    });
  }

  async replaceVoiceChannels(guildId: string, channels: readonly GuildChannelEntry[]): Promise<void> {
    await this.db.transaction(async (tx) => {
      await tx.delete(guildVoiceChannel).where(eq(guildVoiceChannel.guildId, guildId));

      if (channels.length > 0) {
        await tx.insert(guildVoiceChannel).values(channels.map((channel) => ({ guildId, ...channel })));
      }
    });
  }

  async setAlertChannel(guildId: string, channelId: string | null): Promise<void> {
    await this.db
      .insert(guildSettings)
      .values({ guildId, alertChannelId: channelId })
      .onConflictDoUpdate({ target: guildSettings.guildId, set: { alertChannelId: channelId, updatedAt: new Date() } });
  }

  async getSettings(guildId: string): Promise<GuildSettings | null> {
    const [row] = await this.db.select().from(guildSettings).where(eq(guildSettings.guildId, guildId)).limit(1);

    return row
      ? {
          guildId: row.guildId,
          adminRoleIds: row.adminRoleIds,
          moderatorRoleIds: row.moderatorRoleIds,
          alertChannelId: row.alertChannelId,
          currencyName: row.currencyName,
          salaryBudgetPermille: row.salaryBudgetPermille,
          startingBalance: row.startingBalance,
          transferTaxPercent: row.transferTaxPercent,
          bankInterestPermille: row.bankInterestPermille,
          wealthTaxPermille: row.wealthTaxPermille,
          idleTaxPermille: row.idleTaxPermille,
          casino: casinoSettingsOf(row),
          automod: {
            spam: row.automodSpam,
            links: row.automodLinks,
            words: row.automodWords,
            mentions: row.automodMentions,
            caps: row.automodCaps,
            invites: row.automodInvites,
            bannedWords: row.bannedWords,
            exemptRoleIds: row.automodExemptRoleIds,
            logChannelId: row.automodLogChannelId,
            muteMinutes: row.defaultMuteMinutes,
            rules: parseRules(row.automodRules),
            ladder: parseLadder(row.automodLadder),
            windowHours: row.automodWindowHours,
          },
          antiRaid: {
            enabled: row.antiraidEnabled,
            joinThreshold: row.antiraidJoinThreshold,
            windowSeconds: row.antiraidWindowSeconds,
            minAccountAgeDays: row.antiraidMinAccountAgeDays,
            action: raidActionOf(row.antiraidAction),
            lockChannels: row.antiraidLockChannels,
            alertAdmins: row.antiraidAlert,
            raiseVerification: row.antiraidRaiseVerification,
          },
          modules: { casino: row.casinoEnabled, phaethon: row.phaethonEnabled, profiling: row.profilingEnabled, nsfw: row.nsfwEnabled },
        }
      : null;
  }

  async insertSettingsIfMissing(settings: GuildSettings): Promise<boolean> {
    const inserted = await this.db
      .insert(guildSettings)
      .values({
        guildId: settings.guildId,
        adminRoleIds: [...settings.adminRoleIds],
        moderatorRoleIds: [...settings.moderatorRoleIds],
        alertChannelId: settings.alertChannelId,
        currencyName: settings.currencyName,
        salaryBudgetPermille: settings.salaryBudgetPermille,
        startingBalance: settings.startingBalance,
        transferTaxPercent: settings.transferTaxPercent,
        bankInterestPermille: settings.bankInterestPermille,
        wealthTaxPermille: settings.wealthTaxPermille,
        idleTaxPermille: settings.idleTaxPermille,
        ...casinoColumnsOf(settings.casino),
        automodSpam: settings.automod.spam,
        automodLinks: settings.automod.links,
        automodWords: settings.automod.words,
        automodMentions: settings.automod.mentions,
        automodCaps: settings.automod.caps,
        automodInvites: settings.automod.invites,
        automodExemptRoleIds: [...settings.automod.exemptRoleIds],
        automodLogChannelId: settings.automod.logChannelId,
        bannedWords: [...settings.automod.bannedWords],
        defaultMuteMinutes: settings.automod.muteMinutes,
        automodRules: rulesToJson(settings.automod.rules),
        automodLadder: settings.automod.ladder === null ? null : [...settings.automod.ladder],
        automodWindowHours: settings.automod.windowHours,
        antiraidEnabled: settings.antiRaid.enabled,
        antiraidJoinThreshold: settings.antiRaid.joinThreshold,
        antiraidWindowSeconds: settings.antiRaid.windowSeconds,
        antiraidMinAccountAgeDays: settings.antiRaid.minAccountAgeDays,
        antiraidAction: settings.antiRaid.action,
        antiraidLockChannels: settings.antiRaid.lockChannels,
        antiraidAlert: settings.antiRaid.alertAdmins,
        antiraidRaiseVerification: settings.antiRaid.raiseVerification,
        casinoEnabled: settings.modules.casino,
        phaethonEnabled: settings.modules.phaethon,
        profilingEnabled: settings.modules.profiling,
        nsfwEnabled: settings.modules.nsfw,
      })
      .onConflictDoNothing({ target: guildSettings.guildId })
      .returning({ guildId: guildSettings.guildId });

    return inserted.length > 0;
  }
}

/** La base n'accepte que ces valeurs (contrainte CHECK) ; par prudence, une valeur inconnue devient l'observation seule. */
function raidActionOf(value: string): RaidAction {
  return (RAID_ACTIONS as readonly string[]).includes(value) ? (value as RaidAction) : "watch";
}
