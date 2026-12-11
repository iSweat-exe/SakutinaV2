import type { ChatInputCommandInteraction, Message } from "discord.js";

/** What the bot asks Discord for, by kind, with a latency model close to a Frankfurt-hosted bot talking to the REST API. */
export type RestMeter = {
  calls: Record<string, number>;
  /** Mean latency of one REST call, in ms. */
  latencyMs: number;
  /** Fraction of extra latency drawn at random (0.5 = +/-50 %). */
  jitter: number;
  /** When set, REST calls fail with this probability (to model Discord 5xx or rate limiting). */
  failRate: number;
};

export const createRestMeter = (latencyMs = 70, jitter = 0.5): RestMeter => ({ calls: {}, latencyMs, jitter, failRate: 0 });

async function rest(meter: RestMeter, kind: string): Promise<void> {
  meter.calls[kind] = (meter.calls[kind] ?? 0) + 1;
  const wait = meter.latencyMs * (1 + meter.jitter * (Math.random() * 2 - 1));
  await new Promise((resolve) => setTimeout(resolve, wait));

  if (meter.failRate > 0 && Math.random() < meter.failRate) {
    throw new Error(`Discord REST failure on ${kind}`);
  }
}

export type CommandSpec = Readonly<{
  command: string;
  subcommand: string | null;
  options?: Readonly<Record<string, string | number | boolean>>;
  /** Other members referenced by `user` options. */
  users?: Readonly<Record<string, string>>;
}>;

export type InteractionTrace = {
  startedAt: number;
  /** When the first response reached Discord's side (the 3 s deadline applies to this). */
  ackedAt: number | null;
  finishedAt: number | null;
  restCalls: number;
  error: string | null;
  /** The first answer came after the 3 s window: the user saw "The application did not respond". */
  expired: boolean;
};

export const INTERACTION_DEADLINE_MS = 3_000;

const fakeUser = (id: string) => ({
  id,
  bot: false,
  username: `u${id}`,
  displayName: `User ${id}`,
  createdAt: new Date("2024-01-01T00:00:00Z"),
  displayAvatarURL: () => `https://cdn.test/${id}.png`,
});

let counter = 0;

