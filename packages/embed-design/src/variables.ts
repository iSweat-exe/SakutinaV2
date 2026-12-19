import { sampleImage, type SampleImageName } from "./samples.ts";

/** `text` and `number` are inserted in texts; `image` fills image layers; `ratio` (0 to 1) drives progress bars and prints as a percentage. */
export type VariableType = "text" | "number" | "image" | "ratio";

export type VariableGroup = "Discord profile" | "Economy" | "Activity & progression" | "Server & professions";

export type Variable = Readonly<{
  /** Name used in `{{name}}` and in layer sources. */
  name: string;
  label: string;
  group: VariableGroup;
  type: VariableType;
  /** What previews show: text for text/number, a 0–1 number for ratios, a sample picture name for images. */
  example: string | number | SampleImageName;
}>;

/** Professions the catalogue knows; a bot test keeps this list equal to the game's catalogue. */
export const PROFESSIONS = [
  { id: "farming", label: "Farming" },
  { id: "fishing", label: "Fishing" },
] as const;

const professionVariables: readonly Variable[] = PROFESSIONS.flatMap(({ id, label }, index) => [
  { name: `jobs.${id}.level`, label: `${label} level`, group: "Server & professions", type: "number", example: String(7 + index) },
  { name: `jobs.${id}.xp`, label: `${label} XP`, group: "Server & professions", type: "number", example: String(2400 - index * 900) },
]);

/** The single list of data an embed can show. Adding a variable means adding it here and teaching a resolver to fill it. */
export const VARIABLES: readonly Variable[] = [
  { name: "member.username", label: "Username", group: "Discord profile", type: "text", example: "mika" },
  { name: "member.displayName", label: "Display name", group: "Discord profile", type: "text", example: "Mika" },
  { name: "member.avatar", label: "Avatar", group: "Discord profile", type: "image", example: "avatar" },
  { name: "member.banner", label: "Banner", group: "Discord profile", type: "image", example: "banner" },
  { name: "member.topRole", label: "Top role", group: "Discord profile", type: "text", example: "Moderator" },
  { name: "member.createdAt", label: "Account created", group: "Discord profile", type: "text", example: "12 Mar 2019" },
  { name: "member.joinedAt", label: "Joined the server", group: "Discord profile", type: "text", example: "3 Jan 2024" },

  { name: "economy.wallet", label: "Wallet", group: "Economy", type: "number", example: "12.4 k" },
  { name: "economy.bank", label: "Bank", group: "Economy", type: "number", example: "58 k" },
  { name: "economy.netWorth", label: "Net worth", group: "Economy", type: "number", example: "70.4 k" },
  { name: "economy.rank", label: "Economy rank", group: "Economy", type: "number", example: "4" },

  { name: "activity.messages", label: "Messages", group: "Activity & progression", type: "number", example: "1 284" },
  { name: "activity.voiceMinutes", label: "Voice minutes", group: "Activity & progression", type: "number", example: "615" },
  { name: "activity.voiceTime", label: "Voice time", group: "Activity & progression", type: "text", example: "10 h 15 min" },
  { name: "activity.level", label: "Level", group: "Activity & progression", type: "number", example: "12" },
  { name: "activity.xp", label: "XP", group: "Activity & progression", type: "number", example: "14 820" },
  { name: "activity.xpNext", label: "XP for next level", group: "Activity & progression", type: "number", example: "16 900" },
  { name: "activity.progress", label: "Progress to next level", group: "Activity & progression", type: "ratio", example: 0.62 },

  { name: "server.name", label: "Server name", group: "Server & professions", type: "text", example: "Uwu Server" },
  { name: "server.icon", label: "Server icon", group: "Server & professions", type: "image", example: "icon" },
  { name: "server.memberCount", label: "Member count", group: "Server & professions", type: "number", example: "1 842" },
  { name: "server.currency", label: "Currency name", group: "Server & professions", type: "text", example: "coins" },
  { name: "inventory.count", label: "Inventory items", group: "Server & professions", type: "number", example: "23" },
  {
    name: "social.partnerLine",
    label: "Partner (empty when single)",
    group: "Server & professions",
    type: "text",
    example: "Partenaire : Aiko",
  },
  ...professionVariables,
];

const byName = new Map(VARIABLES.map((variable) => [variable.name, variable]));

export const variableOf = (name: string): Variable | undefined => byName.get(name);

export const VARIABLE_GROUPS: readonly VariableGroup[] = ["Discord profile", "Economy", "Activity & progression", "Server & professions"];

/** Values a render consumes, resolved from the bot's services (or from examples for previews). */
export type DesignValues = Readonly<{
  /** Formatted texts and numbers by variable name. */
  text: Readonly<Record<string, string>>;
  /** Pictures by variable name; a missing one makes its layer disappear. */
  images: Readonly<Record<string, Uint8Array | undefined>>;
  /** 0–1 values by variable name. */
  ratios: Readonly<Record<string, number>>;
}>;

/** Example values of the whole catalogue, for previews and the render script. */
export function exampleValues(): DesignValues {
  const text: Record<string, string> = {};
  const images: Record<string, Uint8Array> = {};
  const ratios: Record<string, number> = {};

  for (const variable of VARIABLES) {
    if (variable.type === "image") {
      images[variable.name] = sampleImage(variable.example as SampleImageName);
    } else if (variable.type === "ratio") {
      ratios[variable.name] = Number(variable.example);
    } else {
      text[variable.name] = String(variable.example);
    }
  }

  return { text, images, ratios };
}

const PLACEHOLDER = /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g;

/** Variable names referenced by `{{…}}` in a text, in order, without duplicates. */
export function placeholdersOf(text: string): readonly string[] {
  return [...new Set([...text.matchAll(PLACEHOLDER)].map((match) => match[1]!))];
}

/** Replaces `{{name}}`; a ratio prints as a percentage and an unknown or missing value as an empty string. */
export function fillText(template: string, values: Pick<DesignValues, "text" | "ratios">): string {
  return template.replace(PLACEHOLDER, (_, name: string) => {
    const ratio = values.ratios[name];

    return ratio === undefined ? (values.text[name] ?? "") : `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)} %`;
  });
}
