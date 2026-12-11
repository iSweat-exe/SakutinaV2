/**
 * Les variables d'un message personnalisé : `${userBalance}` est remplacé, au moment de répondre, par le solde du membre
 * qui a déclenché la réponse. La liste est la même dans le panneau (`apps/panel/src/lib/message-variables.ts`) : les deux
 * se mettent à jour ensemble.
 */
export const MESSAGE_VARIABLES = [
  { name: "userMention", group: "member", description: "Mentions the member who triggered the reply" },
  { name: "userName", group: "member", description: "Display name of the member" },
  { name: "userId", group: "member", description: "Discord id of the member" },
  { name: "userBalance", group: "economy", description: "Coins in the member's wallet" },
  { name: "userBank", group: "economy", description: "Coins in the member's bank" },
  { name: "userTotal", group: "economy", description: "Wallet and bank together" },
  { name: "userLevel", group: "progress", description: "XP level of the member" },
  { name: "userXp", group: "progress", description: "Total XP of the member" },
  { name: "userRank", group: "progress", description: "XP rank of the member on the server" },
  { name: "userMessages", group: "activity", description: "Messages sent by the member in the last 30 days" },
  { name: "userVoice", group: "activity", description: "Time spent in voice by the member in the last 30 days" },
  { name: "userInvites", group: "invites", description: "Members invited by the member who are still on the server" },
  { name: "userInvitesTotal", group: "invites", description: "Members ever invited by the member" },
  { name: "serverName", group: "server", description: "Name of the server" },
  { name: "serverMembers", group: "server", description: "Number of members of the server" },
  { name: "serverReserve", group: "server", description: "Coins in the server's reserve" },
  { name: "channelMention", group: "server", description: "Mentions the channel where the message was sent" },
] as const;

export type MessageVariableName = (typeof MESSAGE_VARIABLES)[number]["name"];
export type MessageVariableGroup = (typeof MESSAGE_VARIABLES)[number]["group"];

export type MessageVariableValues = Readonly<Partial<Record<MessageVariableName, string>>>;

const KNOWN = new Set<string>(MESSAGE_VARIABLES.map((variable) => variable.name));
const PATTERN = /\$\{([A-Za-z]+)\}/g;

/** Les variables connues que ce texte utilise, une fois chacune : on ne calcule que celles-là. */
export function usedVariables(template: string): MessageVariableName[] {
  const found = new Set<MessageVariableName>();

  for (const match of template.matchAll(PATTERN)) {
    if (KNOWN.has(match[1]!)) {
      found.add(match[1] as MessageVariableName);
    }
  }

  return [...found];
}

/** Remplace chaque `${nom}` connu par sa valeur. Un nom inconnu, ou sans valeur, reste écrit tel quel : l'erreur se voit. */
export function renderVariables(template: string, values: MessageVariableValues): string {
  return template.replace(PATTERN, (whole, name: string) => (KNOWN.has(name) ? (values[name as MessageVariableName] ?? whole) : whole));
}
