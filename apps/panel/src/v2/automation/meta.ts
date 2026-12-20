import type { IconName } from "@/v2/icon";
import type { BlockType, TriggerKind } from "@/lib/automation/graph";

/** How each block looks on the canvas and in the "add a step" panel (icon, tone of its tile, one-line help). */
export const BLOCK_VIEW: Readonly<Record<BlockType, Readonly<{ icon: IconName; tone: "" | "fl"; kind: "Flow" | "Action"; desc: string }>>> =
  {
    condition: { icon: "branch", tone: "fl", kind: "Flow", desc: "Split into Yes and No" },
    delay: { icon: "clock", tone: "fl", kind: "Flow", desc: "Pause before the next step" },
    send_message: { icon: "message", tone: "", kind: "Action", desc: "Post in a channel" },
    add_role: { icon: "useradd", tone: "", kind: "Action", desc: "Add a role to the member" },
    remove_role: { icon: "userminus", tone: "", kind: "Action", desc: "Take a role from the member" },
    log: { icon: "doc", tone: "", kind: "Action", desc: "Add a line to the automation log" },
  };

export const TRIGGER_ICON: Readonly<Record<TriggerKind, IconName>> = {
  member_join: "door",
  message_keyword: "message",
  member_role_added: "users",
  schedule: "clock",
};

/** The two groups of the "add a step" panel, in reading order. */
export const ADD_SECTIONS: ReadonlyArray<Readonly<{ label: string; types: readonly BlockType[] }>> = [
  { label: "Flow", types: ["condition", "delay"] },
  { label: "Actions", types: ["send_message", "add_role", "remove_role", "log"] },
];
