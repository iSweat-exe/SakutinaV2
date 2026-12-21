import { expect, test } from "bun:test";

import { Drain } from "@/shared/drain.ts";

test("à la fermeture, plus rien n'entre et on attend ce qui est en cours", async () => {
  const drain = new Drain();
  const leave = drain.enter()!;
  let closed = false;
  const closing = drain.close(5_000).then(() => {
    closed = true;
  });

  expect(drain.closing).toBe(true);
  expect(drain.enter()).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 5));
  expect(closed).toBe(false);

  leave();
  await closing;

  expect(closed).toBe(true);
});

test("un traitement bloqué ne retient pas l'arrêt au-delà du délai", async () => {
  const drain = new Drain();
  drain.enter();

  await drain.close(10);
});