/** A slash command interaction as the router sees it; replies cost one simulated REST call each. */
export function fakeCommand(
  meter: RestMeter,
  guildId: string,
  userId: string,
  spec: CommandSpec,
  options: Readonly<{ admin?: boolean }> = {},
): { interaction: ChatInputCommandInteraction; trace: InteractionTrace } {
  const trace: InteractionTrace = {
    startedAt: performance.now(),
    ackedAt: null,
    finishedAt: null,
    restCalls: 0,
    error: null,
    expired: false,
  };
  const values = spec.options ?? {};
  const users = spec.users ?? {};
  const call = async (kind: string, first: boolean) => {
    // Discord drops an interaction nobody answered within 3 s: the late answer fails with "Unknown interaction" (10062).
    if (performance.now() - trace.startedAt > INTERACTION_DEADLINE_MS && (trace.ackedAt === null || trace.expired)) {
      trace.expired = true;
      throw new Error("DiscordAPIError[10062]: Unknown interaction");
    }

    trace.restCalls += 1;
    await rest(meter, kind);

    if (first && trace.ackedAt === null) {
      trace.ackedAt = performance.now();
    }
  };
  const permissions = { has: () => options.admin === true };
  const interaction = {
    id: `${(counter += 1)}`,
    type: 2,
    commandName: spec.command,
    user: fakeUser(userId),
    guildId,
    guild: {
      id: guildId,
      name: "Load test guild",
      ownerId: "owner",
      memberCount: 1500,
      createdAt: new Date("2023-01-01T00:00:00Z"),
      iconURL: () => "https://cdn.test/guild.png",
      members: {
        cache: new Map(),
        fetch: async (id: string) => {
          await call("guild.members.fetch", false);
          return {
            id,
            user: fakeUser(id),
            roles: { cache: new Map() },
            joinedAt: new Date("2024-03-01T00:00:00Z"),
            joinedTimestamp: Date.parse("2024-03-01"),
          };
        },
      },
      channels: { cache: new Map() },
      roles: { cache: new Map() },
    },
    channelId: "channel-1",
    channel: { id: "channel-1", isSendable: () => true },
    member: { id: userId, roles: [], permissions },
    memberPermissions: permissions,
    deferred: false,
    replied: false,
    client: {
      user: { id: "bot" },
      users: { fetch: async (id: string) => fakeUser(id) },
      guilds: { cache: new Map([[guildId, { id: guildId }]]) },
      ws: { ping: 45 },
    },
    isChatInputCommand: () => true,
    isAutocomplete: () => false,
    isMessageComponent: () => false,
    isModalSubmit: () => false,
    options: {
      getSubcommand: () => spec.subcommand,
      getString: (name: string) => (typeof values[name] === "string" ? values[name] : null),
      getInteger: (name: string) => (typeof values[name] === "number" ? values[name] : null),
      getNumber: (name: string) => (typeof values[name] === "number" ? values[name] : null),
      getBoolean: (name: string) => (typeof values[name] === "boolean" ? values[name] : null),
      getUser: (name: string) => (users[name] ? fakeUser(users[name]) : null),
      getMember: (name: string) => (users[name] ? { id: users[name], user: fakeUser(users[name]) } : null),
      getRole: () => null,
      getChannel: () => null,
      get: (name: string) => values[name] ?? users[name] ?? null,
    },
    async reply() {
      await call("interaction.reply", true);
      this.replied = true;
    },
    async deferReply() {
      await call("interaction.defer", true);
      this.deferred = true;
    },
    async editReply() {
      await call("interaction.editReply", false);
      this.replied = true;
    },
    async followUp() {
      await call("interaction.followUp", false);
    },
    async deferUpdate() {
      await call("interaction.deferUpdate", true);
      this.deferred = true;
    },
    async update() {
      await call("interaction.update", true);
    },
    async showModal() {
      await call("interaction.showModal", true);
    },
    async fetchReply() {
      await call("interaction.fetchReply", false);
      return {
        id: "reply",
        edit: async () => call("message.edit", false),
        createMessageComponentCollector: () => ({ on: () => undefined }),
      };
    },
  };

  return { interaction: interaction as unknown as ChatInputCommandInteraction, trace };
}

/** A guild text message as `messageCreate` reads it. */
export function fakeMessage(
  meter: RestMeter,
  guildId: string,
  userId: string,
  options: Readonly<{ content?: string; mentions?: readonly string[]; attachments?: number; channelId?: string }> = {},
): Message<true> {
  const mentioned = (options.mentions ?? []).map(fakeUser);
  const users = new Map(mentioned.map((user) => [user.id, user]));
  const content = options.content ?? "salut tout le monde, quoi de neuf ?";
  const channelId = options.channelId ?? "channel-1";

  return {
    id: `${(counter += 1)}`,
    content,
    type: 0,
    guildId,
    channelId,
    createdAt: new Date(),
    createdTimestamp: Date.now(),
    author: fakeUser(userId),
    member: {
      id: userId,
      roles: { cache: new Map() },
      permissions: { has: () => false },
      joinedTimestamp: Date.now() - 30 * 86_400_000,
      moderatable: true,
    },
    inGuild: () => true,
    attachments: { size: options.attachments ?? 0, values: () => [] },
    mentions: { users: Object.assign(users, { filter: () => ({ size: users.size }) }), repliedUser: null },
    reference: null,
    channel: { id: channelId, isSendable: () => true, messages: { cache: new Map() } },
    guild: { id: guildId, channels: { cache: new Map() } },
    client: { guilds: { cache: new Map() } },
    reply: async () => rest(meter, "message.reply"),
    delete: async () => rest(meter, "message.delete"),
  } as unknown as Message<true>;
}
