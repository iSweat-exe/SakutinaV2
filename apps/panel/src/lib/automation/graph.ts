/**
 * What an automation is, as the panel sees it (no I/O, safe for client components). The graph is kept exactly as the database
 * stores it (`automation_clean_graph`); the canvas editor works on blocks and links (`AutomationDraft`) that convert both ways.
 * The database is the one that validates: the checks here only spare the user a refused save.
 */

export const TRIGGER_KINDS = ["member_join", "message_keyword", "member_role_added", "schedule"] as const;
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
  | Readonly<{ kind: "schedule"; every_minutes: number }>;

/** Where a block sits on the canvas. Only the panel reads it: the bot ignores it and the database rounds it and keeps it within ±20000. */
export type Position = Readonly<{ x: number; y: number }>;
type Placed = Readonly<{ x?: number; y?: number }>;

export type GraphNode = (
  | Readonly<{ id: string; type: "condition"; expr: Expr; then: string | null; else: string | null }>
  | Readonly<{ id: string; type: "delay"; seconds: number; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "send_message"; channel_id: string; text: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "add_role" | "remove_role"; role_id: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "log"; text: string; next: string | null }>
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
  minScheduleMinutes: 15,
  maxScheduleMinutes: 10_080,
} as const;

export const EVENT_CHANNEL = "event";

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
};

export const fieldOf = (kind: TriggerKind, name: string): Field | undefined => FIELDS[kind].find((field) => field.name === name);

/** The variables a message can use (`{user}`…); identical to `domain/automation/automation-text.ts` in the bot. */
export const TEXT_VARIABLES: readonly Readonly<{ name: string; description: string }>[] = [
  { name: "user", description: "Mentions the member (without notifying them)" },
  { name: "name", description: "Display name of the member" },
  { name: "server", description: "Name of the server" },
  { name: "count", description: "Number of members of the server" },
  { name: "channel", description: "Channel of the message that fired the automation" },
  { name: "keyword", description: "The keyword that matched" },
];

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
});

/** The content of a block, without where it sits: what a canvas node carries as its data. */
export function blockDataOf(node: FlowNode): BlockData {
  switch (node.type) {
    case "send_message":
      return { type: node.type, channelId: node.channelId, text: node.text };
    case "add_role":
    case "remove_role":
      return { type: node.type, roleId: node.roleId };
    case "log":
      return { type: node.type, text: node.text };
    case "delay":
      return { type: node.type, seconds: node.seconds };
    case "condition":
      return { type: node.type, join: node.join, checks: node.checks, raw: node.raw };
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
      return { id, pos, type, channelId: trigger === "message_keyword" ? EVENT_CHANNEL : null, text: "" };
    case "add_role":
    case "remove_role":
      return { id, pos, type, roleId: null };
    case "log":
      return { id, pos, type, text: "" };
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
    if (node.type === "send_message") {
      return node.channelId === EVENT_CHANNEL && kind !== "message_keyword" ? { ...node, channelId: null } : node;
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
    case "member_join":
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
  if (node.action === "send_message") return { id, pos, type: "send_message", channelId: node.channel_id, text: node.text };
  if (node.action === "log") return { id, pos, type: "log", text: node.text };

  return { id, pos, type: node.action, roleId: node.role_id };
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
    case "member_join":
      return { kind: "member_join" };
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
        return { id, type: "action", action: "log", text: node.text.trim(), next, ...at };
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
  add_role: "Give role",
  remove_role: "Remove role",
  log: "Write to log",
  delay: "Wait",
  condition: "Condition",
};

/** The order the palette lists the blocks in. */
export const BLOCK_TYPES: readonly BlockType[] = ["condition", "send_message", "add_role", "remove_role", "log", "delay"];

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
    case "add_role":
    case "remove_role":
      return node.roleId === null ? "Pick a role" : (names.roles.get(node.roleId) ?? "Unknown role");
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

function blockProblems(node: FlowNode, trigger: TriggerDraft): string[] {
  switch (node.type) {
    case "send_message": {
      const problems: string[] = [];

      if (!node.channelId) problems.push("Pick a channel.");
      if (node.text.trim() === "" || node.text.trim().length > 500) problems.push("Write the message (500 characters at most).");

      return problems;
    }
    case "add_role":
    case "remove_role":
      if (trigger.kind === "schedule") return ["A schedule has no member: it cannot give or remove roles."];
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
