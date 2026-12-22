"use client";

import "@xyflow/react/dist/style.css";

import {
  Background,
  BackgroundVariant,
  ReactFlow,
  ReactFlowProvider,
  useEdgesState,
  useNodesState,
  useReactFlow,
  useViewport,
  type Connection,
  type FinalConnectionState,
} from "@xyflow/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { saveAutomation } from "@/app/servers/[guildId]/automation/actions";
import { draftOf, edgesOf, nodesOf, type CanvasEdge, type CanvasNode, type StepNode } from "@/components/automation/flow-model";
import {
  BLOCK_LABELS,
  LIMITS,
  TRIGGER_ID,
  TRIGGER_LABELS,
  blockAllowed,
  autoLayout,
  blockDataOf,
  connect,
  graphOf,
  handlesOf,
  newBlock,
  newNodeId,
  problemsByNode,
  problemsOf,
  reachableFrom,
  refusalOf,
  retarget,
  triggerSummary,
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
import { Icon } from "@/v2/icon";
import { wheelZoomFactor } from "@/v2/wheel-zoom";
import { Switch } from "@/v2/primitives";
import { useToast } from "@/v2/toast";
import { FlowProvider, type FlowContextValue } from "./context";
import { BlockForm, TriggerForm, type Around } from "./fields";
import { ADD_SECTIONS, BLOCK_VIEW, TRIGGER_ICON } from "./meta";
import { CONDITION_HEIGHT, Link as CableLink, NODE_HEIGHT, NODE_WIDTH, StepBlock, TriggerBlock } from "./nodes";

const nodeTypes = { step: StepBlock, trigger: TriggerBlock };
const edgeTypes = { link: CableLink };
const FIT = { padding: 0.18, maxZoom: 1 } as const;
/** Horizontal distance between a block and the one added after it. */
const STEP = 280;
const OUTPUT_Y: Readonly<Record<Handle, number>> = { start: 32, next: 32, then: 28, else: 60 };

type Source = Readonly<{ source: string; handle: Handle }>;
type Drawer =
  Readonly<{ mode: "add"; from: Source | null; edgeId: string | null; at: Position | null }> | Readonly<{ mode: "inspect" }> | null;

const heightOf = (node: CanvasNode) => (node.type === "step" && node.data.type === "condition" ? CONDITION_HEIGHT : NODE_HEIGHT);

/** The free workspace of one automation: a trigger, then steps linked by cables. Saving sends the whole graph; the database validates it. */
export function AutomationEditor(
  props: Readonly<{ guildId: string; listHref: string; data: Automations; initial: AutomationDraft; blank?: boolean }>,
) {
  return (
    <ReactFlowProvider>
      <Editor {...props} />
    </ReactFlowProvider>
  );
}

function Editor({
  guildId,
  listHref,
  data,
  initial,
  blank = false,
}: Readonly<{ guildId: string; listHref: string; data: Automations; initial: AutomationDraft; blank?: boolean }>) {
  const { screenToFlowPosition, fitView, zoomIn, zoomOut, zoomTo, getNodes, getViewport, setViewport } = useReactFlow<
    CanvasNode,
    CanvasEdge
  >();
  const { zoom } = useViewport();
  const router = useRouter();
  const toast = useToast();
  const [meta, setMeta] = useState({ id: initial.id, name: initial.name, enabled: initial.enabled });
  const [trigger, setTrigger] = useState(initial.trigger);
  const [nodes, setNodes, onNodesChange] = useNodesState<CanvasNode>(nodesOf(initial));
  const [edges, setEdges, onEdgesChange] = useEdgesState<CanvasEdge>(edgesOf(initial.edges));
  const [drawer, setDrawer] = useState<Drawer>(initial.id === null && !blank ? { mode: "inspect" } : null);
  // A blank automation shows the "Add first step" card until its trigger is picked.
  const [started, setStarted] = useState(!blank);
  const [query, setQuery] = useState("");
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState(false);
  const stage = useRef<HTMLElement>(null);

  // React Flow's own wheel zoom jumps by far more than 5% a notch: take the wheel over in the capture phase.
  useEffect(() => {
    const element = stage.current;

    if (!element) {
      return;
    }

    const onWheel = (event: WheelEvent) => {
      const target = event.target instanceof Element ? event.target : null;

      if (!target?.closest(".react-flow") || target.closest(".nowheel")) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      const rect = element.getBoundingClientRect();
      const { x, y, zoom: current } = getViewport();
      const next = Math.min(1.5, Math.max(0.3, current * wheelZoomFactor(event)));
      const ratio = next / current;
      const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      void setViewport({ zoom: next, x: point.x - (point.x - x) * ratio, y: point.y - (point.y - y) * ratio });
    };

    element.addEventListener("wheel", onWheel, { capture: true, passive: false });

    return () => element.removeEventListener("wheel", onWheel, { capture: true });
  }, [getViewport, setViewport]);

  const draft = useMemo(() => draftOf(meta, trigger, nodes, edges), [meta, trigger, nodes, edges]);
  const draftRef = useRef(draft);
  const fingerprint = useMemo(() => JSON.stringify(draft), [draft]);
  // A new automation is never "saved": its first save is what creates it.
  const [baseline, setBaseline] = useState(initial.id === null && !blank ? "" : fingerprint);
  const dirty = fingerprint !== baseline || (blank && started && meta.id === null);

  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  // A new automation opens on its trigger, the one thing to choose first.
  useEffect(() => {
    if (initial.id === null) setNodes((current) => current.map((node) => (node.id === TRIGGER_ID ? { ...node, selected: true } : node)));
  }, [initial.id, setNodes]);

  const problems = useMemo(() => problemsOf(draft), [draft]);
  const byNode = useMemo(() => problemsByNode(problems), [problems]);
  const names = useMemo<Names>(
    () => ({
      channels: new Map(data.channels.map((channel) => [channel.id, channel.name])),
      roles: new Map(data.roles.map((role) => [role.id, role.name])),
    }),
    [data.channels, data.roles],
  );
  const maxBlocks = Math.min(data.limits.maxNodes, LIMITS.nodes);
  const full = draft.nodes.length >= maxBlocks;
  const around: Around = { trigger: trigger.kind, channels: data.channels, roles: data.roles };

  const select = useCallback(
    (id: string | null) =>
      setNodes((current) => current.map((node) => (node.selected === (node.id === id) ? node : { ...node, selected: node.id === id }))),
    [setNodes],
  );

  const removeLink = useCallback((edgeId: string) => setEdges((current) => current.filter((edge) => edge.id !== edgeId)), [setEdges]);

  const removeNode = useCallback(
    (id: string) => {
      if (id === TRIGGER_ID) return;

      const before = { nodes: getNodes(), edges };
      const incoming = edges.filter((edge) => edge.target === id);
      const outgoing = edges.filter((edge) => edge.source === id);
      // Deleting a step in the middle of a chain closes the gap, so the rest of the flow keeps running.
      const bridge =
        incoming.length === 1 && outgoing.length === 1
          ? edgesOf([{ source: incoming[0]!.source, handle: incoming[0]!.sourceHandle as Handle, target: outgoing[0]!.target }])
          : [];

      setNodes((current) => current.filter((node) => node.id !== id));
      setEdges((current) => [...current.filter((edge) => edge.source !== id && edge.target !== id), ...bridge]);
      setDrawer((current) => (current?.mode === "inspect" ? null : current));
      toast.info("Step deleted", {
        key: "automation-delete",
        undo: () => {
          setNodes(before.nodes);
          setEdges(before.edges);
        },
      });
    },
    [edges, getNodes, setEdges, setNodes, toast],
  );

  const link = useCallback(
    (source: string, handle: Handle, target: string): boolean => {
      const result = connect(draftRef.current, source, handle, target);

      if (!result.ok) {
        toast.warn(result.reason, { key: "automation-link" });

        return false;
      }

      setEdges(edgesOf(result.draft.edges));

      return true;
    },
    [setEdges, toast],
  );

  /** Where a step added after `from` goes: to the right of its output, nudged until it no longer sits on another block. */
  const freeSpot = useCallback((wanted: Position, height: number): Position => {
    const current = draftRef.current;
    const others = [
      { pos: current.triggerPos, height: NODE_HEIGHT },
      ...current.nodes.map((node) => ({ pos: node.pos, height: node.type === "condition" ? CONDITION_HEIGHT : NODE_HEIGHT })),
    ];
    const spot = { ...wanted };

    for (let guard = 0; guard < 30; guard += 1) {
      const hit = others.some(
        (other) => Math.abs(other.pos.x - spot.x) < NODE_WIDTH + 16 && Math.abs(other.pos.y - spot.y) < (other.height + height) / 2 + 24,
      );

      if (!hit) break;

      spot.y += 96;
    }

    return spot;
  }, []);

  const addBlock = useCallback(
    (type: BlockType, context: Readonly<{ from: Source | null; edgeId: string | null; at: Position | null }>) => {
      const current = draftRef.current;

      if (current.nodes.length >= maxBlocks) {
        toast.warn(`An automation has ${maxBlocks} steps at most.`, { key: "automation-full" });

        return;
      }

      const id = newNodeId(current.nodes);
      const height = type === "condition" ? CONDITION_HEIGHT : NODE_HEIGHT;
      const nodeById = (nodeId: string) => getNodes().find((node) => node.id === nodeId);
      let shifted: ReadonlySet<string> = new Set();
      let pos: Position;
      let source: Source | null = context.from;
      let target: string | null = null;

      const edge = context.edgeId ? edges.find((candidate) => candidate.id === context.edgeId) : undefined;

      if (edge && isHandle(edge.sourceHandle)) {
        const head = nodeById(edge.source);
        const tail = nodeById(edge.target);
        source = { source: edge.source, handle: edge.sourceHandle };
        target = edge.target;
        pos = { x: tail?.position.x ?? 0, y: (head?.position.y ?? 0) + OUTPUT_Y[edge.sourceHandle] - height / 2 };
        shifted = reachableFrom(current.edges, edge.target);
      } else if (source) {
        const head = nodeById(source.source);

        pos = context.at
          ? { x: context.at.x - 8, y: context.at.y - height / 2 }
          : { x: (head?.position.x ?? 0) + STEP, y: (head?.position.y ?? 0) + OUTPUT_Y[source.handle] - height / 2 };
      } else {
        const box = stage.current?.getBoundingClientRect();
        const middle = screenToFlowPosition({
          x: (box?.left ?? 0) + (box?.width ?? 0) * 0.42,
          y: (box?.top ?? 0) + (box?.height ?? 0) / 2,
        });

        pos = { x: Math.round(middle.x), y: Math.round(middle.y - height / 2) };
      }

      const spot = freeSpot(pos, height);
      const added: StepNode = {
        id,
        type: "step",
        position: spot,
        data: blockDataOf(newBlock(type, id, spot, current.trigger.kind)),
        selected: true,
      };

      setNodes((existing) => [
        ...existing.map((node) => {
          const moved = shifted.has(node.id) ? { ...node, position: { x: node.position.x + STEP, y: node.position.y } } : node;

          return moved.selected ? { ...moved, selected: false } : moved;
        }),
        added,
      ]);

      if (source) {
        const first = handlesOf(type)[0]!;
        const from = source;

        setEdges((existing) => [
          ...existing.filter((candidate) => !(candidate.source === from.source && candidate.sourceHandle === from.handle)),
          ...edgesOf([{ source: from.source, handle: from.handle, target: id }]),
          ...(target ? edgesOf([{ source: id, handle: first, target }]) : []),
        ]);
      }

      setDrawer({ mode: "inspect" });
      setQuery("");
    },
    [edges, freeSpot, getNodes, maxBlocks, screenToFlowPosition, setEdges, setNodes, toast],
  );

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
        const reason = refusalOf(draftRef.current, from.source, from.handle, state.toNode.id);

        if (reason) toast.warn(reason, { key: "automation-link" });

        return;
      }

      const point = "changedTouches" in event ? event.changedTouches[0] : event;

      if (!point) return;

      // Dropped on empty space: offer the next step right there.
      setDrawer({ mode: "add", from, edgeId: null, at: screenToFlowPosition({ x: point.clientX, y: point.clientY }) });
      setQuery("");
    },
    [screenToFlowPosition, toast],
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

  const tidy = useCallback(() => {
    const laid = autoLayout(draftRef.current);
    const places = new Map(laid.nodes.map((node) => [node.id, node.pos]));

    setNodes((current) =>
      current.map((node) => ({ ...node, position: node.id === TRIGGER_ID ? laid.triggerPos : (places.get(node.id) ?? node.position) })),
    );
    setTimeout(() => void fitView({ ...FIT, duration: 300 }), 60);
  }, [fitView, setNodes]);

  const linked = useMemo(() => new Set(edges.map((edge) => `${edge.source}:${edge.sourceHandle}`)), [edges]);
  const context = useMemo<FlowContextValue>(
    () => ({
      trigger,
      names,
      problems: byNode,
      linked,
      openAdd: (from) => (setDrawer({ mode: "add", from, edgeId: null, at: null }), setQuery("")),
      insertOn: (edgeId) => (setDrawer({ mode: "add", from: null, edgeId, at: null }), setQuery("")),
      removeLink,
    }),
    [trigger, names, byNode, linked, removeLink],
  );

  const selectedNode = nodes.find((node) => node.selected) ?? null;
  const save = async () => {
    if (saving) return;

    if (problems.length > 0) {
      setTried(true);
      const first = problems.find((problem) => problem.nodeId !== null);

      if (first?.nodeId) {
        select(first.nodeId);
        setDrawer({ mode: "inspect" });
      }

      toast.warn(problems[0]!.text, { key: "automation-save" });

      return;
    }

    setSaving(true);
    const result = await saveAutomation(guildId, { id: meta.id, name: meta.name.trim(), enabled: meta.enabled, graph: graphOf(draft) });
    setSaving(false);

    if (!result.ok) {
      toast.bad(result.message, { key: "automation-save" });

      return;
    }

    toast.ok("Automation saved", { key: "automation-save" });
    setBaseline(fingerprint);
    setTried(false);

    // A new automation has no id until the list loads it back.
    if (meta.id === null) router.replace(listHref);
    else router.refresh();
  };

  const status = saving
    ? "Saving…"
    : dirty
      ? problems.length > 0 && tried
        ? "Fix the marked steps to save"
        : "Unsaved changes"
      : "All changes saved";
  const stateClass = dirty ? "dirty" : "";

  return (
    <div className="wfa">
      <div className="fs">
        <header className="tb">
          <Link className="icb" href={listHref} aria-label="Back to automations">
            <Icon name="back" />
          </Link>
          <span className="crumb">Automation /</span>
          <input
            className="nmi"
            type="text"
            aria-label="Automation name"
            placeholder="Untitled automation"
            maxLength={60}
            value={meta.name}
            onChange={(event) => setMeta((value) => ({ ...value, name: event.target.value }))}
          />
          <span className="sp" />
          <span className={`st ${stateClass}`} aria-live="polite">
            {status}
          </span>
          <span className="sep" />
          <label className="sw-l">
            <span>{meta.enabled ? "Active" : "Paused"}</span>
            <Switch checked={meta.enabled} label="Active" onChange={(enabled) => setMeta((value) => ({ ...value, enabled }))} />
          </label>
          <button type="button" className={`btn${dirty ? "" : " off"}`} disabled={saving} onClick={() => void save()}>
            Save
          </button>
        </header>

        <main className="cv" ref={stage}>
          <FlowProvider value={context}>
            <ReactFlow<CanvasNode, CanvasEdge>
              className={started ? "wf-flow" : "wf-flow wf-blank"}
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
              onNodeClick={(_, node) => {
                select(node.id);
                setDrawer({ mode: "inspect" });
              }}
              onPaneClick={() => {
                select(null);
                setDrawer(null);
              }}
              onNodeDragStart={(_, node) => {
                select(node.id);
                setDrawer({ mode: "inspect" });
              }}
              fitView
              fitViewOptions={FIT}
              minZoom={0.3}
              maxZoom={1.5}
              deleteKeyCode={["Delete", "Backspace"]}
              connectionRadius={32}
              proOptions={{ hideAttribution: true }}
            >
              <Background variant={BackgroundVariant.Dots} gap={24} size={1.6} color="var(--dot)" />
            </ReactFlow>
          </FlowProvider>

          {!started && (
            <button
              type="button"
              className="wf-first"
              onClick={() => {
                setStarted(true);
                select(TRIGGER_ID);
                setDrawer({ mode: "inspect" });
              }}
            >
              <span className="tile ac">
                <Icon name="plus" />
              </span>
              <b>Add first step</b>
              <small>Pick the event that starts this automation</small>
            </button>
          )}
          <div className="ctl tl">
            <button
              type="button"
              disabled={full}
              onClick={() => (select(null), setDrawer({ mode: "add", from: null, edgeId: null, at: null }), setQuery(""))}
            >
              <Icon name="plus" />
              Add step
            </button>
            <i />
            <button type="button" onClick={tidy}>
              <Icon name="tidy" />
              Tidy up
            </button>
          </div>
          <div className="ctl bl">
            <button type="button" aria-label="Zoom out" onClick={() => void zoomOut({ duration: 200 })}>
              <Icon name="minus" />
            </button>
            <button type="button" className="zv" aria-label="Reset zoom" onClick={() => void zoomTo(1, { duration: 200 })}>
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => void zoomIn({ duration: 200 })}>
              <Icon name="plus" />
            </button>
            <i />
            <button type="button" aria-label="Fit to screen" onClick={() => void fitView({ ...FIT, duration: 300 })}>
              <Icon name="fit" />
            </button>
          </div>

          <aside className={`wdr${drawer ? " on" : ""}`} aria-label="Step panel" aria-hidden={drawer === null}>
            {drawer?.mode === "add" ? (
              <AddPanel
                names={names}
                trigger={trigger}
                from={drawer.from}
                edgeId={drawer.edgeId}
                edges={edges}
                nodes={nodes}
                query={query}
                full={full}
                maxBlocks={maxBlocks}
                onQuery={setQuery}
                onClose={() => setDrawer(null)}
                onPick={(type) => addBlock(type, { from: drawer.from, edgeId: drawer.edgeId, at: drawer.at })}
              />
            ) : null}
            {drawer?.mode === "inspect" && selectedNode ? (
              <InspectPanel
                node={selectedNode}
                trigger={trigger}
                names={names}
                around={around}
                problems={byNode.get(selectedNode.id) ?? []}
                tried={tried}
                onClose={() => (select(null), setDrawer(null))}
                onTrigger={patchTrigger}
                onRetarget={changeKind}
                onBlock={updateBlock}
                onRemove={removeNode}
              />
            ) : null}
          </aside>
        </main>
      </div>
    </div>
  );
}

