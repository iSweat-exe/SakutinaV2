/** Tries a pattern on a message away from the page, so that a slow pattern can be stopped. Runs in the admin's browser only. */
self.onmessage = (event: MessageEvent<Readonly<{ pattern: string; text: string }>>) => {
  const { pattern, text } = event.data;

  self.postMessage(new RegExp(pattern, "i").test(text));
};
