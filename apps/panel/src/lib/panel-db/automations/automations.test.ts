import { describe, expect, test } from "bun:test";
import { parseAutomations, parseGraph } from "./automations-schema";

const directory = {
  text_channels: [{ id: "c1", name: "welcome", category: null }],
  roles: [{ id: "r1", name: "Member", color: 255, assignable: true }],
  categories: [],
};

const graph = {
  trigger: { kind: "message_keyword", keywords: ["faq"], match: "contains", channel_id: null },
  start: "if",
  nodes: [
    {
      id: "if",
      type: "condition",
      expr: { op: "not", arg: { op: "cmp", field: "message_length", cmp: "gt", value: 500 } },
      then: "wait",
      else: null,
    },
    { id: "wait", type: "delay", seconds: 30, next: "say" },
    { id: "say", type: "action", action: "send_message", channel_id: "event", text: "See {channel}", next: "role" },
    { id: "role", type: "action", action: "add_role", role_id: "r1", next: "log" },
    { id: "log", type: "action", action: "log", text: "done", next: null },
  ],
};

const response = {
  ...directory,
  limits: {
    max_automations: 25,
    max_nodes: 20,
    max_depth: 12,
    max_delays: 3,
    min_delay_seconds: 10,
    max_delay_seconds: 21600,
    max_pending_runs: 200,
  },
  pending_runs: 2,
  items: [
    {
      id: "a1",
      name: "FAQ",
      enabled: true,
      trigger_kind: "message_keyword",
      graph,
      run_count: 4,
      last_run_at: "2026-12-19T10:00:00Z",
      updated_at: "2026-12-19T09:00:00Z",
    },
  ],
  recent_logs: [{ at: "2026-12-19T10:00:00Z", automation: "FAQ", text: "done" }],
};

describe("parseAutomations", () => {
  test("reads the function's answer with its limits, graph and directory", () => {
    const parsed = parseAutomations(response);

    expect(parsed).toMatchObject({
      pendingRuns: 2,
      limits: { maxAutomations: 25, maxDelaySeconds: 21600 },
      channels: [{ id: "c1" }],
      roles: [{ id: "r1" }],
      recentLogs: [{ automation: "FAQ", text: "done" }],
    });
    expect(parsed?.items[0]).toMatchObject({ id: "a1", triggerKind: "message_keyword", runCount: 4, lastRunAt: "2026-12-19T10:00:00Z" });
    expect(parsed?.items[0]?.graph.nodes).toHaveLength(5);
  });

  test("refuses anything that does not have the expected shape", () => {
    const broken = (change: (value: typeof response) => unknown) => parseAutomations(change(structuredClone(response)));

    expect(parseAutomations(null)).toBeNull();
    expect(parseAutomations({})).toBeNull();
    expect(broken((r) => ({ ...r, limits: { ...r.limits, max_nodes: "20" } }))).toBeNull();
    expect(broken((r) => ({ ...r, pending_runs: -1 }))).toBeNull();
    expect(broken((r) => ({ ...r, items: [{ ...r.items[0], trigger_kind: "ban_member" }] }))).toBeNull();
    expect(broken((r) => ({ ...r, items: [{ ...r.items[0], enabled: "yes" }] }))).toBeNull();
    expect(
      broken((r) => ({
        ...r,
        items: [{ ...r.items[0], graph: { ...graph, nodes: [{ id: "x", type: "action", action: "ban", next: null }] } }],
      })),
    ).toBeNull();
    expect(broken((r) => ({ ...r, recent_logs: [{ at: 1 }] }))).toBeNull();
  });
});

