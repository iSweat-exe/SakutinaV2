/** Removes and returns the buffered entries of one server, or all of them without `guildId`. */
export function takeEntries<Item extends { readonly guildId: string }>(buffer: Map<string, Item>, guildId?: string): Item[] {
  const taken: Item[] = [];

  for (const [key, item] of buffer) {
    if (guildId === undefined || item.guildId === guildId) {
      taken.push(item);
      buffer.delete(key);
    }
  }

  return taken;
}
