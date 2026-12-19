"use client";

import "@xyflow/react/dist/style.css";

import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  type Connection,
  type FinalConnectionState,
} from "@xyflow/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GitBranch, LayoutGrid, UnfoldHorizontal } from "runeicons-react";
import { saveAutomation } from "@/app/servers/[guildId]/automation/actions";
import { FlowProvider, type FlowContextValue } from "@/components/automation/flow-context";
import { draftOf, edgesOf, nodesOf, type CanvasEdge, type CanvasNode, type StepNode } from "@/components/automation/flow-model";
import { Inspector, Problems, type Selection } from "@/components/automation/inspector";
import { Link, StepBlock, TriggerBlock } from "@/components/automation/nodes";
import { AddMenu, DRAG_TYPE, Palette, isBlockType } from "@/components/automation/palette";
import { Section } from "@/components/kit/section";
import { useSave } from "@/components/tools/use-save";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  LIMITS,
  TRIGGER_ID,
  autoLayout,
  blockDataOf,
  connect,
  graphOf,
  newBlock,
  newNodeId,
  problemsByNode,
  problemsOf,
  refusalOf,
  retarget,
  usageOf,
  type AutomationDraft,
  type BlockData,
  type BlockType,
  type Handle,
  type Names,
  type Position,
  type TriggerDraft,
  type TriggerKind,
} from "@/lib/automation/graph";
import type { Automations } from "@/lib/panel-db/automations/automations-schema";
import { cn } from "@/lib/utils";
import { SwapLabel } from "@/components/kit/swap-label";

const nodeTypes = { step: StepBlock, trigger: TriggerBlock };
const edgeTypes = { link: Link };
const FIT = { padding: "12%", maxZoom: 1 } as const;
// Half of a block's width and height: a block dropped at a point is centred on it.
const HALF: Position = { x: 120, y: 36 };
const GRID = 20;

type Menu = Readonly<{ x: number; y: number; flow: Position; from: Readonly<{ source: string; handle: Handle }> | null }>;

const isHandle = (value: string | null | undefined): value is Handle =>
  value === "start" || value === "next" || value === "then" || value === "else";
const snap = (value: number) => Math.round(value / GRID) * GRID;

/**
 * The free workspace of one automation: blocks anywhere on an infinite canvas, linked by cables from an output to the next
 * block. Saving sends the whole graph (with positions); the database validates it.
 */
export function FlowCanvas(props: Readonly<{ guildId: string; data: Automations; initial: AutomationDraft; onClose: () => void }>) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

