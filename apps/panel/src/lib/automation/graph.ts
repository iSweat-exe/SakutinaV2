/**
 * What an automation is, as the panel sees it (no I/O, safe for client components). The graph is kept exactly as the database
 * stores it (`automation_clean_graph`); the canvas editor works on blocks and links (`AutomationDraft`) that convert both ways.
 * The database is the one that validates: the checks here only spare the user a refused save.
 */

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
export type KeywordMatch = "contains" | "exact" | "starts";
export type Comparison = "eq" | "neq" | "gt" | "gte" | "lt" | "lte" | "contains" | "has" | "not_has";

export type Expr =
  | Readonly<{ op: "and" | "or"; args: readonly Expr[] }>
  | Readonly<{ op: "not"; arg: Expr }>
  | Readonly<{ op: "cmp"; field: string; cmp: Comparison; value: string | number }>;

export type Trigger =
  | Readonly<{ kind: "member_join" }>
  | Readonly<{ kind: "message_keyword"; keywords: readonly string[]; match: KeywordMatch; channel_id: string | null }>
  | Readonly<{ kind: "member_role_added"; role_id: string }>
  | Readonly<{ kind: "schedule"; every_minutes: number }>
  | Readonly<{ kind: "voice_join" | "voice_leave"; channel_id: string | null }>
  | Readonly<{ kind: "reaction_add"; emoji: string | null; channel_id: string | null }>
  | Readonly<{ kind: "member_leave" | "member_ban" | "level_up" | "quest_completed" | "job_level_up" | "casino_win" | "shop_purchase" }>;

export const EMBED_CATEGORIES = ["general", "economy", "casino", "tracking", "profile", "admin", "social", "community"] as const;
export type EmbedCategory = (typeof EMBED_CATEGORIES)[number];
export const EMBED_TONES = ["success", "warning", "danger", "info"] as const;
export type EmbedTone = (typeof EMBED_TONES)[number];
export const EMBED_THUMBNAILS = ["avatar", "server_icon"] as const;
export type EmbedThumbnail = (typeof EMBED_THUMBNAILS)[number];

/** Where a block sits on the canvas. Only the panel reads it: the bot ignores it and the database rounds it and keeps it within ±20000. */
export type Position = Readonly<{ x: number; y: number }>;
type Placed = Readonly<{ x?: number; y?: number }>;

export type GraphNode = (
  | Readonly<{ id: string; type: "condition"; expr: Expr; then: string | null; else: string | null }>
  | Readonly<{ id: string; type: "delay"; seconds: number; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "send_message"; channel_id: string; text: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "add_role" | "remove_role"; role_id: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "log"; text: string; next: string | null }>
  | Readonly<{
      id: string;
      type: "action";
      action: "send_embed";
      channel_id: string;
      title: string | null;
      text: string;
      footer: string | null;
      category: EmbedCategory;
      tone: EmbedTone | null;
      thumbnail: EmbedThumbnail | null;
      next: string | null;
    }>
  | Readonly<{ id: string; type: "action"; action: "send_dm"; text: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "add_reaction"; emoji: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "pin_message"; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "create_thread"; name: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "rename_channel"; channel_id: string; name: string; next: string | null }>
  | Readonly<{
      id: string;
      type: "action";
      action: "webhook_post";
      channel_id: string;
      username: string;
      text: string;
      next: string | null;
    }>
  | Readonly<{ id: string; type: "action"; action: "set_nickname"; nickname: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "give_coins"; amount: number; reason: string; next: string | null }>
) &
  Placed;

export type Graph = Readonly<{ trigger: Trigger; start: string | null; nodes: readonly GraphNode[]; trigger_pos?: Position }>;

/** Keep identical to the limits of `migrations/0067_automations.sql` (the database enforces them). */
export const LIMITS = {
  automations: 25,
  nodes: 20,
  pathLength: 12,
  delays: 3,
  minDelaySeconds: 10,
  maxDelaySeconds: 21_600,
  checks: 4,
  keywords: 10,
  maxCoins: 1_000,
  minScheduleMinutes: 15,
  maxScheduleMinutes: 10_080,
} as const;

export const EVENT_CHANNEL = "event";
export const EMBED_DM = "dm";

/** Which triggers a block can follow; identical to the checks of `automation_clean_graph` in the database. */
const NO_MEMBER: readonly TriggerKind[] = ["schedule", "member_leave", "member_ban"];
export const hasMember = (trigger: TriggerKind) => !NO_MEMBER.includes(trigger);
/** `event` then means the channel of the message or of the voice channel. */
export const hasEventChannel = (trigger: TriggerKind) => ["message_keyword", "reaction_add", "voice_join", "voice_leave"].includes(trigger);
export const hasMessage = (trigger: TriggerKind) => trigger === "message_keyword" || trigger === "reaction_add";

export type FieldKind = "number" | "text" | "id" | "ids";
export type Field = Readonly<{ name: string; label: string; kind: FieldKind; picker?: "channel" | "role" }>;

/** The fields of the event each trigger offers to conditions; identical to `automation_field_kind` in the database. */
export const FIELDS: Readonly<Record<TriggerKind, readonly Field[]>> = {
  member_join: [
    { name: "account_age_days", label: "Account age (days)", kind: "number" },
    { name: "member_count", label: "Member count", kind: "number" },
  ],
  message_keyword: [
    { name: "channel_id", label: "Channel", kind: "id", picker: "channel" },
    { name: "message_length", label: "Message length (characters)", kind: "number" },
    { name: "mention_count", label: "Mentions in the message", kind: "number" },
    { name: "attachment_count", label: "Attachments in the message", kind: "number" },
    { name: "keyword", label: "Matched keyword", kind: "text" },
    { name: "author_role_ids", label: "Author's roles", kind: "ids", picker: "role" },
  ],
  member_role_added: [
    { name: "role_id", label: "Role given", kind: "id", picker: "role" },
    { name: "member_role_ids", label: "Member's roles", kind: "ids", picker: "role" },
  ],
  schedule: [
    { name: "hour_utc", label: "Hour (UTC)", kind: "number" },
    { name: "weekday", label: "Weekday (0 = Sunday)", kind: "number" },
  ],
  member_leave: [
    { name: "member_count", label: "Member count", kind: "number" },
    { name: "days_in_server", label: "Days spent in the server", kind: "number" },
  ],
  member_ban: [{ name: "member_count", label: "Member count", kind: "number" }],
  voice_join: [
    { name: "channel_id", label: "Voice channel", kind: "id", picker: "channel" },
    { name: "members_in_channel", label: "Members in the channel", kind: "number" },
  ],
  voice_leave: [
    { name: "channel_id", label: "Voice channel", kind: "id", picker: "channel" },
    { name: "minutes", label: "Minutes spent in the channel", kind: "number" },
  ],
  reaction_add: [
    { name: "channel_id", label: "Channel", kind: "id", picker: "channel" },
    { name: "emoji", label: "Emoji", kind: "text" },
    { name: "author_role_ids", label: "Reacting member's roles", kind: "ids", picker: "role" },
  ],
  level_up: [
    { name: "level", label: "Level reached", kind: "number" },
    { name: "previous_level", label: "Previous level", kind: "number" },
  ],
  quest_completed: [
    { name: "quest_id", label: "Quest", kind: "text" },
    { name: "period", label: "Period (daily, weekly…)", kind: "text" },
  ],
  job_level_up: [
    { name: "job", label: "Job", kind: "text" },
    { name: "level", label: "Job level", kind: "number" },
  ],
  casino_win: [
    { name: "amount", label: "Amount won", kind: "number" },
    { name: "balance", label: "Wallet after", kind: "number" },
  ],
  shop_purchase: [
    { name: "amount", label: "Amount spent", kind: "number" },
    { name: "balance", label: "Wallet after", kind: "number" },
  ],
};

