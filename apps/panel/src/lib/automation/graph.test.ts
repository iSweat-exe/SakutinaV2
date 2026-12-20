import { describe, expect, test } from "bun:test";
import {
  FIELDS,
  TRIGGER_ID,
  autoLayout,
  connect,
  describeExpr,
  describeTrigger,
  flowOf,
  graphOf,
  keywordsOf,
  newAutomation,
  newBlock,
  newNodeId,
  outlineOf,
  blockAllowed,
  previewText,
  variablesFor,
  BLOCK_TYPES,
  TRIGGER_KINDS,
  problemsByNode,
  problemsOf,
  reachableFrom,
  refusalOf,
  removeNodes,
  retarget,
  summaryOf,
  usageOf,
  type AutomationDraft,
  type FlowEdge,
  type FlowNode,
  type Graph,
  type Names,
} from "./graph";

const names: Names = { channels: new Map([["c1", "welcome"]]), roles: new Map([["r1", "Member"]]) };
const at = { x: 0, y: 0 };

const draft = (patch: Partial<AutomationDraft> = {}): AutomationDraft => ({ ...newAutomation(), name: "Welcome", ...patch });
const log = (id: string): FlowNode => ({ id, pos: at, type: "log", text: "x" });
const link = (source: string, handle: FlowEdge["handle"], target: string): FlowEdge => ({ source, handle, target });
const start = (target: string) => link(TRIGGER_ID, "start", target);
const texts = (value: AutomationDraft) => problemsOf(value).map((problem) => problem.text);

const branching: Graph = {
  trigger: { kind: "member_join" },
  start: "n1",
  trigger_pos: { x: -340, y: 0 },
  nodes: [
    {
      id: "n1",
      type: "condition",
      expr: {
        op: "and",
        args: [
          { op: "cmp", field: "account_age_days", cmp: "lt", value: 7 },
          { op: "not", arg: { op: "cmp", field: "member_count", cmp: "gt", value: 1000 } },
        ],
      },
      then: "n2",
      else: "n4",
      x: 0,
      y: 0,
    },
    { id: "n2", type: "delay", seconds: 600, next: "n3", x: 340, y: -70 },
    { id: "n3", type: "action", action: "add_role", role_id: "r1", next: null, x: 680, y: -70 },
    { id: "n4", type: "action", action: "send_message", channel_id: "c1", text: "Hi {user}", next: null, x: 340, y: 70 },
  ],
};

