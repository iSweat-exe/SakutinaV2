"use client";

import { BaseEdge, EdgeLabelRenderer, Handle, Position, getBezierPath, type EdgeProps, type NodeProps } from "@xyflow/react";
import { useState } from "react";
import { Clock, FileText, GitBranch, MessageCircle, TriangleAlert, UserMinus, UserPlus, X, Zap } from "runeicons-react";
import type { IconComponent } from "runeicons-react";
import { useFlow } from "@/components/automation/flow-context";
import type { CanvasEdge, StepNode, TriggerNode } from "@/components/automation/flow-model";
import { IconTile } from "@/components/kit/icon-tile";
import type { Tint } from "@/components/kit/tint";
import {
  BLOCK_LABELS,
  TRIGGER_ID,
  TRIGGER_LABELS,
  summaryOf,
  triggerSummary,
  type BlockType,
  type Handle as LinkHandle,
} from "@/lib/automation/graph";
import { cn } from "@/lib/utils";

export const BLOCK_META: Readonly<Record<BlockType, Readonly<{ icon: IconComponent; tint: Tint; hint: string }>>> = {
  condition: { icon: GitBranch, tint: "violet", hint: "Split the flow in two: True or False" },
  send_message: { icon: MessageCircle, tint: "blue", hint: "Post a message in a channel" },
  add_role: { icon: UserPlus, tint: "green", hint: "Give a role to the member" },
  remove_role: { icon: UserMinus, tint: "rose", hint: "Take a role from the member" },
  log: { icon: FileText, tint: "teal", hint: "Add a line to the automation log" },
  delay: { icon: Clock, tint: "amber", hint: "Wait before the next block" },
};

/** Handles are small by nature: the invisible ring around them (`before:`) makes them easy to grab, on touch screens too. */
const HANDLE = "!size-3.5 !border-2 !border-card before:absolute before:-inset-2.5 before:content-['']";

const HANDLE_TONE: Readonly<Record<LinkHandle, string>> = {
  start: "!bg-tint-amber",
  next: "!bg-muted-foreground",
  then: "!bg-tint-green",
  else: "!bg-tint-rose",
};

function Badge({ problems }: Readonly<{ problems: readonly string[] | undefined }>) {
  if (!problems || problems.length === 0) return null;

  return (
    <span
      role="img"
      aria-label={`Incomplete: ${problems.join(" ")}`}
      title={problems.join("\n")}
      className="absolute -top-2 -left-2 z-10 grid size-5 place-items-center rounded-full bg-danger text-background"
    >
      <TriangleAlert size={12} />
    </span>
  );
}

function Shell({
  selected,
  problems,
  className,
  children,
}: Readonly<{ selected: boolean; problems: readonly string[] | undefined; className?: string; children: React.ReactNode }>) {
  return (
    <div
      className={cn(
        "group relative w-60 rounded-xl border bg-card text-card-foreground shadow-sm transition-shadow",
        selected ? "border-ring ring-2 ring-ring/40" : "hover:border-input",
        problems && problems.length > 0 ? "border-danger/60" : "",
        className,
      )}
    >
      <Badge problems={problems} />
      {children}
    </div>
  );
}

function Heading({
  icon,
  tint,
  title,
  summary,
  onRemove,
  removeLabel,
}: Readonly<{ icon: IconComponent; tint: Tint; title: string; summary: string; onRemove?: () => void; removeLabel?: string }>) {
  return (
    <div className="flex items-center gap-2.5 p-3">
      <IconTile icon={icon} tint={tint} size="lg" className="bg-muted" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{summary}</p>
      </div>
      {onRemove ? (
        <button
          type="button"
          aria-label={removeLabel}
          title={removeLabel}
          className="nodrag nopan grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-within:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100 [@media(hover:none)]:opacity-100"
          onClick={onRemove}
        >
          <X size={14} />
        </button>
      ) : null}
    </div>
  );
}

export function TriggerBlock({ selected }: NodeProps<TriggerNode>) {
  const { trigger, names, problems } = useFlow();

  return (
    <Shell selected={selected} problems={problems.get(TRIGGER_ID)} className="border-tint-amber/40">
      <Heading icon={Zap} tint="amber" title={TRIGGER_LABELS[trigger.kind].name} summary={triggerSummary(trigger, names)} />
      <Handle id="start" type="source" position={Position.Right} className={cn(HANDLE, HANDLE_TONE.start)} />
    </Shell>
  );
}

export function StepBlock({ id, data, selected }: NodeProps<StepNode>) {
  const { trigger, names, problems, removeNode } = useFlow();
  const meta = BLOCK_META[data.type];
  const summary = summaryOf({ ...data, id, pos: { x: 0, y: 0 } }, trigger.kind, names);

  return (
    <Shell selected={selected} problems={problems.get(id)}>
      <Handle type="target" position={Position.Left} className={cn(HANDLE, "!bg-muted-foreground")} />
      <Heading
        icon={meta.icon}
        tint={meta.tint}
        title={BLOCK_LABELS[data.type]}
        summary={summary}
        onRemove={() => removeNode(id)}
        removeLabel={`Delete ${BLOCK_LABELS[data.type].toLowerCase()}`}
      />
      {data.type === "condition" ? (
        <div className="flex flex-col gap-1 border-t py-1.5 text-xs font-medium">
          {(["then", "else"] as const).map((handle) => (
            <div key={handle} className="relative flex items-center justify-end gap-2 pr-4">
              <span className={handle === "then" ? "text-tint-green" : "text-tint-rose"}>{handle === "then" ? "True" : "False"}</span>
              <Handle id={handle} type="source" position={Position.Right} className={cn(HANDLE, HANDLE_TONE[handle])} />
            </div>
          ))}
        </div>
      ) : (
        <Handle id="next" type="source" position={Position.Right} className={cn(HANDLE, HANDLE_TONE.next)} />
      )}
    </Shell>
  );
}

/** A curved link with a delete button that shows when it is hovered or selected (or always on a touch screen). */
export function Link({
  id,
  sourceHandleId,
  sourceX,
  sourceY,
  targetX,
  targetY,
  sourcePosition,
  targetPosition,
  selected,
}: EdgeProps<CanvasEdge>) {
  const { removeLink } = useFlow();
  const [hovered, setHovered] = useState(false);
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  const stroke = sourceHandleId === "then" ? "var(--tint-green)" : sourceHandleId === "else" ? "var(--tint-rose)" : undefined;

  return (
    <g onMouseEnter={() => setHovered(true)} onMouseLeave={() => setHovered(false)}>
      <BaseEdge
        id={id}
        path={path}
        interactionWidth={28}
        style={{ stroke: selected ? "var(--ring)" : stroke, strokeWidth: selected ? 2.5 : 2 }}
      />
      <EdgeLabelRenderer>
        <button
          type="button"
          aria-label="Delete this link"
          title="Delete this link"
          style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
          className={cn(
            "nodrag nopan pointer-events-auto absolute grid size-6 place-items-center rounded-full border bg-card text-muted-foreground transition-opacity hover:text-foreground focus-visible:opacity-100",
            selected || hovered ? "opacity-100" : "opacity-0 [@media(hover:none)]:opacity-100",
          )}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => setHovered(false)}
          onClick={() => removeLink(id)}
        >
          <X size={12} />
        </button>
      </EdgeLabelRenderer>
    </g>
  );
}