export const COMPARISONS: Readonly<Record<FieldKind, readonly Readonly<{ value: Comparison; label: string }>[]>> = {
  number: [
    { value: "eq", label: "=" },
    { value: "neq", label: "≠" },
    { value: "gt", label: ">" },
    { value: "gte", label: "≥" },
    { value: "lt", label: "<" },
    { value: "lte", label: "≤" },
  ],
  text: [
    { value: "eq", label: "is" },
    { value: "neq", label: "is not" },
    { value: "contains", label: "contains" },
  ],
  id: [
    { value: "eq", label: "is" },
    { value: "neq", label: "is not" },
  ],
  ids: [
    { value: "has", label: "includes" },
    { value: "not_has", label: "does not include" },
  ],
};

export const TRIGGER_LABELS: Readonly<Record<TriggerKind, Readonly<{ name: string; hint: string }>>> = {
  member_join: { name: "A member joins", hint: "Runs when someone joins the server (never for bots)." },
  message_keyword: {
    name: "A message has a keyword",
    hint: "Runs when a message matches. The message is compared, then forgotten: its text is never stored.",
  },
  member_role_added: { name: "A role is given", hint: "Runs when a member receives the role you pick." },
  schedule: { name: "On a schedule", hint: "Runs by itself every so many minutes; there is no member in that case." },
  member_leave: {
    name: "A member leaves",
    hint: "Runs when someone leaves the server (never for bots). The member is gone: no role, nickname or direct message.",
  },
  member_ban: { name: "A member is banned", hint: "Runs when someone is banned, from Discord or the panel. The member is gone." },
  voice_join: { name: "Someone joins a voice channel", hint: "Runs when a member enters a voice channel, or moves into one." },
  voice_leave: { name: "Someone leaves a voice channel", hint: "Runs when a member leaves a voice channel, or moves out of it." },
  reaction_add: {
    name: "A reaction is added",
    hint: "Runs when a member reacts to a message. Only the emoji and the channel are read, never the message.",
  },
  level_up: { name: "A member levels up", hint: "Runs for each level reached through XP." },
  quest_completed: { name: "A quest is completed", hint: "Runs when a member completes a daily or weekly quest." },
  job_level_up: { name: "A job levels up", hint: "Runs when a member reaches a new level in their job." },
  casino_win: { name: "A casino win", hint: "Runs when a member wins at the casino." },
  shop_purchase: { name: "A shop purchase", hint: "Runs when a member buys something in the shop." },
};

export const fieldOf = (kind: TriggerKind, name: string): Field | undefined => FIELDS[kind].find((field) => field.name === name);

export type TextVariable = Readonly<{
  name: string;
  description: string;
  group: "Member" | "Profile" | "Server" | "Date" | "Event";
  /** Triggers that fill it; `null` for all. Anywhere else the variable shows its default. */
  triggers: readonly TriggerKind[] | null;
}>;

const WITH_MEMBER = TRIGGER_KINDS.filter((kind) => kind !== "schedule");

/**
 * The variables a text can use, identical to `AUTOMATION_VARIABLES` in the bot (`domain/automation/automation-variables.ts`; a test
 * of the bot checks that the two lists agree). Besides `{name}`: `{name|default}`, `{random:1-100}`, `{pick:a|b|c}` and
 * `{if:user.level>=10|yes|no}`.
 */
export const TEXT_VARIABLES: readonly TextVariable[] = [
  { name: "user", description: "Mentions the member (without notifying them)", group: "Member", triggers: WITH_MEMBER },
  { name: "name", description: "Display name of the member", group: "Member", triggers: WITH_MEMBER },
  { name: "user.id", description: "Member id", group: "Member", triggers: WITH_MEMBER },
  { name: "user.username", description: "Username", group: "Member", triggers: WITH_MEMBER },
  { name: "user.avatar", description: "Avatar link", group: "Member", triggers: WITH_MEMBER },
  { name: "user.joined", description: "Date the member joined", group: "Member", triggers: WITH_MEMBER },
  { name: "user.age", description: "Account age in days", group: "Member", triggers: WITH_MEMBER },
  { name: "user.roles", description: "Number of roles", group: "Member", triggers: WITH_MEMBER },
  { name: "user.level", description: "Level", group: "Profile", triggers: WITH_MEMBER },
  { name: "user.xp", description: "XP", group: "Profile", triggers: WITH_MEMBER },
  { name: "user.balance", description: "Wallet", group: "Profile", triggers: WITH_MEMBER },
  { name: "user.bank", description: "Bank", group: "Profile", triggers: WITH_MEMBER },
  { name: "user.streak", description: "Daily streak", group: "Profile", triggers: WITH_MEMBER },
  { name: "user.job", description: "Chosen job", group: "Profile", triggers: WITH_MEMBER },
  { name: "server", description: "Name of the server", group: "Server", triggers: null },
  { name: "server.members", description: "Member count", group: "Server", triggers: null },
  { name: "server.boosts", description: "Boosts", group: "Server", triggers: null },
  { name: "count", description: "Member count (same as server.members)", group: "Server", triggers: null },
  { name: "date", description: "Date (UTC)", group: "Date", triggers: null },
  { name: "time", description: "Time (UTC)", group: "Date", triggers: null },
  { name: "weekday", description: "Day of the week", group: "Date", triggers: null },
  {
    name: "channel",
    description: "Channel of the event",
    group: "Event",
    triggers: ["message_keyword", "reaction_add", "voice_join", "voice_leave"],
  },
  { name: "keyword", description: "The keyword that matched", group: "Event", triggers: ["message_keyword"] },
  { name: "emoji", description: "Reaction emoji", group: "Event", triggers: ["reaction_add"] },
  { name: "level", description: "Level reached", group: "Event", triggers: ["level_up", "job_level_up"] },
  { name: "previous_level", description: "Previous level", group: "Event", triggers: ["level_up"] },
  { name: "job", description: "Job that levelled up", group: "Event", triggers: ["job_level_up"] },
  { name: "quest", description: "Quest completed", group: "Event", triggers: ["quest_completed"] },
  { name: "period", description: "Quest period", group: "Event", triggers: ["quest_completed"] },
  { name: "amount", description: "Amount won or spent", group: "Event", triggers: ["casino_win", "shop_purchase"] },
  { name: "balance", description: "Wallet after the operation", group: "Event", triggers: ["casino_win", "shop_purchase"] },
  { name: "minutes", description: "Minutes spent in the voice channel", group: "Event", triggers: ["voice_leave"] },
  { name: "members_in_channel", description: "Members in the voice channel", group: "Event", triggers: ["voice_join"] },
  { name: "days_in_server", description: "Days spent in the server", group: "Event", triggers: ["member_leave"] },
];