describe("graph <-> canvas", () => {
  test("a stored graph becomes blocks and links and back to the same graph, positions included", () => {
    const flow = flowOf(branching);

    expect(flow.nodes.map((node) => node.type)).toEqual(["condition", "delay", "add_role", "send_message"]);
    expect(flow.nodes[1]!.pos).toEqual({ x: 340, y: -70 });
    expect(flow.triggerPos).toEqual({ x: -340, y: 0 });
    expect(flow.edges).toEqual([start("n1"), link("n1", "then", "n2"), link("n1", "else", "n4"), link("n2", "next", "n3")]);

    const condition = flow.nodes[0]!;

    expect(condition).toMatchObject({ join: "and", raw: null });
    expect(condition.type === "condition" && condition.checks.map((check) => [check.field, check.cmp, check.value, check.negate])).toEqual([
      ["account_age_days", "lt", "7", false],
      ["member_count", "gt", "1000", true],
    ]);
    expect(graphOf({ ...draft(), ...flow })).toEqual(branching);
  });

  test("a join stays one block with two links in, not two copies", () => {
    const diamond: Graph = {
      trigger: { kind: "member_join" },
      start: "n1",
      nodes: [
        { id: "n1", type: "condition", expr: { op: "cmp", field: "member_count", cmp: "gt", value: 1 }, then: "n2", else: "n3" },
        { id: "n2", type: "action", action: "log", text: "a", next: "n4" },
        { id: "n3", type: "action", action: "log", text: "b", next: "n4" },
        { id: "n4", type: "action", action: "log", text: "end", next: null },
      ],
    };
    const flow = flowOf(diamond);

    expect(flow.nodes).toHaveLength(4);
    expect(flow.edges.filter((edge) => edge.target === "n4")).toHaveLength(2);
    expect(graphOf({ ...draft(), ...flow }).nodes.map((node) => node.id)).toEqual(["n1", "n2", "n3", "n4"]);
  });

  test("a graph saved without positions is laid out as a whole, in columns by depth", () => {
    const bare: Graph = {
      ...branching,
      trigger_pos: undefined,
      nodes: branching.nodes.map((node) => ({ ...node, x: undefined, y: undefined })),
    };
    const { nodes, triggerPos } = flowOf(bare);
    const byId = new Map(nodes.map((node) => [node.id, node.pos]));

    expect(triggerPos.x).toBeLessThan(byId.get("n1")!.x);
    expect(byId.get("n1")!.x).toBeLessThan(byId.get("n2")!.x);
    expect(byId.get("n2")!.x).toBeLessThan(byId.get("n3")!.x);
    expect(byId.get("n2")!.x).toBe(byId.get("n4")!.x);
    expect(byId.get("n2")!.y).toBeLessThan(byId.get("n4")!.y);
  });

  test("an empty canvas has no start", () => {
    expect(graphOf(draft({ nodes: [], edges: [] }))).toMatchObject({ start: null, nodes: [] });
  });

  test("a condition the form cannot show is kept as it is", () => {
    const nested: Graph = {
      trigger: { kind: "member_join" },
      start: "n1",
      nodes: [
        {
          id: "n1",
          type: "condition",
          expr: {
            op: "or",
            args: [
              {
                op: "and",
                args: [
                  { op: "cmp", field: "member_count", cmp: "gt", value: 1 },
                  { op: "cmp", field: "member_count", cmp: "lt", value: 9 },
                ],
              },
              { op: "cmp", field: "account_age_days", cmp: "eq", value: 0 },
            ],
          },
          then: null,
          else: null,
        },
      ],
    };
    const flow = flowOf(nested);

    expect(flow.nodes[0]).toMatchObject({ type: "condition", checks: [] });
    expect(graphOf({ ...draft(), ...flow }).nodes[0]).toMatchObject({
      expr: nested.nodes[0]!.type === "condition" ? nested.nodes[0].expr : null,
    });
  });

  test("keywords are split on commas and lines, lowered and deduplicated", () => {
    expect(keywordsOf(" FAQ, rules\nfaq ,, ")).toEqual(["faq", "rules"]);
  });

  test("positions are rounded when written", () => {
    const value = draft({ triggerPos: { x: 1.4, y: -2.6 }, nodes: [{ ...log("n1"), pos: { x: 10.5, y: 3.2 } }], edges: [start("n1")] });
    const graph = graphOf(value);

    expect(graph.trigger_pos).toEqual({ x: 1, y: -3 });
    expect(graph.nodes[0]).toMatchObject({ x: 11, y: 3 });
  });
});

describe("links", () => {
  const two = draft({ nodes: [log("n1"), log("n2"), log("n3")], edges: [start("n1"), link("n1", "next", "n2")] });

  test("an output has one link: connecting it again replaces the old one", () => {
    const moved = connect(two, "n1", "next", "n3");

    expect(moved.ok && moved.draft.edges).toEqual([start("n1"), link("n1", "next", "n3")]);
  });

  test("a block can receive several links (a join)", () => {
    const joined = connect(two, TRIGGER_ID, "start", "n2");
    const more = joined.ok ? connect(joined.draft, "n1", "next", "n2") : joined;

    expect(more.ok && more.draft.edges.filter((edge) => edge.target === "n2")).toHaveLength(2);
  });

  test("a link that would make a loop is refused, with the reason", () => {
    expect(refusalOf(two, "n2", "next", "n1")).toContain("loop");
    expect(connect(two, "n2", "next", "n1")).toMatchObject({ ok: false });
    expect(refusalOf(two, "n1", "next", "n1")).toContain("itself");
    expect(refusalOf(two, "n2", "next", TRIGGER_ID)).toContain("trigger");
  });

  test("an output a block does not have is refused", () => {
    expect(refusalOf(two, "n1", "then", "n3")).not.toBeNull();
    expect(refusalOf(two, TRIGGER_ID, "next", "n3")).not.toBeNull();
    expect(refusalOf(two, "n1", "next", "absent")).not.toBeNull();
  });

  test("removing a block removes its links; reachability follows the links", () => {
    const pruned = removeNodes(two, new Set(["n2"]));

    expect(pruned.nodes.map((node) => node.id)).toEqual(["n1", "n3"]);
    expect(pruned.edges).toEqual([start("n1")]);
    expect([...reachableFrom(two.edges, TRIGGER_ID)].sort()).toEqual([TRIGGER_ID, "n1", "n2"].sort());
  });

  test("new blocks get the smallest free id", () => {
    expect(newNodeId([{ id: "n1" }, { id: "n3" }])).toBe("n2");
    expect(newNodeId([])).toBe("n1");
  });
});

