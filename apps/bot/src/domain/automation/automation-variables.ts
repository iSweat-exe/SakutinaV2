import { TRIGGER_KINDS, type TriggerKind } from "./automation-types.ts";

export type VariableGroup = "Member" | "Profile" | "Server" | "Date" | "Event";

export type AutomationVariable = Readonly<{
  /** Name used between braces: `{user.level}`. */
  name: string;
  label: string;
  group: VariableGroup;
  /** Triggers that fill it, or `null` for every trigger. Anywhere else it is replaced by its default. */
  triggers: readonly TriggerKind[] | null;
  /** Shown by previews and by the panel's variable picker. */
  example: string;
}>;

const WITH_MEMBER = TRIGGER_KINDS.filter((kind) => kind !== "schedule");

/**
 * The names an automation text understands, in the order the panel lists them. The panel keeps the same list
 * (`apps/panel/src/lib/automation/graph.ts`) and a database test checks that the two agree.
 */
export const AUTOMATION_VARIABLES: readonly AutomationVariable[] = [
  { name: "user", label: "Mention of the member (no notification)", group: "Member", triggers: WITH_MEMBER, example: "@Mika" },
  { name: "name", label: "Display name", group: "Member", triggers: WITH_MEMBER, example: "Mika" },
  { name: "user.id", label: "Member id", group: "Member", triggers: WITH_MEMBER, example: "123456789012345678" },
  { name: "user.username", label: "Username", group: "Member", triggers: WITH_MEMBER, example: "mika" },
  { name: "user.avatar", label: "Avatar link", group: "Member", triggers: WITH_MEMBER, example: "https://cdn.discordapp.com/…" },
  { name: "user.joined", label: "Date the member joined", group: "Member", triggers: WITH_MEMBER, example: "3 janv. 2024" },
  { name: "user.age", label: "Account age in days", group: "Member", triggers: WITH_MEMBER, example: "412" },
  { name: "user.roles", label: "Number of roles", group: "Member", triggers: WITH_MEMBER, example: "4" },
  { name: "user.level", label: "Level", group: "Profile", triggers: WITH_MEMBER, example: "12" },
  { name: "user.xp", label: "XP", group: "Profile", triggers: WITH_MEMBER, example: "14820" },
  { name: "user.balance", label: "Wallet", group: "Profile", triggers: WITH_MEMBER, example: "12400" },
  { name: "user.bank", label: "Bank", group: "Profile", triggers: WITH_MEMBER, example: "58000" },
  { name: "user.streak", label: "Daily streak", group: "Profile", triggers: WITH_MEMBER, example: "6" },
  { name: "user.job", label: "Chosen job", group: "Profile", triggers: WITH_MEMBER, example: "Fermier" },
  { name: "server", label: "Server name", group: "Server", triggers: null, example: "Uwu Server" },
  { name: "server.members", label: "Member count", group: "Server", triggers: null, example: "1842" },
  { name: "server.boosts", label: "Boosts", group: "Server", triggers: null, example: "14" },
  { name: "count", label: "Member count (same as server.members)", group: "Server", triggers: null, example: "1842" },
  { name: "date", label: "Date (UTC)", group: "Date", triggers: null, example: "20/12/2026" },
  { name: "time", label: "Time (UTC)", group: "Date", triggers: null, example: "18:30" },
  { name: "weekday", label: "Day of the week", group: "Date", triggers: null, example: "dimanche" },
  {
    name: "channel",
    label: "Channel of the event",
    group: "Event",
    triggers: ["message_keyword", "reaction_add", "voice_join", "voice_leave"],
    example: "#général",
  },
  { name: "keyword", label: "Matched keyword", group: "Event", triggers: ["message_keyword"], example: "bonjour" },
  { name: "emoji", label: "Reaction emoji", group: "Event", triggers: ["reaction_add"], example: "⭐" },
  { name: "level", label: "Level reached", group: "Event", triggers: ["level_up", "job_level_up"], example: "13" },
  { name: "previous_level", label: "Previous level", group: "Event", triggers: ["level_up"], example: "12" },
  { name: "job", label: "Job that levelled up", group: "Event", triggers: ["job_level_up"], example: "farming" },
  { name: "quest", label: "Quest completed", group: "Event", triggers: ["quest_completed"], example: "daily_work" },
  { name: "period", label: "Quest period", group: "Event", triggers: ["quest_completed"], example: "daily" },
  { name: "amount", label: "Amount won or spent", group: "Event", triggers: ["casino_win", "shop_purchase"], example: "250" },
  { name: "balance", label: "Wallet after the operation", group: "Event", triggers: ["casino_win", "shop_purchase"], example: "1250" },
  { name: "minutes", label: "Minutes spent in the voice channel", group: "Event", triggers: ["voice_leave"], example: "42" },
  { name: "members_in_channel", label: "Members in the voice channel", group: "Event", triggers: ["voice_join"], example: "3" },
  { name: "days_in_server", label: "Days spent in the server", group: "Event", triggers: ["member_leave"], example: "90" },
];

/** Variables a trigger fills (the others show their default), used to warn in the editor and to know what to resolve. */
export const variablesOf = (kind: TriggerKind): readonly AutomationVariable[] =>
  AUTOMATION_VARIABLES.filter((variable) => variable.triggers === null || variable.triggers.includes(kind));
