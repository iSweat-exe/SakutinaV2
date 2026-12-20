export const TRIGGER_KINDS = [
  "member_join",
  "message_keyword",
  "member_role_added",
  "schedule",
  "member_leave",
  "member_ban",
  "voice_join",
  "voice_leave",
  "reaction_add",
  "level_up",
  "quest_completed",
  "job_level_up",
  "casino_win",
  "shop_purchase",
] as const;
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
  member_leave: { member_count: "number", days_in_server: "number" },
  member_ban: { member_count: "number" },
  voice_join: { channel_id: "id", members_in_channel: "number" },
  voice_leave: { channel_id: "id", minutes: "number" },
  reaction_add: { channel_id: "id", emoji: "text", author_role_ids: "ids" },
  level_up: { level: "number", previous_level: "number" },
  quest_completed: { quest_id: "text", period: "text" },
  job_level_up: { job: "text", level: "number" },
  casino_win: { amount: "number", balance: "number" },
  shop_purchase: { amount: "number", balance: "number" },
};

export type KeywordMatch = "contains" | "exact" | "starts";

export type Trigger =
  | Readonly<{ kind: "member_join" }>
  | Readonly<{ kind: "message_keyword"; keywords: readonly string[]; match: KeywordMatch; channelId: string | null }>
  | Readonly<{ kind: "member_role_added"; roleId: string }>
  | Readonly<{ kind: "schedule"; everyMinutes: number }>
  | Readonly<{ kind: "member_leave" }>
  | Readonly<{ kind: "member_ban" }>
  | Readonly<{ kind: "voice_join"; channelId: string | null }>
  | Readonly<{ kind: "voice_leave"; channelId: string | null }>
  | Readonly<{ kind: "reaction_add"; emoji: string | null; channelId: string | null }>
  | Readonly<{ kind: "level_up" }>
  | Readonly<{ kind: "quest_completed" }>
  | Readonly<{ kind: "job_level_up" }>
  | Readonly<{ kind: "casino_win" }>
  | Readonly<{ kind: "shop_purchase" }>;

export type Comparison = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "has" | "not_has";

export type Expr =
  | Readonly<{ op: "and" | "or"; args: readonly Expr[] }>
  | Readonly<{ op: "not"; arg: Expr }>
  | Readonly<{ op: "cmp"; field: string; cmp: Comparison; value: string | number }>;

/** Where an embed goes: a channel, the channel of the event, or the member's direct messages. */
export const EMBED_DM = "dm";

/** The colour families of an embed (`discord/ui/theme.ts` gives each its colour). */
export const EMBED_CATEGORIES = ["general", "economy", "casino", "tracking", "profile", "admin", "social", "community"] as const;
export type EmbedCategory = (typeof EMBED_CATEGORIES)[number];
export const EMBED_TONES = ["success", "warning", "danger", "info"] as const;
export type EmbedTone = (typeof EMBED_TONES)[number];
export const EMBED_THUMBNAILS = ["avatar", "server_icon"] as const;
export type EmbedThumbnail = (typeof EMBED_THUMBNAILS)[number];

/**
 * What an automation can do. No sanction, ever. The only action that touches the economy is `give_coins`, and it pays out of the
 * server's reserve within the daily reward budget (`ProgressService.payCoins`): no coin is created.
 */
export type Action =
  | Readonly<{ action: "send_message"; channelId: string; text: string }>
  | Readonly<{
      action: "send_embed";
      /** A channel id, `event` or `dm`. */
      channelId: string;
      title: string | null;
      text: string;
      footer: string | null;
      category: EmbedCategory;
      tone: EmbedTone | null;
      thumbnail: EmbedThumbnail | null;
    }>
  | Readonly<{ action: "send_dm"; text: string }>
  | Readonly<{ action: "add_role"; roleId: string }>
  | Readonly<{ action: "remove_role"; roleId: string }>
  | Readonly<{ action: "log"; text: string }>
  | Readonly<{ action: "add_reaction"; emoji: string }>
  | Readonly<{ action: "pin_message" }>
  | Readonly<{ action: "create_thread"; name: string }>
  | Readonly<{ action: "rename_channel"; channelId: string; name: string }>
  | Readonly<{ action: "webhook_post"; channelId: string; username: string; text: string }>
  | Readonly<{ action: "set_nickname"; nickname: string }>
  | Readonly<{ action: "give_coins"; amount: number; reason: string }>;

export const ACTION_KINDS = [
  "send_message",
  "send_embed",
  "send_dm",
  "add_role",
  "remove_role",
  "log",
  "add_reaction",
  "pin_message",
  "create_thread",
  "rename_channel",
  "webhook_post",
  "set_nickname",
  "give_coins",
] as const satisfies readonly Action["action"][];

/** Triggers that carry a message of the event (`message_id` field): reactions and pins act on it. */
export const MESSAGE_TRIGGERS: readonly TriggerKind[] = ["message_keyword", "reaction_add"];
/** Triggers with a member the action can reach: a role, a nickname, direct messages, coins. */
export const MEMBER_TRIGGERS: readonly TriggerKind[] = TRIGGER_KINDS.filter(
  (kind) => kind !== "schedule" && kind !== "member_leave" && kind !== "member_ban",
);

/** Bounds shared with the database validation (`automation_clean_graph`). */
export const ACTION_BOUNDS = {
  text: 500,
  title: 100,
  footer: 100,
  thread: 100,
  channelName: 100,
  nickname: 32,
  username: 80,
  reason: 100,
  maxCoins: 1_000,
} as const;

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
  /** Actions that call Discord's REST API per minute and per server, whatever the number of automations (a spam guard, not a setting). */
  effectsPerMinutePerGuild: 120,
  runsPerMinutePerAutomation: 20,
  runsPerMinutePerGuild: 120,
  /** Automatisations qui s'enchaînent (un rôle donné par l'une en déclenche une autre) avant que l'on s'arrête. */
  chainDepth: 3,
  /** Une exécution en attente plus de 24 h après son échéance (bot arrêté) est abandonnée. */
  staleRunMs: 24 * 3_600_000,
} as const;
