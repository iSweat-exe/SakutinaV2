import { MAX_TIMEOUT_MS } from "./moderation-rules.ts";

export type LadderStepAction = "warn" | "mute" | "ban";

export type LadderStep = Readonly<{
  /** The step applies from this offence count. */
  at: number;
  action: LadderStepAction;
  /** Duration of a mute or a temporary ban; `null` for a warning or a permanent ban. */
  minutes: number | null;
}>;

export const LADDER_WINDOW_HOURS = [24, 168, 720] as const;
export const DEFAULT_WINDOW_HOURS = 168;
export const MAX_LADDER_STEPS = 10;
const MAX_STEP_AT = 50;
const MAX_BAN_MINUTES = 525_600;

/** Without a stored ladder. No ban step: a server only bans automatically once an administrator adds one. */
export function defaultLadder(muteMinutes: number): readonly LadderStep[] {
  return [
    { at: 1, action: "warn", minutes: null },
    { at: 3, action: "mute", minutes: muteMinutes },
    { at: 5, action: "mute", minutes: 1440 },
  ];
}

/** Reads a stored ladder; anything malformed is dropped rather than applied. */
export function parseLadder(value: unknown): readonly LadderStep[] | null {
  if (!Array.isArray(value)) return null;

  const steps: LadderStep[] = [];

  for (const item of value.slice(0, MAX_LADDER_STEPS) as readonly unknown[]) {
    if (typeof item !== "object" || item === null) continue;

    const { at, action, minutes } = item as Record<string, unknown>;

    if (typeof at !== "number" || !Number.isInteger(at) || at < 1 || at > MAX_STEP_AT) continue;

    const duration = typeof minutes === "number" && Number.isInteger(minutes) && minutes > 0 ? minutes : null;

    if (action === "warn") steps.push({ at, action, minutes: null });
    else if (action === "mute" && duration !== null) steps.push({ at, action, minutes: Math.min(duration, MAX_TIMEOUT_MS / 60_000) });
    else if (action === "ban") steps.push({ at, action, minutes: duration === null ? null : Math.min(duration, MAX_BAN_MINUTES) });
  }

  return steps.sort((left, right) => left.at - right.at);
}

/** The highest step reached by this many offences, or `null` below the first one. */
export function stepFor(ladder: readonly LadderStep[], offences: number): LadderStep | null {
  return ladder.reduce<LadderStep | null>((reached, step) => (step.at <= offences ? step : reached), null);
}