const isHandle = (value: string | null | undefined): value is Handle =>
  value === "start" || value === "next" || value === "then" || value === "else";

function DrawerHead({
  icon,
  tone,
  kicker,
  title,
  onClose,
}: Readonly<{ icon: Parameters<typeof Icon>[0]["name"]; tone: string; kicker: string; title: string; onClose: () => void }>) {
  return (
    <div className="dh">
      <span className={`tile ${tone}`}>
        <Icon name={icon} />
      </span>
      <span className="grow">
        <span className="k">{kicker}</span>
        <b>{title}</b>
      </span>
      <button type="button" className="icb" aria-label="Close panel" onClick={onClose}>
        <Icon name="x" />
      </button>
    </div>
  );
}

/** "What happens next?": the steps that can be added, grouped, with a search. */
function AddPanel({
  names,
  trigger,
  from,
  edgeId,
  edges,
  nodes,
  query,
  full,
  maxBlocks,
  onQuery,
  onClose,
  onPick,
}: Readonly<{
  names: Names;
  trigger: TriggerDraft;
  from: Source | null;
  edgeId: string | null;
  edges: readonly CanvasEdge[];
  nodes: readonly CanvasNode[];
  query: string;
  full: boolean;
  maxBlocks: number;
  onQuery: (query: string) => void;
  onClose: () => void;
  onPick: (type: BlockType) => void;
}>) {
  const needle = query.trim().toLowerCase();
  const sections = ADD_SECTIONS.map((section) => ({
    label: section.label,
    items: section.types.filter(
      (type) =>
        blockAllowed(type, trigger.kind) && (!needle || `${BLOCK_LABELS[type]} ${BLOCK_VIEW[type].desc}`.toLowerCase().includes(needle)),
    ),
  })).filter((section) => section.items.length > 0);

  const titleOf = (id: string) => {
    const node = nodes.find((candidate) => candidate.id === id);

    return node?.type === "step" ? BLOCK_LABELS[node.data.type] : TRIGGER_LABELS[trigger.kind].name;
  };
  const edge = edgeId ? edges.find((candidate) => candidate.id === edgeId) : undefined;
  const hint = full
    ? `An automation has ${maxBlocks} steps at most.`
    : edge
      ? `Inserted between ${titleOf(edge.source)} and ${titleOf(edge.target)}.`
      : from
        ? `Connects after ${titleOf(from.source)}${from.handle === "then" ? " (Yes)" : from.handle === "else" ? " (No)" : ""}.`
        : "Pick the next step.";
  void names;

  return (
    <>
      <DrawerHead icon="plus" tone="ac" kicker="Add step" title="What happens next?" onClose={onClose} />
      <label className="sch">
        <Icon name="search" />
        <input
          type="text"
          aria-label="Search steps"
          placeholder="Search steps…"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>
      <div className="ctxn">{hint}</div>
      <div className="al">
        {sections.map((section) => (
          <div key={section.label}>
            <div className="sec">{section.label}</div>
            {section.items.map((type, index) => (
              <button
                key={type}
                type="button"
                className="opt"
                disabled={full}
                style={{ animationDelay: `${index * 22}ms` }}
                onClick={() => onPick(type)}
              >
                <span className={`tile ${BLOCK_VIEW[type].tone}`}>
                  <Icon name={BLOCK_VIEW[type].icon} />
                </span>
                <span className="grow">
                  <b>{BLOCK_LABELS[type]}</b>
                  <small>{BLOCK_VIEW[type].desc}</small>
                </span>
              </button>
            ))}
          </div>
        ))}
        {sections.length === 0 ? <div className="noat">No step matches “{query}”.</div> : null}
      </div>
    </>
  );
}

