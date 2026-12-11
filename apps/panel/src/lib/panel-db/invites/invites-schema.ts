/** Shape returned by `panel_invites` / `panel_reset_invites`, and its validation (no I/O). */
export type Inviter = Readonly<{
  memberId: string;
  name: string | null;
  avatar: string | null;
  /** Members who arrived through this person, ever. */
  joined: number;
  /** Of those, the ones still on the server. */
  present: number;
  left: number;
}>;

export type Invites = Readonly<{
  generatedAt: string;
  totals: Readonly<{ joined: number; present: number; inviters: number; unattributed: number }>;
  inviters: readonly Inviter[];
}>;

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);
const isCount = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const textOrNull = (value: unknown): string | null | undefined =>
  value === null || value === undefined ? null : typeof value === "string" ? value : undefined;

function parseInviter(value: unknown): Inviter | null {
  if (
    !isObject(value) ||
    typeof value.member_id !== "string" ||
    !isCount(value.joined) ||
    !isCount(value.present) ||
    !isCount(value.left)
  ) {
    return null;
  }

  const name = textOrNull(value.name);
  const avatar = textOrNull(value.avatar);

  return name === undefined || avatar === undefined
    ? null
    : { memberId: value.member_id, name, avatar, joined: value.joined, present: value.present, left: value.left };
}

export function parseInvites(value: unknown): Invites | null {
  if (!isObject(value) || typeof value.generated_at !== "string" || !isObject(value.totals) || !Array.isArray(value.inviters)) {
    return null;
  }

  const t = value.totals;

  if (!isCount(t.joined) || !isCount(t.present) || !isCount(t.inviters) || !isCount(t.unattributed)) {
    return null;
  }

  const inviters = value.inviters.map(parseInviter);

  if (inviters.some((inviter) => inviter === null)) {
    return null;
  }

  return {
    generatedAt: value.generated_at,
    totals: { joined: t.joined, present: t.present, inviters: t.inviters, unattributed: t.unattributed },
    inviters: inviters as Inviter[],
  };
}
