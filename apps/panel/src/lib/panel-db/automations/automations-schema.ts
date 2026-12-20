/** Shape returned by `panel_automations` and its validation (no I/O). */
import {
  EMBED_CATEGORIES,
  EMBED_THUMBNAILS,
  EMBED_TONES,
  TRIGGER_KINDS,
  type Comparison,
  type EmbedCategory,
  type EmbedThumbnail,
  type EmbedTone,
  type Expr,
  type Graph,
  type GraphNode,
  type KeywordMatch,
  type Position,
  type Trigger,
  type TriggerKind,
} from "@/lib/automation/graph";
import { parseDirectory } from "../tools/tools-schema";
import type { Directory } from "../tools/tools-schema";

export type AutomationItem = Readonly<{
  id: string;
  name: string;
  enabled: boolean;
  triggerKind: TriggerKind;
  graph: Graph;
  runCount: number;
  lastRunAt: string | null;
  updatedAt: string;
}>;

export type AutomationLimits = Readonly<{
  maxAutomations: number;
  maxNodes: number;
  maxDepth: number;
  maxDelays: number;
  minDelaySeconds: number;
  maxDelaySeconds: number;
  maxPendingRuns: number;
}>;

export type Automations = Directory &
  Readonly<{
    limits: AutomationLimits;
    pendingRuns: number;
    items: readonly AutomationItem[];
    recentLogs: readonly Readonly<{ at: string; automation: string; text: string }>[];
  }>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const isLink = (value: unknown): value is string | null => value === null || typeof value === "string";
const KINDS: readonly string[] = TRIGGER_KINDS;
const COMPARISONS: readonly string[] = ["eq", "neq", "gt", "gte", "lt", "lte", "contains", "has", "not_has"];
const MATCHES: readonly string[] = ["contains", "exact", "starts"];

function list<T>(value: unknown, row: (item: unknown) => T | null): T[] | null {
  if (!Array.isArray(value)) return null;

  const items: T[] = [];

  for (const entry of value) {
    const parsed = row(entry);

    if (parsed === null) return null;

    items.push(parsed);
  }

  return items;
}

function parseExpr(value: unknown): Expr | null {
  if (!isObject(value)) return null;

  if (value.op === "and" || value.op === "or") {
    const args = list(value.args, parseExpr);

    return args ? { op: value.op, args } : null;
  }

  if (value.op === "not") {
    const arg = parseExpr(value.arg);

    return arg ? { op: "not", arg } : null;
  }

  return value.op === "cmp" &&
    typeof value.field === "string" &&
    typeof value.cmp === "string" &&
    COMPARISONS.includes(value.cmp) &&
    (typeof value.value === "string" || typeof value.value === "number")
    ? { op: "cmp", field: value.field, cmp: value.cmp as Comparison, value: value.value }
    : null;
}

function parseTrigger(value: unknown): Trigger | null {
  if (!isObject(value) || typeof value.kind !== "string") return null;

  switch (value.kind) {
    case "member_join":
      return { kind: "member_join" };
    case "message_keyword":
      return Array.isArray(value.keywords) &&
        value.keywords.every((word) => typeof word === "string") &&
        typeof value.match === "string" &&
        MATCHES.includes(value.match) &&
        isLink(value.channel_id)
        ? {
            kind: "message_keyword",
            keywords: value.keywords as string[],
            match: value.match as KeywordMatch,
            channel_id: value.channel_id,
          }
        : null;
    case "member_role_added":
      return typeof value.role_id === "string" ? { kind: "member_role_added", role_id: value.role_id } : null;
    case "schedule":
      return isCount(value.every_minutes) ? { kind: "schedule", every_minutes: value.every_minutes } : null;
    case "voice_join":
    case "voice_leave":
      return isLink(value.channel_id) ? { kind: value.kind, channel_id: value.channel_id } : null;
    case "reaction_add":
      return isLink(value.channel_id) && isLink(value.emoji)
        ? { kind: "reaction_add", emoji: value.emoji, channel_id: value.channel_id }
        : null;
    case "member_leave":
    case "member_ban":
    case "level_up":
    case "quest_completed":
    case "job_level_up":
    case "casino_win":
    case "shop_purchase":
      return { kind: value.kind };
    default:
      return null;
  }
}

const isCoordinate = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A position is optional: a graph saved before the canvas existed has none (the editor then lays it out). */
function parsePosition(value: unknown): Position | null {
  return isObject(value) && isCoordinate(value.x) && isCoordinate(value.y) ? { x: value.x, y: value.y } : null;
}

function parseNode(value: unknown): GraphNode | null {
  const node = parseBareNode(value);

  if (!node || !isObject(value)) return null;

  const at = parsePosition(value);

  return at ? { ...node, ...at } : node;
}

