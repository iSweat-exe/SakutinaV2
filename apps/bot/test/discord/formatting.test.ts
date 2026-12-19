import { describe, expect, test } from "bun:test";

import { formatNumber, formatVoiceTime } from "@/discord/formatting.ts";

describe("formatage", () => {
  test("les nombres sont exacts jusqu'à 9 999 puis abrégés, avec des espaces ordinaires seulement", () => {
    expect(formatNumber(0)).toBe("0");
    expect(formatNumber(1_250)).toBe("1 250");
    expect(formatNumber(9_999)).toBe("9 999");
    expect(formatNumber(10_000)).toBe("10 k");
    expect(formatNumber(12_450)).toBe("12,5 k");
    expect(formatNumber(500_200)).toBe("500,2 k");
    expect(formatNumber(1_000_000)).toBe("1 M");
    expect(formatNumber(1_234_567)).toBe("1,2 M");
    expect(formatNumber(-500_200)).toBe("-500,2 k");

    for (const value of [1_250, 12_450, 1_234_567]) {
      expect(formatNumber(value)).not.toMatch(/[  ]/);
    }
  });

  test("formate le temps vocal", () => {
    expect(formatVoiceTime(0)).toBe("0 min");
    expect(formatVoiceTime(59)).toBe("0 min");
    expect(formatVoiceTime(42 * 60)).toBe("42 min");
    expect(formatVoiceTime(3 * 3600 + 5 * 60)).toBe("3 h 05 min");
    expect(formatVoiceTime(-10)).toBe("0 min");
  });
});
