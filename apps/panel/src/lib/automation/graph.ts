/**
 * What an automation is, as the panel sees it (no I/O, safe for client components). The graph is kept exactly as the database
 * stores it (`automation_clean_graph`); the editor works on a simpler tree (`AutomationDraft`) that converts both ways. The
 * database is the one that validates: the checks here only spare the user a refused save.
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

export type GraphNode =
  | Readonly<{ id: string; type: "condition"; expr: Expr; then: string | null; else: string | null }>
  | Readonly<{ id: string; type: "delay"; seconds: number; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "send_message"; channel_id: string; text: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "add_role" | "remove_role"; role_id: string; next: string | null }>
  | Readonly<{ id: string; type: "action"; action: "log"; text: string; next: string | null }>;

export type Graph = Readonly<{ trigger: Trigger; start: string | null; nodes: readonly GraphNode[] }>;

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

// ---------------------------------------------------------------- the editor's tree

export type CheckDraft = Readonly<{ key: string; negate: boolean; field: string; cmp: Comparison; value: string }>;

export type StepDraft = Readonly<{ key: string }> &
  (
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
        then: readonly StepDraft[];
        otherwise: readonly StepDraft[];
      }>
  );

export type StepType = StepDraft["type"];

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
  steps: readonly StepDraft[];
}>;

export const emptyTrigger = (kind: TriggerKind = "member_join"): TriggerDraft => ({
  kind,
  keywords: "",
  match: "contains",
  channelId: null,
  roleId: null,
  everyMinutes: 60,
});

export function newStep(type: StepType, key: string, trigger: TriggerKind): StepDraft {
  switch (type) {
    case "send_message":
      return { key, type, channelId: trigger === "message_keyword" ? EVENT_CHANNEL : null, text: "" };
    case "add_role":
    case "remove_role":
      return { key, type, roleId: null };
    case "log":
      return { key, type, text: "" };
    case "delay":
      return { key, type, seconds: 60 };
    case "condition": {
      const first = FIELDS[trigger][0]!;

      return {
        key,
        type,
        join: "and",
        checks: [{ key: `${key}-c`, negate: false, field: first.name, cmp: COMPARISONS[first.kind][0]!.value, value: "" }],
        raw: null,
        then: [],
        otherwise: [],
      };
    }
  }
}

export function newAutomation(key: string): AutomationDraft {
  return {
    id: null,
    name: "",
    enabled: false,
    trigger: emptyTrigger(),
    steps: [{ key, type: "send_message", channelId: null, text: "Welcome {user} to {server}!" }],
  };
}

/** Changing the trigger changes the fields a condition can read and where a message can go: move what no longer fits to a valid default. */
export function retarget(draft: AutomationDraft, kind: TriggerKind): AutomationDraft {
  const fix = (steps: readonly StepDraft[]): StepDraft[] =>
    steps.map((step) => {
      if (step.type === "send_message") {
        return step.channelId === EVENT_CHANNEL && kind !== "message_keyword" ? { ...step, channelId: null } : step;
      }

      if (step.type !== "condition") {
        return step;
      }

      const checks = step.checks.map((check) => {
        if (fieldOf(kind, check.field)) {
          return check;
        }

        const first = FIELDS[kind][0]!;

        return { ...check, field: first.name, cmp: COMPARISONS[first.kind][0]!.value, value: "" };
      });

      return { ...step, checks, raw: null, then: fix(step.then), otherwise: fix(step.otherwise) };
    });

  return { ...draft, trigger: { ...emptyTrigger(kind), everyMinutes: draft.trigger.everyMinutes }, steps: fix(draft.steps) };
}

// ---------------------------------------------------------------- graph -> tree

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

/** Reads a stored graph into the editor's tree. A node reached by two branches is shown once per branch (the tree has no joins). */
export function stepsOf(graph: Graph): StepDraft[] {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  let counter = 0;

  const walk = (from: string | null, seen: ReadonlySet<string>): StepDraft[] => {
    const steps: StepDraft[] = [];
    let current = from;
    const path = new Set(seen);

    while (current !== null && !path.has(current)) {
      const node = byId.get(current);

      if (!node) {
        break;
      }

      path.add(node.id);
      counter += 1;
      const key = `s${counter}`;

      if (node.type === "condition") {
        const form = formOf(node.expr, key);

        steps.push({
          key,
          type: "condition",
          join: form?.join ?? "and",
          checks: form?.checks ?? [],
          raw: form ? null : node.expr,
          then: walk(node.then, path),
          otherwise: walk(node.else, path),
        });

        break;
      }

      if (node.type === "delay") {
        steps.push({ key, type: "delay", seconds: node.seconds });
      } else if (node.action === "send_message") {
        steps.push({ key, type: "send_message", channelId: node.channel_id, text: node.text });
      } else if (node.action === "log") {
        steps.push({ key, type: "log", text: node.text });
      } else {
        steps.push({ key, type: node.action, roleId: node.role_id });
      }

      current = node.next;
    }

    return steps;
  };

  return walk(graph.start, new Set());
}

// ---------------------------------------------------------------- tree -> graph

const KEYWORD_SPLIT = /[,\n]/;

export const keywordsOf = (text: string): string[] =>
  [...new Set(text.split(KEYWORD_SPLIT).map((keyword) => keyword.trim().toLowerCase()))].filter((keyword) => keyword !== "");

