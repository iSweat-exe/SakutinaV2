import type { IconName } from "@/v2/icon";
import type { BlockType, TriggerKind } from "@/lib/automation/graph";

/** How each block looks on the canvas and in the "add a step" panel (icon, tone of its tile, one-line help). */
export const BLOCK_VIEW: Readonly<Record<BlockType, Readonly<{ icon: IconName; tone: "" | "fl"; kind: "Flow" | "Action"; desc: string }>>> =
  {
    condition: { icon: "branch", tone: "fl", kind: "Flow", desc: "Split into Yes and No" },
    delay: { icon: "clock", tone: "fl", kind: "Flow", desc: "Pause before the next step" },
    send_message: { icon: "message", tone: "", kind: "Action", desc: "Post in a channel" },
    send_embed: { icon: "rect", tone: "", kind: "Action", desc: "Post a card with title, colour and thumbnail" },
    send_dm: { icon: "mic", tone: "", kind: "Action", desc: "Message the member privately" },
    webhook_post: { icon: "link", tone: "", kind: "Action", desc: "Post under a custom name through a webhook" },
    add_role: { icon: "useradd", tone: "", kind: "Action", desc: "Add a role to the member" },
    remove_role: { icon: "userminus", tone: "", kind: "Action", desc: "Take a role from the member" },
    set_nickname: { icon: "pen", tone: "", kind: "Action", desc: "Change the member's nickname" },
    give_coins: { icon: "coins", tone: "", kind: "Action", desc: "Pay coins from the server's reserve, within its daily budget" },
    add_reaction: { icon: "heart", tone: "", kind: "Action", desc: "React to the message" },
    pin_message: { icon: "pin", tone: "", kind: "Action", desc: "Pin the message" },
    create_thread: { icon: "hash", tone: "", kind: "Action", desc: "Start a thread on the message" },
    rename_channel: { icon: "text", tone: "", kind: "Action", desc: "Rename a channel (at most once every 5 minutes)" },
    log: { icon: "doc", tone: "", kind: "Action", desc: "Add a line to the automation log" },
  };

export const TRIGGER_ICON: Readonly<Record<TriggerKind, IconName>> = {
  member_join: "door",
  message_keyword: "message",
  member_role_added: "users",
  schedule: "clock",
  member_leave: "logout",
  member_ban: "gavel",
  voice_join: "mic",
  voice_leave: "mute",
  reaction_add: "heart",
  level_up: "up",
  quest_completed: "target",
  job_level_up: "briefcase",
  casino_win: "dice",
  shop_purchase: "bag",
};

/** The two groups of the "add a step" panel, in reading order. */
export const ADD_SECTIONS: ReadonlyArray<Readonly<{ label: string; types: readonly BlockType[] }>> = [
  { label: "Flow", types: ["condition", "delay"] },
  { label: "Messages", types: ["send_message", "send_embed", "send_dm", "webhook_post"] },
  { label: "Members", types: ["add_role", "remove_role", "set_nickname", "give_coins"] },
  { label: "Messages & channels", types: ["add_reaction", "pin_message", "create_thread", "rename_channel"] },
  { label: "Log", types: ["log"] },
];