/** The variables a trigger fills (the others show their default). */
export const variablesFor = (trigger: TriggerKind): readonly TextVariable[] =>
  TEXT_VARIABLES.filter((variable) => variable.triggers === null || variable.triggers.includes(trigger));

/** The sample values of the editor's preview. */
export const PREVIEW_VALUES: Readonly<Record<string, string>> = {
  user: "@Mika",
  name: "Mika",
  "user.id": "123456789012345678",
  "user.username": "mika",
  "user.avatar": "https://cdn.discordapp.com/…",
  "user.joined": "3 janv. 2024",
  "user.age": "412",
  "user.roles": "4",
  "user.level": "12",
  "user.xp": "14820",
  "user.balance": "12400",
  "user.bank": "58000",
  "user.streak": "6",
  "user.job": "Fermier",
  server: "Uwu Server",
  "server.members": "1842",
  "server.boosts": "14",
  count: "1842",
  date: "20 déc. 2026",
  time: "18:30",
  weekday: "dimanche",
  channel: "#général",
  keyword: "bonjour",
  emoji: "⭐",
  level: "13",
  previous_level: "12",
  job: "Fermier",
  quest: "daily_work",
  period: "daily",
  amount: "250",
  balance: "1250",
  minutes: "42",
  members_in_channel: "3",
  days_in_server: "90",
};

/**
 * Renders a text with the sample values, with the same syntax as the bot (`domain/text/variables.ts`): `{name}`, `{name|default}`,
 * `{random:1-100}`, `{pick:a|b|c}`, `{if:name>=10|yes|no}`. A name that is not known stays as typed; random choices show their first option.
 */
export function previewText(template: string): string {
  return template.replace(/\{([^{}]{1,200})\}/g, (token, body: string) => {
    if (body.startsWith("random:")) {
      const range = /^(-?\d{1,10})\s*-\s*(-?\d{1,10})$/.exec(body.slice(7).trim());

      return range ? String(Math.min(Number(range[1]), Number(range[2]))) : token;
    }

    if (body.startsWith("pick:")) return body.slice(5).split("|")[0] ?? "";

    if (body.startsWith("if:")) {
      const [condition = "", yes, no = ""] = body.slice(3).split("|");

      if (yes === undefined) return token;

      const match = /^([a-z][a-z0-9_.]*)\s*(>=|<=|!=|=|>|<)\s*(.*)$/i.exec(condition.trim());
      const value = (name: string) => PREVIEW_VALUES[name] ?? "";

      if (!match) return value(condition.trim()) !== "" && value(condition.trim()) !== "0" ? yes : no;

      const [, name = "", op = "", expected = ""] = match;
      const left = Number(value(name));
      const right = Number(expected);
      const numeric = value(name) !== "" && expected.trim() !== "" && Number.isFinite(left) && Number.isFinite(right);
      const same = numeric ? left === right : value(name).toLowerCase() === expected.trim().toLowerCase();
      const holds = numeric
        ? op === "="
          ? same
          : op === "!="
            ? !same
            : op === ">="
              ? left >= right
              : op === "<="
                ? left <= right
                : op === ">"
                  ? left > right
                  : left < right
        : op === "="
          ? same
          : op === "!="
            ? !same
            : false;

      return holds ? yes : no;
    }

    const [name = "", ...fallback] = body.split("|");
    const known = PREVIEW_VALUES[name.trim()];

    if (known === undefined) return token;

    return known === "" && fallback.length > 0 ? fallback.join("|") : known;
  });
}

// ---------------------------------------------------------------- the canvas model

/** The trigger is a block of the canvas too; its id can never be a database id (those start with a letter). */
export const TRIGGER_ID = "__trigger__";

/** The output a link leaves from: `start` for the trigger, `next` for an action or a delay, `then`/`else` for a condition. */
export type Handle = "start" | "next" | "then" | "else";

export type CheckDraft = Readonly<{ key: string; negate: boolean; field: string; cmp: Comparison; value: string }>;

export type BlockData =
  | Readonly<{ type: "send_message"; channelId: string | null; text: string }>
  | Readonly<{ type: "add_role" | "remove_role"; roleId: string | null }>
  | Readonly<{ type: "log"; text: string }>
  | Readonly<{
      type: "send_embed";
      channelId: string | null;
      title: string;
      text: string;
      footer: string;
      category: EmbedCategory;
      tone: EmbedTone | "none";
      thumbnail: EmbedThumbnail | "none";
    }>
  | Readonly<{ type: "send_dm"; text: string }>
  | Readonly<{ type: "add_reaction"; emoji: string }>
  | Readonly<{ type: "pin_message" }>
  | Readonly<{ type: "create_thread"; name: string }>
  | Readonly<{ type: "rename_channel"; channelId: string | null; name: string }>
  | Readonly<{ type: "webhook_post"; channelId: string | null; username: string; text: string }>
  | Readonly<{ type: "set_nickname"; nickname: string }>
  | Readonly<{ type: "give_coins"; amount: number; reason: string }>
  | Readonly<{ type: "delay"; seconds: number }>
  | Readonly<{
      type: "condition";
      join: "and" | "or";
      checks: readonly CheckDraft[];
      /** A condition made outside the editor that its form cannot show: kept as it is. */
      raw: Expr | null;
    }>;

export type BlockType = BlockData["type"];
export type FlowNode = Readonly<{ id: string; pos: Position }> & BlockData;
export type FlowEdge = Readonly<{ source: string; handle: Handle; target: string }>;

export type TriggerDraft = Readonly<{
  kind: TriggerKind;
  keywords: string;
  match: KeywordMatch;
  channelId: string | null;
  roleId: string | null;
  everyMinutes: number;
  /** Reaction trigger: the emoji to watch, empty for any. */
  emoji: string;
}>;

export type AutomationDraft = Readonly<{
  id: string | null;
  name: string;
  enabled: boolean;
  trigger: TriggerDraft;
  triggerPos: Position;
  nodes: readonly FlowNode[];
  /** Each (source, handle) pair has at most one link; a block can receive several (a join). */
  edges: readonly FlowEdge[];
}>;

export const emptyTrigger = (kind: TriggerKind = "member_join"): TriggerDraft => ({
  kind,
  keywords: "",
  match: "contains",
  channelId: null,
  roleId: null,
  everyMinutes: 60,
  emoji: "",
});

/** The content of a block, without where it sits: what a canvas node carries as its data. */
export function blockDataOf(node: FlowNode): BlockData {
  switch (node.type) {
    case "send_message":
      return { type: node.type, channelId: node.channelId, text: node.text };
    case "add_role":
    case "remove_role":
      return { type: node.type, roleId: node.roleId };
    case "delay":
      return { type: node.type, seconds: node.seconds };
    case "condition":
      return { type: node.type, join: node.join, checks: node.checks, raw: node.raw };
    default: {
      const { id, pos, ...data } = node;

      void id;
      void pos;

      return data;
    }
  }
}

export const handlesOf = (type: BlockType): readonly Handle[] => (type === "condition" ? ["then", "else"] : ["next"]);

