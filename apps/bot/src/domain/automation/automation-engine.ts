import { AUTOMATION_LIMITS, type Action, type Expr, type Fields, type Graph, type KeywordMatch, type Trigger } from "./automation-types.ts";

/** Compare sans tenir compte de la casse ni des espaces en trop (même règle que les réponses automatiques). */
const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, " ").trim();

/** Évalue une condition sur les champs de l'événement. Un champ absent ou d'un autre type ne correspond jamais. */
export function evaluate(expr: Expr, fields: Fields): boolean {
  switch (expr.op) {
    case "and":
      return expr.args.every((arg) => evaluate(arg, fields));
    case "or":
      return expr.args.some((arg) => evaluate(arg, fields));
    case "not":
      return !evaluate(expr.arg, fields);
    case "cmp":
      return compare(fields[expr.field], expr.cmp, expr.value);
  }
}

function compare(actual: Fields[string] | undefined, cmp: string, expected: string | number): boolean {
  if (typeof actual === "number" && typeof expected === "number") {
    switch (cmp) {
      case "eq":
        return actual === expected;
      case "neq":
        return actual !== expected;
      case "gt":
        return actual > expected;
      case "gte":
        return actual >= expected;
      case "lt":
        return actual < expected;
      case "lte":
        return actual <= expected;
      default:
        return false;
    }
  }

  if (typeof actual === "string" && typeof expected === "string") {
    const left = normalize(actual);
    const right = normalize(expected);

    switch (cmp) {
      case "eq":
        return left === right;
      case "neq":
        return left !== right;
      case "contains":
        return left.includes(right);
      default:
        return false;
    }
  }

  if (Array.isArray(actual) && typeof expected === "string") {
    const has = actual.includes(expected);

    return cmp === "has" ? has : cmp === "not_has" ? !has : false;
  }

  return false;
}

export type Plan = Readonly<{
  /** Les actions à faire, dans l'ordre, jusqu'au prochain délai. */
  effects: readonly Action[];
  /** Le nœud à reprendre et dans combien de secondes, si le flux a rencontré un délai suivi d'un nœud. */
  resume: Readonly<{ nodeId: string; seconds: number }> | null;
}>;

/**
 * Parcourt le graphe depuis `from` (le départ par défaut) : une condition choisit sa branche, une action s'ajoute au plan, un délai
 * l'arrête et dit où reprendre. Le parcours est borné par le nombre de nœuds : même un graphe écrit à la main avec un cycle s'arrête.
 */
export function plan(graph: Graph, fields: Fields, from: string | null = graph.start): Plan {
  const byId = new Map(graph.nodes.map((node) => [node.id, node]));
  const effects: Action[] = [];
  const visited = new Set<string>();
  let current = from;

  while (current !== null && visited.size < AUTOMATION_LIMITS.nodes) {
    const node = byId.get(current);

    if (!node || visited.has(node.id)) {
      break;
    }

    visited.add(node.id);

    if (node.type === "condition") {
      current = evaluate(node.expr, fields) ? node.then : node.else;
    } else if (node.type === "delay") {
      return { effects, resume: node.next === null ? null : { nodeId: node.next, seconds: node.seconds } };
    } else {
      effects.push(effectOf(node));
      current = node.next;
    }
  }

  return { effects, resume: null };
}

function effectOf(node: Extract<Graph["nodes"][number], { type: "action" }>): Action {
  switch (node.action) {
    case "send_message":
      return { action: "send_message", channelId: node.channelId, text: node.text };
    case "add_role":
      return { action: "add_role", roleId: node.roleId };
    case "remove_role":
      return { action: "remove_role", roleId: node.roleId };
    case "log":
      return { action: "log", text: node.text };
  }
}

/**
 * Les champs d'un message qui correspondent au déclencheur, ou `null`. Le texte du message sert à comparer puis disparaît : seul
 * le mot qui a correspondu (écrit par l'administrateur) est gardé.
 */
export function matchKeyword(trigger: Trigger, channelId: string, content: string): string | null {
  if (trigger.kind !== "message_keyword" || (trigger.channelId !== null && trigger.channelId !== channelId)) {
    return null;
  }

  const text = normalize(content);

  return trigger.keywords.find((keyword) => matchesWord(trigger.match, text, normalize(keyword))) ?? null;
}

function matchesWord(match: KeywordMatch, text: string, keyword: string): boolean {
  if (keyword === "") {
    return false;
  }

  switch (match) {
    case "exact":
      return text === keyword;
    case "starts":
      return text.startsWith(keyword);
    case "contains":
      return text.includes(keyword);
  }
}