describe("autoLayout", () => {
  test("a join sits after its longest branch and rows are centred", () => {
    const flow = draft({
      nodes: [{ ...newBlock("condition", "n1", at, "member_join") }, log("n2"), log("n3"), log("n4"), log("n5")],
      edges: [
        start("n1"),
        link("n1", "then", "n2"),
        link("n1", "else", "n4"),
        link("n2", "next", "n3"),
        link("n3", "next", "n5"),
        link("n4", "next", "n5"),
      ],
    });
    const laid = autoLayout(flow);
    const pos = new Map(laid.nodes.map((node) => [node.id, node.pos]));

    expect(laid.triggerPos).toEqual({ x: 0, y: 0 });
    expect(pos.get("n5")!.x).toBeGreaterThan(pos.get("n3")!.x);
    expect(pos.get("n5")!.x).toBeGreaterThan(pos.get("n4")!.x);
    expect(pos.get("n2")!.y).toBeLessThan(pos.get("n4")!.y);
  });

  test("unlinked blocks go in a column of their own and a cycle does not hang", () => {
    const laid = autoLayout(
      draft({ nodes: [log("n1"), log("n2"), log("n3")], edges: [start("n1"), link("n2", "next", "n3"), link("n3", "next", "n2")] }),
    );
    const pos = new Map(laid.nodes.map((node) => [node.id, node.pos]));

    expect(pos.get("n2")!.x).toBeGreaterThan(pos.get("n1")!.x);
    expect(pos.get("n3")!.x).toBe(pos.get("n2")!.x);
  });
});

describe("problemsOf", () => {
  test("the starter automation only lacks a channel, on its block", () => {
    const problems = problemsOf(draft());

    expect(problems).toEqual([{ nodeId: "n1", text: "Send message: Pick a channel." }]);
    expect(problemsByNode(problems).get("n1")).toHaveLength(1);
  });

  test("a complete automation has no problem", () => {
    expect(texts(draft({ nodes: [{ id: "n1", pos: at, type: "send_message", channelId: "c1", text: "Hi" }] }))).toEqual([]);
  });

  test("a block nobody links to, and a trigger linked to nothing, are named", () => {
    const loose = draft({ nodes: [log("n1"), log("n2")], edges: [start("n1")] });

    expect(problemsOf(loose)).toEqual([{ nodeId: "n2", text: "Write to log is not linked to the trigger." }]);
    expect(texts(draft({ nodes: [log("n1")], edges: [] }))).toContain("Link the trigger to a block.");
    expect(texts(draft({ nodes: [], edges: [] }))).toEqual(["Add at least one action."]);
  });

  test("names, actions, delays and sizes are checked before the database is asked", () => {
    const chain = (length: number) =>
      draft({
        nodes: Array.from({ length }, (_, i) => log(`n${i + 1}`)),
        edges: [start("n1"), ...Array.from({ length: length - 1 }, (_, i) => link(`n${i + 1}`, "next", `n${i + 2}`))],
      });
    const delay = (id: string, seconds: number): FlowNode => ({ id, pos: at, type: "delay", seconds });

    expect(texts(draft({ name: " " }))).toContain("Give the automation a name (60 characters at most).");
    expect(texts(draft({ nodes: [delay("n1", 60)], edges: [start("n1")] }))).toContain("Add at least one action the trigger leads to.");
    expect(texts(draft({ nodes: [log("n1"), delay("n2", 9)], edges: [start("n1"), link("n1", "next", "n2")] }))).toContain(
      "Wait: A delay is 10 seconds or more.",
    );
    expect(
      texts(
        draft({
          nodes: [delay("n1", 12_000), delay("n2", 12_000), log("n3")],
          edges: [start("n1"), link("n1", "next", "n2"), link("n2", "next", "n3")],
        }),
      ),
    ).toContain("Up to 3 delays, 6 hours in total.");
    expect(texts(chain(12))).toEqual([]);
    expect(texts(chain(13))).toContain("A single path has 12 blocks at most.");
    expect(texts(draft({ nodes: Array.from({ length: 21 }, (_, i) => log(`n${i + 1}`)), edges: [start("n1")] }))).toContain(
      "An automation has 20 blocks at most.",
    );
    expect(usageOf(chain(5))).toEqual({ blocks: 5, path: 5, delays: 0, delaySeconds: 0 });
  });

  test("conditions need whole numbers, and roles are refused for a schedule or for the role that fires", () => {
    const condition = newBlock("condition", "n1", at, "member_join");
    const withCondition = draft({ nodes: [condition, log("n2")], edges: [start("n1"), link("n1", "then", "n2")] });

    expect(texts(withCondition)).toContain("Condition: Fill in every check (numbers must be whole).");

    const schedule = { ...draft().trigger, kind: "schedule" as const };

    expect(
      texts(draft({ trigger: schedule, nodes: [{ id: "n1", pos: at, type: "add_role", roleId: "r1" }], edges: [start("n1")] })),
    ).toContain("Give role: it needs a member, and this trigger has none.");

    const fired = { ...draft().trigger, kind: "member_role_added" as const, roleId: "vip" };

    expect(
      texts(draft({ trigger: fired, nodes: [{ id: "n1", pos: at, type: "add_role", roleId: "vip" }], edges: [start("n1")] })),
    ).toContain("Give role: Giving the role that fires the automation would loop.");
  });

  test("a keyword trigger needs keywords, and the problem is on the trigger", () => {
    const trigger = { ...draft().trigger, kind: "message_keyword" as const };

    expect(problemsOf(draft({ trigger, nodes: [log("n1")], edges: [start("n1")] }))).toEqual([
      { nodeId: TRIGGER_ID, text: "Add 1 to 10 keywords of 32 characters at most." },
    ]);
  });
});

