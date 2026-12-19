"use client";

import { Trash, TriangleAlert } from "runeicons-react";
import { BlockForm, Field, TriggerForm, type Around } from "@/components/automation/forms";
import { BLOCK_META } from "@/components/automation/nodes";
import { IconTile } from "@/components/kit/icon-tile";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  BLOCK_LABELS,
  TRIGGER_KINDS,
  TRIGGER_LABELS,
  type BlockData,
  type Problem,
  type TriggerDraft,
  type TriggerKind,
} from "@/lib/automation/graph";
import { Zap } from "runeicons-react";

/** What the side panel edits: the trigger, or one block (`null`: nothing is selected). */
export type Selection = Readonly<{ kind: "trigger" }> | Readonly<{ kind: "block"; id: string; block: BlockData }> | null;

export function Inspector({
  selection,
  trigger,
  around,
  onTrigger,
  onRetarget,
  onBlock,
  onRemove,
}: Readonly<{
  selection: Selection;
  trigger: TriggerDraft;
  around: Around;
  onTrigger: (change: Partial<TriggerDraft>) => void;
  onRetarget: (kind: TriggerKind) => void;
  onBlock: (id: string, block: BlockData) => void;
  onRemove: (id: string) => void;
}>) {
  if (selection?.kind === "trigger") {
    return (
      <Panel icon={<IconTile icon={Zap} tint="amber" size="sm" className="bg-muted" />} title="Trigger">
        <Field label="When">
          <Select value={trigger.kind} onValueChange={(kind) => onRetarget(TRIGGER_KINDS.find((entry) => entry === kind) ?? trigger.kind)}>
            <SelectTrigger aria-label="Trigger" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {TRIGGER_KINDS.map((kind) => (
                <SelectItem key={kind} value={kind}>
                  {TRIGGER_LABELS[kind].name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <p className="text-xs text-muted-foreground">{TRIGGER_LABELS[trigger.kind].hint}</p>
        <TriggerForm trigger={trigger} around={around} onChange={onTrigger} />
      </Panel>
    );
  }

  if (selection?.kind === "block") {
    const meta = BLOCK_META[selection.block.type];

    return (
      <Panel
        icon={<IconTile icon={meta.icon} tint={meta.tint} size="sm" className="bg-muted" />}
        title={BLOCK_LABELS[selection.block.type]}
        action={
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Delete ${BLOCK_LABELS[selection.block.type].toLowerCase()}`}
            onClick={() => onRemove(selection.id)}
          >
            <Trash /> Delete
          </Button>
        }
      >
        <BlockForm id={selection.id} block={selection.block} around={around} onChange={(block) => onBlock(selection.id, block)} />
      </Panel>
    );
  }

  return (
    <Panel title="How it works">
      <ul className="flex list-disc flex-col gap-1.5 pl-4 text-sm text-muted-foreground">
        <li>Click a block to edit it here.</li>
        <li>Drag from the dot on a block&apos;s right edge to the next block to link them.</li>
        <li>Drop a link on empty space to create the next block right there.</li>
        <li>Drag blocks anywhere; scroll to zoom, drag the background to move around.</li>
        <li>
          Select a block or a link and press <kbd className="rounded border px-1 font-mono text-xs">Delete</kbd> to remove it.
        </li>
      </ul>
    </Panel>
  );
}

function Panel({
  icon,
  title,
  action,
  children,
}: Readonly<{ icon?: React.ReactNode; title: string; action?: React.ReactNode; children: React.ReactNode }>) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-card p-4">
      <div className="flex items-center gap-2">
        {icon}
        <h3 className="min-w-0 flex-1 truncate text-sm font-medium">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Everything that stops the automation from being saved, each linked to the block to fix. */
export function Problems({ problems, onPick }: Readonly<{ problems: readonly Problem[]; onPick: (nodeId: string | null) => void }>) {
  if (problems.length === 0) {
    return (
      <p role="status" className="rounded-xl border bg-card p-3 text-sm text-muted-foreground">
        No problem: this automation is ready to save.
      </p>
    );
  }

  return (
    <section aria-label="Problems" className="flex flex-col gap-2 rounded-xl border bg-card p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <span aria-hidden className="text-danger">
          <TriangleAlert size={14} />
        </span>{" "}
        {problems.length} {problems.length === 1 ? "problem" : "problems"} to fix
      </h3>
      <ul className="flex flex-col gap-1">
        {problems.map((problem) => (
          <li key={`${problem.nodeId}-${problem.text}`}>
            <button
              type="button"
              disabled={problem.nodeId === null}
              className="w-full rounded-md px-2 py-1.5 text-left text-sm text-muted-foreground outline-none enabled:hover:bg-accent enabled:hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
              onClick={() => onPick(problem.nodeId)}
            >
              {problem.text}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
