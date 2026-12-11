import type { CustomMessage } from "./tools-types.ts";

/** Les ticket purgés 30 jours après leur fermeture. */
export const TICKET_RETENTION_DAYS = 30;
/** Au plus 5 boutons par rangée, 5 rangées : 25 ; on s'arrête à 20 pour laisser de la place. */
export const ROLE_PANEL_MAX_ITEMS = 20;

export type TemplateValues = Readonly<{ user: string; name: string; server: string; count: number }>;

/** Remplace `{user}` (mention), `{name}`, `{server}` et `{count}`. Une variable inconnue reste telle quelle. */
export function renderTemplate(template: string, values: TemplateValues): string {
  return template.replace(/\{(user|name|server|count)\}/g, (_, key: keyof TemplateValues) => String(values[key]));
}

const normalize = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();

/** Le message déclenche-t-il cette réponse automatique ? Sans tenir compte de la casse ni des espaces en trop. */
export function matchesCustomMessage(message: Pick<CustomMessage, "trigger" | "matchKind">, content: string): boolean {
  const text = normalize(content);
  const trigger = normalize(message.trigger);

  if (trigger === "") {
    return false;
  }

  switch (message.matchKind) {
    case "exact":
      return text === trigger;
    case "starts":
      return text.startsWith(trigger);
    case "contains":
      return text.includes(trigger);
  }
}

/** Nom d'un salon de ticket : `ticket-0042-pseudo`, borné aux caractères que Discord accepte. */
export function ticketChannelName(number: number, username: string): string {
  const slug = username
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 20);

  return `ticket-${String(number).padStart(4, "0")}${slug ? `-${slug}` : ""}`;
}

/**
 * Rôles à retirer quand un membre prend `roleId` dans un panneau en mode « un seul » : tous les autres rôles du même
 * panneau qu'il porte déjà.
 */
export function rolesToDrop(
  mode: "toggle" | "single",
  panelRoleIds: readonly string[],
  owned: ReadonlySet<string>,
  roleId: string,
): string[] {
  return mode === "single" ? panelRoleIds.filter((id) => id !== roleId && owned.has(id)) : [];
}
