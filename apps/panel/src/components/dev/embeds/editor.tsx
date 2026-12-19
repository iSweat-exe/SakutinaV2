"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ArrowLeft,
  Film,
  Grid3x3,
  Image as ImageIcon,
  FileText,
  Group as GroupIcon,
  RotateCcw,
  RotateCw,
  Save,
  SlidersHorizontal,
  SquareStop,
  Sparkles,
  Braces,
  CircleQuestionMark,
  Ungroup,
} from "runeicons-react";
import {
  assetsOf,
  designWarnings,
  exampleValues,
  variablesUsed,
  VARIABLES,
  type DesignValues,
  type EmbedDesign,
  type LayerType,
} from "@sakutina/embed-design";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  addLayer,
  ancestorIds,
  canAddLayer,
  canGroup,
  commit,
  copyLayers,
  duplicateLayers,
  findLayer,
  groupLayers,
  moveLayers,
  newLayer,
  pasteLayers,
  patchLayers,
  redo,
  removeLayers,
  replace,
  startHistory,
  stepLayers,
  undo,
  ungroupLayers,
  type History,
} from "@/lib/embeds/model";
import type { EmbedMode } from "@/lib/embeds/mode";
import { previewSample, type PreviewAccount } from "@/lib/embeds/sample-data";
import { download, designBlob, storeFor, type EmbedStore } from "@/lib/embeds/store";
import { ContextMenu, ContextMenuTrigger } from "@/components/ui/context-menu";
import { EmbedCanvas, type ContextTarget } from "./canvas";
import { LayerContextMenu } from "./context-menu";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { Inspector } from "./inspector";
import { LayersPanel } from "./layers-panel";
import { MediaDialog, type MediaKind } from "./media-dialog";
import { useGoogleFonts } from "./use-google-fonts";

const NO_SERVER = "__none__";

/** Copy/paste survives moving between two designs in the same tab. */
let memoryClipboard = "";

type SampleValues = Readonly<{ text: Readonly<Record<string, string>>; ratios: Readonly<Record<string, number>> }>;
type EngineState = Readonly<{
  status: "idle" | "loading" | "ready" | "error";
  message?: string;
  format?: string;
  bytes?: number;
  warnings?: readonly string[];
}>;

const typing = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName));

