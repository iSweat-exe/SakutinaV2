"use client";

import { useRef, useState } from "react";
import { Copy, Film, Image as ImageIcon, Trash } from "runeicons-react";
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
import { alignLayers, insertVariable, patchLayers, layerTypeLabel, type AlignMode } from "@/lib/embeds/model";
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
  grid: number;
  onGrid: (grid: number) => void;
}>;

const ALIGNMENTS: ReadonlyArray<readonly [AlignMode, string]> = [
  ["left", "Left"],
  ["center", "Center"],
  ["right", "Right"],
  ["top", "Top"],
  ["middle", "Middle"],
  ["bottom", "Bottom"],
];

const imageVariables = VARIABLES.filter((variable) => variable.type === "image");
const ratioVariables = VARIABLES.filter((variable) => variable.type === "ratio");

export function Inspector(props: InspectorProps) {
  const { design, selection } = props;
  const layers = design.layers.filter((layer) => selection.includes(layer.id));

  if (layers.length === 0) {
    return <CanvasSettings {...props} />;
  }

  if (layers.length > 1) {
    return (
      <div>
        <Group title={`${layers.length} layers selected`}>
          <div className="grid grid-cols-3 gap-1.5">
            {ALIGNMENTS.map(([mode, label]) => (
              <Button
                key={mode}
                type="button"
                variant="outline"
                size="sm"
                className="min-h-9"
                onClick={() => props.onChange(alignLayers(design, selection, mode))}
              >
                {label}
              </Button>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Aligns the layers to each other. Drag to move them together.</p>
          <Actions onDuplicate={props.onDuplicate} onDelete={props.onDelete} />
        </Group>
      </div>
    );
  }

  return <LayerSettings {...props} layer={layers[0]!} />;
}

function Actions({ onDuplicate, onDelete }: Readonly<{ onDuplicate: () => void; onDelete: () => void }>) {
  return (
    <div className="flex gap-2">
      <Button type="button" variant="outline" size="sm" className="min-h-9 flex-1 gap-1.5" onClick={onDuplicate}>
        <Copy size={14} /> Duplicate
      </Button>
      <Button type="button" variant="outline" size="sm" className="min-h-9 flex-1 gap-1.5 text-destructive" onClick={onDelete}>
        <Trash size={14} /> Delete
      </Button>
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
            onChange={(width) => onChange({ ...design, width: Math.round(width) }, "canvas-w")}
          />
          <NumberField
            label="Height"
            value={design.height}
            min={LIMITS.minSide}
            max={LIMITS.maxSide}
            suffix="px"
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
              className="min-h-9"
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
          <ToggleGroupItem value="color" className="min-h-9 px-3">
            Color
          </ToggleGroupItem>
          <ToggleGroupItem value="asset" className="min-h-9 px-3">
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
            <SelectTrigger className="min-h-9 w-full">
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
}: InspectorProps & Readonly<{ layer: Layer }>) {
  const textArea = useRef<HTMLTextAreaElement>(null);
  const [fontsOpen, setFontsOpen] = useState(false);
  const set = (change: Partial<Layer>, key: string) =>
    onChange(
      patchLayers(design, [layer.id], (current) => ({ ...current, ...change }) as Layer),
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
        <Actions onDuplicate={onDuplicate} onDelete={onDelete} />
      </Group>

      <Group title="Position & size">
        <div className="grid grid-cols-2 gap-2">
          <NumberField label="X" value={layer.x} onChange={(x) => set({ x }, "x")} />
          <NumberField label="Y" value={layer.y} onChange={(y) => set({ y }, "y")} />
          <NumberField label="Width" value={layer.w} min={1} onChange={(w) => set({ w }, "w")} />
          <NumberField label="Height" value={layer.h} min={1} onChange={(h) => set({ h }, "h")} />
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
                <ToggleGroupItem value="horizontal" className="min-h-9 px-3">
                  Left to right
                </ToggleGroupItem>
                <ToggleGroupItem value="vertical" className="min-h-9 px-3">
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
                  patchLayers(design, [layer.id], (current) => ({ ...current, size, h: Math.round(size * TEXT_LINE_HEIGHT) }) as Layer),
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
                <label className="flex min-h-9 items-center gap-2 text-xs text-muted-foreground">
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
              <ToggleGroupItem value="left" className="min-h-9 px-3">
                Left
              </ToggleGroupItem>
              <ToggleGroupItem value="center" className="min-h-9 px-3">
                Center
              </ToggleGroupItem>
              <ToggleGroupItem value="right" className="min-h-9 px-3">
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
            <ToggleGroupItem value="asset" className="min-h-9 px-3">
              File
            </ToggleGroupItem>
            <ToggleGroupItem value="variable" className="min-h-9 px-3">
              Live data
            </ToggleGroupItem>
          </ToggleGroup>
          {layer.source.kind === "asset" ? (
            <MediaButton label={layer.source.asset} url={media(layer.source.asset)} onClick={() => onPickMedia("image", layer.id)} />
          ) : (
            <Field label="Data">
              <Select value={layer.source.name} onValueChange={(name) => set({ source: { kind: "variable", name } }, "source")}>
                <SelectTrigger className="min-h-9 w-full">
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
            <ToggleGroupItem value="variable" className="min-h-9 px-3">
              Live data
            </ToggleGroupItem>
            <ToggleGroupItem value="fixed" className="min-h-9 px-3">
              Fixed
            </ToggleGroupItem>
          </ToggleGroup>
          {layer.value.kind === "variable" ? (
            <Field label="Value">
              <Select value={layer.value.name} onValueChange={(name) => set({ value: { kind: "variable", name } }, "value")}>
                <SelectTrigger className="min-h-9 w-full">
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
            <Field label={`Value: ${Math.round(layer.value.value * 100)}%`}>
              <Slider
                min={0}
                max={100}
                step={1}
                value={[Math.round(layer.value.value * 100)]}
                onValueChange={([percent]) => set({ value: { kind: "fixed", value: (percent ?? 0) / 100 } }, "value")}
              />
            </Field>
          )}
          <ColorField label="Bar color" value={layer.color} onChange={(color) => set({ color }, "color")} />
          <ColorField label="Track color" value={layer.track} onChange={(track) => set({ track }, "track")} />
          <NumberField label="Corner radius" value={layer.radius} min={0} suffix="px" onChange={(radius) => set({ radius }, "radius")} />
        </Group>
      ) : null}
    </div>
  );
}