/** The smallest `n<k>` no block uses: a valid database id, and stable for a block that is already there. */
export function newNodeId(nodes: readonly Pick<FlowNode, "id">[]): string {
  const used = new Set(nodes.map((node) => node.id));
  let index = 1;

  while (used.has(`n${index}`)) index += 1;

  return `n${index}`;
}

export function newBlock(type: BlockType, id: string, pos: Position, trigger: TriggerKind): FlowNode {
  switch (type) {
    case "send_message":
      return { id, pos, type, channelId: hasEventChannel(trigger) ? EVENT_CHANNEL : null, text: "" };
    case "send_embed":
      return {
        id,
        pos,
        type,
        channelId: hasEventChannel(trigger) ? EVENT_CHANNEL : null,
        title: "",
        text: "",
        footer: "",
        category: "community",
        tone: "none",
        thumbnail: "none",
      };
    case "send_dm":
    case "log":
      return { id, pos, type, text: "" };
    case "add_role":
    case "remove_role":
      return { id, pos, type, roleId: null };
    case "add_reaction":
      return { id, pos, type, emoji: "👍" };
    case "pin_message":
      return { id, pos, type };
    case "create_thread":
      return { id, pos, type, name: "Discussion" };
    case "rename_channel":
      return { id, pos, type, channelId: null, name: "" };
    case "webhook_post":
      return { id, pos, type, channelId: hasEventChannel(trigger) ? EVENT_CHANNEL : null, username: "Sakutina", text: "" };
    case "set_nickname":
      return { id, pos, type, nickname: "{name}" };
    case "give_coins":
      return { id, pos, type, amount: 50, reason: "Reward" };
    case "delay":
      return { id, pos, type, seconds: 60 };
    case "condition": {
      const first = FIELDS[trigger][0]!;

      return {
        id,
        pos,
        type,
        join: "and",
        checks: [{ key: `${id}-c0`, negate: false, field: first.name, cmp: COMPARISONS[first.kind][0]!.value, value: "" }],
        raw: null,
      };
    }
  }
}

export function newAutomation(): AutomationDraft {
  return {
    id: null,
    name: "",
    enabled: false,
    trigger: emptyTrigger(),
    triggerPos: { x: 0, y: 0 },
    nodes: [{ id: "n1", pos: { x: COLUMN_GAP, y: 0 }, type: "send_message", channelId: null, text: "Welcome {user} to {server}!" }],
    edges: [{ source: TRIGGER_ID, handle: "start", target: "n1" }],
  };
}

/** Changing the trigger changes the fields a condition can read and where a message can go: move what no longer fits to a valid default. */
export function retarget(draft: AutomationDraft, kind: TriggerKind): AutomationDraft {
  const nodes = draft.nodes.map((node): FlowNode => {
    if (node.type === "send_message" || node.type === "webhook_post") {
      return node.channelId === EVENT_CHANNEL && !hasEventChannel(kind) ? { ...node, channelId: null } : node;
    }

    if (node.type === "send_embed") {
      return (node.channelId === EVENT_CHANNEL && !hasEventChannel(kind)) || (node.channelId === EMBED_DM && !hasMember(kind))
        ? { ...node, channelId: null }
        : node;
    }

    if (node.type !== "condition") {
      return node;
    }

    const checks = node.checks.map((check) => {
      if (fieldOf(kind, check.field)) {
        return check;
      }

      const first = FIELDS[kind][0]!;

      return { ...check, field: first.name, cmp: COMPARISONS[first.kind][0]!.value, value: "" };
    });

    return { ...node, checks, raw: null };
  });

  return { ...draft, trigger: { ...emptyTrigger(kind), everyMinutes: draft.trigger.everyMinutes }, nodes };
}

// ---------------------------------------------------------------- graph -> canvas

const isCmp = (expr: Expr): expr is Extract<Expr, { op: "cmp" }> => expr.op === "cmp";

function checkOf(expr: Expr, key: string): CheckDraft | null {
  if (isCmp(expr)) {
    return { key, negate: false, field: expr.field, cmp: expr.cmp, value: String(expr.value) };
  }

  return expr.op === "not" && isCmp(expr.arg)
    ? { key, negate: true, field: expr.arg.field, cmp: expr.arg.cmp, value: String(expr.arg.value) }
    : null;
}

/** The form's shape: one comparison, or 2 to 4 of them joined by and/or, each possibly negated. Anything else stays `raw`. */
function formOf(expr: Expr, key: string): Readonly<{ join: "and" | "or"; checks: CheckDraft[] }> | null {
  const single = checkOf(expr, `${key}-c0`);

  if (single) {
    return { join: "and", checks: [single] };
  }

  if (expr.op !== "and" && expr.op !== "or") {
    return null;
  }

  const checks = expr.args.map((arg, index) => checkOf(arg, `${key}-c${index}`));

  return checks.every((check): check is CheckDraft => check !== null) ? { join: expr.op, checks } : null;
}

export function triggerDraftOf(trigger: Trigger): TriggerDraft {
  const base = emptyTrigger(trigger.kind);

  switch (trigger.kind) {
    case "message_keyword":
      return { ...base, keywords: trigger.keywords.join(", "), match: trigger.match, channelId: trigger.channel_id };
    case "member_role_added":
      return { ...base, roleId: trigger.role_id };
    case "schedule":
      return { ...base, everyMinutes: trigger.every_minutes };
    case "voice_join":
    case "voice_leave":
      return { ...base, channelId: trigger.channel_id };
    case "reaction_add":
      return { ...base, channelId: trigger.channel_id, emoji: trigger.emoji ?? "" };
    default:
      return base;
  }
}

const isPlaced = (value: number | undefined): value is number => typeof value === "number" && Number.isFinite(value);

function blockOf(node: GraphNode, pos: Position): FlowNode {
  const { id } = node;

  if (node.type === "condition") {
    const form = formOf(node.expr, id);

    return { id, pos, type: "condition", join: form?.join ?? "and", checks: form?.checks ?? [], raw: form ? null : node.expr };
  }

  if (node.type === "delay") return { id, pos, type: "delay", seconds: node.seconds };
  switch (node.action) {
    case "send_message":
      return { id, pos, type: "send_message", channelId: node.channel_id, text: node.text };
    case "log":
    case "send_dm":
      return { id, pos, type: node.action, text: node.text };
    case "add_role":
    case "remove_role":
      return { id, pos, type: node.action, roleId: node.role_id };
    case "send_embed":
      return {
        id,
        pos,
        type: "send_embed",
        channelId: node.channel_id,
        title: node.title ?? "",
        text: node.text,
        footer: node.footer ?? "",
        category: node.category,
        tone: node.tone ?? "none",
        thumbnail: node.thumbnail ?? "none",
      };
    case "add_reaction":
      return { id, pos, type: "add_reaction", emoji: node.emoji };
    case "pin_message":
      return { id, pos, type: "pin_message" };
    case "create_thread":
      return { id, pos, type: "create_thread", name: node.name };
    case "rename_channel":
      return { id, pos, type: "rename_channel", channelId: node.channel_id, name: node.name };
    case "webhook_post":
      return { id, pos, type: "webhook_post", channelId: node.channel_id, username: node.username, text: node.text };
    case "set_nickname":
      return { id, pos, type: "set_nickname", nickname: node.nickname };
    case "give_coins":
      return { id, pos, type: "give_coins", amount: node.amount, reason: node.reason };
  }
}

