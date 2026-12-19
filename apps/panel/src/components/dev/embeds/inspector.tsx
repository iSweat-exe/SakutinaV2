"use client";

import { useRef, useState } from "react";
import { Copy, Film, Group as GroupIcon, Image as ImageIcon, Trash, Ungroup } from "runeicons-react";
import { LIMITS, TEXT_LINE_HEIGHT, VARIABLES, designWarnings, fontFamilyOf, type EmbedDesign, type Layer } from "@sakutina/embed-design";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { textFontStyle, weightLabel, weightsFor, withFont } from "@/lib/embeds/fonts";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  alignLayers,
  canGroup,
  findLayer,
  distributeLayers,
  insertVariable,
  patchLayers,
  layerTypeLabel,
  withBox,
  type AlignMode,
} from "@/lib/embeds/model";
import {
  AlignBottomIcon,
  AlignCenterIcon,
  AlignLeftIcon,
  AlignMiddleIcon,
  AlignRightIcon,
  AlignTopIcon,
  DistributeHorizontalIcon,
  DistributeVerticalIcon,
} from "./align-icons";
import { ColorField, Field, Group, NumberField } from "./fields";
import { FontPicker } from "./font-picker";
import { InsertData } from "./insert-data";
import type { MediaResolver } from "./layer-view";
import type { MediaKind } from "./media-dialog";

export type InspectorProps = Readonly<{
  design: EmbedDesign;
  selection: readonly string[];
  /** `key` groups rapid edits of one property into one undo step. */
  onChange: (design: EmbedDesign, key?: string) => void;
  media: MediaResolver;
  onPickMedia: (kind: MediaKind, target: string) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
  grid: number;
  onGrid: (grid: number) => void;
}>;

const ALIGNMENTS: ReadonlyArray<readonly [AlignMode, string, () => React.JSX.Element]> = [
  ["left", "Align left", AlignLeftIcon],
  ["center", "Align horizontal centers", AlignCenterIcon],
  ["right", "Align right", AlignRightIcon],
  ["top", "Align top", AlignTopIcon],
  ["middle", "Align vertical centers", AlignMiddleIcon],
  ["bottom", "Align bottom", AlignBottomIcon],
];

const imageVariables = VARIABLES.filter((variable) => variable.type === "image");
const ratioVariables = VARIABLES.filter((variable) => variable.type === "ratio");

export function Inspector(props: InspectorProps) {
  const { design, selection } = props;
  const layers = selection.flatMap((id) => {
    const found = findLayer(design, id);

    return found ? [found] : [];
  });

  if (layers.length === 0) {
    return <CanvasSettings {...props} />;
  }

  if (layers.length > 1) {
    return (
      <div>
        <Group title={`${layers.length} layers selected`}>
          <AlignBar {...props} />
          <p className="text-xs text-muted-foreground">Aligns the layers to each other. Drag to move them together.</p>
          <Actions {...props} grouped={false} />
        </Group>
      </div>
    );
  }

  return <LayerSettings {...props} layer={layers[0]!} />;
}

function IconAction({
  label,
  onClick,
  disabled,
  children,
}: Readonly<{ label: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }>) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" variant="outline" size="icon" className="size-9" aria-label={label} disabled={disabled} onClick={onClick}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

/** Align to the canvas (one layer) or to each other (several), plus even spacing for three or more. */
function AlignBar({ design, selection, onChange }: Pick<InspectorProps, "design" | "selection" | "onChange">) {
  return (
    <div className="flex flex-wrap gap-1" role="toolbar" aria-label="Align and distribute">
      {ALIGNMENTS.map(([mode, label, Icon]) => (
        <IconAction
          key={mode}
          label={selection.length === 1 ? `${label} on canvas` : label}
          onClick={() => onChange(alignLayers(design, selection, mode))}
        >
          <Icon />
        </IconAction>
      ))}
      <IconAction
        label="Distribute horizontally"
        disabled={selection.length < 3}
        onClick={() => onChange(distributeLayers(design, selection, "horizontal"))}
      >
        <DistributeHorizontalIcon />
      </IconAction>
      <IconAction
        label="Distribute vertically"
        disabled={selection.length < 3}
        onClick={() => onChange(distributeLayers(design, selection, "vertical"))}
      >
        <DistributeVerticalIcon />
      </IconAction>
    </div>
  );
}

