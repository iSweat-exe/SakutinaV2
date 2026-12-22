import { createHash } from "node:crypto";

/** Deux photos de même empreinte montrent le même serveur : la première est seulement rafraîchie. */
export function snapshotHash(parts: readonly unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}