/**
 * Reads a stored graph as blocks and links. A graph saved before the canvas existed has no positions: it gets an automatic
 * layout, once, as a whole (a half-placed graph would overlap).
 */
export function flowOf(graph: Graph): Pick<AutomationDraft, "trigger" | "triggerPos" | "nodes" | "edges"> {
  const ids = new Set(graph.nodes.map((node) => node.id));
  const placed = graph.trigger_pos !== undefined && graph.nodes.every((node) => isPlaced(node.x) && isPlaced(node.y));
  const edges: FlowEdge[] = [];

  if (graph.start !== null && ids.has(graph.start)) edges.push({ source: TRIGGER_ID, handle: "start", target: graph.start });

  for (const node of graph.nodes) {
    const links: readonly (readonly [Handle, string | null])[] =
      node.type === "condition"
        ? [
            ["then", node.then],
            ["else", node.else],
          ]
        : [["next", node.next]];

    for (const [handle, target] of links) {
      if (target !== null && ids.has(target)) edges.push({ source: node.id, handle, target });
    }
  }

  const draft: AutomationDraft = {
    id: null,
    name: "",
    enabled: false,
    trigger: triggerDraftOf(graph.trigger),
    triggerPos: graph.trigger_pos ?? { x: 0, y: 0 },
    nodes: graph.nodes.map((node) => blockOf(node, { x: node.x ?? 0, y: node.y ?? 0 })),
    edges,
  };
  const { trigger, triggerPos, nodes } = placed ? draft : autoLayout(draft);

  return { trigger, triggerPos, nodes, edges };
}

// ---------------------------------------------------------------- canvas -> graph

const KEYWORD_SPLIT = /[,\n]/;

export const keywordsOf = (text: string): string[] =>
  [...new Set(text.split(KEYWORD_SPLIT).map((keyword) => keyword.trim().toLowerCase()))].filter((keyword) => keyword !== "");

export function triggerOf(draft: TriggerDraft): Trigger {
  switch (draft.kind) {
    case "message_keyword":
      return { kind: "message_keyword", keywords: keywordsOf(draft.keywords), match: draft.match, channel_id: draft.channelId };
    case "member_role_added":
      return { kind: "member_role_added", role_id: draft.roleId ?? "" };
    case "schedule":
      return { kind: "schedule", every_minutes: draft.everyMinutes };
    case "voice_join":
    case "voice_leave":
      return { kind: draft.kind, channel_id: draft.channelId };
    case "reaction_add":
      return { kind: "reaction_add", emoji: draft.emoji.trim() === "" ? null : draft.emoji.trim(), channel_id: draft.channelId };
    default:
      return { kind: draft.kind };
  }
}

export function exprOf(node: Extract<FlowNode, { type: "condition" }>, trigger: TriggerKind): Expr {
  if (node.raw) {
    return node.raw;
  }

  const items = node.checks.map((check): Expr => {
    const kind = fieldOf(trigger, check.field)?.kind;
    const cmp: Expr = {
      op: "cmp",
      field: check.field,
      cmp: check.cmp,
      value: kind === "number" ? Number(check.value) : check.value.trim(),
    };

    return check.negate ? { op: "not", arg: cmp } : cmp;
  });

  return items.length === 1 ? items[0]! : { op: node.join, args: items };
}

const targetOf = (edges: readonly FlowEdge[], source: string, handle: Handle): string | null =>
  edges.find((edge) => edge.source === source && edge.handle === handle)?.target ?? null;

const round = (value: number) => Math.round(Number.isFinite(value) ? value : 0);

/** Writes the canvas as the graph the database expects. Blocks keep their ids and their order; the trigger's link is `start`. */
export function graphOf(draft: AutomationDraft): Graph {
  const trigger = draft.trigger.kind;
  const nodes = draft.nodes.map((node): GraphNode => {
    const at = { x: round(node.pos.x), y: round(node.pos.y) };
    const { id } = node;
    const next = targetOf(draft.edges, id, "next");

    switch (node.type) {
      case "send_message":
        return { id, type: "action", action: "send_message", channel_id: node.channelId ?? "", text: node.text.trim(), next, ...at };
      case "add_role":
      case "remove_role":
        return { id, type: "action", action: node.type, role_id: node.roleId ?? "", next, ...at };
      case "log":
      case "send_dm":
        return { id, type: "action", action: node.type, text: node.text.trim(), next, ...at };
      case "send_embed":
        return {
          id,
          type: "action",
          action: "send_embed",
          channel_id: node.channelId ?? "",
          title: node.title.trim() === "" ? null : node.title.trim(),
          text: node.text.trim(),
          footer: node.footer.trim() === "" ? null : node.footer.trim(),
          category: node.category,
          tone: node.tone === "none" ? null : node.tone,
          thumbnail: node.thumbnail === "none" ? null : node.thumbnail,
          next,
          ...at,
        };
      case "add_reaction":
        return { id, type: "action", action: "add_reaction", emoji: node.emoji.trim(), next, ...at };
      case "pin_message":
        return { id, type: "action", action: "pin_message", next, ...at };
      case "create_thread":
        return { id, type: "action", action: "create_thread", name: node.name.trim(), next, ...at };
      case "rename_channel":
        return { id, type: "action", action: "rename_channel", channel_id: node.channelId ?? "", name: node.name.trim(), next, ...at };
      case "webhook_post":
        return {
          id,
          type: "action",
          action: "webhook_post",
          channel_id: node.channelId ?? "",
          username: node.username.trim(),
          text: node.text.trim(),
          next,
          ...at,
        };
      case "set_nickname":
        return { id, type: "action", action: "set_nickname", nickname: node.nickname.trim(), next, ...at };
      case "give_coins":
        return { id, type: "action", action: "give_coins", amount: node.amount, reason: node.reason.trim(), next, ...at };
      case "delay":
        return { id, type: "delay", seconds: node.seconds, next, ...at };
      case "condition":
        return {
          id,
          type: "condition",
          expr: exprOf(node, trigger),
          then: targetOf(draft.edges, id, "then"),
          else: targetOf(draft.edges, id, "else"),
          ...at,
        };
    }
  });

  return {
    trigger: triggerOf(draft.trigger),
    start: targetOf(draft.edges, TRIGGER_ID, "start"),
    nodes,
    trigger_pos: { x: round(draft.triggerPos.x), y: round(draft.triggerPos.y) },
  };
}

// ---------------------------------------------------------------- links

const HANDLE_ORDER: readonly Handle[] = ["start", "next", "then", "else"];

/** The blocks reachable from `from` by following links (`from` included). */
export function reachableFrom(edges: readonly FlowEdge[], from: string): Set<string> {
  const seen = new Set([from]);
  const stack = [from];

  for (let id = stack.pop(); id !== undefined; id = stack.pop()) {
    for (const edge of edges) {
      if (edge.source === id && !seen.has(edge.target)) {
        seen.add(edge.target);
        stack.push(edge.target);
      }
    }
  }

  return seen;
}

