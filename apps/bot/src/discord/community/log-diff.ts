import { PermissionFlagsBits } from "discord.js";

import { messages } from "@/discord/messages.ts";

const text = messages.serverLog;
const FLAGS = Object.entries(PermissionFlagsBits) as readonly (readonly [string, bigint])[];

/** Une permission en toutes lettres, en français ; une permission inconnue garde son nom découpé. */
export function permissionLabel(name: string): string {
  return text.permissions[name] ?? name.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/** Permissions gagnées et perdues entre deux champs de bits (rôle). */
export function permissionChanges(before: bigint, after: bigint): Readonly<{ added: string[]; removed: string[] }> {
  const added: string[] = [];
  const removed: string[] = [];

  for (const [name, flag] of FLAGS) {
    const had = (before & flag) === flag;
    const has = (after & flag) === flag;

    if (has && !had) added.push(permissionLabel(name));
    if (had && !has) removed.push(permissionLabel(name));
  }

  return { added, removed };
}

/** Une règle de permissions d'un salon : ce qu'elle autorise et ce qu'elle refuse (le reste est neutre). */
export type OverwriteBits = Readonly<{ type: number; allow: bigint; deny: bigint }>;
export type OverwriteChange = Readonly<{ id: string; type: number; lines: string[] }>;

function state(bits: OverwriteBits | undefined, flag: bigint): string {
  if (bits && (bits.allow & flag) === flag) return text.allowed;
  if (bits && (bits.deny & flag) === flag) return text.denied;

  return text.neutral;
}

/** Les règles de permissions d'un salon qui ont changé, une ligne par permission : « Ajouter des réactions : neutre → autorisé ». */
export function overwriteChanges(before: ReadonlyMap<string, OverwriteBits>, after: ReadonlyMap<string, OverwriteBits>): OverwriteChange[] {
  const changes: OverwriteChange[] = [];

  for (const id of new Set([...before.keys(), ...after.keys()])) {
    const old = before.get(id);
    const now = after.get(id);
    const lines: string[] = [];

    for (const [name, flag] of FLAGS) {
      const was = state(old, flag);
      const is = state(now, flag);

      if (was !== is) lines.push(`${permissionLabel(name)} : ${text.change(was, is)}`);
    }

    if (lines.length > 0) {
      changes.push({ id, type: (now ?? old)!.type, lines });
    }
  }

  return changes;
}
