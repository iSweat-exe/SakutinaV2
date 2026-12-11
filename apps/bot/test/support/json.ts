/** A JSON object as the `panel_*` functions return it. Tests read it through the helpers below, which check the shape. */
export type Json = Record<string, unknown>;

export function list(value: unknown): Json[] {
  if (!Array.isArray(value)) throw new Error(`expected an array, got ${typeof value}`);

  return value as Json[];
}

export function obj(value: unknown): Json {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error(`expected an object, got ${typeof value}`);

  return value as Json;
}

export function num(value: unknown): number {
  if (typeof value !== "number") throw new Error(`expected a number, got ${typeof value}`);

  return value;
}
