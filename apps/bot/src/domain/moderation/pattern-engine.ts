export type CompiledPattern = Readonly<{ test: (text: string) => boolean }>;

/**
 * Compiles a server's pattern with an engine that runs in linear time, and throws when it cannot. A JavaScript `RegExp`
 * must never be used here: one catastrophic pattern would freeze the bot for every server.
 */
export type PatternEngine = (pattern: string) => CompiledPattern;
