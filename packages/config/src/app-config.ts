const DEFAULT_PORT = 3000;
const DEFAULT_POOL_MAX = 10;
const MAX_SHARD_COUNT = 512;

export type AppConfig = Readonly<{
  discordToken: string;
  discordApplicationId: string | null;
  /**
   * OAuth2 secret of the application, used only to sign players in to the Activity (multiplayer casino). Without it the
   * Activity is off and nothing else changes. Never sent to a browser.
   */
  discordClientSecret: string | null;
  /** Cloudflare Turnstile secret (`TURNSTILE_SECRET_KEY`); without it the verification endpoint answers `unavailable`. */
  turnstileSecretKey: string | null;
  /**
   * Shared secret the panel sends with every anti-bot verification request (`VERIFICATION_API_SECRET`). Without it, or
   * without the salt below, verification links are never issued.
   */
  verificationApiSecret: string | null;
  /** Secret salt of the HMAC that hides IP addresses and browser fingerprints (`VERIFICATION_HASH_SALT`). Never change it: hashes would stop matching. */
  verificationHashSalt: string | null;
  /**
   * Serveur historique (époque mono-serveur), facultatif. Le bot sert tous les serveurs qui
   * l'invitent ; cette valeur sert seulement à reprendre les anciens réglages ci-dessous dans
   * `guild_settings` et à retirer les anciennes commandes de serveur à l'enregistrement.
   */
  legacyGuildId: string | null;
  /** Ancien réglage du serveur historique, repris une fois dans `guild_settings`. */
  adminRoleIds: readonly string[];
  /** Ancien réglage du serveur historique, repris une fois dans `guild_settings`. */
  moderatorRoleIds: readonly string[];
  /** Ancien réglage du serveur historique, repris une fois dans `guild_settings`. */
  alertChannelId: string | null;
  /**
   * Développeurs ajoutés à la main (`DEVELOPER_IDS`), en plus de l'équipe ou du propriétaire de l'application Discord.
   * Ils complètent cette source, ils ne la remplacent jamais.
   */
  developerIds: readonly string[];
  /**
   * Suit la présence (statut, jeux). Exige l'intention privilégiée « Presence »
   * dans le portail développeur Discord : sans elle, la connexion est refusée.
   */
  trackPresence: boolean;
  /**
   * Publie les slash commands auprès de Discord au démarrage, seulement si elles ont changé. Activé par défaut ;
   * `REGISTER_COMMANDS_ON_START=false` le coupe (il reste `bun run commands:register`).
   */
  registerCommandsOnStart: boolean;
  /** Dossier du cache disque des polices Google Fonts (`FONT_CACHE_DIR`) ; absent : `apps/bot/.cache/fonts`. */
  fontCacheDirectory: string | null;
  /** Commit déployé (variable fournie par Render), affiché avec la version dans la bio du bot. */
  gitCommit: string | null;
  /**
   * Nombre de shards de la passerelle Discord (`SHARD_COUNT`). Absent : Discord recommande le nombre (environ un par
   * millier de serveurs, au moins un) et le bot s'y range seul. Tous les shards tournent dans le même processus.
   */
  shardCount: number | null;
  /** Chaîne PostgreSQL ; absente seulement hors production (stockage mémoire). */
  databaseUrl: string | null;
  /** Taille du pool de connexions à la base (`DATABASE_POOL_MAX`, 10 par défaut) : plafonne les requêtes en vol. */
  databasePoolMax: number;
  port: number;
  environment: string;
}>;

