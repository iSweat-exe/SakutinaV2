import {
  TRIGGER_FIELDS,
  TRIGGER_KINDS,
  type Comparison,
  type Expr,
  type FieldValue,
  type Fields,
  type Graph,
  type GraphNode,
  type KeywordMatch,
  type Trigger,
  type TriggerKind,
} from "./automation-types.ts";

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const integer = (value: unknown): number | null => (typeof value === "number" && Number.isSafeInteger(value) ? value : null);
const link = (value: unknown): string | null | undefined =>
  value === null || value === undefined ? null : typeof value === "string" ? value : undefined;

const COMPARISONS: ReadonlySet<string> = new Set(["eq", "neq", "gt", "gte", "lt", "lte", "contains", "has", "not_has"]);
const KEYWORD_MATCHES: ReadonlySet<string> = new Set(["contains", "exact", "starts"]);

function parseTrigger(value: unknown): Trigger | null {
  if (!isObject(value)) {
    return null;
  }

  switch (value.kind) {
    case "member_join":
      return { kind: "member_join" };
    case "message_keyword": {
      const channelId = link(value.channel_id);

      if (
        !Array.isArray(value.keywords) ||
        !value.keywords.every((keyword) => typeof keyword === "string") ||
        typeof value.match !== "string" ||
        !KEYWORD_MATCHES.has(value.match) ||
        channelId === undefined
      ) {
        return null;
      }

      return { kind: "message_keyword", keywords: value.keywords as string[], match: value.match as KeywordMatch, channelId };
    }
    case "member_role_added": {
      const roleId = text(value.role_id);

      return roleId ? { kind: "member_role_added", roleId } : null;
    }
    case "schedule": {
      const everyMinutes = integer(value.every_minutes);

      return everyMinutes ? { kind: "schedule", everyMinutes } : null;
    }
    default:
      return null;
  }
}

function parseExpr(value: unknown, depth: number): Expr | null {
  if (!isObject(value) || depth > 3) {
    return null;
  }

  if (value.op === "and" || value.op === "or") {
    if (!Array.isArray(value.args)) {
      return null;
    }

    const args = value.args.map((arg) => parseExpr(arg, depth + 1));

    return args.every((arg): arg is Expr => arg !== null) ? { op: value.op, args } : null;
  }

  if (value.op === "not") {
    const arg = parseExpr(value.arg, depth + 1);

    return arg ? { op: "not", arg } : null;
  }

  if (
    value.op === "cmp" &&
    typeof value.field === "string" &&
    typeof value.cmp === "string" &&
    COMPARISONS.has(value.cmp) &&
    (typeof value.value === "string" || typeof value.value === "number")
  ) {
    return { op: "cmp", field: value.field, cmp: value.cmp as Comparison, value: value.value };
  }

  return null;
}

function parseNode(value: unknown): GraphNode | null {
  if (!isObject(value) || typeof value.id !== "string") {
    return null;
  }

  const id = value.id;

  if (value.type === "condition") {
    const expr = parseExpr(value.expr, 1);
    const then = link(value.then);
    const otherwise = link(value.else);

    return expr && then !== undefined && otherwise !== undefined ? { id, type: "condition", expr, then, else: otherwise } : null;
  }

  const next = link(value.next);

  if (next === undefined) {
    return null;
  }

  if (value.type === "delay") {
    const seconds = integer(value.seconds);

    return seconds ? { id, type: "delay", seconds, next } : null;
  }

  if (value.type !== "action") {
    return null;
  }

  switch (value.action) {
    case "send_message": {
      const channelId = text(value.channel_id);
      const body = text(value.text);

      return channelId && body ? { id, type: "action", next, action: "send_message", channelId, text: body } : null;
    }
    case "add_role":
    case "remove_role": {
      const roleId = text(value.role_id);

      return roleId ? { id, type: "action", next, action: value.action, roleId } : null;
    }
    case "log": {
      const body = text(value.text);

      return body ? { id, type: "action", next, action: "log", text: body } : null;
    }
    default:
      return null;
  }
}

/**
 * Lit le graphe tel que la base l'a écrit (`automation_clean_graph`). Le graphe a déjà été validé : cette lecture ne sert qu'à ne
 * jamais exécuter une forme inattendue (ligne écrite à la main, version future) ; elle renvoie `null` plutôt que de deviner.
 */
export function parseGraph(value: unknown): Graph | null {
  if (!isObject(value) || !Array.isArray(value.nodes)) {
    return null;
  }

  const trigger = parseTrigger(value.trigger);
  const start = link(value.start);
  const nodes = value.nodes.map(parseNode);

  if (!trigger || start === undefined || !nodes.every((node): node is GraphNode => node !== null)) {
    return null;
  }

  const ids = new Set(nodes.map((node) => node.id));
  const targets = nodes.flatMap((node) => (node.type === "condition" ? [node.then, node.else] : [node.next]));

  if (ids.size !== nodes.length || (start !== null && !ids.has(start)) || targets.some((target) => target !== null && !ids.has(target))) {
    return null;
  }

  return { trigger, start, nodes };
}

export const isTriggerKind = (value: unknown): value is TriggerKind => (TRIGGER_KINDS as readonly string[]).includes(String(value));

/** Les champs que ce déclencheur fournit aux conditions. */
export const fieldsOf = (kind: TriggerKind): readonly string[] => Object.keys(TRIGGER_FIELDS[kind]);

export function isFieldValue(value: unknown): value is FieldValue {
  return (
    typeof value === "string" || typeof value === "number" || (Array.isArray(value) && value.every((item) => typeof item === "string"))
  );
}

/** Les champs d'une exécution en attente, relus depuis la base : tout ce qui n'a pas la forme attendue est écarté. */
export function parseFields(value: unknown): Fields {
  if (!isObject(value)) {
    return {};
  }

  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, FieldValue] => isFieldValue(entry[1])));
}
