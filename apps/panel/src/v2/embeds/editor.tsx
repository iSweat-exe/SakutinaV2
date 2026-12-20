"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  assetsOf,
  exampleValues,
  variablesUsed,
  VARIABLES,
  type DesignValues,
  type EmbedDesign,
  type LayerType,
} from "@sakutina/embed-design";
import { useGoogleFonts } from "@/components/dev/embeds/use-google-fonts";
import {
  addLayer,
  alignLayers,
  ancestorIds,
  canAddLayer,
  canGroup,
  commit,
  copyLayers,
  distributeLayers,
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
  type AlignMode,
  type History,
} from "@/lib/embeds/model";
import type { EmbedMode } from "@/lib/embeds/mode";
import { previewSample, type PreviewAccount } from "@/lib/embeds/sample-data";
import { download, designBlob, storeFor, type EmbedStore } from "@/lib/embeds/store";
import { Banner, Button, Dropdown, Icon, Modal, Skeleton, useToast, type IconName } from "@/v2";
import { EmbedCanvas, type CanvasHandle } from "./canvas";
import { Inspector } from "./inspector";
import { LayersPanel } from "./layers";
import { MediaModal, type MediaKind } from "./media-modal";
import { ShortcutsModal } from "./shortcuts";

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
      if (cancelled) return;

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
      <div className="wfe">
        <div className="fs" style={{ placeItems: "center", display: "grid", padding: 24 }}>
          <div style={{ maxWidth: 520, display: "flex", flexDirection: "column", gap: 16 }}>
            <Banner
              tone="bad"
              title="This design cannot be opened"
              action={
                <Button href="/v2/dev/embeds" variant="soft">
                  Back to designs
                </Button>
              }
            >
              {loadError}
            </Banner>
          </div>
        </div>
      </div>
    );
  }

  if (!history) {
    return (
      <div className="wfe">
        <div className="fs">
          <Skeleton height="100%" />
        </div>
      </div>
    );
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
  const [drawer, setDrawer] = useState<"props" | "add" | null>(null);
  const keepOpen = useRef(false);
  const [rawSelection, setRawSelection] = useState<readonly string[]>([]);
  const [rawScope, setScope] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [helpOpen, setHelpOpen] = useState(false);
  // Undo, delete or an import can remove what is selected: never hand stale ids to the rest of the editor.
  const selection = useMemo(() => rawSelection.filter((id) => findLayer(history.present, id) !== null), [rawSelection, history.present]);
  const scope = rawScope !== null && findLayer(history.present, rawScope)?.type === "group" ? rawScope : null;
  /** `scope` left out keeps the current group; `null` goes back to the top level. */
  const select = useCallback((ids: readonly string[], nextScope?: string | null) => {
    setRawSelection(ids);

    // The drawer follows the selection: a layer opens its properties, an empty click closes them (unless the card
    // settings were asked for).
    if (ids.length > 0) setDrawer("props");
    else if (!keepOpen.current) setDrawer((current) => (current === "props" ? null : current));

    keepOpen.current = false;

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
  const toast = useToast();
  const [zoom, setZoom] = useState(1);
  const canvas = useRef<CanvasHandle>(null);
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
      if (local) toast.ok(`Saved to apps/bot/assets/embeds/${design.name}.json`, { key: "embed-save" });
    } else {
      toast.bad(result.errors.join(" "));
    }
  }, [store, design, local, setSaved, toast]);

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
        toast.bad("A design has at most 64 layers.");

        return;
      }

      change(addLayer(design, layer));
      select([layer.id], null);
    },
    [design, change, select, toast],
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
      toast.bad("Select at least one layer to group (a design has at most 64 layers, groups nest 4 deep).");

      return;
    }

    change(result.design);
    select([result.id], ancestorIds(result.design, result.id).at(-1) ?? null);
  }, [design, selection, change, select, toast]);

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
  const hasSelection = selection.length > 0;
  // On a phone the drawer hides the lower half: bring the card back into view each time it opens or closes.
  useEffect(() => {
    if (window.innerWidth <= 760) requestAnimationFrame(() => canvas.current?.fit());
  }, [drawer]);

  const arrange = (mode: AlignMode) => change(alignLayers(design, selection, mode));
  const order = (direction: "forward" | "backward") => change(stepLayers(design, selection, direction));
  const noContext = useCallback(() => undefined, []);
  const exportAll = async () => {
    download(designBlob(design), `${design.name}.json`);

    for (const asset of assetsOf(design)) {
      const blob = await store.mediaBlob(asset);

      if (blob) download(blob, asset);
    }
  };
  const addItems: ReadonlyArray<readonly [IconName, string, string]> = [
    ["rect", "Rectangle", "A filled box, a divider or a backdrop"],
    ["text", "Text", "A line of text, with live data"],
    ["image", "Picture", "A file, or the avatar of whoever the card is for"],
    ["gif", "Animated GIF", "Makes the whole card animated"],
    ["bar", "Progress bar", "Fills from live data, like XP to the next level"],
  ];
  function addElement(label: string) {
    if (label === "Rectangle") addShape("rect");
    else if (label === "Text") addShape("text");
    else if (label === "Progress bar") addShape("progress");
    else setMediaTarget({ kind: label === "Picture" ? "image" : "gif", target: "new" });
  }
  const canDistribute = selection.length >= 3;
  const canUngroup = selection.some((id) => findLayer(design, id)?.type === "group");
  const arrangeButtons: ReadonlyArray<readonly [IconName, string, boolean] | "sep"> = [
    ["al-l", "Align left", true],
    ["al-c", "Align horizontal centers", true],
    ["al-r", "Align right", true],
    ["al-t", "Align top", true],
    ["al-m", "Align vertical centers", true],
    ["al-b", "Align bottom", true],
    "sep",
    ["dist-h", "Distribute horizontally", canDistribute],
    ["dist-v", "Distribute vertically", canDistribute],
    "sep",
    ["up", "Bring forward", true],
    ["down", "Send backward", true],
    "sep",
    ["group", "Group", canGroup(design, selection)],
    ["ungroup", "Ungroup", canUngroup],
  ];
  function arrangeWith(label: string) {
    const modes: Record<string, AlignMode> = {
      "Align left": "left",
      "Align horizontal centers": "center",
      "Align right": "right",
      "Align top": "top",
      "Align vertical centers": "middle",
      "Align bottom": "bottom",
    };
    const mode = modes[label];

    if (mode) arrange(mode);
    else if (label === "Distribute horizontally") change(distributeLayers(design, selection, "horizontal"));
    else if (label === "Distribute vertically") change(distributeLayers(design, selection, "vertical"));
    else if (label === "Bring forward") order("forward");
    else if (label === "Send backward") order("backward");
    else if (label === "Group") group();
    else ungroup();
  }

  return (
    <div className="wfe">
      <div className="fs">
        <header className="tb">
          <Link className="icb" href="/v2/dev/embeds" aria-label="Back to embeds">
            <Icon name="back" />
          </Link>
          <span className="crumb">Embeds /</span>
          <span className="nmi" title={design.name} data-testid="design-name" style={{ display: "flex", alignItems: "center" }}>
            {design.name}
          </span>
          <span className="devtag">DEV</span>
          <span className="sp" />
          <span className={`st${dirty ? " dirty" : ""}`} aria-live="polite" data-testid="save-state">
            {dirty ? (local ? "Unsaved changes" : "Saving draft…") : local ? "All changes saved" : "Draft saved"}
          </span>
          <span className="sep" />
          <button type="button" className="btn soft" onClick={() => void exportAll()}>
            <Icon name="download" />
            <span className="bt">Export</span>
          </button>
          {local ? (
            <button type="button" className="btn" disabled={!dirty} onClick={() => void save()}>
              <span className="bt">Save</span>
              <Icon name="check" />
            </button>
          ) : null}
        </header>

        <main className="cv" tabIndex={-1}>
          <EmbedCanvas
            ref={canvas}
            design={design}
            selection={selection}
            scope={scope}
            onSelect={select}
            onScope={setScope}
            onChange={gesture}
            onContextTarget={noContext}
            values={values}
            imageUrls={profile.imageUrls}
            media={media}
            engineImage={engineOn && engine.status !== "error" ? engineImage : null}
            grid={grid}
            showGrid={showGrid}
            snap={snap}
            onZoom={setZoom}
            drawerOpen={drawer !== null}
          />

          <div className="ctl tl">
            <button
              type="button"
              aria-label="Undo (Ctrl Z)"
              disabled={history.past.length === 0}
              className={history.past.length === 0 ? "dis" : ""}
              onClick={() => setHistory(undo)}
            >
              <Icon name="undo" />
            </button>
            <button
              type="button"
              aria-label="Redo (Ctrl Shift Z)"
              disabled={history.future.length === 0}
              className={history.future.length === 0 ? "dis" : ""}
              onClick={() => setHistory(redo)}
            >
              <Icon name="redo" />
            </button>
            <i />
            <button
              type="button"
              aria-label="Add element"
              onClick={() => setDrawer(drawer === "add" ? null : "add")}
              aria-pressed={drawer === "add"}
            >
              <Icon name="plus" />
              <span className="bt">Add element</span>
            </button>
            <i />
            <button type="button" className="tg" aria-pressed={snap} aria-label="Smart guides and snapping" onClick={() => setSnap(!snap)}>
              <Icon name="snap" />
              <span className="bt">Guides</span>
            </button>
            <button type="button" className="tg" aria-pressed={showGrid} aria-label="Show the grid" onClick={() => setShowGrid(!showGrid)}>
              <Icon name="grid" />
              <span className="bt">Grid</span>
            </button>
            <button
              type="button"
              aria-label="Canvas settings"
              onClick={() => {
                keepOpen.current = true;
                select([], null);
                setDrawer("props");
              }}
            >
              <Icon name="canvas" />
              <span className="bt">Canvas</span>
            </button>
            <i />
            <button type="button" aria-label="Preview data" onClick={() => setDataOpen(true)}>
              <Icon name="bolt" />
              <span className="bt">Data</span>
            </button>
            <button type="button" aria-label="Keyboard shortcuts (?)" onClick={() => setHelpOpen(true)}>
              <Icon name="info" />
            </button>
          </div>

          <div
            className={`ctl wtc${hasSelection ? " on" : ""}`}
            role="toolbar"
            aria-label="Arrange selection"
            onMouseDown={(event) => event.stopPropagation()}
          >
            {arrangeButtons.map((button, index) =>
              button === "sep" ? (
                <i key={`sep${index}`} />
              ) : (
                <button
                  key={button[1]}
                  type="button"
                  className={button[2] ? "" : "dis"}
                  aria-label={button[1]}
                  title={button[1]}
                  onClick={() => button[2] && arrangeWith(button[1])}
                >
                  <Icon name={button[0]} />
                </button>
              ),
            )}
          </div>

          <LayersPanel
            design={design}
            selection={selection}
            renaming={renaming}
            onRename={setRenaming}
            onSelect={select}
            onChange={change}
            onContextTarget={noContext}
          />

          <div className={`ctl bl${drawer ? " shift" : ""}`}>
            <button type="button" aria-label="Zoom out" onClick={() => canvas.current?.zoomOut()}>
              <Icon name="minus" />
            </button>
            <button type="button" className="zv" aria-label="Reset zoom" onClick={() => canvas.current?.reset()}>
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" aria-label="Zoom in" onClick={() => canvas.current?.zoomIn()}>
              <Icon name="plus" />
            </button>
            <i />
            <button type="button" aria-label="Fit to screen" onClick={() => canvas.current?.fit()}>
              <Icon name="fit" />
            </button>
          </div>

          {local ? (
            <button
              type="button"
              className={`runb${engineOn ? " on" : ""}${drawer ? " shift" : ""}`}
              aria-pressed={engineOn}
              onClick={() => setEngineOn((value) => !value)}
              title="Draws the design with the same Rust engine as the bot, after each change."
            >
              {engineOn && engine.status === "loading" ? (
                <>
                  <i className="spin" />
                  Drawing…
                </>
              ) : (
                <>
                  <Icon name="play" />
                  <span className="bt">{engineOn ? "Back to the editor view" : "Preview with the real engine"}</span>
                </>
              )}
            </button>
          ) : null}

          <aside
            className={`wdr${drawer ? " on" : ""}`}
            aria-label="Properties"
            aria-hidden={drawer === null}
            onMouseDown={(event) => event.stopPropagation()}
            onWheel={(event) => event.stopPropagation()}
          >
            {drawer === "add" ? (
              <>
                <div className="dh">
                  <span className="tile ac">
                    <Icon name="plus" />
                  </span>
                  <span className="grow">
                    <span className="k">Add element</span>
                    <b>What goes on the card?</b>
                  </span>
                  <button type="button" className="icb" aria-label="Close panel" onClick={() => setDrawer(null)}>
                    <Icon name="x" />
                  </button>
                </div>
                <div className="al">
                  <div className="sec">Elements</div>
                  {addItems.map(([icon, label, description], index) => (
                    <button
                      key={label}
                      type="button"
                      className="opt"
                      style={{ animationDelay: `${index * 40}ms` }}
                      onClick={() => addElement(label)}
                    >
                      <span className="tile ac">
                        <Icon name={icon} />
                      </span>
                      <span className="grow">
                        <b>{label}</b>
                        <small>{description}</small>
                      </span>
                    </button>
                  ))}
                </div>
              </>
            ) : drawer === "props" ? (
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
                onClose={() => {
                  select([]);
                  setDrawer(null);
                }}
              />
            ) : null}
          </aside>

          <MediaModal
            open={mediaTarget !== null}
            onClose={() => setMediaTarget(null)}
            store={store}
            kind={mediaTarget?.kind ?? "image"}
            onPick={(file) => void onPickMedia(file)}
            onPickData={mediaTarget?.kind === "image" ? onPickData : undefined}
            version={mediaVersion}
            onChanged={() => setMediaVersion((value) => value + 1)}
          />
        </main>
      </div>

      <ShortcutsModal open={helpOpen} onClose={() => setHelpOpen(false)} />

      <Modal
        open={dataOpen}
        onClose={() => setDataOpen(false)}
        title="Preview data"
        description="What the preview shows in place of live data. In the bot, these come from the member and the server."
        actions={
          <Button variant="soft" onClick={() => setSample({ text: {}, ratios: {} })}>
            Reset to sample
          </Button>
        }
      >
        <div className="pvd" data-testid="preview-profile">
          {account && account.guilds.length > 0 ? (
            <div className="f2">
              <span className="fl2">Your profile on</span>
              <Dropdown
                label="Server for the preview"
                value={guildId ?? NO_SERVER}
                options={[
                  ...account.guilds.map((guild) => ({ value: guild.guildId, label: guild.name })),
                  { value: NO_SERVER, label: "Example server" },
                ]}
                onChange={(value) => setGuildId(value === NO_SERVER ? null : value)}
              />
            </div>
          ) : null}
          <span className="hint">
            {account
              ? account.guilds.length > 0
                ? `Filled with your own data${account.displayName ? ` (${account.displayName})` : ""}; what the bot has no value for keeps an example. It stays in your browser and is never saved in a design.`
                : "The bot has no data for you on any server yet: your name and avatar are used, the rest are examples."
              : "Your profile could not be read: examples are shown."}
          </span>
          {used.length === 0 ? (
            <span className="hint">This design does not use any live data yet. Add some with “Insert” on a text layer.</span>
          ) : (
            used.map((name) => {
              const variable = VARIABLES.find((candidate) => candidate.name === name);

              if (!variable) return null;

              return (
                <div key={name} className="f2">
                  <span className="fl2">
                    {variable.label} <code>{name}</code>
                  </span>
                  {variable.type === "image" ? (
                    <span className="hint">{profile.imageUrls[name] ? "Your own picture is used." : "A sample picture is used."}</span>
                  ) : variable.type === "ratio" ? (
                    <div className="rg">
                      <input
                        type="range"
                        min={0}
                        max={100}
                        aria-label={variable.label}
                        value={Math.round((values.ratios[name] ?? Number(variable.example)) * 100)}
                        onChange={(event) =>
                          setSample((current) => ({ ...current, ratios: { ...current.ratios, [name]: Number(event.target.value) / 100 } }))
                        }
                      />
                      <span className="mono">{Math.round((values.ratios[name] ?? Number(variable.example)) * 100)}%</span>
                    </div>
                  ) : (
                    <input
                      className="inp"
                      aria-label={variable.label}
                      value={values.text[name] ?? String(variable.example)}
                      maxLength={80}
                      onChange={(event) => setSample((current) => ({ ...current, text: { ...current.text, [name]: event.target.value } }))}
                    />
                  )}
                </div>
              );
            })
          )}
        </div>
      </Modal>
    </div>
  );
}
