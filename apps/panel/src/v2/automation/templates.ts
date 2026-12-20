import { EVENT_CHANNEL, TRIGGER_ID, emptyTrigger, type AutomationDraft } from "@/lib/automation/graph";

export type TemplateId = "welcome" | "keyword" | "role-log" | "farewell" | "level-reward" | "pin-stars";

/** Ready flows the list offers; each one is an ordinary draft, so everything in it can be changed in the editor. */
export const TEMPLATES: ReadonlyArray<Readonly<{ id: TemplateId; name: string; desc: string }>> = [
  { id: "welcome", name: "Welcome new members", desc: "Greet them in a channel, wait a few minutes, then give a starter role." },
  { id: "keyword", name: "Answer a keyword", desc: "Reply in the same channel when a message contains a keyword." },
  { id: "role-log", name: "Log new roles", desc: "Write a line to the log each time a member is given a role." },
  { id: "farewell", name: "Say goodbye", desc: "Post a card in a channel when a member leaves, with how long they stayed." },
  {
    id: "level-reward",
    name: "Level-up card and reward",
    desc: "Congratulate a member by direct message and pay a small reward from the reserve.",
  },
  { id: "pin-stars", name: "Pin starred messages", desc: "Pin a message and open a thread on it when someone reacts with a star." },
];

export const isTemplateId = (value: string | undefined): value is TemplateId => TEMPLATES.some((template) => template.id === value);

const STEP = 280;

export function templateDraft(id: TemplateId): AutomationDraft {
  const base = { id: null, enabled: false, triggerPos: { x: 0, y: 0 } } as const;

  switch (id) {
    case "welcome":
      return {
        ...base,
        name: "Welcome new members",
        trigger: emptyTrigger("member_join"),
        nodes: [
          { id: "n1", pos: { x: STEP, y: 0 }, type: "send_message", channelId: null, text: "Welcome {user} to {server}!" },
          { id: "n2", pos: { x: STEP * 2, y: 0 }, type: "delay", seconds: 300 },
          { id: "n3", pos: { x: STEP * 3, y: 0 }, type: "add_role", roleId: null },
        ],
        edges: [
          { source: TRIGGER_ID, handle: "start", target: "n1" },
          { source: "n1", handle: "next", target: "n2" },
          { source: "n2", handle: "next", target: "n3" },
        ],
      };
    case "keyword":
      return {
        ...base,
        name: "Answer a keyword",
        trigger: { ...emptyTrigger("message_keyword"), keywords: "help" },
        nodes: [
          {
            id: "n1",
            pos: { x: STEP, y: 0 },
            type: "send_message",
            channelId: EVENT_CHANNEL,
            text: "Hi {user}, a moderator will be with you soon.",
          },
        ],
        edges: [{ source: TRIGGER_ID, handle: "start", target: "n1" }],
      };
    case "role-log":
      return {
        ...base,
        name: "Log new roles",
        trigger: emptyTrigger("member_role_added"),
        nodes: [{ id: "n1", pos: { x: STEP, y: 0 }, type: "log", text: "{name} was given a role" }],
        edges: [{ source: TRIGGER_ID, handle: "start", target: "n1" }],
      };
    case "farewell":
      return {
        ...base,
        name: "Say goodbye",
        trigger: emptyTrigger("member_leave"),
        nodes: [
          {
            id: "n1",
            pos: { x: STEP, y: 0 },
            type: "send_embed",
            channelId: null,
            title: "See you, {name|a member}",
            text: "{user.id} left after {days_in_server} days. We are now {server.members}.",
            footer: "{date}",
            category: "community",
            tone: "none",
            thumbnail: "none",
          },
        ],
        edges: [{ source: TRIGGER_ID, handle: "start", target: "n1" }],
      };
    case "level-reward":
      return {
        ...base,
        name: "Level-up card and reward",
        trigger: emptyTrigger("level_up"),
        nodes: [
          {
            id: "n1",
            pos: { x: STEP, y: 0 },
            type: "send_embed",
            channelId: "dm",
            title: "Level {level}!",
            text: "{if:level>=10|You are a veteran now.|Keep going.} You hold {user.balance} coins.",
            footer: "{server}",
            category: "profile",
            tone: "success",
            thumbnail: "avatar",
          },
          { id: "n2", pos: { x: STEP * 2, y: 0 }, type: "give_coins", amount: 25, reason: "Level {level}" },
        ],
        edges: [
          { source: TRIGGER_ID, handle: "start", target: "n1" },
          { source: "n1", handle: "next", target: "n2" },
        ],
      };
    case "pin-stars":
      return {
        ...base,
        name: "Pin starred messages",
        trigger: { ...emptyTrigger("reaction_add"), emoji: "⭐" },
        nodes: [
          { id: "n1", pos: { x: STEP, y: 0 }, type: "pin_message" },
          { id: "n2", pos: { x: STEP * 2, y: 0 }, type: "create_thread", name: "Discussion" },
        ],
        edges: [
          { source: TRIGGER_ID, handle: "start", target: "n1" },
          { source: "n1", handle: "next", target: "n2" },
        ],
      };
  }
}
