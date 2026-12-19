import type { Edge, Node } from "@xyflow/react";
import {
  TRIGGER_ID,
  blockDataOf,
  type AutomationDraft,
  type BlockData,
  type FlowEdge,
  type FlowNode,
  type Handle,
  type TriggerDraft,
} from "@/lib/automation/graph";

/**
 * What React Flow holds. Its own state owns the positions, the selection and the measured sizes; the block's content rides in
 * `data`. The pure draft (`AutomationDraft`) is rebuilt from it whenever the editor needs to check or save.
 */
export type StepNode = Node<BlockData, "step">;
export type TriggerNode = Node<Record<string, never>, "trigger">;
export type CanvasNode = StepNode | TriggerNode;
export type CanvasEdge = Edge<Record<string, never>, "link">;

export const edgeId = (source: string, handle: Handle) => `${source}:${handle}`;

export function nodesOf(draft: AutomationDraft): CanvasNode[] {
  const trigger: TriggerNode = { id: TRIGGER_ID, type: "trigger", position: draft.triggerPos, data: {}, deletable: false };
  const steps = draft.nodes.map((node): StepNode => ({ id: node.id, type: "step", position: node.pos, data: blockDataOf(node) }));

  return [trigger, ...steps];
}

export const edgesOf = (edges: readonly FlowEdge[]): CanvasEdge[] =>
  edges.map((edge) => ({
    id: edgeId(edge.source, edge.handle),
    type: "link",
    source: edge.source,
    sourceHandle: edge.handle,
    target: edge.target,
    data: {},
  }));

const isHandle = (value: string | null | undefined): value is Handle =>
  value === "start" || value === "next" || value === "then" || value === "else";

export function draftOf(
  base: Pick<AutomationDraft, "id" | "name" | "enabled">,
  trigger: TriggerDraft,
  nodes: readonly CanvasNode[],
  edges: readonly CanvasEdge[],
): AutomationDraft {
  const steps = nodes.flatMap((node): FlowNode[] => (node.type === "step" ? [{ ...node.data, id: node.id, pos: node.position }] : []));
  const links = edges.flatMap((edge): FlowEdge[] =>
    isHandle(edge.sourceHandle) ? [{ source: edge.source, handle: edge.sourceHandle, target: edge.target }] : [],
  );

  return {
    ...base,
    trigger,
    triggerPos: nodes.find((node) => node.id === TRIGGER_ID)?.position ?? { x: 0, y: 0 },
    nodes: steps,
    edges: links,
  };
}
