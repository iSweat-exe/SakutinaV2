export type SerialQueue = <Result>(task: () => Promise<Result>) => Promise<Result>;

/** Runs the tasks one after another, in the order they are given; a failure does not block the next one. */
export function createSerialQueue(): SerialQueue {
  let tail: Promise<unknown> = Promise.resolve();

  return <Result>(task: () => Promise<Result>): Promise<Result> => {
    const run = tail.then(task);
    tail = run.catch(() => undefined);

    return run;
  };
}