function Editor({
  guildId,
  data,
  initial,
  onClose,
}: Readonly<{ guildId: string; data: Automations; initial: AutomationDraft; onClose: () => void }>) {
  const { screenToFlowPosition, fitView } = useReactFlow<CanvasNode, CanvasEdge>();
  const { busy, notice, setNotice, run } = useSave();
  const [meta, setMeta] = useState({ id: initial.id, name: initial.name, enabled: initial.enabled });
  const [trigger, setTrigger] = useState(initial.trigger);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(nodesOf(initial));
  const [edges, setEdges, onEdgesChange] = useEdgesState<CanvasEdge>(edgesOf(initial.edges));
  const [menu, setMenu] = useState<Menu | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);

  const draft = useMemo(() => draftOf(meta, trigger, nodes, edges), [meta, trigger, nodes, edges]);
  const draftRef = useRef(draft);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const problems = useMemo(() => problemsOf(draft), [draft]);
  const usage = useMemo(() => usageOf(draft), [draft]);
  const names = useMemo<Names>(
    () => ({
      channels: new Map(data.channels.map((channel) => [channel.id, channel.name])),
      roles: new Map(data.roles.map((role) => [role.id, role.name])),
    }),
    [data.channels, data.roles],
  );
  const maxBlocks = Math.min(data.limits.maxNodes, LIMITS.nodes);
  const full = usage.blocks >= maxBlocks;

  useEffect(() => {
    if (toast === null) return;

    const timer = setTimeout(() => setToast(null), 4500);

    return () => clearTimeout(timer);
  }, [toast]);

  const removeNode = useCallback(
    (id: string) => {
      if (id === TRIGGER_ID) return;

      setNodes((current) => current.filter((node) => node.id !== id));
      setEdges((current) => current.filter((edge) => edge.source !== id && edge.target !== id));
    },
    [setNodes, setEdges],
  );

  const removeLink = useCallback((edgeId: string) => setEdges((current) => current.filter((edge) => edge.id !== edgeId)), [setEdges]);

  const link = useCallback(
    (source: string, handle: Handle, target: string): boolean => {
      const result = connect(draftRef.current, source, handle, target);

      if (!result.ok) {
        setToast(result.reason);

        return false;
      }

      setEdges(edgesOf(result.draft.edges));

      return true;
    },
    [setEdges],
  );

  const addBlock = useCallback(
    (type: BlockType, at: Position, from: Menu["from"] = null) => {
      const current = draftRef.current;

      if (current.nodes.length >= maxBlocks) {
        setToast(`An automation has ${maxBlocks} blocks at most.`);

        return;
      }

      // Nudge the block until it no longer sits exactly on another one.
      let pos = { x: snap(at.x), y: snap(at.y) };

      while (
        [current.triggerPos, ...current.nodes.map((node) => node.pos)].some(
          (other) => Math.abs(other.x - pos.x) < 40 && Math.abs(other.y - pos.y) < 40,
        )
      ) {
        pos = { x: pos.x + 40, y: pos.y + 40 };
      }

      const id = newNodeId(current.nodes);
      const added: StepNode = {
        id,
        type: "step",
        position: pos,
        data: blockDataOf(newBlock(type, id, pos, current.trigger.kind)),
        selected: true,
      };

      setNodes((existing) => [...existing.map((node) => (node.selected ? { ...node, selected: false } : node)), added]);

      if (from) {
        // The new block cannot close a loop, so this only ever replaces what the output pointed at.
        setEdges((existing) => [
          ...existing.filter((edge) => !(edge.source === from.source && edge.sourceHandle === from.handle)),
          ...edgesOf([{ source: from.source, handle: from.handle, target: id }]),
        ]);
      }
    },
    [maxBlocks, setNodes, setEdges],
  );

  const centre = useCallback((): Position => {
    const box = stage.current?.getBoundingClientRect();
    const middle = screenToFlowPosition({ x: (box?.left ?? 0) + (box?.width ?? 0) / 2, y: (box?.top ?? 0) + (box?.height ?? 0) / 2 });

    return { x: middle.x - HALF.x, y: middle.y - HALF.y };
  }, [screenToFlowPosition]);

  const onConnect = useCallback(
    (connection: Connection) => {
      if (isHandle(connection.sourceHandle)) link(connection.source, connection.sourceHandle, connection.target);
    },
    [link],
  );

  const isValidConnection = useCallback(
    (connection: Connection | CanvasEdge) =>
      isHandle(connection.sourceHandle) &&
      refusalOf(draftRef.current, connection.source, connection.sourceHandle, connection.target) === null,
    [],
  );

  const onConnectEnd = useCallback(
    (event: MouseEvent | TouchEvent, state: FinalConnectionState) => {
      const from = state.fromNode && isHandle(state.fromHandle?.id) ? { source: state.fromNode.id, handle: state.fromHandle.id } : null;

      if (!from || state.isValid) return;

      if (state.toNode) {
        const target = state.toNode.id;
        const reason = refusalOf(draftRef.current, from.source, from.handle, target);

        if (reason) setToast(reason);

        return;
      }

      const point = "changedTouches" in event ? event.changedTouches[0] : event;

      if (!point) return;

      setMenu({ x: point.clientX, y: point.clientY, flow: screenToFlowPosition({ x: point.clientX, y: point.clientY }), from });
    },
    [screenToFlowPosition],
  );

  const select = useCallback(
    (id: string | null) => {
      setNodes((current) => current.map((node) => (node.selected === (node.id === id) ? node : { ...node, selected: node.id === id })));

      if (id !== null) void fitView({ nodes: [{ id }], duration: 300, maxZoom: 1, padding: "40%" });
    },
    [fitView, setNodes],
  );

  const updateBlock = useCallback(
    (id: string, block: BlockData) =>
      setNodes((current) => current.map((node) => (node.id === id && node.type === "step" ? { ...node, data: block } : node))),
    [setNodes],
  );

  const patchTrigger = useCallback((change: Partial<TriggerDraft>) => setTrigger((value) => ({ ...value, ...change })), []);

  const changeKind = useCallback(
    (kind: TriggerKind) => {
      const next = retarget(draftRef.current, kind);
      const blocks = new Map(next.nodes.map((node) => [node.id, blockDataOf(node)]));

      setTrigger(next.trigger);
      setNodes((current) => current.map((node) => (node.type === "step" ? { ...node, data: blocks.get(node.id) ?? node.data } : node)));
    },
    [setNodes],
  );

  const arrange = useCallback(() => {
    const laid = autoLayout(draftRef.current);
    const places = new Map(laid.nodes.map((node) => [node.id, node.pos]));

    setNodes((current) =>
      current.map((node) => ({ ...node, position: node.id === TRIGGER_ID ? laid.triggerPos : (places.get(node.id) ?? node.position) })),
    );
    setTimeout(() => void fitView({ ...FIT, duration: 300 }), 60);
  }, [fitView, setNodes]);

  const selected = nodes.filter((node) => node.selected);
  const only = selected.length === 1 ? selected[0]! : null;
  const selection: Selection =
    only?.type === "trigger" ? { kind: "trigger" } : only?.type === "step" ? { kind: "block", id: only.id, block: only.data } : null;

  const context = useMemo<FlowContextValue>(
    () => ({ trigger, names, problems: problemsByNode(problems), removeNode, removeLink }),
    [trigger, names, problems, removeNode, removeLink],
  );

  return (
    <div className="flex flex-col gap-4">
      <Section
        icon={GitBranch}
        tint="violet"
        title={meta.id ? "Edit automation" : "New automation"}
        hint="Build the flow on the canvas: a trigger, then the blocks it leads to."
        action={
          <div className="flex items-center gap-2">
            <Label htmlFor="automation-enabled" className="text-xs text-muted-foreground">
              Active
            </Label>
            <Switch
              id="automation-enabled"
              checked={meta.enabled}
              onCheckedChange={(enabled) => setMeta((value) => ({ ...value, enabled }))}
            />
          </div>
        }
      >
        <div className="flex max-w-xl flex-col gap-1.5">
          <Label htmlFor="automation-name">Name</Label>
          <Input
            id="automation-name"
            maxLength={60}
            value={meta.name}
            placeholder="Welcome new members"
            onChange={(event) => setMeta((value) => ({ ...value, name: event.target.value }))}
          />
        </div>
      </Section>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex min-w-0 flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border bg-card px-3 py-1.5 text-xs text-muted-foreground tabular-nums"
              aria-label="Limits"
            >
              <Counter label="Blocks" value={usage.blocks} max={maxBlocks} />
              <Counter label="Longest path" value={usage.path} max={LIMITS.pathLength} />
              <Counter label="Delays" value={usage.delays} max={LIMITS.delays} />
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={arrange}>
                <LayoutGrid /> Auto layout
              </Button>
              <Button variant="outline" size="sm" onClick={() => void fitView({ ...FIT, duration: 300 })}>
                <UnfoldHorizontal /> Fit view
              </Button>
            </div>
          </div>
          <div
            ref={stage}
            className="relative h-[75dvh] min-h-[420px] overflow-hidden rounded-xl border bg-background sm:h-[70dvh] sm:min-h-[560px]"
            onDragOver={(event) => {
              if (event.dataTransfer.types.includes(DRAG_TYPE)) {
                event.preventDefault();
                event.dataTransfer.dropEffect = "move";
              }
            }}
            onDrop={(event) => {
              const type = event.dataTransfer.getData(DRAG_TYPE);

              if (!isBlockType(type)) return;

              event.preventDefault();

              const at = screenToFlowPosition({ x: event.clientX, y: event.clientY });

              addBlock(type, { x: at.x - HALF.x, y: at.y - HALF.y });
            }}
          >
            <FlowProvider value={context}>
              <ReactFlow<CanvasNode, CanvasEdge>
                className="automation-flow"
                aria-label="Automation canvas"
                nodes={nodes}
                edges={edges}
                nodeTypes={nodeTypes}
                edgeTypes={edgeTypes}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                onConnect={onConnect}
                onConnectEnd={onConnectEnd}
                isValidConnection={isValidConnection}
                onPaneContextMenu={(event) => {
                  event.preventDefault();
                  setMenu({
                    x: event.clientX,
                    y: event.clientY,
                    flow: screenToFlowPosition({ x: event.clientX, y: event.clientY }),
                    from: null,
                  });
                }}
                fitView
                fitViewOptions={FIT}
                minZoom={0.3}
                maxZoom={1.5}
                snapToGrid
                snapGrid={[GRID, GRID]}
                deleteKeyCode={["Delete", "Backspace"]}
                connectionRadius={32}
                attributionPosition="bottom-center"
              >
                <Background variant={BackgroundVariant.Dots} gap={GRID} size={1.5} />
                <Controls showInteractive={false} position="bottom-left" />
                <MiniMap pannable zoomable position="bottom-right" aria-label="Overview of the canvas" />
                <Panel position="top-left">
                  <Palette full={full} onAdd={(type) => addBlock(type, centre())} />
                </Panel>
                {toast ? (
                  <Panel position="bottom-center" className="mb-10">
                    <p role="status" className="rounded-lg border border-danger/50 bg-card px-3 py-2 text-sm shadow-md">
                      {toast}
                    </p>
                  </Panel>
                ) : null}
              </ReactFlow>
            </FlowProvider>
            {menu ? (
              <AddMenu
                at={menu}
                full={full}
                title={menu.from ? "Add the next block" : "Add a block here"}
                onClose={() => setMenu(null)}
                onPick={(type) => {
                  addBlock(type, { x: menu.flow.x, y: menu.flow.y - HALF.y }, menu.from);
                  setMenu(null);
                }}
              />
            ) : null}
          </div>
        </div>

        <aside className="flex min-w-0 flex-col gap-4">
          <Inspector
            selection={selection}
            trigger={trigger}
            around={{ trigger: trigger.kind, channels: data.channels, roles: data.roles }}
            onTrigger={patchTrigger}
            onRetarget={changeKind}
            onBlock={updateBlock}
            onRemove={removeNode}
          />
          <Problems problems={problems} onPick={select} />
        </aside>
      </div>

      <div className="sticky bottom-[max(1rem,env(safe-area-inset-bottom))] z-10 flex items-center justify-between gap-2 rounded-lg border bg-card px-3 py-2 shadow-sm sm:gap-3 sm:px-4 sm:py-3">
        <p
          id="automation-save-state"
          role="status"
          className={cn(
            "line-clamp-2 min-w-0 flex-1 text-xs break-words sm:text-sm",
            notice?.tone === "error" || problems.length > 0 ? "text-danger" : "text-muted-foreground",
          )}
        >
          {notice?.text ??
            (problems.length > 0
              ? `Cannot save yet: ${problems[0]!.text}${problems.length > 1 ? ` (and ${problems.length - 1} more)` : ""}`
              : "Ready to save.")}
        </p>
        <div className="flex shrink-0 gap-2">
          <Button variant="outline" disabled={busy} onClick={() => (setNotice(null), onClose())}>
            Cancel
          </Button>
          <Button
            disabled={busy || problems.length > 0}
            aria-describedby="automation-save-state"
            onClick={() =>
              run(
                () => saveAutomation(guildId, { id: meta.id, name: meta.name.trim(), enabled: meta.enabled, graph: graphOf(draft) }),
                "Saved.",
                onClose,
              )
            }
          >
            <SwapLabel active={busy} idle="Save automation" busy="Saving…" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function Counter({ label, value, max }: Readonly<{ label: string; value: number; max: number }>) {
  return (
    <span className={cn("tabular-nums", value > max && "text-danger")}>
      {label} {value}/{max}
    </span>
  );
}
