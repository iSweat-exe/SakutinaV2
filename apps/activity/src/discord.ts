import { DiscordSDK } from "@discord/embedded-app-sdk";

export type Session = Readonly<{ token: string; userId: string; username: string; guildId: string; channelId: string }>;

/**
 * Ouvre la session : le SDK identifie le joueur auprès de Discord, puis le serveur échange le code contre un jeton de
 * table. Aucun secret ici : le secret du client reste sur le serveur.
 */
export async function connect(clientId: string): Promise<Session> {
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
