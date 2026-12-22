import type { CustomMessage, RoleMenuMode } from "./tools-types.ts";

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

/** How long the daily count of picked roles is kept (the panel shows 7 days). */
export const ROLE_PICK_RETENTION_DAYS = 30;

/** `press`: a button or a dropdown entry; `react` and `unreact`: a reaction added or taken back. */
export type PickAction = "press" | "react" | "unreact";

export type PickRefusal = "limit" | "already" | "not_held";

export type PickPlan = Readonly<{ add: string | null; remove: readonly string[]; refusal: PickRefusal | null }>;

const NOTHING: PickPlan = { add: null, remove: [], refusal: null };

/** What one gesture on one role of a menu changes, given the roles the member holds. */
export function planPick(
  menu: Readonly<{ mode: RoleMenuMode; maxRoles: number; roleIds: readonly string[] }>,
  owned: ReadonlySet<string>,
  roleId: string,
  action: PickAction,
): PickPlan {
  const held = owned.has(roleId);
  const drop: PickPlan = { add: null, remove: [roleId], refusal: null };

  if (menu.mode === "remove") {
    if (action === "unreact") {
      return NOTHING;
    }

    return held ? drop : { ...NOTHING, refusal: "not_held" };
  }

  if (action === "unreact") {
    return held && menu.mode !== "add" ? drop : NOTHING;
  }

  if (held) {
    if (action === "react") {
      return NOTHING;
    }

    return menu.mode === "add" ? { ...NOTHING, refusal: "already" } : drop;
  }

  if (menu.mode === "single") {
    return { add: roleId, remove: menu.roleIds.filter((id) => id !== roleId && owned.has(id)), refusal: null };
  }

  if (menu.maxRoles > 0 && menu.roleIds.filter((id) => owned.has(id)).length >= menu.maxRoles) {
    return { ...NOTHING, refusal: "limit" };
  }

  return { add: roleId, remove: [], refusal: null };
}
