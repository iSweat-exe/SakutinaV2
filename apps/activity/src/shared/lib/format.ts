import type { Deadline, LevelView } from "@sakutina/activity-protocol";

export const fmt = (n: number): string => n.toLocaleString("fr-FR");

/** Signed amount with a real minus sign, as the design shows gains and losses. */
export const signed = (n: number): string => `${n > 0 ? "+" : n < 0 ? "−" : ""}${fmt(Math.abs(n))}`;

export const percentOf = (level: Pick<LevelView, "into" | "needed"> | null): number =>
  level && level.needed > 0 ? Math.round((level.into / level.needed) * 100) : 0;

/** The server's `remainingMs` are relative to the instant the view arrived: what is left now, never negative. */
export const remainingMs = (deadline: Deadline | null, receivedAt: number): number =>
  deadline ? Math.max(0, deadline.remainingMs - (Date.now() - receivedAt)) : 0;

export const clock = (ms: number): string => {
  const seconds = Math.ceil(ms / 1000);

  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};
