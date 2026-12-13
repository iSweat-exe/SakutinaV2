import { DiscordSDK } from "@discord/embedded-app-sdk";

export type Session = Readonly<{ token: string; userId: string; username: string; guildId: string; channelId: string }>;

export type GuildChoice = Readonly<{ id: string; name: string }>;

/** Opened outside a server (DM, group call): the player still has to pick which of their servers the game is linked to. */
export type GuildPick = Readonly<{ guilds: readonly GuildChoice[]; link: (guildId: string) => Promise<Session> }>;

export const isPick = (value: Session | GuildPick): value is GuildPick => "guilds" in value;

async function post(path: string, body: unknown): Promise<Response> {
  return fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

/**
 * The SDK signs the player in with Discord, then the server swaps the code for a table token. No secret here: the
 * client secret stays on the server.
 */
export async function connect(clientId: string): Promise<Session | GuildPick> {
  // Local development only (stripped from the production build): `?devToken=<token>&devUser=<id>&devName=<name>`
  // skips Discord so the interface can be driven in a plain browser against a local server.
  if (import.meta.env.DEV) {
    const query = new URLSearchParams(location.search);
    const token = query.get("devToken");

    if (token)
      return { token, userId: query.get("devUser") ?? "0", username: query.get("devName") ?? "Dev", guildId: "dev", channelId: "dev" };
  }

  const sdk = new DiscordSDK(clientId);
  await sdk.ready();

  if (!sdk.guildId) {
    const { code } = await sdk.commands.authorize({
      client_id: clientId,
      response_type: "code",
      state: "",
      // No `prompt: "none"`: the `guilds` scope may still need the player's consent.
      scope: ["identify", "guilds", "guilds.members.read"],
    });
    const response = await post("/api/activity/guilds", { code });

    if (!response.ok) throw new Error("Connexion refusée par le serveur.");

    const { ticket, guilds } = (await response.json()) as { ticket: string; guilds: readonly GuildChoice[] };
    // A DM or group call has its own channel id; without one, the player gets a private room.
    const channelId = sdk.channelId ?? null;

    return {
      guilds,
      link: async (guildId) => {
        const linked = await post("/api/activity/token", { ticket, guildId, channelId: channelId ?? guildId });

        if (!linked.ok) throw new Error("Impossible de lier la partie à ce serveur.");

        const { token, userId, username } = (await linked.json()) as { token: string; userId: string; username: string };

        return { token, userId, username, guildId, channelId: channelId ?? guildId };
      },
    };
  }

  const guildId = sdk.guildId;
  const channelId = sdk.channelId ?? guildId;

  const { code } = await sdk.commands.authorize({
    client_id: clientId,
    response_type: "code",
    state: "",
    prompt: "none",
    scope: ["identify", "guilds.members.read"],
  });

  const response = await post("/api/activity/token", { code, guildId, channelId });

  if (!response.ok) {
    throw new Error("Connexion refusée par le serveur.");
  }

  const { token, userId, username } = (await response.json()) as { token: string; userId: string; username: string };

  return { token, userId, username, guildId, channelId };
}