describe("retarget", () => {
  test("a condition on a field the new trigger does not offer is reset, and the event channel is dropped", () => {
    const keyword = { ...newAutomation(), trigger: { ...newAutomation().trigger, kind: "message_keyword" as const } };
    const condition = newBlock("condition", "n2", at, "message_keyword");
    const withBlocks: AutomationDraft = {
      ...keyword,
      nodes: [
        { id: "n1", pos: at, type: "send_message", channelId: "event", text: "x" },
        condition.type === "condition"
          ? { ...condition, checks: [{ key: "k", negate: false, field: "keyword", cmp: "eq", value: "faq" }] }
          : condition,
      ],
    };
    const moved = retarget(withBlocks, "member_join");

    expect(moved.trigger.kind).toBe("member_join");
    expect(moved.nodes[0]).toMatchObject({ channelId: null });
    expect(moved.nodes[1]).toMatchObject({ checks: [{ field: FIELDS.member_join[0]!.name, value: "" }] });
  });
});

describe("descriptions", () => {
  test("triggers and conditions read as sentences", () => {
    expect(describeTrigger({ kind: "schedule", every_minutes: 1440 })).toBe("Every day");
    expect(describeTrigger({ kind: "schedule", every_minutes: 180 })).toBe("Every 3 hours");
    expect(describeTrigger({ kind: "schedule", every_minutes: 45 })).toBe("Every 45 minutes");
    expect(describeTrigger({ kind: "message_keyword", keywords: ["a", "b"], match: "starts", channel_id: null })).toBe(
      "When a message starts with “a” or “b”",
    );
    expect(describeExpr({ op: "not", arg: { op: "cmp", field: "member_count", cmp: "gt", value: 10 } }, "member_join")).toBe(
      "NOT (Member count > 10)",
    );
  });

  test("a block says what it does in one line", () => {
    const [condition, delay, role, say] = flowOf(branching).nodes;

    expect(summaryOf(say!, "member_join", names)).toBe("In #welcome: Hi {user}");
    expect(summaryOf(role!, "member_join", names)).toBe("Member");
    expect(summaryOf(delay!, "member_join", names)).toBe("10 min");
    expect(summaryOf(condition!, "member_join", names)).toBe("Account age (days) < 7 +1 more");
    expect(summaryOf({ id: "n9", pos: at, type: "send_message", channelId: null, text: "" }, "member_join", names)).toBe("Pick a channel");
  });

  test("the outline lists each block once, in reading order", () => {
    expect(outlineOf(branching, names)).toEqual([
      "Condition · Account age (days) < 7 +1 more",
      "Wait · 10 min",
      "Give role · Member",
      "Send message · In #welcome: Hi {user}",
    ]);
  });
});