/** Why a link cannot be made, in plain words; `null` when it can. */
export function refusalOf(draft: AutomationDraft, source: string, handle: Handle, target: string): string | null {
  if (source === target) return "A block cannot be linked to itself.";
  if (target === TRIGGER_ID) return "Nothing can lead back into the trigger.";

  const from = source === TRIGGER_ID ? null : draft.nodes.find((node) => node.id === source);
  const to = draft.nodes.find((node) => node.id === target);

  if (!to || (source !== TRIGGER_ID && (!from || !handlesOf(from.type).includes(handle)))) return "That link does not exist.";
  if (source === TRIGGER_ID && handle !== "start") return "That link does not exist.";
  if (reachableFrom(draft.edges, target).has(source)) return "That link would make a loop: a flow can only move forward.";

  return null;
}

/** Links an output to a block, replacing what the output was linked to before. Returns the reason when the link is refused. */
export function connect(
  draft: AutomationDraft,
  source: string,
  handle: Handle,
  target: string,
): Readonly<{ ok: true; draft: AutomationDraft }> | Readonly<{ ok: false; reason: string }> {
  const reason = refusalOf(draft, source, handle, target);

  if (reason) return { ok: false, reason };

  const edges = [...draft.edges.filter((edge) => !(edge.source === source && edge.handle === handle)), { source, handle, target }];

  return { ok: true, draft: { ...draft, edges } };
}

export function removeNodes(draft: AutomationDraft, ids: ReadonlySet<string>): AutomationDraft {
  return {
    ...draft,
    nodes: draft.nodes.filter((node) => !ids.has(node.id)),
    edges: draft.edges.filter((edge) => !ids.has(edge.source) && !ids.has(edge.target)),
  };
}

// ---------------------------------------------------------------- layout

export const COLUMN_GAP = 340;
export const ROW_GAP = 140;

/** Columns by depth (the longest path from the trigger, so a join sits after all its branches); blocks nobody reaches go in a last column. */
export function autoLayout(draft: AutomationDraft): AutomationDraft {
  const depth = new Map<string, number>([[TRIGGER_ID, 0]]);
  const order: string[] = [];
  const seen = new Set([TRIGGER_ID]);

  // Pre-order walk, `then` before `else`: it fixes the order of the rows inside a column.
  const visit = (id: string) => {
    for (const handle of HANDLE_ORDER) {
      const target = targetOf(draft.edges, id, handle);

      if (target !== null && !seen.has(target)) {
        seen.add(target);
        order.push(target);
        visit(target);
      }
    }
  };

  visit(TRIGGER_ID);

  // At most one relaxation per block: a hand-written cycle cannot make it loop forever.
  for (let pass = 0; pass <= draft.nodes.length; pass += 1) {
    for (const edge of draft.edges) {
      const from = depth.get(edge.source);

      if (from !== undefined && from + 1 > (depth.get(edge.target) ?? 0))
        depth.set(edge.target, Math.min(from + 1, draft.nodes.length + 1));
    }
  }

  const lastDepth = Math.max(0, ...depth.values());
  const stray = draft.nodes.filter((node) => !seen.has(node.id)).map((node) => node.id);

  for (const id of stray) depth.set(id, lastDepth + 1);

  const columns = new Map<number, string[]>();

  for (const id of [TRIGGER_ID, ...order, ...stray]) {
    const column = depth.get(id) ?? 0;

    columns.set(column, [...(columns.get(column) ?? []), id]);
  }

  const place = new Map<string, Position>();

  for (const [column, ids] of columns) {
    ids.forEach((id, row) => place.set(id, { x: column * COLUMN_GAP, y: Math.round((row - (ids.length - 1) / 2) * ROW_GAP) }));
  }

  return {
    ...draft,
    triggerPos: place.get(TRIGGER_ID) ?? { x: 0, y: 0 },
    nodes: draft.nodes.map((node) => ({ ...node, pos: place.get(node.id) ?? node.pos })),
  };
}

// ---------------------------------------------------------------- text

export function describeTrigger(trigger: Trigger): string {
  switch (trigger.kind) {
    case "member_join":
      return "When a member joins";
    case "message_keyword": {
      const how = trigger.match === "exact" ? "is exactly" : trigger.match === "starts" ? "starts with" : "contains";

      return `When a message ${how} ${trigger.keywords.map((keyword) => `“${keyword}”`).join(" or ")}`;
    }
    case "member_role_added":
      return "When a role is given";
    case "member_leave":
      return "When a member leaves";
    case "member_ban":
      return "When a member is banned";
    case "voice_join":
    case "voice_leave":
      return `When someone ${trigger.kind === "voice_join" ? "joins" : "leaves"} ${trigger.channel_id === null ? "a voice channel" : "the chosen voice channel"}`;
    case "reaction_add":
      return `When ${trigger.emoji ?? "a reaction"} is added${trigger.emoji ? " as a reaction" : ""}`;
    case "level_up":
      return "When a member levels up";
    case "quest_completed":
      return "When a quest is completed";
    case "job_level_up":
      return "When a job levels up";
    case "casino_win":
      return "When a member wins at the casino";
    case "shop_purchase":
      return "When a member buys in the shop";
    case "schedule":
      return trigger.every_minutes % 1440 === 0
        ? `Every ${trigger.every_minutes / 1440 === 1 ? "day" : `${trigger.every_minutes / 1440} days`}`
        : trigger.every_minutes % 60 === 0
          ? `Every ${trigger.every_minutes / 60 === 1 ? "hour" : `${trigger.every_minutes / 60} hours`}`
          : `Every ${trigger.every_minutes} minutes`;
  }
}

export function describeDelay(seconds: number): string {
  if (seconds % 3600 === 0) return `${seconds / 3600} h`;
  if (seconds % 60 === 0) return `${seconds / 60} min`;

  return `${seconds} s`;
}

export function describeExpr(expr: Expr, trigger: TriggerKind): string {
  switch (expr.op) {
    case "and":
    case "or":
      return expr.args.map((arg) => `(${describeExpr(arg, trigger)})`).join(expr.op === "and" ? " AND " : " OR ");
    case "not":
      return `NOT (${describeExpr(expr.arg, trigger)})`;
    case "cmp": {
      const field = fieldOf(trigger, expr.field);
      const symbol = field ? COMPARISONS[field.kind].find((entry) => entry.value === expr.cmp)?.label : undefined;

      return `${field?.label ?? expr.field} ${symbol ?? expr.cmp} ${expr.value}`;
    }
  }
}

/** Names the panel knows for the ids a block stores. */
export type Names = Readonly<{ channels: ReadonlyMap<string, string>; roles: ReadonlyMap<string, string> }>;

export const clip = (text: string, length: number) => {
  const flat = text.replace(/\s+/g, " ").trim();

  return flat.length > length ? `${flat.slice(0, length - 1).trimEnd()}…` : flat;
};

export const BLOCK_LABELS: Readonly<Record<BlockType, string>> = {
  send_message: "Send message",
  send_embed: "Send embed",
  send_dm: "Send direct message",
  add_role: "Give role",
  remove_role: "Remove role",
  log: "Write to log",
  add_reaction: "Add reaction",
  pin_message: "Pin message",
  create_thread: "Create thread",
  rename_channel: "Rename channel",
  webhook_post: "Post as webhook",
  set_nickname: "Set nickname",
  give_coins: "Give coins",
  delay: "Wait",
  condition: "Condition",
};

