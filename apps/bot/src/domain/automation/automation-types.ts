export const TRIGGER_KINDS = ["member_join", "message_keyword", "member_role_added", "schedule"] as const;
export type TriggerKind = (typeof TRIGGER_KINDS)[number];

/** `number`, `text`, `id` (un identifiant Discord) ou `ids` (une liste d'identifiants). */
export type FieldKind = "number" | "text" | "id" | "ids";

/**
 * Les champs de l'événement que les conditions peuvent comparer, par déclencheur. Le même catalogue est écrit dans la base
 * (`automation_field_kind`) et dans le panneau : `test/database/postgres/automation.test.ts` vérifie qu'ils concordent.
 * Aucun champ ne porte le contenu d'un message.
 */
export const TRIGGER_FIELDS: Readonly<Record<TriggerKind, Readonly<Record<string, FieldKind>>>> = {
  member_join: { account_age_days: "number", member_count: "number" },
  message_keyword: {
    channel_id: "id",
    message_length: "number",
    mention_count: "number",
    attachment_count: "number",
    keyword: "text",
    author_role_ids: "ids",
  },
  member_role_added: { role_id: "id", member_role_ids: "ids" },
  schedule: { hour_utc: "number", weekday: "number" },
};

export type KeywordMatch = "contains" | "exact" | "starts";

export type Trigger =
  | Readonly<{ kind: "member_join" }>
  | Readonly<{ kind: "message_keyword"; keywords: readonly string[]; match: KeywordMatch; channelId: string | null }>
  | Readonly<{ kind: "member_role_added"; roleId: string }>
  | Readonly<{ kind: "schedule"; everyMinutes: number }>;

export type Comparison = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "has" | "not_has";

export type Expr =
  | Readonly<{ op: "and" | "or"; args: readonly Expr[] }>
  | Readonly<{ op: "not"; arg: Expr }>
  | Readonly<{ op: "cmp"; field: string; cmp: Comparison; value: string | number }>;

/** Ce qu'une automatisation sait faire en V1 : aucune action économique, aucune sanction. */
export type Action =
  | Readonly<{ action: "send_message"; channelId: string; text: string }>
  | Readonly<{ action: "add_role"; roleId: string }>
  | Readonly<{ action: "remove_role"; roleId: string }>
  | Readonly<{ action: "log"; text: string }>;

/** Salon du message qui a déclenché l'automatisation (`message_keyword` seulement). */
export const EVENT_CHANNEL = "event";

export type ConditionNode = Readonly<{ id: string; type: "condition"; expr: Expr; then: string | null; else: string | null }>;
export type ActionNode = Readonly<{ id: string; type: "action"; next: string | null }> & Action;
export type DelayNode = Readonly<{ id: string; type: "delay"; seconds: number; next: string | null }>;
export type GraphNode = ConditionNode | ActionNode | DelayNode;

export type Graph = Readonly<{ trigger: Trigger; start: string | null; nodes: readonly GraphNode[] }>;

export type Automation = Readonly<{
  id: string;
  guildId: string;
  name: string;
  graph: Graph;
}>;

export type FieldValue = string | number | readonly string[];
export type Fields = Readonly<Record<string, FieldValue>>;

/** Ce qui s'est passé, réduit à des identifiants et des nombres. */
export type EventContext = Readonly<{
  guildId: string;
  kind: TriggerKind;
  memberId: string | null;
  /** Salon de l'événement : celui du message pour `message_keyword`. */
  channelId: string | null;
  fields: Fields;
  /** Nombre d'automatisations qui se sont enchaînées avant celle-ci (rôle donné par une automatisation, etc.). */
  depth: number;
}>;

/** Une exécution mise de côté par un nœud de délai, relevée par le bot quand elle est échue. */
export type PendingRun = Readonly<{
  id: string;
  guildId: string;
  automationId: string;
  nodeId: string;
  memberId: string | null;
  channelId: string | null;
  fields: Fields;
  depth: number;
  runAt: Date;
}>;

export const AUTOMATION_LIMITS = {
  perGuild: 25,
  nodes: 20,
  /** Plus long chemin du graphe, en nœuds. */
  pathLength: 12,
  /** Un délai dure de 10 s à 6 h ; 3 délais et 6 h au total par graphe, donc jamais plus de 6 h d'attente. */
  minDelaySeconds: 10,
  maxDelaySeconds: 21_600,
  /** Exécutions en attente par serveur : au-delà, un délai est abandonné (et dit dans les journaux). */
  pendingRunsPerGuild: 200,
  runsPerMinutePerAutomation: 20,
  runsPerMinutePerGuild: 120,
  /** Automatisations qui s'enchaînent (un rôle donné par l'une en déclenche une autre) avant que l'on s'arrête. */
  chainDepth: 3,
  /** Une exécution en attente plus de 24 h après son échéance (bot arrêté) est abandonnée. */
  staleRunMs: 24 * 3_600_000,
} as const;
