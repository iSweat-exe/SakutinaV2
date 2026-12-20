/**
 * The one template engine for texts an administrator writes (automations, welcome messages, embeds): `{name}` is replaced by a
 * value, and a few helpers add a default, a random pick or a condition. It is pure: values are resolved elsewhere, and only for
 * the names a text actually uses (`variablesIn`), so a text without variables costs no lookup.
 *
 * Syntax (a token never nests another one):
 * - `{user.level}`            the value of a known variable; an unknown name stays as typed so a typo is visible.
 * - `{user.job|none}`         the value, or `none` when it is empty (without `|`, the variable's own readable default, if it has one).
 * - `{random:1-100}`          a whole number in the range.
 * - `{pick:red|green|blue}`   one of the options, chosen at random.
 * - `{if:user.level>=10|veteran|rookie}`   condition then / else. A bare name (`{if:user.job|yes|no}`) tests that it is non-empty
 *                             and not `0`. Operators: `=`, `!=`, `>=`, `<=`, `>`, `<`.
 */
export type VariableValues = Readonly<Record<string, string>>;

const TOKEN = /\{([^{}]{1,200})\}/g;
const MAX_OPTIONS = 20;
const MAX_RANGE = 1_000_000_000;

export type Random = () => number;

const NAME = /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)*$/i;
const CONDITION = /^([a-z][a-z0-9_.]*)\s*(>=|<=|!=|=|>|<)\s*(.*)$/i;

/** Names of the variables a text reads (including those inside `{if:...}` and defaults), without duplicates. */
export function variablesIn(template: string): readonly string[] {
  const found = new Set<string>();

  for (const [, body = ""] of template.matchAll(TOKEN)) {
    if (body.startsWith("random:") || body.startsWith("pick:")) {
      continue;
    }

    if (body.startsWith("if:")) {
      const condition = body.slice(3).split("|")[0] ?? "";
      const name = CONDITION.exec(condition)?.[1] ?? condition.trim();

      if (NAME.test(name)) {
        found.add(name);
      }

      continue;
    }

    const name = body.split("|")[0]?.trim() ?? "";

    if (NAME.test(name)) {
      found.add(name);
    }
  }

  return [...found];
}

function numeric(value: string | undefined): number | null {
  if (value === undefined || value.trim() === "") {
    return null;
  }

  const parsed = Number(value.replace(/\s/g, ""));

  return Number.isFinite(parsed) ? parsed : null;
}

function holds(condition: string, values: VariableValues): boolean {
  const match = CONDITION.exec(condition);

  if (!match) {
    const value = values[condition.trim()];

    return value !== undefined && value !== "" && value !== "0";
  }

  const [, name = "", operator = "", expected = ""] = match;
  const actual = values[name] ?? "";
  const left = numeric(actual);
  const right = numeric(expected);

  if (left !== null && right !== null) {
    switch (operator) {
      case "=":
        return left === right;
      case "!=":
        return left !== right;
      case ">=":
        return left >= right;
      case "<=":
        return left <= right;
      case ">":
        return left > right;
      default:
        return left < right;
    }
  }

  const same = actual.trim().toLowerCase() === expected.trim().toLowerCase();

  return operator === "=" ? same : operator === "!=" ? !same : false;
}

function expand(body: string, values: VariableValues, random: Random, defaults: VariableValues): string | null {
  if (body.startsWith("random:")) {
    const range = /^(-?\d{1,10})\s*-\s*(-?\d{1,10})$/.exec(body.slice(7).trim());

    if (!range) {
      return null;
    }

    const low = Math.max(-MAX_RANGE, Math.min(MAX_RANGE, Number(range[1])));
    const high = Math.max(-MAX_RANGE, Math.min(MAX_RANGE, Number(range[2])));
    const [from, to] = low <= high ? [low, high] : [high, low];

    return String(from + Math.floor(random() * (to - from + 1)));
  }

  if (body.startsWith("pick:")) {
    const options = body.slice(5).split("|").slice(0, MAX_OPTIONS);

    return options[Math.min(options.length - 1, Math.floor(random() * options.length))] ?? "";
  }

  if (body.startsWith("if:")) {
    const [condition = "", then, otherwise = ""] = body.slice(3).split("|");

    if (then === undefined) {
      return null;
    }

    return holds(condition.trim(), values) ? then : otherwise;
  }

  const [name = "", ...fallback] = body.split("|");
  const key = name.trim();

  if (!NAME.test(key) || !(key in values)) {
    return null;
  }

  const value = values[key] ?? "";

  if (value !== "") {
    return value;
  }

  return fallback.length > 0 ? fallback.join("|") : (defaults[key] ?? "");
}

/** Replaces every token of `template`; a token that is not understood is left exactly as written. */
export function renderTemplate(
  template: string,
  values: VariableValues,
  random: Random = Math.random,
  defaults: VariableValues = {},
): string {
  return template.replace(TOKEN, (token, body: string) => expand(body, values, random, defaults) ?? token);
}