function triggerOf(draft: TriggerDraft): Trigger {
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

function exprOf(step: Extract<StepDraft, { type: "condition" }>, trigger: TriggerKind): Expr {
  if (step.raw) {
    return step.raw;
  }

  const items = step.checks.map((check): Expr => {
    const kind = fieldOf(trigger, check.field)?.kind;
    const cmp: Expr = {
      op: "cmp",
      field: check.field,
      cmp: check.cmp,
      value: kind === "number" ? Number(check.value) : check.value.trim(),
    };

    return check.negate ? { op: "not", arg: cmp } : cmp;
  });

  return items.length === 1 ? items[0]! : { op: step.join, args: items };
}

/**
 * Writes the tree as the graph the database expects: nodes `n1`, `n2`…, each linked to the next of its sequence. A condition ends
 * its sequence: what follows it lives in its two branches.
 */
export function graphOf(draft: AutomationDraft): Graph {
  const nodes: GraphNode[] = [];
  let counter = 0;

  const emit = (steps: readonly StepDraft[]): string | null => {
    const ids = steps.map(() => `n${(counter += 1)}`);

    steps.forEach((step, index) => {
      const id = ids[index]!;
      const next = ids[index + 1] ?? null;

      switch (step.type) {
        case "send_message":
          nodes.push({ id, type: "action", action: "send_message", channel_id: step.channelId ?? "", text: step.text.trim(), next });
          break;
        case "add_role":
        case "remove_role":
          nodes.push({ id, type: "action", action: step.type, role_id: step.roleId ?? "", next });
          break;
        case "log":
          nodes.push({ id, type: "action", action: "log", text: step.text.trim(), next });
          break;
        case "delay":
          nodes.push({ id, type: "delay", seconds: step.seconds, next });
          break;
        case "condition": {
          // The node goes in before its branches so the list reads top to bottom.
          const at = nodes.length;
          const then = emit(step.then);
          const otherwise = emit(step.otherwise);

          nodes.splice(at, 0, { id, type: "condition", expr: exprOf(step, draft.trigger.kind), then, else: otherwise });
        }
      }
    });

    return ids[0] ?? null;
  };

  const start = emit(draft.steps);

  return { trigger: triggerOf(draft.trigger), start, nodes };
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

// ---------------------------------------------------------------- checks before saving

export const countSteps = (steps: readonly StepDraft[]): number =>
  steps.reduce((total, step) => total + 1 + (step.type === "condition" ? countSteps(step.then) + countSteps(step.otherwise) : 0), 0);

const pathLength = (steps: readonly StepDraft[]): number =>
  steps.reduce(
    (total, step) => total + 1 + (step.type === "condition" ? Math.max(pathLength(step.then), pathLength(step.otherwise)) : 0),
    0,
  );

function flat(steps: readonly StepDraft[]): StepDraft[] {
  return steps.flatMap((step) => (step.type === "condition" ? [step, ...flat(step.then), ...flat(step.otherwise)] : [step]));
}

const isInteger = (value: string) => /^-?\d{1,9}$/.test(value.trim());

/** What would make the database refuse this automation, in plain words (empty when it is ready to save). */
export function problemsOf(draft: AutomationDraft): string[] {
  const problems: string[] = [];
  const { trigger } = draft;
  const all = flat(draft.steps);

  if (draft.name.trim() === "" || draft.name.trim().length > 60) problems.push("Give the automation a name (60 characters at most).");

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

  if (!all.some((step) => step.type !== "condition" && step.type !== "delay")) problems.push("Add at least one action.");
  if (countSteps(draft.steps) > LIMITS.nodes) problems.push(`An automation has ${LIMITS.nodes} blocks at most.`);
  if (pathLength(draft.steps) > LIMITS.pathLength) problems.push(`A single path has ${LIMITS.pathLength} blocks at most.`);

  const delays = all.filter((step): step is Extract<StepDraft, { type: "delay" }> => step.type === "delay");

  if (
    delays.length > LIMITS.delays ||
    delays.some((step) => !Number.isInteger(step.seconds) || step.seconds < LIMITS.minDelaySeconds) ||
    delays.reduce((sum, step) => sum + step.seconds, 0) > LIMITS.maxDelaySeconds
  ) {
    problems.push("Up to 3 delays of 10 seconds or more, 6 hours in total.");
  }

  for (const step of all) {
    if (step.type === "send_message") {
      if (!step.channelId) problems.push("Pick a channel for each message.");
      if (step.text.trim() === "" || step.text.trim().length > 500) problems.push("Each message needs some text (500 characters).");
    } else if ((step.type === "add_role" || step.type === "remove_role") && (!step.roleId || trigger.kind === "schedule")) {
      problems.push(
        trigger.kind === "schedule" ? "A schedule has no member: it cannot give or remove roles." : "Pick a role for each role block.",
      );
    } else if (step.type === "log" && (step.text.trim() === "" || step.text.trim().length > 200)) {
      problems.push("Each log line needs some text (200 characters).");
    } else if (step.type === "condition" && !step.raw) {
      if (step.checks.length === 0 || step.checks.length > LIMITS.checks) problems.push("A condition has 1 to 4 checks.");

      for (const check of step.checks) {
        const field = fieldOf(trigger.kind, check.field);

        if (!field || check.value.trim() === "" || (field.kind === "number" && !isInteger(check.value))) {
          problems.push("Fill in every check of every condition (numbers must be whole).");
        }
      }
    }
  }

  if (
    trigger.kind === "member_role_added" &&
    all.some((step) => step.type === "add_role" && step.roleId !== null && step.roleId === trigger.roleId)
  ) {
    problems.push("Giving the role that fires the automation would loop.");
  }

  return [...new Set(problems)];
}