/** The order the palette lists the blocks in. */
export const BLOCK_TYPES: readonly BlockType[] = [
  "condition",
  "delay",
  "send_message",
  "send_embed",
  "send_dm",
  "webhook_post",
  "add_role",
  "remove_role",
  "set_nickname",
  "give_coins",
  "add_reaction",
  "pin_message",
  "create_thread",
  "rename_channel",
  "log",
];

/** Whether a block can follow a trigger; the database refuses the others (see `automation_clean_graph`). */
export function blockAllowed(type: BlockType, trigger: TriggerKind): boolean {
  switch (type) {
    case "send_dm":
    case "add_role":
    case "remove_role":
    case "set_nickname":
    case "give_coins":
      return hasMember(trigger);
    case "add_reaction":
    case "pin_message":
    case "create_thread":
      return hasMessage(trigger);
    default:
      return true;
  }
}

function valueName(field: Field | undefined, value: string, names: Names): string {
  if (field?.picker === "channel") return `#${names.channels.get(value) ?? "unknown"}`;
  if (field?.picker === "role") return names.roles.get(value) ?? "unknown role";

  return value;
}

function describeCheck(check: CheckDraft, trigger: TriggerKind, names: Names): string {
  const field = fieldOf(trigger, check.field);
  const symbol = field ? COMPARISONS[field.kind].find((entry) => entry.value === check.cmp)?.label : undefined;
  const text = `${field?.label ?? check.field} ${symbol ?? check.cmp} ${check.value === "" ? "…" : valueName(field, check.value, names)}`;

  return check.negate ? `NOT ${text}` : text;
}

/** The line the trigger block shows under its title. */
export function triggerSummary(trigger: TriggerDraft, names: Names): string {
  if (trigger.kind === "member_role_added") {
    return trigger.roleId === null ? "Pick a role" : `When “${names.roles.get(trigger.roleId) ?? "unknown role"}” is given`;
  }

  return describeTrigger(triggerOf(trigger));
}

/** The one line a block shows under its title: what it does, as far as it is filled in. */
export function summaryOf(node: FlowNode, trigger: TriggerKind, names: Names): string {
  switch (node.type) {
    case "send_message": {
      const where =
        node.channelId === null
          ? null
          : node.channelId === EVENT_CHANNEL
            ? "the message's channel"
            : `#${names.channels.get(node.channelId) ?? "unknown"}`;

      return where === null ? "Pick a channel" : `In ${where}${node.text.trim() === "" ? "" : `: ${clip(node.text, 40)}`}`;
    }
    case "send_embed": {
      const where =
        node.channelId === null
          ? null
          : node.channelId === EVENT_CHANNEL
            ? "the event's channel"
            : node.channelId === EMBED_DM
              ? "direct messages"
              : `#${names.channels.get(node.channelId) ?? "unknown"}`;
      const head = node.title.trim() === "" ? node.text : node.title;

      return where === null ? "Pick a channel" : `In ${where}${head.trim() === "" ? "" : `: ${clip(head, 40)}`}`;
    }
    case "send_dm":
      return node.text.trim() === "" ? "Write the message" : clip(node.text, 48);
    case "webhook_post": {
      const where =
        node.channelId === null
          ? null
          : node.channelId === EVENT_CHANNEL
            ? "the event's channel"
            : `#${names.channels.get(node.channelId) ?? "unknown"}`;

      return where === null ? "Pick a channel" : `As ${node.username || "…"} in ${where}`;
    }
    case "add_role":
    case "remove_role":
      return node.roleId === null ? "Pick a role" : (names.roles.get(node.roleId) ?? "Unknown role");
    case "set_nickname":
      return node.nickname.trim() === "" ? "Write the nickname" : clip(node.nickname, 40);
    case "give_coins":
      return `${node.amount} coins from the reserve`;
    case "add_reaction":
      return node.emoji.trim() === "" ? "Pick an emoji" : node.emoji;
    case "pin_message":
      return "Pins the message";
    case "create_thread":
      return node.name.trim() === "" ? "Name the thread" : clip(node.name, 40);
    case "rename_channel":
      return node.channelId === null ? "Pick a channel" : `#${names.channels.get(node.channelId) ?? "unknown"} → ${clip(node.name, 28)}`;
    case "log":
      return node.text.trim() === "" ? "Add a line" : clip(node.text, 48);
    case "delay":
      return describeDelay(node.seconds);
    case "condition": {
      if (node.raw) return clip(describeExpr(node.raw, trigger), 60);

      const first = node.checks[0];

      return first
        ? `${describeCheck(first, trigger, names)}${node.checks.length > 1 ? ` +${node.checks.length - 1} more` : ""}`
        : "Add a check";
    }
  }
}

/** The blocks of a stored graph, one short line each, in reading order (a block reached twice is listed once). */
export function outlineOf(graph: Graph, names: Names): string[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const seen = new Set<string>();
  const lines: string[] = [];

  const walk = (id: string | null) => {
    const node = id === null ? undefined : byId.get(id);

    if (!node || seen.has(node.id)) return;

    seen.add(node.id);

    const block = blockOf(node, { x: 0, y: 0 });
    const label = BLOCK_LABELS[block.type];

    lines.push(`${label} · ${summaryOf(block, graph.trigger.kind, names)}`);

    if (node.type === "condition") {
      walk(node.then);
      walk(node.else);
    } else {
      walk(node.next);
    }
  };

  walk(graph.start);

  return lines;
}

// ---------------------------------------------------------------- checks before saving

/** What a limit counter shows: the figure against its ceiling. */
export type Usage = Readonly<{ blocks: number; path: number; delays: number; delaySeconds: number }>;

/** The longest chain of blocks from the trigger (a cycle, which the editor refuses, is cut where it closes). */
function longestPath(draft: AutomationDraft): number {
  const memo = new Map<string, number>();

  const from = (id: string, path: ReadonlySet<string>): number => {
    const known = memo.get(id);

    if (known !== undefined) return known;

    let best = 0;

    for (const handle of HANDLE_ORDER) {
      const target = targetOf(draft.edges, id, handle);

      if (target !== null && !path.has(target)) best = Math.max(best, from(target, new Set(path).add(target)));
    }

    memo.set(id, best + (id === TRIGGER_ID ? 0 : 1));

    return best + (id === TRIGGER_ID ? 0 : 1);
  };

  return from(TRIGGER_ID, new Set([TRIGGER_ID]));
}

export function usageOf(draft: AutomationDraft): Usage {
  const delays = draft.nodes.filter((node): node is Extract<FlowNode, { type: "delay" }> => node.type === "delay");

  return {
    blocks: draft.nodes.length,
    path: longestPath(draft),
    delays: delays.length,
    delaySeconds: delays.reduce((sum, node) => sum + (Number.isFinite(node.seconds) ? node.seconds : 0), 0),
  };
}

/** A reason the automation cannot be saved; `nodeId` points at the block to fix (`null` when it concerns the whole flow). */
export type Problem = Readonly<{ nodeId: string | null; text: string }>;

