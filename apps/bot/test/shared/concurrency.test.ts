import { expect, test } from "bun:test";

import { forEachConcurrent, InFlightGate, withSlowWatchdog } from "@/shared/concurrency.ts";

test("la porte refuse au-delà du plafond d'une clé et rouvre à la sortie", () => {
  const gate = new InFlightGate(2);
  const first = gate.enter("a");
  const second = gate.enter("a");

  expect(first && second).toBeTruthy();
  expect(gate.enter("a")).toBeNull();
  expect(gate.enter("b")).not.toBeNull();

  first?.();
  expect(gate.enter("a")).not.toBeNull();
});

test("sortir deux fois ne libère qu'une place", () => {
  const gate = new InFlightGate(1);
  const release = gate.enter("a");

  release?.();
  release?.();
  const again = gate.enter("a");

  expect(again).not.toBeNull();
  expect(gate.enter("a")).toBeNull();
  expect(gate.inFlight).toBe(1);
});

test("le plafond global s'applique à toutes les clés", () => {
  const gate = new InFlightGate(5, 2);

  expect(gate.enter("a")).not.toBeNull();
  expect(gate.enter("b")).not.toBeNull();
  expect(gate.enter("c")).toBeNull();
});

test("le chien de garde ne se déclenche pas si le travail est rapide", async () => {
  let slow = 0;

  expect(
    await withSlowWatchdog(
      async () => "ok",
      20,
      async () => void slow++,
    ),
  ).toBe("ok");
  await Bun.sleep(40);
  expect(slow).toBe(0);
});

test("le chien de garde se déclenche une fois si le travail est lent, et son échec est ignoré", async () => {
  let slow = 0;
  const result = await withSlowWatchdog(
    async () => {
      await Bun.sleep(60);

      return "fini";
    },
    20,
    async () => {
      slow++;
      throw new Error("déjà répondu");
    },
  );

  expect(result).toBe("fini");
  expect(slow).toBe(1);
});

test("une erreur du travail est relancée et le chien de garde est désarmé", async () => {
  let slow = 0;

  await expect(
    withSlowWatchdog(
      async () => {
        throw new Error("boom");
      },
      20,
      async () => void slow++,
    ),
  ).rejects.toThrow("boom");
  await Bun.sleep(40);
  expect(slow).toBe(0);
});

test("forEachConcurrent traite tout, sans jamais dépasser la limite", async () => {
  let running = 0;
  let peak = 0;
  const done: number[] = [];

  await forEachConcurrent([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 3, async (item) => {
    running += 1;
    peak = Math.max(peak, running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running -= 1;
    done.push(item);
  });

  expect(peak).toBe(3);
  expect(done.sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
});

test("forEachConcurrent : une tâche en échec n'arrête pas les autres, la première erreur est relancée à la fin", async () => {
  const done: number[] = [];

  await expect(
    forEachConcurrent([1, 2, 3, 4], 2, async (item) => {
      if (item === 2) {
        throw new Error("boom");
      }

      done.push(item);
    }),
  ).rejects.toThrow("boom");

  expect(done.sort()).toEqual([1, 3, 4]);
});

test("forEachConcurrent accepte une liste vide et une limite absurde", async () => {
  await forEachConcurrent([], 4, async () => undefined);

  const seen: string[] = [];

  await forEachConcurrent(["a", "b"], 0, async (item) => void seen.push(item));
  expect(seen).toEqual(["a", "b"]);
});