function Actions({
  design,
  selection,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
  grouped,
}: Pick<InspectorProps, "design" | "selection" | "onDuplicate" | "onDelete" | "onGroup" | "onUngroup"> & Readonly<{ grouped: boolean }>) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" className="min-h-9 pointer-coarse:min-h-10 flex-1 gap-1.5" onClick={onDuplicate}>
          <Copy size={14} /> Duplicate
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-9 pointer-coarse:min-h-10 flex-1 gap-1.5 text-destructive"
          onClick={onDelete}
        >
          <Trash size={14} /> Delete
        </Button>
      </div>
      {grouped ? (
        <Button type="button" variant="outline" size="sm" className="min-h-9 pointer-coarse:min-h-10 gap-1.5" onClick={onUngroup}>
          <Ungroup size={14} /> Ungroup <kbd className="ml-auto text-[10px] text-muted-foreground">Ctrl+Alt+Shift+G</kbd>
        </Button>
      ) : (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="min-h-9 pointer-coarse:min-h-10 gap-1.5"
          disabled={!canGroup(design, selection)}
          onClick={onGroup}
        >
          <GroupIcon size={14} /> Group <kbd className="ml-auto text-[10px] text-muted-foreground">Ctrl+Alt+G</kbd>
        </Button>
      )}
    </div>
  );
}

function CanvasSettings({ design, onChange, onPickMedia, grid, onGrid, media }: InspectorProps) {
  const warnings = designWarnings(design);
  const sizes = [
    [700, 260],
    [512, 512],
    [800, 400],
    [1024, 512],
  ] as const;

  return (
    <div>
      <Group title="Canvas">
        <div className="grid grid-cols-2 gap-2">
          <NumberField
            label="Width"
            value={design.width}
            min={LIMITS.minSide}
            max={LIMITS.maxSide}
            suffix="px"
            integer
            onChange={(width) => onChange({ ...design, width: Math.round(width) }, "canvas-w")}
          />
          <NumberField
            label="Height"
            value={design.height}
            min={LIMITS.minSide}
            max={LIMITS.maxSide}
            suffix="px"
            integer
            onChange={(height) => onChange({ ...design, height: Math.round(height) }, "canvas-h")}
          />
        </div>
        <div className="flex flex-wrap gap-1.5">
          {sizes.map(([width, height]) => (
            <Button
              key={`${width}x${height}`}
              type="button"
              variant="outline"
              size="sm"
              className="min-h-9 pointer-coarse:min-h-10"
              onClick={() => onChange({ ...design, width, height })}
            >
              {width}×{height}
            </Button>
          ))}
        </div>
        {warnings.map((warning) => (
          <Alert key={warning}>
            <AlertDescription>{warning}</AlertDescription>
          </Alert>
        ))}
      </Group>
      <Group title="Background">
        <ToggleGroup
          type="single"
          variant="outline"
          value={design.background.kind}
          onValueChange={(kind) => {
            if (kind === "color") onChange({ ...design, background: { kind: "color", color: "#14161a" } });
            if (kind === "asset") onPickMedia("background", "background");
          }}
        >
          <ToggleGroupItem value="color" className="min-h-9 pointer-coarse:min-h-10 px-3">
            Color
          </ToggleGroupItem>
          <ToggleGroupItem value="asset" className="min-h-9 pointer-coarse:min-h-10 px-3">
            Picture
          </ToggleGroupItem>
        </ToggleGroup>
        {design.background.kind === "color" ? (
          <ColorField
            label="Color"
            value={design.background.color}
            onChange={(color) => onChange({ ...design, background: { kind: "color", color } }, "background")}
          />
        ) : (
          <MediaButton
            label={design.background.asset}
            url={media(design.background.asset)}
            gif={design.background.asset.endsWith(".gif")}
            onClick={() => onPickMedia("background", "background")}
          />
        )}
      </Group>
      <Group title="Grid">
        <Field label="Grid size">
          <Select value={String(grid)} onValueChange={(value) => onGrid(Number(value))}>
            <SelectTrigger className="min-h-9 pointer-coarse:min-h-10 w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {[4, 8, 10, 16, 20, 32].map((size) => (
                <SelectItem key={size} value={String(size)}>
                  {size} px
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </Group>
    </div>
  );
}

