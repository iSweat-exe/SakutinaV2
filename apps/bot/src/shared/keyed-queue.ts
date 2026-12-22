/** Runs the tasks of a same key one after another; different keys run side by side. A key with nothing left is forgotten. */
export type KeyedQueue = <Result>(key: string, task: () => Promise<Result>) => Promise<Result>;

export function createKeyedQueue(): KeyedQueue {
  const tails = new Map<string, Promise<void>>();

  return <Result>(key: string, task: () => Promise<Result>): Promise<Result> => {
    const run = (tails.get(key) ?? Promise.resolve()).then(task);
    const tail: Promise<void> = run.then(
      () => release(),
      () => release(),
    );

    function release(): void {
      if (tails.get(key) === tail) {
        tails.delete(key);
      }
    }

    tails.set(key, tail);

    return run;
  };
}