function parseBareNode(value: unknown): GraphNode | null {
  if (!isObject(value) || typeof value.id !== "string") return null;

  const id = value.id;

  if (value.type === "condition") {
    const expr = parseExpr(value.expr);

    return expr && isLink(value.then) && isLink(value.else) ? { id, type: "condition", expr, then: value.then, else: value.else } : null;
  }

  if (!isLink(value.next)) return null;

  const next = value.next;

  if (value.type === "delay") return isCount(value.seconds) ? { id, type: "delay", seconds: value.seconds, next } : null;

  if (value.type !== "action") return null;

  if (value.action === "send_message") {
    return typeof value.channel_id === "string" && typeof value.text === "string"
      ? { id, type: "action", action: "send_message", channel_id: value.channel_id, text: value.text, next }
      : null;
  }

  if (value.action === "add_role" || value.action === "remove_role") {
    return typeof value.role_id === "string" ? { id, type: "action", action: value.action, role_id: value.role_id, next } : null;
  }

  const text = typeof value.text === "string" ? value.text : null;

  switch (value.action) {
    case "log":
    case "send_dm":
      return text === null ? null : { id, type: "action", action: value.action, text, next };
    case "send_embed":
      return typeof value.channel_id === "string" &&
        text !== null &&
        isLink(value.title) &&
        isLink(value.footer) &&
        typeof value.category === "string" &&
        (EMBED_CATEGORIES as readonly string[]).includes(value.category) &&
        (value.tone === null || value.tone === undefined || (EMBED_TONES as readonly string[]).includes(String(value.tone))) &&
        (value.thumbnail === null ||
          value.thumbnail === undefined ||
          (EMBED_THUMBNAILS as readonly string[]).includes(String(value.thumbnail)))
        ? {
            id,
            type: "action",
            action: "send_embed",
            channel_id: value.channel_id,
            title: value.title,
            text,
            footer: value.footer,
            category: value.category as EmbedCategory,
            tone: (value.tone ?? null) as EmbedTone | null,
            thumbnail: (value.thumbnail ?? null) as EmbedThumbnail | null,
            next,
          }
        : null;
    case "add_reaction":
      return typeof value.emoji === "string" ? { id, type: "action", action: "add_reaction", emoji: value.emoji, next } : null;
    case "pin_message":
      return { id, type: "action", action: "pin_message", next };
    case "create_thread":
      return typeof value.name === "string" ? { id, type: "action", action: "create_thread", name: value.name, next } : null;
    case "rename_channel":
      return typeof value.channel_id === "string" && typeof value.name === "string"
        ? { id, type: "action", action: "rename_channel", channel_id: value.channel_id, name: value.name, next }
        : null;
    case "webhook_post":
      return typeof value.channel_id === "string" && typeof value.username === "string" && text !== null
        ? { id, type: "action", action: "webhook_post", channel_id: value.channel_id, username: value.username, text, next }
        : null;
    case "set_nickname":
      return typeof value.nickname === "string" ? { id, type: "action", action: "set_nickname", nickname: value.nickname, next } : null;
    case "give_coins":
      return isCount(value.amount) && typeof value.reason === "string"
        ? { id, type: "action", action: "give_coins", amount: value.amount, reason: value.reason, next }
        : null;
    default:
      return null;
  }
}

export function parseGraph(value: unknown): Graph | null {
  if (!isObject(value) || !isLink(value.start)) return null;

  const trigger = parseTrigger(value.trigger);
  const nodes = list(value.nodes, parseNode);

  const triggerPos = parsePosition(value.trigger_pos);

  return trigger && nodes ? { trigger, start: value.start, nodes, ...(triggerPos ? { trigger_pos: triggerPos } : {}) } : null;
}

function parseLimits(value: unknown): AutomationLimits | null {
  if (!isObject(value)) return null;

  const { max_automations, max_nodes, max_depth, max_delays, min_delay_seconds, max_delay_seconds, max_pending_runs } = value;

  return isCount(max_automations) &&
    isCount(max_nodes) &&
    isCount(max_depth) &&
    isCount(max_delays) &&
    isCount(min_delay_seconds) &&
    isCount(max_delay_seconds) &&
    isCount(max_pending_runs)
    ? {
        maxAutomations: max_automations,
        maxNodes: max_nodes,
        maxDepth: max_depth,
        maxDelays: max_delays,
        minDelaySeconds: min_delay_seconds,
        maxDelaySeconds: max_delay_seconds,
        maxPendingRuns: max_pending_runs,
      }
    : null;
}

export function parseAutomations(value: unknown): Automations | null {
  if (!isObject(value)) return null;

  const directory = parseDirectory(value);
  const limits = parseLimits(value.limits);
  const items = list(value.items, (item): AutomationItem | null => {
    if (!isObject(item)) return null;

    const graph = parseGraph(item.graph);

    return typeof item.id === "string" &&
      typeof item.name === "string" &&
      typeof item.enabled === "boolean" &&
      typeof item.trigger_kind === "string" &&
      KINDS.includes(item.trigger_kind) &&
      graph &&
      isCount(item.run_count) &&
      (item.last_run_at === null || typeof item.last_run_at === "string") &&
      typeof item.updated_at === "string"
      ? {
          id: item.id,
          name: item.name,
          enabled: item.enabled,
          triggerKind: item.trigger_kind as TriggerKind,
          graph,
          runCount: item.run_count,
          lastRunAt: item.last_run_at,
          updatedAt: item.updated_at,
        }
      : null;
  });
  const recentLogs = list(value.recent_logs, (item) =>
    isObject(item) && typeof item.at === "string" && typeof item.text === "string"
      ? { at: item.at, automation: typeof item.automation === "string" ? item.automation : "", text: item.text }
      : null,
  );

  if (!directory || !limits || !items || !recentLogs || !isCount(value.pending_runs)) return null;

  return { ...directory, limits, pendingRuns: value.pending_runs, items, recentLogs };
}