function measure(url: string): Promise<{ w: number; h: number } | null> {
  return new Promise((resolve) => {
    const image = new window.Image();

    image.onload = () => resolve({ w: image.naturalWidth, h: image.naturalHeight });
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export function EmbedEditor({ name, mode, account }: Readonly<{ name: string; mode: EmbedMode; account: PreviewAccount | null }>) {
  const store = useMemo(() => storeFor(mode), [mode]);
  const [history, setHistory] = useState<History<EmbedDesign> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string>("");

  useEffect(() => {
    let cancelled = false;

    void store.loadDesign(name).then((result) => {
      if (cancelled) {
        return;
      }

      if (result.ok) {
        setHistory(startHistory(result.value));
        setSaved(JSON.stringify(result.value));
      } else {
        setLoadError(result.errors.join(" "));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [store, name]);

  if (loadError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Alert variant="destructive">
          <AlertDescription>{loadError}</AlertDescription>
        </Alert>
        <Button asChild variant="outline" className="min-h-11">
          <Link href="/dev/embeds">Back to designs</Link>
        </Button>
      </div>
    );
  }

  if (!history) {
    return <div className="h-[60svh] animate-pulse rounded-xl bg-muted" />;
  }

  return (
    <Workspace
      store={store}
      history={history}
      setHistory={setHistory as (update: (current: History<EmbedDesign>) => History<EmbedDesign>) => void}
      saved={saved}
      setSaved={setSaved}
      account={account}
    />
  );
}

function Workspace({
  store,
  history,
  setHistory,
  saved,
  setSaved,
  account,
}: Readonly<{
  store: EmbedStore;
  history: History<EmbedDesign>;
  setHistory: (update: (current: History<EmbedDesign>) => History<EmbedDesign>) => void;
  saved: string;
  setSaved: (value: string) => void;
  account: PreviewAccount | null;
}>) {
  const design = history.present;
  const [rawSelection, setRawSelection] = useState<readonly string[]>([]);
  // Below `lg` the three panels do not fit side by side: one is shown at a time.
  const [panel, setPanel] = useState<"canvas" | "layers" | "inspector">("canvas");
  const [rawScope, setScope] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [menuTarget, setMenuTarget] = useState<ContextTarget>({ layerId: null, point: null });
  const [helpOpen, setHelpOpen] = useState(false);
  // Undo, delete or an import can remove what is selected: never hand stale ids to the rest of the editor.
  const selection = useMemo(() => rawSelection.filter((id) => findLayer(history.present, id) !== null), [rawSelection, history.present]);
  const scope = rawScope !== null && findLayer(history.present, rawScope)?.type === "group" ? rawScope : null;
  /** `scope` left out keeps the current group; `null` goes back to the top level. */
  const select = useCallback((ids: readonly string[], nextScope?: string | null) => {
    setRawSelection(ids);

    if (nextScope !== undefined) {
      setScope(nextScope);
    }
  }, []);
  const setSelection = useCallback((ids: readonly string[]) => select(ids), [select]);

  useGoogleFonts(design);

  const [grid, setGrid] = useState(8);
  const [showGrid, setShowGrid] = useState(false);
  const [snap, setSnap] = useState(true);
  // What the developer typed in "Preview data"; it wins over their own profile, which wins over the catalogue's examples.
  const [sample, setSample] = useState<SampleValues>({ text: {}, ratios: {} });
  const [guildId, setGuildId] = useState<string | null>(account?.guilds[0]?.guildId ?? null);
  const profile = useMemo(() => previewSample(account, guildId), [account, guildId]);
  const [dataOpen, setDataOpen] = useState(false);
  const [mediaTarget, setMediaTarget] = useState<{ kind: MediaKind; target: string } | null>(null);
  const [mediaVersion, setMediaVersion] = useState(0);
  const [engineOn, setEngineOn] = useState(false);
  const [engineImage, setEngineImage] = useState<string | null>(null);
  const [engine, setEngine] = useState<EngineState>({ status: "idle" });
  const [status, setStatus] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const serialized = useMemo(() => JSON.stringify(design), [design]);
  const dirty = serialized !== saved;
  const local = store.mode === "local";

  const media = useCallback((asset: string) => store.mediaUrl(asset), [store, mediaVersion]); // eslint-disable-line react-hooks/exhaustive-deps -- the version tells when files changed
  const values: DesignValues = useMemo(() => {
    const base = exampleValues();

    return {
      ...base,
      text: { ...base.text, ...profile.text, ...sample.text },
      ratios: { ...base.ratios, ...profile.ratios, ...sample.ratios },
    };
  }, [sample, profile]);

  const change = useCallback(
    (next: EmbedDesign, key?: string) => setHistory((current) => commit(current, next, key ?? null)),
    [setHistory],
  );
  const gesture = useCallback(
    (next: EmbedDesign, phase: "start" | "continue") =>
      setHistory((current) => (phase === "start" ? commit(current, next) : replace(current, next))),
    [setHistory],
  );

  /* ---- Saving ---- */

  const save = useCallback(async () => {
    const result = await store.saveDesign(design);

    if (result.ok) {
      setSaved(JSON.stringify(design));
      setStatus({ tone: "ok", text: local ? `Saved to apps/bot/assets/embeds/${design.name}.json` : "Draft stored in this browser" });
    } else {
      setStatus({ tone: "error", text: result.errors.join(" ") });
    }
  }, [store, design, local, setSaved]);

  // The deployed panel has no file to write: keep a draft in the browser so a reload loses nothing.
  useEffect(() => {
    if (local || !dirty) {
      return;
    }

    const timer = setTimeout(() => void save(), 600);

    return () => clearTimeout(timer);
  }, [local, dirty, save]);

  useEffect(() => {
    if (!dirty || !local) {
      return;
    }

    const warn = (event: BeforeUnloadEvent) => event.preventDefault();

    window.addEventListener("beforeunload", warn);

    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, local]);

  /* ---- Real engine preview ---- */

  useEffect(() => {
    if (!engineOn || !local) {
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setEngine((current) => ({ ...current, status: "loading" }));

      try {
        const response = await fetch("/dev/embed-api/preview", {
          method: "POST",
          body: JSON.stringify({ design, text: values.text, ratios: values.ratios, images: profile.imageUrls }),
          signal: controller.signal,
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;

          setEngine({ status: "error", message: body?.error ?? `The engine refused the design (${response.status}).` });

          return;
        }

        const blob = await response.blob();

        setEngineImage((previous) => {
          if (previous) URL.revokeObjectURL(previous);

          return URL.createObjectURL(blob);
        });
        setEngine({
          status: "ready",
          format: blob.type.replace("image/", "").toUpperCase(),
          bytes: blob.size,
          warnings: JSON.parse(response.headers.get("X-Embed-Warnings") ?? "[]") as string[],
        });
      } catch (error) {
        if (!(error instanceof DOMException && error.name === "AbortError")) {
          setEngine({ status: "error", message: "The engine did not answer." });
        }
      }
    }, 350);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [engineOn, local, design, values, profile, mediaVersion]);

  /* ---- Editing actions ---- */

  const add = useCallback(
    (layer: ReturnType<typeof newLayer>) => {
      if (!canAddLayer(design)) {
        setStatus({ tone: "error", text: "A design has at most 64 layers." });

        return;
      }

      change(addLayer(design, layer));
      select([layer.id], null);
    },
    [design, change, select],
  );

  const addShape = (type: Extract<LayerType, "rect" | "text" | "progress">) => add(newLayer(design, type));

  const duplicate = useCallback(() => {
    if (selection.length === 0) return;

    const result = duplicateLayers(design, selection);

    change(result.design);
    setSelection(result.ids);
  }, [design, selection, change, setSelection]);

  const remove = useCallback(() => {
    if (selection.length === 0) return;

    change(removeLayers(design, selection));
    setSelection([]);
  }, [design, selection, change, setSelection]);

  const group = useCallback(() => {
    const result = groupLayers(design, selection);

    if (!result) {
      setStatus({ tone: "error", text: "Select at least one layer to group (a design has at most 64 layers, groups nest 4 deep)." });

      return;
    }

    change(result.design);
    select([result.id], ancestorIds(result.design, result.id).at(-1) ?? null);
  }, [design, selection, change, select]);

  const ungroup = useCallback(() => {
    const result = ungroupLayers(design, selection);

    if (result.ids.length === 0) {
      return;
    }

    change(result.design);
    select(result.ids, ancestorIds(result.design, result.ids[0]!).at(-1) ?? null);
  }, [design, selection, change, select]);

  const paste = useCallback(
    (at?: { x: number; y: number } | null) => {
      const pasted = pasteLayers(design, memoryClipboard, at ? { at } : {});

      if (pasted) {
        change(pasted.design);
        select(pasted.ids, null);
      }
    },
    [design, change, select],
  );

  const copy = useCallback(() => {
    if (selection.length > 0) {
      memoryClipboard = copyLayers(design, selection);
    }
  }, [design, selection]);

  async function onPickMedia(file: string) {
    const target = mediaTarget;

    setMediaTarget(null);

    if (!target) return;

    if (target.kind === "background") {
      change({ ...design, background: { kind: "asset", asset: file } });

      return;
    }

    if (target.target !== "new") {
      change(
        patchLayers(design, [target.target], (layer) =>
          layer.type === "gif"
            ? { ...layer, asset: file }
            : layer.type === "image"
              ? { ...layer, source: { kind: "asset", asset: file } }
              : layer,
        ),
      );

      return;
    }

    const url = store.mediaUrl(file);
    const size = (url ? await measure(url) : null) ?? undefined;

    add(newLayer(design, target.kind === "gif" ? "gif" : "image", { asset: file, size }));
  }

  function onPickData(name: string) {
    const target = mediaTarget;

    setMediaTarget(null);

    if (target?.target === "new") {
      add({ ...newLayer(design, "image"), source: { kind: "variable", name } } as ReturnType<typeof newLayer>);
    } else if (target) {
      change(
        patchLayers(design, [target.target], (layer) =>
          layer.type === "image" ? { ...layer, source: { kind: "variable", name } } : layer,
        ),
      );
    }
  }

  /* ---- Keyboard ---- */

  const keys = useRef({
    design,
    selection,
    scope,
    duplicate,
    remove,
    group,
    ungroup,
    copy,
    paste,
    select,
    save,
    change,
    history,
    setHistory,
  });

  useEffect(() => {
    keys.current = { design, selection, scope, duplicate, remove, group, ungroup, copy, paste, select, save, change, history, setHistory };
  });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const k = keys.current;
      const mod = event.ctrlKey || event.metaKey;
      const key = event.key.toLowerCase();

      if (mod && key === "s") {
        event.preventDefault();
        void k.save();

        return;
      }

      if (typing(event.target)) {
        return;
      }

      if (mod && event.altKey && event.code === "KeyG") {
        // Ctrl+G belongs to the browser (find next), so grouping is Ctrl+Alt+G and ungrouping adds Shift.
        event.preventDefault();

        if (event.shiftKey) k.ungroup();
        else k.group();
      } else if (mod && key === "z") {
        event.preventDefault();
        k.setHistory((current) => (event.shiftKey ? redo(current) : undo(current)));
      } else if (mod && key === "y") {
        event.preventDefault();
        k.setHistory(redo);
      } else if (mod && key === "d") {
        event.preventDefault();
        k.duplicate();
      } else if (mod && key === "a") {
        event.preventDefault();
        const parent = k.scope ? findLayer(k.design, k.scope) : null;
        const level = parent && parent.type === "group" ? parent.children : k.design.layers;

        k.select(level.filter((layer) => layer.visible && !layer.locked).map((layer) => layer.id));
      } else if (mod && key === "c" && k.selection.length > 0) {
        event.preventDefault();
        k.copy();
      } else if (mod && key === "v") {
        event.preventDefault();
        k.paste();
      } else if (mod && (event.code === "BracketRight" || event.code === "BracketLeft")) {
        event.preventDefault();
        const forward = event.code === "BracketRight";

        k.change(
          stepLayers(k.design, k.selection, forward ? (event.shiftKey ? "front" : "forward") : event.shiftKey ? "back" : "backward"),
        );
      } else if ((event.key === "Delete" || event.key === "Backspace") && k.selection.length > 0) {
        event.preventDefault();
        k.remove();
      } else if (event.key === "Escape") {
        // Like design tools: first leave the group being edited (selecting it), then clear the selection.
        if (k.scope) k.select([k.scope], ancestorIds(k.design, k.scope).at(-1) ?? null);
        else k.select([]);
      } else if (event.key === "?" || (event.key === "/" && event.shiftKey)) {
        event.preventDefault();
        setHelpOpen(true);
      } else if (event.key.startsWith("Arrow") && k.selection.length > 0) {
        event.preventDefault();
        const step = event.shiftKey ? 10 : event.altKey ? 0.1 : 1;
        const [dx, dy] = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[event.key] ?? [0, 0];

        k.change(moveLayers(k.design, k.selection, dx, dy), "arrows");
      }
    };

    window.addEventListener("keydown", onKey);

    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const used = useMemo(() => [...variablesUsed(design)], [design]);

  return (
    <div className="flex flex-col gap-3">
      {local ? (
        <p className="text-xs text-muted-foreground" data-testid="mode-banner">
          <strong className="text-foreground">Local mode.</strong> Save writes <code>apps/bot/assets/embeds/{design.name}.json</code> and
          media into <code>media/</code>; commit them with your change.
        </p>
      ) : (
        <Alert data-testid="mode-banner">
          <AlertDescription>
            <span className="block">
              <strong>Import / export mode.</strong> The deployed panel cannot write to the repository and has no native engine. Your draft
              is kept in this browser; download the .json and its media files and add them to <code>apps/bot/assets/embeds/</code>. Media
              are kept in this tab only. The preview here is an approximation; run <code>bun run dev:local</code> for the real engine.
            </span>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex h-[calc(100dvh-9rem)] min-h-[460px] flex-col overflow-hidden rounded-xl border bg-card lg:h-[calc(100svh-12rem)] lg:min-h-[620px]">
        <div className="scrollbar-none flex flex-nowrap items-center gap-1.5 overflow-x-auto border-b p-2 lg:flex-wrap lg:overflow-visible">
          <Button asChild variant="ghost" size="icon" className="size-9 pointer-coarse:size-10" aria-label="Back to designs">
            <Link href="/dev/embeds">
              <ArrowLeft size={16} />
            </Link>
          </Button>
          <span
            className="max-w-32 shrink-0 truncate px-1 font-display text-sm font-semibold sm:max-w-56"
            title={design.name}
            data-testid="design-name"
          >
            {design.name}
          </span>
          <span
            className={`shrink-0 text-xs whitespace-nowrap ${dirty ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}
            data-testid="save-state"
          >
            {dirty ? (local ? "Unsaved changes" : "Saving draft…") : local ? "Saved" : "Draft saved"}
          </span>

          <Divider />
          <ToolButton label="Undo (Ctrl+Z)" disabled={history.past.length === 0} onClick={() => setHistory(undo)}>
            <RotateCcw size={16} />
          </ToolButton>
          <ToolButton label="Redo (Ctrl+Shift+Z)" disabled={history.future.length === 0} onClick={() => setHistory(redo)}>
            <RotateCw size={16} />
          </ToolButton>

          <Divider />
          <ToolButton label="Group (Ctrl+Alt+G)" disabled={!canGroup(design, selection)} onClick={group}>
            <GroupIcon size={16} />
          </ToolButton>
          <ToolButton
            label="Ungroup (Ctrl+Alt+Shift+G)"
            disabled={!selection.some((id) => findLayer(design, id)?.type === "group")}
            onClick={ungroup}
          >
            <Ungroup size={16} />
          </ToolButton>

          <Divider />
          <AddButton icon={SquareStop} label="Rectangle" onClick={() => addShape("rect")} />
          <AddButton icon={FileText} label="Text" onClick={() => addShape("text")} />
          <AddButton icon={ImageIcon} label="Image" onClick={() => setMediaTarget({ kind: "image", target: "new" })} />
          <AddButton icon={Film} label="GIF" onClick={() => setMediaTarget({ kind: "gif", target: "new" })} />
          <AddButton icon={SlidersHorizontal} label="Progress" onClick={() => addShape("progress")} />

          <div className="ml-auto flex shrink-0 items-center gap-1.5 lg:flex-wrap">
            <label className="flex min-h-9 pointer-coarse:min-h-10 items-center gap-2 rounded-md px-2 text-xs hover:bg-accent">
              <Grid3x3 size={14} /> Grid
              <Switch aria-label="Show grid" checked={showGrid} onCheckedChange={setShowGrid} />
            </label>
            <label
              className="flex min-h-9 pointer-coarse:min-h-10 items-center gap-2 rounded-md px-2 text-xs hover:bg-accent"
              title="Hold Ctrl/Cmd while dragging to snap off for one move"
            >
              Snap
              <Switch aria-label="Snap to guides and grid" checked={snap} onCheckedChange={setSnap} />
            </label>
            <ToolButton label="Keyboard shortcuts (?)" onClick={() => setHelpOpen(true)}>
              <CircleQuestionMark size={16} />
            </ToolButton>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 pointer-coarse:min-h-10 gap-1.5"
              onClick={() => setDataOpen(true)}
            >
              <Braces size={14} /> Preview data
            </Button>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button
                    type="button"
                    variant={engineOn ? "default" : "outline"}
                    size="sm"
                    className="min-h-9 pointer-coarse:min-h-10 gap-1.5"
                    disabled={!local}
                    aria-pressed={engineOn}
                    onClick={() => setEngineOn((value) => !value)}
                  >
                    <Sparkles size={14} /> Preview with the real engine
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {local
                  ? "Draws the design with the same Rust engine as the bot, after each change."
                  : "Only available with bun run dev:local."}
              </TooltipContent>
            </Tooltip>
            {local ? (
              <Button
                type="button"
                size="sm"
                className="min-h-9 pointer-coarse:min-h-10 gap-1.5"
                disabled={!dirty}
                onClick={() => void save()}
              >
                <Save size={14} /> Save
              </Button>
            ) : null}
            <ExportMenu design={design} store={store} />
          </div>
        </div>

        {status ? (
          <p
            role={status.tone === "error" ? "alert" : "status"}
            className={`border-b px-3 py-1.5 text-xs ${status.tone === "error" ? "text-destructive" : "text-muted-foreground"}`}
          >
            {status.text}
          </p>
        ) : null}
        {designWarnings(design).map((warning) => (
          <p
            key={warning}
            role="status"
            data-testid="design-warning"
            className="border-b px-3 py-1.5 text-xs text-amber-600 dark:text-amber-400"
          >
            {warning}
          </p>
        ))}
        {engineOn ? (
          <p className="border-b px-3 py-1.5 text-xs text-muted-foreground" data-testid="engine-status">
            {engine.status === "loading" ? "Drawing with the engine…" : null}
            {engine.status === "error" ? <span className="text-destructive">{engine.message}</span> : null}
            {engine.status === "ready"
              ? `Engine output: ${engine.format}, ${((engine.bytes ?? 0) / 1024).toFixed(1)} KB${engine.warnings?.length ? ` · ${engine.warnings.join("; ")}` : ""}`
              : null}
          </p>
        ) : null}

        <div role="tablist" aria-label="Editor panels" className="grid grid-cols-3 gap-1 border-b p-1.5 lg:hidden">
          {(["canvas", "layers", "inspector"] as const).map((name) => (
            <Button
              key={name}
              type="button"
              role="tab"
              aria-selected={panel === name}
              variant={panel === name ? "secondary" : "ghost"}
              size="sm"
              onClick={() => setPanel(name)}
            >
              {name === "canvas" ? "Canvas" : name === "layers" ? "Layers" : "Properties"}
            </Button>
          ))}
        </div>

        <ContextMenu>
          <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
            <ContextMenuTrigger asChild>
              <aside
                className={`${panel === "layers" ? "flex" : "hidden"} min-h-0 w-full flex-1 flex-col lg:flex lg:w-60 lg:flex-none lg:shrink-0 lg:border-r`}
                onContextMenuCapture={() => setMenuTarget({ layerId: null, point: null })}
              >
                <h2 className="border-b px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Layers</h2>
                <div className="min-h-0 flex-1 overflow-y-auto">
                  <LayersPanel
                    design={design}
                    selection={selection}
                    renaming={renaming}
                    onRename={setRenaming}
                    onSelect={select}
                    onChange={change}
                    onContextTarget={setMenuTarget}
                  />
                </div>
              </aside>
            </ContextMenuTrigger>

            <ContextMenuTrigger asChild>
              <div
                className={`${panel === "canvas" ? "flex" : "hidden"} min-h-0 min-w-0 flex-1 flex-col lg:flex lg:min-h-[320px]`}
                onContextMenuCapture={() => setMenuTarget({ layerId: null, point: null })}
              >
                <EmbedCanvas
                  design={design}
                  selection={selection}
                  scope={scope}
                  onSelect={select}
                  onScope={setScope}
                  onChange={gesture}
                  onContextTarget={setMenuTarget}
                  values={values}
                  imageUrls={profile.imageUrls}
                  media={media}
                  engineImage={engineOn && engine.status !== "error" ? engineImage : null}
                  grid={grid}
                  showGrid={showGrid}
                  snap={snap}
                />
              </div>
            </ContextMenuTrigger>
            <aside
              className={`${panel === "inspector" ? "block" : "hidden"} min-h-0 w-full flex-1 overflow-y-auto overscroll-contain lg:block lg:w-72 lg:flex-none lg:shrink-0 lg:border-l`}
            >
              <Inspector
                design={design}
                selection={selection}
                onChange={change}
                media={media}
                onPickMedia={(kind, target) => setMediaTarget({ kind, target })}
                onDuplicate={duplicate}
                onDelete={remove}
                onGroup={group}
                onUngroup={ungroup}
                grid={grid}
                onGrid={setGrid}
              />
            </aside>
          </div>
          <LayerContextMenu
            design={design}
            selection={selection}
            target={menuTarget}
            hasClipboard={memoryClipboard !== ""}
            onChange={change}
            onDuplicate={duplicate}
            onDelete={remove}
            onGroup={group}
            onUngroup={ungroup}
            onCopy={copy}
            onPaste={paste}
            onRename={setRenaming}
            onSelectAll={() => setSelection(design.layers.filter((layer) => layer.visible && !layer.locked).map((layer) => layer.id))}
          />
        </ContextMenu>
      </div>

      <ShortcutsDialog open={helpOpen} onOpenChange={setHelpOpen} />

      <MediaDialog
        open={mediaTarget !== null}
        onOpenChange={(open) => !open && setMediaTarget(null)}
        store={store}
        kind={mediaTarget?.kind ?? "image"}
        onPick={(file) => void onPickMedia(file)}
        onPickData={mediaTarget?.kind === "image" ? onPickData : undefined}
        version={mediaVersion}
        onChanged={() => setMediaVersion((value) => value + 1)}
      />

      <Dialog open={dataOpen} onOpenChange={setDataOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Preview data</DialogTitle>
            <DialogDescription>
              What the preview shows in place of live data. In the bot, these come from the member and the server.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5" data-testid="preview-profile">
            <label className="text-xs text-muted-foreground" htmlFor="preview-server">
              Your profile on
            </label>
            {account && account.guilds.length > 0 ? (
              <Select value={guildId ?? NO_SERVER} onValueChange={(value) => setGuildId(value === NO_SERVER ? null : value)}>
                <SelectTrigger id="preview-server" className="h-9 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {account.guilds.map((guild) => (
                    <SelectItem key={guild.guildId} value={guild.guildId}>
                      {guild.name}
                    </SelectItem>
                  ))}
                  <SelectItem value={NO_SERVER}>Example server</SelectItem>
                </SelectContent>
              </Select>
            ) : null}
            <p className="text-xs text-muted-foreground">
              {account
                ? account.guilds.length > 0
                  ? `Filled with your own data${account.displayName ? ` (${account.displayName})` : ""}; what the bot has no value for keeps an example. It stays in your browser and is never saved in a design.`
                  : "The bot has no data for you on any server yet: your name and avatar are used, the rest are examples."
                : "Your profile could not be read: examples are shown."}
            </p>
          </div>
          {used.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              This design does not use any live data yet. Add some with “Insert data” on a text layer.
            </p>
          ) : (
            <div className="flex max-h-96 flex-col gap-3 overflow-y-auto pr-1">
              {used.map((name) => {
                const variable = VARIABLES.find((candidate) => candidate.name === name);

                if (!variable) return null;

                return (
                  <div key={name} className="flex flex-col gap-1.5">
                    <label className="text-xs text-muted-foreground" htmlFor={`data-${name}`}>
                      {variable.label} <code>{name}</code>
                    </label>
                    {variable.type === "image" ? (
                      <p className="text-xs text-muted-foreground">
                        {profile.imageUrls[name] ? "Your own picture is used." : "A sample picture is used."}
                      </p>
                    ) : variable.type === "ratio" ? (
                      <Slider
                        id={`data-${name}`}
                        min={0}
                        max={100}
                        value={[Math.round((values.ratios[name] ?? Number(variable.example)) * 100)]}
                        onValueChange={([percent]) =>
                          setSample((current) => ({ ...current, ratios: { ...current.ratios, [name]: (percent ?? 0) / 100 } }))
                        }
                      />
                    ) : (
                      <Input
                        id={`data-${name}`}
                        value={values.text[name] ?? String(variable.example)}
                        maxLength={80}
                        onChange={(event) =>
                          setSample((current) => ({ ...current, text: { ...current.text, [name]: event.target.value } }))
                        }
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <Button type="button" variant="outline" className="min-h-10 self-start" onClick={() => setSample({ text: {}, ratios: {} })}>
            Reset to sample
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Divider() {
  return <span aria-hidden className="mx-1 h-6 w-px bg-border" />;
}

function ToolButton({
  label,
  children,
  ...props
}: Readonly<{ label: string; children: React.ReactNode; disabled?: boolean; onClick: () => void }>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className="size-9 pointer-coarse:size-10" aria-label={label} {...props}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

function AddButton({ icon: Icon, label, onClick }: Readonly<{ icon: typeof ImageIcon; label: string; onClick: () => void }>) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="min-h-9 pointer-coarse:min-h-10 gap-1.5"
      onClick={onClick}
      aria-label={`Add ${label.toLowerCase()}`}
    >
      <Icon size={16} /> <span className="hidden xl:inline">{label}</span>
    </Button>
  );
}

function ExportMenu({ design, store }: Readonly<{ design: EmbedDesign; store: EmbedStore }>) {
  const assets = assetsOf(design);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="min-h-9 pointer-coarse:min-h-10 gap-1.5">
          <ArrowDownToLine size={14} /> Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => download(designBlob(design), `${design.name}.json`)}>
          Design file ({design.name}.json)
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={assets.length === 0}
          onSelect={async () => {
            for (const asset of assets) {
              const blob = await store.mediaBlob(asset);

              if (blob) download(blob, asset);
            }
          }}
        >
          Media used ({assets.length} file{assets.length === 1 ? "" : "s"})
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
