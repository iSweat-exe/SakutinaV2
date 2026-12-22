"use client";

import { BaseEdge, EdgeLabelRenderer, Handle, Position, type EdgeProps, type NodeProps } from "@xyflow/react";
import { useState } from "react";
import type { CanvasEdge, StepNode, TriggerNode } from "@/components/automation/flow-model";
import { BLOCK_LABELS, TRIGGER_ID, TRIGGER_LABELS, summaryOf, triggerSummary, type Handle as LinkHandle } from "@/lib/automation/graph";
import { Icon } from "@/v2/icon";
import { useFlow } from "./context";
import { BLOCK_VIEW, TRIGGER_ICON } from "./meta";

/** Fixed footprint of a block: the cables and the "layout" maths rely on it. */
export const NODE_WIDTH = 216;
export const NODE_HEIGHT = 64;
export const CONDITION_HEIGHT = 88;

const noPosition = { position: "absolute", transform: "none", top: -6, right: -6 } as const;

function Badge({ problems }: Readonly<{ problems: readonly string[] | undefined }>) {
  if (!problems || problems.length === 0) return null;

  return (
    <span className="nst warn" role="img" aria-label={`Incomplete: ${problems.join(" ")}`} title={problems.join("\n")}>
      <Icon name="alert" />
    </span>
  );
}

/** One output: the cable port, and a "+" to add the next step while nothing is linked to it. */
function OutputPort({
  owner,
  handle,
  y,
  label,
  yes,
  free,
  openAdd,
}: Readonly<{
  owner: string;
  handle: LinkHandle;
  y: number;
  label?: string;
  yes?: boolean;
  free: boolean;
  openAdd: (from: Readonly<{ source: string; handle: LinkHandle }>) => void;
}>) {
  return (
    <span className="po" style={{ top: y }}>
      {label ? <span className={`plab${yes ? " y" : ""}`}>{label}</span> : null}
      <Handle
        id={handle}
        type="source"
        position={Position.Right}
        className="pt out"
        style={noPosition}
        aria-label={label ? `Connect the ${label} branch` : "Connect the next step"}
      />
      {free ? (
        <>
          <i className="stub" />
          <button
            type="button"
            className="padd nodrag nopan"
            aria-label="Add the next step"
            onClick={(event) => {
              event.stopPropagation();
              openAdd({ source: owner, handle });
            }}
          >
            <Icon name="plus" />
          </button>
        </>
      ) : null}
    </span>
  );
}

export function TriggerBlock({ selected }: NodeProps<TriggerNode>) {
  const { trigger, names, problems, linked, openAdd } = useFlow();

  return (
    <div className={`nd trig${selected ? " sel" : ""}`} style={{ width: NODE_WIDTH, height: NODE_HEIGHT }}>
      <Badge problems={problems.get(TRIGGER_ID)} />
      <span className="nic tr">
        <Icon name={TRIGGER_ICON[trigger.kind]} />
      </span>
      <span className="ntx">
        <b>{TRIGGER_LABELS[trigger.kind].name}</b>
        <small>{triggerSummary(trigger, names)}</small>
      </span>
      <OutputPort owner={TRIGGER_ID} handle="start" y={32} free={!linked.has(`${TRIGGER_ID}:start`)} openAdd={openAdd} />
    </div>
  );
}

export function StepBlock({ id, data, selected }: NodeProps<StepNode>) {
  const { trigger, names, problems, linked, openAdd } = useFlow();
  const view = BLOCK_VIEW[data.type];
  const condition = data.type === "condition";

  return (
    <div
      className={`nd${condition ? " cond" : ""}${selected ? " sel" : ""}`}
      style={{ width: NODE_WIDTH, height: condition ? CONDITION_HEIGHT : NODE_HEIGHT }}
    >
      <Badge problems={problems.get(id)} />
      <Handle
        type="target"
        position={Position.Left}
        className="pt tin"
        style={{ position: "absolute", transform: "none", left: -6, top: "calc(50% - 6px)" }}
      />
      <span className={`nic ${view.tone}`}>
        <Icon name={view.icon} />
      </span>
      <span className="ntx">
        <b>{BLOCK_LABELS[data.type]}</b>
        <small>{summaryOf({ ...data, id, pos: { x: 0, y: 0 } }, trigger.kind, names)}</small>
      </span>
      {condition ? (
        <>
          <OutputPort owner={id} handle="then" y={28} label="Yes" yes free={!linked.has(`${id}:then`)} openAdd={openAdd} />
          <OutputPort owner={id} handle="else" y={60} label="No" free={!linked.has(`${id}:else`)} openAdd={openAdd} />
        </>
      ) : (
        <OutputPort owner={id} handle="next" y={32} free={!linked.has(`${id}:next`)} openAdd={openAdd} />
      )}
    </div>
  );
}

/** The curve of the design: a cubic Bézier that leaves and enters horizontally, wider the further apart the blocks are. */
const curve = (ax: number, ay: number, bx: number, by: number) => {
  const dx = Math.max(56, Math.abs(bx - ax) * 0.5);

  return `M${ax} ${ay} C${ax + dx} ${ay} ${bx - dx} ${by} ${bx} ${by}`;
};

/** A link; hovering it shows "insert a step here" and "remove this connection" at its middle. */
export function Link({ id, sourceX, sourceY, targetX, targetY }: EdgeProps<CanvasEdge>) {
  const { insertOn, removeLink } = useFlow();
  const [hot, setHot] = useState(false);
  const path = curve(sourceX, sourceY, targetX, targetY);

  return (
    <g className="edge" onMouseEnter={() => setHot(true)} onMouseLeave={() => setHot(false)}>
      <BaseEdge id={id} path={path} interactionWidth={24} className="ep" />
      <EdgeLabelRenderer>
        <div
          className={`ebar nodrag nopan${hot ? " hot" : ""}`}
          style={{ left: (sourceX + targetX) / 2, top: (sourceY + targetY) / 2, position: "absolute" }}
          onMouseEnter={() => setHot(true)}
          onMouseLeave={() => setHot(false)}
        >
          <button type="button" aria-label="Insert a step here" onClick={() => insertOn(id)}>
            <Icon name="plus" />
          </button>
          <button
            type="button"
            className="del"
            aria-label="Remove this connection"
            data-hold="Hold to remove"
            onClick={() => removeLink(id)}
          >
            <Icon name="trash" />
          </button>
        </div>
      </EdgeLabelRenderer>
    </g>
  );
}
