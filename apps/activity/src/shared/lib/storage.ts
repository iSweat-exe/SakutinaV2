/** The player's choices live in this browser only; storage can be blocked inside the Discord iframe, so both ways fail soft. */
export function readJson(key: string): unknown {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "{}");
  } catch {
    return {};
  }
}

export function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The choice then only lasts for this session.
  }
}