const isInteger = (value: string) => /^-?\d{1,9}$/.test(value.trim());

function triggerProblems(trigger: TriggerDraft): string[] {
  const problems: string[] = [];

  if (trigger.kind === "message_keyword") {
    const words = keywordsOf(trigger.keywords);

    if (words.length === 0 || words.length > LIMITS.keywords || words.some((word) => word.length > 32)) {
      problems.push("Add 1 to 10 keywords of 32 characters at most.");
    }
  }

  if (trigger.kind === "member_role_added" && !trigger.roleId) problems.push("Pick the role that fires the automation.");

  if (
    trigger.kind === "schedule" &&
    !(
      Number.isInteger(trigger.everyMinutes) &&
      trigger.everyMinutes >= LIMITS.minScheduleMinutes &&
      trigger.everyMinutes <= LIMITS.maxScheduleMinutes
    )
  ) {
    problems.push("A schedule runs every 15 minutes to 7 days.");
  }

  return problems;
}

const CONTROL = /[\s\p{Cc}]/u;

/** The text fields of a block must fit the database's bounds (`automation_clean_graph`). */
const tooLong = (value: string, max: number) => value.trim().length > max;

function blockProblems(node: FlowNode, trigger: TriggerDraft): string[] {
  if (!blockAllowed(node.type, trigger.kind)) {
    const needs = node.type === "add_reaction" || node.type === "pin_message" || node.type === "create_thread" ? "a message" : "a member";

    return [`it needs ${needs}, and this trigger has none.`];
  }

  switch (node.type) {
    case "send_embed": {
      const problems: string[] = [];

      if (!node.channelId) problems.push("Pick where it goes.");
      if (node.text.trim() === "" || tooLong(node.text, 500)) problems.push("Write the text (500 characters at most).");
      if (tooLong(node.title, 100)) problems.push("The title has 100 characters at most.");
      if (tooLong(node.footer, 100)) problems.push("The footer has 100 characters at most.");

      return problems;
    }
    case "send_dm":
      return node.text.trim() === "" || tooLong(node.text, 500) ? ["Write the message (500 characters at most)."] : [];
    case "webhook_post": {
      const problems: string[] = [];

      if (!node.channelId) problems.push("Pick a channel.");
      if (node.username.trim() === "" || tooLong(node.username, 80)) problems.push("Give the sender a name (80 characters at most).");
      if (node.text.trim() === "" || tooLong(node.text, 500)) problems.push("Write the message (500 characters at most).");

      return problems;
    }
    case "set_nickname":
      return node.nickname.trim() === "" || tooLong(node.nickname, 32) ? ["Write the nickname (32 characters at most)."] : [];
    case "give_coins": {
      const problems: string[] = [];

      if (!Number.isInteger(node.amount) || node.amount < 1 || node.amount > LIMITS.maxCoins)
        problems.push(`Give 1 to ${LIMITS.maxCoins} coins.`);
      if (node.reason.trim() === "" || tooLong(node.reason, 100)) problems.push("Write the reason (100 characters at most).");

      return problems;
    }
    case "add_reaction":
      return node.emoji.trim() === "" || node.emoji.trim().length > 64 || CONTROL.test(node.emoji.trim())
        ? ["Pick one emoji, with no space."]
        : [];
    case "pin_message":
      return [];
    case "create_thread":
      return node.name.trim() === "" || tooLong(node.name, 100) ? ["Name the thread (100 characters at most)."] : [];
    case "rename_channel": {
      const problems: string[] = [];

      if (!node.channelId) problems.push("Pick the channel to rename.");
      if (node.name.trim() === "" || tooLong(node.name, 100)) problems.push("Write the new name (100 characters at most).");

      return problems;
    }
    case "send_message": {
      const problems: string[] = [];

      if (!node.channelId) problems.push("Pick a channel.");
      if (node.text.trim() === "" || node.text.trim().length > 500) problems.push("Write the message (500 characters at most).");

      return problems;
    }
    case "add_role":
    case "remove_role":
      if (!node.roleId) return ["Pick a role."];

      return node.type === "add_role" && trigger.kind === "member_role_added" && node.roleId === trigger.roleId
        ? ["Giving the role that fires the automation would loop."]
        : [];
    case "log":
      return node.text.trim() === "" || node.text.trim().length > 200 ? ["Write the line (200 characters at most)."] : [];
    case "delay":
      return Number.isInteger(node.seconds) && node.seconds >= LIMITS.minDelaySeconds ? [] : ["A delay is 10 seconds or more."];
    case "condition": {
      if (node.raw) return [];
      if (node.checks.length === 0 || node.checks.length > LIMITS.checks) return ["A condition has 1 to 4 checks."];

      const incomplete = node.checks.some((check) => {
        const field = fieldOf(trigger.kind, check.field);

        return !field || check.value.trim() === "" || (field.kind === "number" && !isInteger(check.value));
      });

      return incomplete ? ["Fill in every check (numbers must be whole)."] : [];
    }
  }
}

/** What would make the database refuse this automation, in plain words (empty when it is ready to save). */
export function problemsOf(draft: AutomationDraft): Problem[] {
  const problems: Problem[] = [];
  const add = (nodeId: string | null, text: string) => problems.push({ nodeId, text });
  const { trigger } = draft;
  const reached = reachableFrom(draft.edges, TRIGGER_ID);
  const usage = usageOf(draft);

  if (draft.name.trim() === "" || draft.name.trim().length > 60) add(null, "Give the automation a name (60 characters at most).");

  for (const text of triggerProblems(trigger)) add(TRIGGER_ID, text);

  if (draft.nodes.length === 0) {
    add(null, "Add at least one action.");
  } else if (targetOf(draft.edges, TRIGGER_ID, "start") === null) {
    add(TRIGGER_ID, "Link the trigger to a block.");
  }

  for (const node of draft.nodes) {
    if (!reached.has(node.id)) add(node.id, `${BLOCK_LABELS[node.type]} is not linked to the trigger.`);

    for (const text of blockProblems(node, trigger)) add(node.id, `${BLOCK_LABELS[node.type]}: ${text}`);
  }

  if (draft.nodes.length > 0 && !draft.nodes.some((node) => reached.has(node.id) && node.type !== "condition" && node.type !== "delay")) {
    add(null, "Add at least one action the trigger leads to.");
  }

  if (usage.blocks > LIMITS.nodes) add(null, `An automation has ${LIMITS.nodes} blocks at most.`);
  if (usage.path > LIMITS.pathLength) add(null, `A single path has ${LIMITS.pathLength} blocks at most.`);

  if (usage.delays > LIMITS.delays || usage.delaySeconds > LIMITS.maxDelaySeconds) {
    add(null, "Up to 3 delays, 6 hours in total.");
  }

  return problems;
}

/** The problems that concern one block, for its badge. */
export function problemsByNode(problems: readonly Problem[]): ReadonlyMap<string, readonly string[]> {
  const map = new Map<string, string[]>();

  for (const problem of problems) {
    if (problem.nodeId !== null) map.set(problem.nodeId, [...(map.get(problem.nodeId) ?? []), problem.text]);
  }

  return map;
}
