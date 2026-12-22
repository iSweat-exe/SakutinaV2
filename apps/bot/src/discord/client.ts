import { Client, GatewayIntentBits, Partials } from "discord.js";

export type ClientOptions = Readonly<{
  /** Ajoute l'intention privilégiée « Presence » (statut, jeux). */
  trackPresence: boolean;
  /** Nombre de shards forcé ; `null` : Discord recommande le nombre (un par millier de serveurs environ) à la connexion. */
  shardCount?: number | null;
}>;

export function createDiscordClient({ trackPresence, shardCount = null }: ClientOptions = { trackPresence: false }): Client {
  return new Client({
    // Tous les shards tournent dans ce processus : l'état en mémoire (vocal, casino, journal) reste valable, et Discord
    // n'accepte plus une connexion unique au-delà de 2 500 serveurs.
    ...(shardCount === null ? { shards: "auto" as const } : { shards: Array.from({ length: shardCount }, (_, id) => id), shardCount }),
    intents: [
      GatewayIntentBits.Guilds,
      GatewayIntentBits.GuildMembers,
      GatewayIntentBits.GuildMessages,
      GatewayIntentBits.GuildMessageReactions,
      GatewayIntentBits.MessageContent,
      GatewayIntentBits.GuildVoiceStates,
      // Emojis ajoutés, renommés ou supprimés : le journal du serveur les annonce.
      GatewayIntentBits.GuildExpressions,
      // Bannissements et débannissements faits dans Discord : le panneau les voit.
      GatewayIntentBits.GuildModeration,
      ...(trackPresence ? [GatewayIntentBits.GuildPresences] : []),
    ],
    // Les réactions sur des messages hors cache arrivent en version partielle. `User` : sans lui, le retrait d'une
    // réaction par un membre absent du cache n'arrive jamais (menus de rôles à réactions).
    partials: [Partials.Message, Partials.Channel, Partials.Reaction, Partials.User],
  });
}
