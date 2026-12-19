import type { Action, Automation, Graph, GraphNode, Trigger } from "@/domain/automation/automation-types.ts";

export const GUILD_A = "guild-a";
export const GUILD_B = "guild-b";

export const action = (id: string, next: string | null, effect: Action): GraphNode => ({ id, type: "action", next, ...effect });

export const message = (id: string, next: string | null = null, text = "Salut {user}"): GraphNode =>
  action(id, next, { action: "send_message", channelId: "c1", text });

export const graph = (trigger: Trigger, nodes: readonly GraphNode[]): Graph => ({ trigger, start: nodes[0]?.id ?? null, nodes });

export const automation = (id: string, guildId: string, flow: Graph, name = id): Automation => ({ id, guildId, name, graph: flow });
