export const TEXT_VARIABLES = ["user", "name", "server", "count", "channel", "keyword"] as const;

export type TextValues = Readonly<Record<(typeof TEXT_VARIABLES)[number], string>>;

/** Remplace `{user}`, `{name}`, `{server}`, `{count}`, `{channel}` et `{keyword}` ; une variable inconnue reste telle quelle. */
export function renderText(template: string, values: TextValues): string {
  return template.replace(/\{(user|name|server|count|channel|keyword)\}/g, (_, key: keyof TextValues) => values[key]);
}
