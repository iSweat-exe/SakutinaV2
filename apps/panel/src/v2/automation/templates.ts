import { EVENT_CHANNEL, TRIGGER_ID, emptyTrigger, type AutomationDraft } from "@/lib/automation/graph";

export type TemplateId = "welcome" | "keyword" | "role-log";

/** Ready flows the list offers; each one is an ordinary draft, so everything in it can be changed in the editor. */
export const TEMPLATES: ReadonlyArray<Readonly<{ id: TemplateId; name: string; desc: string }>> = [
  { id: "welcome", name: "Welcome new members", desc: "Greet them in a channel, wait a few minutes, then give a starter role." },
  { id: "keyword", name: "Answer a keyword", desc: "Reply in the same channel when a message contains a keyword." },
  { id: "role-log", name: "Log new roles", desc: "Write a line to the log each time a member is given a role." },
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
  }
}