describe("more triggers, more actions, more variables", () => {
  test("every block type round-trips between the canvas and the stored graph", () => {
    const blocks = BLOCK_TYPES.filter((type) => type !== "condition").map((type, index): FlowNode => {
      const block = newBlock(type, `n${index + 1}`, at, "reaction_add");

      return "roleId" in block ? { ...block, roleId: "r1" } : "channelId" in block ? { ...block, channelId: "c1" } : block;
    });
    const edges = blocks.slice(1).map((block, index) => link(blocks[index]!.id, "next", block.id));
    const original = draft({
      trigger: { ...draft().trigger, kind: "reaction_add", emoji: "⭐" },
      nodes: blocks,
      edges: [start("n1"), ...edges],
    });
    const graph = graphOf(original);

    expect(graph.trigger).toEqual({ kind: "reaction_add", emoji: "⭐", channel_id: null });
    expect(graph.nodes.map((node) => (node.type === "action" ? node.action : node.type))).toEqual(blocks.map((block) => block.type));
    expect(flowOf(graph).nodes.map((node) => ({ ...node, pos: at }))).toEqual(blocks);
  });

  test("a trigger limits the blocks it can lead to, as the database does", () => {
    expect(blockAllowed("send_dm", "member_leave")).toBe(false);
    expect(blockAllowed("add_role", "member_ban")).toBe(false);
    expect(blockAllowed("give_coins", "schedule")).toBe(false);
    expect(blockAllowed("pin_message", "member_join")).toBe(false);
    expect(blockAllowed("pin_message", "reaction_add")).toBe(true);
    expect(blockAllowed("send_embed", "member_leave")).toBe(true);

    const reaction = { ...draft().trigger, kind: "reaction_add" as const };

    expect(texts(draft({ trigger: reaction, nodes: [newBlock("pin_message", "n1", at, "reaction_add")], edges: [start("n1")] }))).toEqual(
      [],
    );
    expect(texts(draft({ nodes: [newBlock("pin_message", "n1", at, "member_join")], edges: [start("n1")] }))).toContain(
      "Pin message: it needs a message, and this trigger has none.",
    );
  });

  test("retargeting moves the event channel and direct messages out of a trigger that cannot offer them", () => {
    const embed = { ...newBlock("send_embed", "n1", at, "voice_join"), channelId: "dm" } as FlowNode;
    const moved = retarget(draft({ nodes: [embed, { ...newBlock("send_message", "n2", at, "voice_join") } as FlowNode] }), "member_leave");

    expect(moved.nodes.map((node) => ("channelId" in node ? node.channelId : "-"))).toEqual([null, null]);
  });

  test("the bounds of the new blocks are checked before saving", () => {
    const embed = { ...newBlock("send_embed", "n1", at, "level_up"), channelId: "c1", text: "x".repeat(501) } as FlowNode;
    const coins = { ...newBlock("give_coins", "n2", at, "level_up"), amount: 5000 } as FlowNode;
    const level = { ...draft().trigger, kind: "level_up" as const };
    const found = texts(draft({ trigger: level, nodes: [embed, coins], edges: [start("n1"), link("n1", "next", "n2")] }));

    expect(found).toContain("Send embed: Write the text (500 characters at most).");
    expect(found).toContain("Give coins: Give 1 to 1000 coins.");
  });

  test("every trigger offers fields and variables, and the event ones are specific to it", () => {
    for (const kind of TRIGGER_KINDS) {
      expect(FIELDS[kind].length).toBeGreaterThan(0);
      expect(variablesFor(kind).some((variable) => variable.name === "server")).toBe(true);
    }

    expect(variablesFor("level_up").map((variable) => variable.name)).toContain("previous_level");
    expect(variablesFor("member_join").map((variable) => variable.name)).not.toContain("previous_level");
    expect(variablesFor("schedule").map((variable) => variable.name)).not.toContain("user");
  });

  test("the preview follows the bot's syntax: defaults, random, pick, if", () => {
    expect(previewText("Hi {name} on {server} {nope}")).toBe("Hi Mika on Uwu Server {nope}");
    expect(previewText("{random:5-9} {pick:a|b} {if:user.level>=10|vet|new} {if:user.level<10|vet|new}")).toBe("5 a vet new");
    expect(previewText("{name|x}")).toBe("Mika");
  });
});
