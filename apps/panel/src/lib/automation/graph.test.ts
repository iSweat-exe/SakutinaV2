import { describe, expect, test } from "bun:test";
import {
  FIELDS,
  graphOf,
  keywordsOf,
  newAutomation,
  newStep,
  problemsOf,
  retarget,
  stepsOf,
  triggerDraftOf,
  describeExpr,
  describeTrigger,
  type AutomationDraft,
  type Graph,
  type StepDraft,
} from "./graph";

const draft = (patch: Partial<AutomationDraft> = {}): AutomationDraft => ({ ...newAutomation("s1"), name: "Welcome", ...patch });

const branching: Graph = {
  trigger: { kind: "member_join" },
  start: "n1",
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
    },
    { id: "n2", type: "delay", seconds: 600, next: "n3" },
    { id: "n3", type: "action", action: "add_role", role_id: "r1", next: null },
    { id: "n4", type: "action", action: "send_message", channel_id: "c1", text: "Hi {user}", next: null },
  ],
};

describe("tree <-> graph", () => {
  test("a stored graph becomes a tree and back to the same graph", () => {
    const steps = stepsOf(branching);

    expect(steps).toHaveLength(1);
    expect(steps[0]).toMatchObject({ type: "condition", join: "and", raw: null });

    const condition = steps[0] as Extract<StepDraft, { type: "condition" }>;

    expect(condition.checks.map((check) => [check.field, check.cmp, check.value, check.negate])).toEqual([
      ["account_age_days", "lt", "7", false],
      ["member_count", "gt", "1000", true],
    ]);
    expect(condition.then.map((step) => step.type)).toEqual(["delay", "add_role"]);
    expect(condition.otherwise.map((step) => step.type)).toEqual(["send_message"]);

    expect(graphOf({ ...draft(), trigger: triggerDraftOf(branching.trigger), steps })).toEqual(branching);
  });

  test("an empty tree has no start", () => {
    expect(graphOf(draft({ steps: [] }))).toMatchObject({ start: null, nodes: [] });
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
    const [step] = stepsOf(nested);

    expect(step).toMatchObject({ type: "condition", checks: [] });
    expect(graphOf({ ...draft(), steps: [step!] }).nodes[0]).toEqual(nested.nodes[0]);
  });

  test("a cycle written by hand does not loop forever", () => {
    const cyclic: Graph = {
      trigger: { kind: "member_join" },
      start: "a",
      nodes: [
        { id: "a", type: "action", action: "log", text: "x", next: "b" },
        { id: "b", type: "action", action: "log", text: "y", next: "a" },
      ],
    };

    expect(stepsOf(cyclic)).toHaveLength(2);
  });

  test("keywords are split on commas and lines, lowered and deduplicated", () => {
    expect(keywordsOf(" FAQ, rules\nfaq ,, ")).toEqual(["faq", "rules"]);
  });
});

describe("problemsOf", () => {
  test("the starter automation only lacks a channel", () => {
    expect(problemsOf(draft())).toEqual(["Pick a channel for each message."]);
  });

  test("a complete automation has no problem", () => {
    expect(problemsOf(draft({ steps: [{ key: "a", type: "send_message", channelId: "c1", text: "Hi" }] }))).toEqual([]);
  });

  test("names, actions, delays and sizes are checked before the database is asked", () => {
    const log = (key: string): StepDraft => ({ key, type: "log", text: "x" });

    expect(problemsOf(draft({ name: " ", steps: [log("a")] }))).toContain("Give the automation a name (60 characters at most).");
    expect(problemsOf(draft({ steps: [{ key: "d", type: "delay", seconds: 60 }] }))).toContain("Add at least one action.");
    expect(problemsOf(draft({ steps: [log("a"), { key: "d", type: "delay", seconds: 9 }] }))).toContain(
      "Up to 3 delays of 10 seconds or more, 6 hours in total.",
    );
    expect(
      problemsOf(draft({ steps: [{ key: "d", type: "delay", seconds: 12_000 }, { key: "e", type: "delay", seconds: 12_000 }, log("a")] })),
    ).toContain("Up to 3 delays of 10 seconds or more, 6 hours in total.");
    expect(problemsOf(draft({ steps: Array.from({ length: 13 }, (_, i) => log(`l${i}`)) }))).toContain(
      "A single path has 12 blocks at most.",
    );
    expect(problemsOf(draft({ steps: Array.from({ length: 21 }, (_, i) => log(`l${i}`)) }))).toContain(
      "An automation has 20 blocks at most.",
    );
  });

  test("conditions need whole numbers, and roles are refused for a schedule or for the role that fires", () => {
    const condition = newStep("condition", "c", "member_join");

    expect(problemsOf(draft({ steps: [{ ...condition, then: [{ key: "l", type: "log", text: "x" }] } as StepDraft] }))).toContain(
      "Fill in every check of every condition (numbers must be whole).",
    );

    const schedule = { ...draft().trigger, kind: "schedule" as const };

    expect(problemsOf(draft({ trigger: schedule, steps: [{ key: "r", type: "add_role", roleId: "r1" }] }))).toContain(
      "A schedule has no member: it cannot give or remove roles.",
    );

    const fired = { ...draft().trigger, kind: "member_role_added" as const, roleId: "vip" };

    expect(problemsOf(draft({ trigger: fired, steps: [{ key: "r", type: "add_role", roleId: "vip" }] }))).toContain(
      "Giving the role that fires the automation would loop.",
    );
  });

  test("a keyword trigger needs keywords", () => {
    const trigger = { ...draft().trigger, kind: "message_keyword" as const };

    expect(problemsOf(draft({ trigger, steps: [{ key: "l", type: "log", text: "x" }] }))).toContain(
      "Add 1 to 10 keywords of 32 characters at most.",
    );
  });
});

describe("retarget", () => {
  test("a condition on a field the new trigger does not offer is reset, and the event channel is dropped", () => {
    const keyword = { ...newAutomation("m"), trigger: { ...newAutomation("m").trigger, kind: "message_keyword" as const } };
    const withSteps: AutomationDraft = {
      ...keyword,
      steps: [
        { key: "a", type: "send_message", channelId: "event", text: "x" },
        {
          ...(newStep("condition", "c", "message_keyword") as Extract<StepDraft, { type: "condition" }>),
          checks: [{ key: "k", negate: false, field: "keyword", cmp: "eq", value: "faq" }],
        },
      ],
    };
    const moved = retarget(withSteps, "member_join");

    expect(moved.trigger.kind).toBe("member_join");
    expect(moved.steps[0]).toMatchObject({ channelId: null });
    expect(moved.steps[1]).toMatchObject({ checks: [{ field: FIELDS.member_join[0]!.name, value: "" }] });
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
});