describe("parseGraph (new triggers and blocks)", () => {
  const node = (patch: Record<string, unknown>) => ({ id: "n1", type: "action", next: null, ...patch });
  const read = (trigger: Record<string, unknown>, nodes: unknown[]) => parseGraph({ trigger, start: nodes.length ? "n1" : null, nodes });

  test("reads every new trigger", () => {
    for (const kind of ["member_leave", "member_ban", "level_up", "quest_completed", "job_level_up", "casino_win", "shop_purchase"]) {
      expect(read({ kind }, [])?.trigger.kind).toBe(kind);
    }

    expect(read({ kind: "voice_join", channel_id: null }, [])?.trigger).toEqual({ kind: "voice_join", channel_id: null });
    expect(read({ kind: "reaction_add", emoji: "⭐", channel_id: "c1" }, [])?.trigger).toEqual({
      kind: "reaction_add",
      emoji: "⭐",
      channel_id: "c1",
    });
    expect(read({ kind: "voice_leave" }, [])).toBeNull();
    expect(read({ kind: "reaction_add", emoji: 3, channel_id: null }, [])).toBeNull();
  });

  test("reads every new block and refuses an incomplete one", () => {
    const embed = {
      action: "send_embed",
      channel_id: "dm",
      title: null,
      text: "x",
      footer: null,
      category: "profile",
      tone: null,
      thumbnail: "avatar",
    };

    expect(read({ kind: "level_up" }, [node(embed)])?.nodes[0]).toMatchObject({ action: "send_embed", thumbnail: "avatar", tone: null });
    expect(read({ kind: "level_up" }, [node({ ...embed, category: "rainbow" })])).toBeNull();

    for (const fields of [
      { action: "send_dm", text: "x" },
      { action: "add_reaction", emoji: "🎉" },
      { action: "pin_message" },
      { action: "create_thread", name: "t" },
      { action: "rename_channel", channel_id: "c1", name: "n" },
      { action: "webhook_post", channel_id: "c1", username: "u", text: "x" },
      { action: "set_nickname", nickname: "n" },
      { action: "give_coins", amount: 5, reason: "r" },
    ]) {
      expect(read({ kind: "reaction_add", emoji: null, channel_id: null }, [node(fields)])?.nodes[0]).toMatchObject(fields);
    }

    expect(read({ kind: "level_up" }, [node({ action: "give_coins", amount: "5", reason: "r" })])).toBeNull();
    expect(read({ kind: "level_up" }, [node({ action: "teleport" })])).toBeNull();
  });
});

describe("parseGraph", () => {
  test("accepts the four triggers and an empty draft", () => {
    for (const trigger of [
      { kind: "member_join" },
      { kind: "member_role_added", role_id: "r1" },
      { kind: "schedule", every_minutes: 60 },
    ]) {
      expect(parseGraph({ trigger, start: null, nodes: [] })?.trigger.kind).toBe(trigger.kind);
    }
  });

  test("refuses a bad trigger, a bad node or a bad link", () => {
    expect(parseGraph({ trigger: { kind: "schedule" }, start: null, nodes: [] })).toBeNull();
    expect(parseGraph({ trigger: { kind: "member_join" }, start: 1, nodes: [] })).toBeNull();
    expect(
      parseGraph({ trigger: { kind: "member_join" }, start: null, nodes: [{ id: "a", type: "delay", seconds: "5", next: null }] }),
    ).toBeNull();
  });

  test("reads the block positions when there are some, and tolerates a graph saved without them", () => {
    const placed = parseGraph({
      trigger: { kind: "member_join" },
      start: "a",
      trigger_pos: { x: -20, y: 5 },
      nodes: [
        { id: "a", type: "action", action: "log", text: "x", next: "b", x: 340, y: -10 },
        { id: "b", type: "action", action: "log", text: "y", next: null, x: "far", y: 1 },
      ],
    });

    expect(placed?.trigger_pos).toEqual({ x: -20, y: 5 });
    expect(placed?.nodes[0]).toMatchObject({ x: 340, y: -10 });
    expect(placed?.nodes[1]).not.toHaveProperty("x");
    expect(parseGraph(graph)?.trigger_pos).toBeUndefined();
  });
});
