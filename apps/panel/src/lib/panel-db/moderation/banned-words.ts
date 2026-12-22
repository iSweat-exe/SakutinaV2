/** The editing and the trial of the banned words list (no I/O). The matching mirrors the bot's. */
import { AUTOMOD_LIMITS } from "./moderation-schema";

const normalize = (word: string) => word.trim().replace(/\s+/g, " ").toLowerCase();

/** A typed or pasted list: one word per line, comma or semicolon. */
export const splitWords = (text: string): string[] =>
  text
    .split(/[\n,;]+/)
    .map(normalize)
    .filter(Boolean);

/** Adds what was typed to the list, and says what happened to each word. */
export function addWords(current: ReadonlyArray<string>, text: string): Readonly<{ list: string[]; note: string }> {
  const list = [...current];
  let added = 0;
  let known = 0;
  let full = 0;
  let long = 0;

  for (const word of splitWords(text)) {
    if (list.includes(word)) known += 1;
    else if (word.length > AUTOMOD_LIMITS.bannedWords.length) long += 1;
    else if (list.length >= AUTOMOD_LIMITS.bannedWords.count) full += 1;
    else {
      list.push(word);
      added += 1;
    }
  }

  const note = [
    added > 0 && `${added} ${added === 1 ? "word" : "words"} added`,
    known > 0 && `${known} already in the list`,
    full > 0 && `${full} left out: the list is full`,
    long > 0 && `${long} left out: longer than ${AUTOMOD_LIMITS.bannedWords.length} characters`,
  ]
    .filter(Boolean)
    .join(" · ");

  return { list, note };
}

const escape = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** A tried message cut around the words that would get it deleted. */
export function matchParts(
  message: string,
  words: ReadonlyArray<string>,
): Readonly<{ parts: ReadonlyArray<Readonly<{ text: string; hit: boolean }>>; caught: boolean }> {
  const text = message.normalize("NFC");
  const parts: { text: string; hit: boolean }[] = [];
  let last = 0;
  let caught = false;

  if (words.length > 0) {
    // Longest first, so that "abus de pouvoir" is highlighted whole rather than "abus" alone.
    const list = [...words].sort((a, b) => b.length - a.length).map(escape);
    const pattern = new RegExp(`(?<![\\p{L}\\p{N}])(?:${list.join("|")})(?![\\p{L}\\p{N}])`, "giu");

    for (const match of text.matchAll(pattern)) {
      if (match.index > last) parts.push({ text: text.slice(last, match.index), hit: false });
      parts.push({ text: match[0], hit: true });
      last = match.index + match[0].length;
      caught = true;
    }
  }

  if (last < text.length) parts.push({ text: text.slice(last), hit: false });

  return { parts, caught };
}
