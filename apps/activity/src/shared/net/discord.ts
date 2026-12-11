import { DiscordSDK } from "@discord/embedded-app-sdk";

export type Session = Readonly<{ token: string; userId: string; username: string; guildId: string; channelId: string }>;

/**
 * The SDK signs the player in with Discord, then the server swaps the code for a table token. No secret here: the
 * client secret stays on the server.
 */
export async function connect(clientId: string): Promise<Session> {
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

  if (!sdk.guildId || !sdk.channelId) {
    throw new Error("L'Activity doit être lancée depuis un salon vocal d'un serveur.");
  }

  const { code } = await sdk.commands.authorize({
    client_id: clientId,
    response_type: "code",
    state: "",
    prompt: "none",
    scope: ["identify", "guilds.members.read"],
  });

  const response = await fetch("/api/activity/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, guildId: sdk.guildId, channelId: sdk.channelId }),
  });

  if (!response.ok) {
    throw new Error("Connexion refusée par le serveur.");
  }

  const { token, userId, username } = (await response.json()) as { token: string; userId: string; username: string };

  return { token, userId, username, guildId: sdk.guildId, channelId: sdk.channelId };
}