/** The settings of the selected trigger or step. */
function InspectPanel({
  node,
  trigger,
  names,
  around,
  problems,
  tried,
  onClose,
  onTrigger,
  onRetarget,
  onBlock,
  onRemove,
}: Readonly<{
  node: CanvasNode;
  trigger: TriggerDraft;
  names: Names;
  around: Around;
  problems: readonly string[];
  tried: boolean;
  onClose: () => void;
  onTrigger: (change: Partial<TriggerDraft>) => void;
  onRetarget: (kind: TriggerKind) => void;
  onBlock: (id: string, block: BlockData) => void;
  onRemove: (id: string) => void;
}>) {
  const isTrigger = node.type === "trigger";
  const block = node.type === "step" ? node.data : null;

  return (
    <>
      <DrawerHead
        icon={block ? BLOCK_VIEW[block.type].icon : TRIGGER_ICON[trigger.kind]}
        tone={block ? BLOCK_VIEW[block.type].tone : "ac"}
        kicker={block ? BLOCK_VIEW[block.type].kind : "Trigger"}
        title={block ? BLOCK_LABELS[block.type] : TRIGGER_LABELS[trigger.kind].name}
        onClose={onClose}
      />
      <div className="db">
        {problems.length > 0 ? (
          <div className="todo" role="status">
            <Icon name="alert" />
            <span>{problems.map((text) => text.replace(/^[^:]+: /, "")).join(" ")}</span>
          </div>
        ) : null}
        {isTrigger ? (
          <>
            <TriggerForm trigger={trigger} around={around} invalid={tried} onRetarget={onRetarget} onChange={onTrigger} />
            <span className="hint">{TRIGGER_LABELS[trigger.kind].hint}</span>
            <span className="hint">{triggerSummary(trigger, names)}</span>
          </>
        ) : block ? (
          <BlockForm block={block} around={around} invalid={tried} onChange={(next) => onBlock(node.id, next)} />
        ) : null}
      </div>
      {block ? (
        <div className="df">
          <button type="button" className="btn ghost" data-hold="Hold to delete" onClick={() => onRemove(node.id)}>
            <Icon name="trash" />
            Delete step
          </button>
        </div>
      ) : null}
    </>
  );
}

void heightOf;
