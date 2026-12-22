import { describe, expect, test } from "bun:test";
import { TEMPLATES, agoText, durationText, patternError, recentText, scopeText, stepDurations } from "./automod-format";
import { FILTER_LIMITS } from "./automod-schema";

describe("auto-mod texts", () => {
  test("durations, ages and scopes", () => {
    expect([10, 60, 90, 1_440, 10_080].map(durationText)).toEqual(["10 min", "1 hour", "90 min", "24 hours", "7 days"]);
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(agoText("2026-12-22T11:56:00Z", now)).toBe("4 min");
    expect(agoText("2026-12-22T09:00:00Z", now)).toBe("3 h");
    expect(agoText("2026-12-19T09:00:00Z", now)).toBe("3 d");
    const name = (id: string) => (id === "c1" ? "#media" : null);
    expect(scopeText("except", ["c1", "gone"], "channels", name)).toBe("All channels except #media");
    expect(scopeText("only", ["gone"], "roles", name)).toBe("All roles");
  });

  test("a recent action", () => {
    const base = {
      memberId: "1",
      name: null,
      avatar: null,
      rule: "spam",
      filterName: null,
      channelName: "memes",
      createdAt: "",
    } as const;
    expect(recentText({ ...base, outcome: "muted", minutes: 10 })).toBe("Timed out for 10 min · #memes");
    expect(recentText({ ...base, outcome: "banned", minutes: null })).toBe("Banned · #memes");
  });

  test("a step keeps its own duration in the list", () => {
    expect(stepDurations({ at: 1, action: "mute", minutes: 15 }).map((option) => option.label)).toContain("For 15 min");
    expect(stepDurations({ at: 1, action: "ban", minutes: null }).at(-1)).toEqual({ value: "perm", label: "Permanent" });
  });

  test("templates are usable and match their sample", () => {
    for (const template of TEMPLATES) {
      expect(patternError(template.pattern)).toBeNull();
      expect(template.pattern.length).toBeLessThanOrEqual(FILTER_LIMITS.pattern);
      expect(new RegExp(template.pattern, "i").test(template.sample)).toBe(true);
    }
  });

  test("patterns the bot cannot run are refused", () => {
    expect(patternError("(.)\\1{9,}")).toContain("backreferences");
    expect(patternError("(?<=a)b")).toContain("Look-arounds");
    expect(patternError("(")).toContain("not valid");
    expect(patternError("free\\s*nitro")).toBeNull();
    expect(patternError("a\\\\1")).toBeNull();
  });
});