function requiredValue(environment: NodeJS.ProcessEnv, name: string): string {
  const value = environment[name]?.trim();

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

function readPort(environment: NodeJS.ProcessEnv): number {
  const value = environment.PORT;

  if (!value) {
    return DEFAULT_PORT;
  }

  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  return port;
}

function readShardCount(environment: NodeJS.ProcessEnv): number | null {
  const value = environment.SHARD_COUNT?.trim();

  if (!value || value.toLowerCase() === "auto") {
    return null;
  }

  const count = Number(value);

  if (!Number.isInteger(count) || count < 1 || count > MAX_SHARD_COUNT) {
    throw new Error(`SHARD_COUNT must be "auto" or an integer between 1 and ${MAX_SHARD_COUNT}.`);
  }

  return count;
}

function readPoolMax(environment: NodeJS.ProcessEnv): number {
  const value = environment.DATABASE_POOL_MAX?.trim();

  if (!value) {
    return DEFAULT_POOL_MAX;
  }

  const size = Number(value);

  if (!Number.isInteger(size) || size < 1 || size > 50) {
    throw new Error("DATABASE_POOL_MAX must be an integer between 1 and 50.");
  }

  return size;
}

function optionalValue(environment: NodeJS.ProcessEnv, name: string): string | null {
  return environment[name]?.trim() || null;
}

function readIdList(environment: NodeJS.ProcessEnv, name: string): readonly string[] {
  const ids = (environment[name] ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter((id) => id.length > 0);

  for (const id of ids) {
    if (!/^\d{17,20}$/.test(id)) {
      throw new Error(`${name} must contain comma-separated Discord IDs.`);
    }
  }

  return ids;
}

function readOptionalId(environment: NodeJS.ProcessEnv, name: string): string | null {
  const value = optionalValue(environment, name);

  if (value !== null && !/^\d{17,20}$/.test(value)) {
    throw new Error(`${name} must be a Discord ID.`);
  }

  return value;
}

function readFlagOnByDefault(environment: NodeJS.ProcessEnv, name: string): boolean {
  return !["0", "false", "no", "off"].includes(environment[name]?.trim().toLowerCase() ?? "");
}

function readFlag(environment: NodeJS.ProcessEnv, name: string): boolean {
  return ["1", "true", "yes", "on"].includes(environment[name]?.trim().toLowerCase() ?? "");
}

export function readAppConfig(environment: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnvironment = environment.NODE_ENV?.trim() || "development";
  const databaseUrl = optionalValue(environment, "DATABASE_URL");

  if (nodeEnvironment === "production" && !databaseUrl) {
    throw new Error("DATABASE_URL is required in production: the in-memory store loses all data on restart.");
  }

  return {
    discordToken: requiredValue(environment, "DISCORD_TOKEN"),
    discordApplicationId: optionalValue(environment, "DISCORD_APPLICATION_ID"),
    discordClientSecret: optionalValue(environment, "DISCORD_CLIENT_SECRET"),
    turnstileSecretKey: optionalValue(environment, "TURNSTILE_SECRET_KEY"),
    verificationApiSecret: optionalValue(environment, "VERIFICATION_API_SECRET"),
    verificationHashSalt: optionalValue(environment, "VERIFICATION_HASH_SALT"),
    legacyGuildId: readOptionalId(environment, "DISCORD_PRIMARY_GUILD_ID"),
    adminRoleIds: readIdList(environment, "ADMIN_ROLE_IDS"),
    moderatorRoleIds: readIdList(environment, "MODERATOR_ROLE_IDS"),
    alertChannelId: readOptionalId(environment, "ALERT_CHANNEL_ID"),
    developerIds: readIdList(environment, "DEVELOPER_IDS"),
    trackPresence: readFlag(environment, "TRACK_PRESENCE"),
    registerCommandsOnStart: readFlagOnByDefault(environment, "REGISTER_COMMANDS_ON_START"),
    fontCacheDirectory: optionalValue(environment, "FONT_CACHE_DIR"),
    gitCommit: optionalValue(environment, "RENDER_GIT_COMMIT"),
    databaseUrl,
    shardCount: readShardCount(environment),
    databasePoolMax: readPoolMax(environment),
    port: readPort(environment),
    environment: nodeEnvironment,
  };
}