function MediaButton({ label, url, gif, onClick }: Readonly<{ label: string; url: string | null; gif?: boolean; onClick: () => void }>) {
  return (
    <button
      type="button"
      className="flex min-h-11 items-center gap-3 rounded-lg border p-2 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
      onClick={onClick}
    >
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- local files and blob: URLs
        <img src={url} alt="" className="size-10 rounded-md bg-muted object-cover" />
      ) : (
        <span className="flex size-10 items-center justify-center rounded-md bg-muted">
          {gif ? <Film size={18} /> : <ImageIcon size={18} />}
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm">{label || "Choose a file"}</span>
        <span className="block text-xs text-muted-foreground">Click to change</span>
      </span>
    </button>
  );
}

function LayerSettings({
  design,
  layer,
  onChange,
  media,
  onPickMedia,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
  selection,
}: InspectorProps & Readonly<{ layer: Layer }>) {
  const textArea = useRef<HTMLTextAreaElement>(null);
  const [fontsOpen, setFontsOpen] = useState(false);
  const set = (change: Partial<Layer>, key: string) =>
    onChange(
      patchLayers(design, [layer.id], (current) => ({ ...current, ...change }) as Layer),
      `${layer.id}:${key}`,
    );
  // Resizing a group resizes what is inside it, so size changes go through `withBox`.
  const setBox = (change: Partial<Pick<Layer, "x" | "y" | "w" | "h" | "rotation">>, key: string) =>
    onChange(
      patchLayers(design, [layer.id], (current) =>
        withBox(current, { x: current.x, y: current.y, w: current.w, h: current.h, rotation: current.rotation, ...change }),
      ),
      `${layer.id}:${key}`,
    );

  return (
    <div>
      <Group title={layerTypeLabel(layer.type)}>
        <Field label="Name" htmlFor="layer-name">
          <Input
            id="layer-name"
            value={layer.name}
            maxLength={LIMITS.maxLayerName}
            className="h-9"
            onChange={(event) => set({ name: event.target.value }, "name")}
          />
        </Field>
        <Actions
          design={design}
          selection={selection}
          onDuplicate={onDuplicate}
          onDelete={onDelete}
          onGroup={onGroup}
          onUngroup={onUngroup}
          grouped={layer.type === "group"}
        />
      </Group>

      <Group title="Position & size">
        <AlignBar design={design} selection={selection} onChange={onChange} />
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X" value={layer.x} onChange={(x) => set({ x }, "x")} />
          <NumberField label="Y" value={layer.y} onChange={(y) => set({ y }, "y")} />
          <NumberField label="Width" value={layer.w} min={1} onChange={(w) => setBox({ w }, "w")} />
          <NumberField label="Height" value={layer.h} min={1} onChange={(h) => setBox({ h }, "h")} />
          <NumberField
            label="Rotation"
            value={layer.rotation}
            min={-360}
            max={360}
            suffix="°"
            onChange={(rotation) => set({ rotation }, "rotation")}
          />
        </div>
      </Group>

      {layer.type === "group" ? (
        <Group title="Group">
          <p className="text-xs text-muted-foreground">
            {layer.children.length} layer{layer.children.length === 1 ? "" : "s"}. Double-click the group on the canvas to edit what is
            inside; resizing the group resizes its content. Positions inside a group are relative to its top-left corner.
          </p>
        </Group>
      ) : null}

      {layer.type === "rect" ? (
        <Group title="Fill">
          <ColorField label="Color" value={layer.color} onChange={(color) => set({ color }, "color")} />
          <NumberField label="Corner radius" value={layer.radius} min={0} suffix="px" onChange={(radius) => set({ radius }, "radius")} />
          <div className="flex items-center justify-between">
            <Field label="Gradient">
              <span className="text-xs text-muted-foreground">Fade to a second color</span>
            </Field>
            <Switch
              aria-label="Gradient"
              checked={layer.gradient !== null}
              onCheckedChange={(on) => set({ gradient: on ? { to: "#ff7ab6", direction: "horizontal" } : null }, "gradient")}
            />
          </div>
          {layer.gradient ? (
            <>
              <ColorField
                label="End color"
                value={layer.gradient.to}
                onChange={(to) => set({ gradient: { ...layer.gradient!, to } }, "gradient-to")}
              />
              <ToggleGroup
                type="single"
                variant="outline"
                value={layer.gradient.direction}
                onValueChange={(direction) =>
                  direction &&
                  set({ gradient: { ...layer.gradient!, direction: direction as "horizontal" | "vertical" } }, "gradient-direction")
                }
              >
                <ToggleGroupItem value="horizontal" className="min-h-9 pointer-coarse:min-h-10 px-3">
                  Left to right
                </ToggleGroupItem>
                <ToggleGroupItem value="vertical" className="min-h-9 pointer-coarse:min-h-10 px-3">
                  Top to bottom
                </ToggleGroupItem>
              </ToggleGroup>
            </>
          ) : null}
        </Group>
      ) : null}

      {layer.type === "text" ? (
        <Group title="Text">
          <Field label="Content" htmlFor="layer-text">
            <Textarea
              ref={textArea}
              id="layer-text"
              rows={3}
              maxLength={LIMITS.maxTextLength}
              value={layer.text}
              onChange={(event) => set({ text: event.target.value }, "text")}
            />
          </Field>
          <InsertData
            types={["text", "number", "ratio"]}
            onPick={(name) => {
              const area = textArea.current;
              const start = area?.selectionStart ?? layer.text.length;
              const end = area?.selectionEnd ?? layer.text.length;
              const next = insertVariable(layer.text, start, end, name);

              set({ text: next.text }, "text");
              requestAnimationFrame(() => {
                area?.focus();
                area?.setSelectionRange(next.caret, next.caret);
              });
            }}
          />
          <div className="grid grid-cols-2 gap-2">
            <NumberField
              label="Font size"
              value={layer.size}
              min={1}
              max={LIMITS.maxFontSize}
              suffix="px"
              onChange={(size) =>
                onChange(
                  patchLayers(
                    design,
                    [layer.id],
                    (current) => ({ ...current, size, h: Math.round(size * TEXT_LINE_HEIGHT * 100) / 100 }) as Layer,
                  ),
                  `${layer.id}:size`,
                )
              }
            />
            <ColorField label="Color" value={layer.color} onChange={(color) => set({ color }, "color")} />
          </div>
          <Field label="Font">
            <Button
              type="button"
              variant="outline"
              className="min-h-10 justify-start truncate text-base"
              data-testid="font-button"
              style={textFontStyle({ font: layer.font })}
              onClick={() => setFontsOpen(true)}
            >
              {layer.font ?? "Default (Geist)"}
            </Button>
          </Field>
          <FontPicker
            open={fontsOpen}
            onOpenChange={setFontsOpen}
            current={layer.font}
            onPick={(family) => {
              setFontsOpen(false);
              onChange(
                patchLayers(design, [layer.id], (current) => (current.type === "text" ? withFont(current, { font: family }) : current)),
                `${layer.id}:font`,
              );
            }}
          />
          {layer.font && fontFamilyOf(layer.font) ? (
            <div className="grid grid-cols-[1fr_auto] items-end gap-2">
              <Field label="Weight">
                <Select
                  value={String(layer.weight ?? 400)}
                  onValueChange={(weight) => {
                    onChange(
                      patchLayers(design, [layer.id], (current) =>
                        current.type === "text" ? withFont(current, { weight: Number(weight) }) : current,
                      ),
                      `${layer.id}:weight`,
                    );
                  }}
                >
                  <SelectTrigger className="h-9 w-full" aria-label="Font weight">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {weightsFor(fontFamilyOf(layer.font)!, layer.italic ?? false).map((weight) => (
                      <SelectItem key={weight} value={String(weight)}>
                        {weightLabel(weight)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>
              {(fontFamilyOf(layer.font)?.italicWeights.length ?? 0) > 0 ? (
                <label className="flex min-h-9 pointer-coarse:min-h-10 items-center gap-2 text-xs text-muted-foreground">
                  Italic
                  <Switch
                    aria-label="Italic"
                    checked={layer.italic ?? false}
                    onCheckedChange={(italic) => {
                      onChange(
                        patchLayers(design, [layer.id], (current) => (current.type === "text" ? withFont(current, { italic }) : current)),
                        `${layer.id}:italic`,
                      );
                    }}
                  />
                </label>
              ) : null}
            </div>
          ) : null}
          <Field label="Alignment">
            <ToggleGroup
              type="single"
              variant="outline"
              value={layer.align}
              onValueChange={(align) => align && set({ align: align as "left" | "center" | "right" }, "align")}
            >
              <ToggleGroupItem value="left" className="min-h-9 pointer-coarse:min-h-10 px-3">
                Left
              </ToggleGroupItem>
              <ToggleGroupItem value="center" className="min-h-9 pointer-coarse:min-h-10 px-3">
                Center
              </ToggleGroupItem>
              <ToggleGroupItem value="right" className="min-h-9 pointer-coarse:min-h-10 px-3">
                Right
              </ToggleGroupItem>
            </ToggleGroup>
          </Field>
          <p className="text-xs text-muted-foreground">Text longer than the layer&apos;s width is cut with an ellipsis.</p>
        </Group>
      ) : null}

      {layer.type === "image" ? (
        <Group title="Picture">
          <ToggleGroup
            type="single"
            variant="outline"
            value={layer.source.kind}
            onValueChange={(kind) => {
              if (kind === "variable") set({ source: { kind: "variable", name: "member.avatar" } }, "source");
              if (kind === "asset") onPickMedia("image", layer.id);
            }}
          >
            <ToggleGroupItem value="asset" className="min-h-9 pointer-coarse:min-h-10 px-3">
              File
            </ToggleGroupItem>
            <ToggleGroupItem value="variable" className="min-h-9 pointer-coarse:min-h-10 px-3">
              Live data
            </ToggleGroupItem>
          </ToggleGroup>
          {layer.source.kind === "asset" ? (
            <MediaButton label={layer.source.asset} url={media(layer.source.asset)} onClick={() => onPickMedia("image", layer.id)} />
          ) : (
            <Field label="Data">
              <Select value={layer.source.name} onValueChange={(name) => set({ source: { kind: "variable", name } }, "source")}>
                <SelectTrigger className="min-h-9 pointer-coarse:min-h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {imageVariables.map((variable) => (
                    <SelectItem key={variable.name} value={variable.name}>
                      {variable.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
          <NumberField label="Corner radius" value={layer.radius} min={0} suffix="px" onChange={(radius) => set({ radius }, "radius")} />
          <p className="text-xs text-muted-foreground">
            The picture fills the box, cropped around its center. A radius of half the size makes a circle.
          </p>
        </Group>
      ) : null}

      {layer.type === "gif" ? (
        <Group title="Animated GIF">
          <MediaButton label={layer.asset} url={media(layer.asset)} gif onClick={() => onPickMedia("gif", layer.id)} />
          <NumberField label="Corner radius" value={layer.radius} min={0} suffix="px" onChange={(radius) => set({ radius }, "radius")} />
          <p className="text-xs text-muted-foreground">
            The result is an animated GIF (at most {LIMITS.gifMaxFrames} frames, {LIMITS.gifMaxSeconds} s, {LIMITS.gifMaxSide} px). Other
            layers stay still.
          </p>
        </Group>
      ) : null}

      {layer.type === "progress" ? (
        <Group title="Progress bar">
          <ToggleGroup
            type="single"
            variant="outline"
            value={layer.value.kind}
            onValueChange={(kind) => {
              if (kind === "variable") set({ value: { kind: "variable", name: "activity.progress" } }, "value");
              if (kind === "fixed") set({ value: { kind: "fixed", value: 0.5 } }, "value");
            }}
          >
            <ToggleGroupItem value="variable" className="min-h-9 pointer-coarse:min-h-10 px-3">
              Live data
            </ToggleGroupItem>
            <ToggleGroupItem value="fixed" className="min-h-9 pointer-coarse:min-h-10 px-3">
              Fixed
            </ToggleGroupItem>
          </ToggleGroup>
          {layer.value.kind === "variable" ? (
            <Field label="Value">
              <Select value={layer.value.name} onValueChange={(name) => set({ value: { kind: "variable", name } }, "value")}>
                <SelectTrigger className="min-h-9 pointer-coarse:min-h-10 w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ratioVariables.map((variable) => (
                    <SelectItem key={variable.name} value={variable.name}>
                      {variable.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : (
            <Field label={`Value: ${Math.round(layer.value.value * 1000) / 10}%`}>
              <Slider
                min={0}
                max={100}
                step={0.5}
                value={[layer.value.value * 100]}
                onValueChange={([percent]) => set({ value: { kind: "fixed", value: (percent ?? 0) / 100 } }, "value")}
              />
            </Field>
          )}
          <ColorField label="Bar color" value={layer.color} onChange={(color) => set({ color }, "color")} />
          <ColorField label="Track color" value={layer.track} onChange={(track) => set({ track }, "track")} />
          <div className="grid grid-cols-2 gap-2">
            <NumberField label="Bar radius" value={layer.radius} min={0} suffix="px" onChange={(radius) => set({ radius }, "radius")} />
            <NumberField
              label="Track radius"
              value={layer.trackRadius}
              min={0}
              suffix="px"
              onChange={(trackRadius) => set({ trackRadius }, "trackRadius")}
            />
            <NumberField
              label="Border width"
              value={layer.borderWidth}
              min={0}
              max={LIMITS.maxBorderWidth}
              suffix="px"
              onChange={(borderWidth) => set({ borderWidth }, "borderWidth")}
            />
          </div>
          {layer.borderWidth > 0 ? (
            <ColorField label="Border color" value={layer.borderColor} onChange={(borderColor) => set({ borderColor }, "borderColor")} />
          ) : null}
          <div className="flex items-center justify-between">
            <Field label="Gradient">
              <span className="text-xs text-muted-foreground">Fade the bar to a second color</span>
            </Field>
            <Switch
              aria-label="Bar gradient"
              checked={layer.gradient !== null}
              onCheckedChange={(on) => set({ gradient: on ? { to: "#ff7ab6", direction: "horizontal" } : null }, "gradient")}
            />
          </div>
          {layer.gradient ? (
            <>
              <ColorField
                label="Bar end color"
                value={layer.gradient.to}
                onChange={(to) => set({ gradient: { ...layer.gradient!, to } }, "gradient-to")}
              />
              <ToggleGroup
                type="single"
                variant="outline"
                value={layer.gradient.direction}
                onValueChange={(direction) =>
                  direction &&
                  set({ gradient: { ...layer.gradient!, direction: direction as "horizontal" | "vertical" } }, "gradient-direction")
                }
              >
                <ToggleGroupItem value="horizontal" className="min-h-9 pointer-coarse:min-h-10 px-3">
                  Left to right
                </ToggleGroupItem>
                <ToggleGroupItem value="vertical" className="min-h-9 pointer-coarse:min-h-10 px-3">
                  Top to bottom
                </ToggleGroupItem>
              </ToggleGroup>
            </>
          ) : null}
        </Group>
      ) : null}
    </div>
  );
}
