"use client";

import { useRef, useState } from "react";
import {
  LIMITS,
  TEXT_LINE_HEIGHT,
  VARIABLES,
  VARIABLE_GROUPS,
  designWarnings,
  fontFamilyOf,
  type EmbedDesign,
  type Layer,
  type LayerType,
} from "@sakutina/embed-design";
import { textFontStyle, weightLabel, weightsFor, withFont } from "@/lib/embeds/fonts";
import { canGroup, findLayer, insertVariable, layerTypeLabel, patchLayers, withBox } from "@/lib/embeds/model";
import type { MediaKind } from "./media-modal";
import type { MediaResolver } from "@/components/dev/embeds/layer-view";
import { Button, Dropdown, Icon, Switch, type IconName } from "@/v2";
import { ColorField, Choice, NumField, Row, Section, SquareButton } from "./fields";
import { FontPicker } from "./font-picker";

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
  onClose: () => void;
}>;

const KIND_ICON: Record<LayerType, IconName> = { rect: "rect", text: "text", image: "image", gif: "gif", progress: "bar", group: "group" };
const imageVariables = VARIABLES.filter((variable) => variable.type === "image");
const ratioVariables = VARIABLES.filter((variable) => variable.type === "ratio");
const CHIPS = VARIABLES.filter((variable) => variable.type === "text")
  .slice(0, 3)
  .map((variable) => variable.name);
const SIZES = [
  [700, 260],
  [512, 512],
  [800, 400],
  [1024, 512],
  [1200, 630],
  [1080, 1080],
] as const;

/** Content of the properties drawer: the card, one layer, or a selection. */
export function Inspector(props: InspectorProps) {
  const { design, selection } = props;
  const layers = selection.flatMap((id) => {
    const found = findLayer(design, id);

    return found ? [found] : [];
  });

  if (layers.length === 0) return <CanvasSettings {...props} />;

  if (layers.length > 1) {
    return (
      <>
        <Head icon="group" kind="Selection" title={`${layers.length} layers`} onClose={props.onClose} />
        <div className="db">
          <p className="hint">Use the arrange bar above the canvas to align or space them. Drag to move them together.</p>
        </div>
        <Foot {...props} grouped={false} />
      </>
    );
  }

  return <LayerSettings {...props} layer={layers[0]!} />;
}

function Head({ icon, kind, title, onClose }: Readonly<{ icon: IconName; kind: string; title: string; onClose: () => void }>) {
  return (
    <div className="dh">
      <span className="tile ac">
        <Icon name={icon} />
      </span>
      <span className="grow">
        <span className="k">{kind}</span>
        <b>{title}</b>
      </span>
      <button type="button" className="icb" aria-label="Close panel" onClick={onClose}>
        <Icon name="x" />
      </button>
    </div>
  );
}

function Foot({
  design,
  selection,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
  grouped,
}: Pick<InspectorProps, "design" | "selection" | "onDuplicate" | "onDelete" | "onGroup" | "onUngroup"> & Readonly<{ grouped: boolean }>) {
  return (
    <div className="df">
      <Button variant="soft" icon="copy" onClick={onDuplicate}>
        Duplicate
      </Button>
      {grouped ? (
        <Button variant="soft" icon="ungroup" onClick={onUngroup}>
          Ungroup
        </Button>
      ) : (
        <Button variant="soft" icon="group" disabled={!canGroup(design, selection)} onClick={onGroup}>
          Group
        </Button>
      )}
      <Button variant="danger" icon="trash" hold="Hold to delete" onClick={onDelete}>
        Delete
      </Button>
    </div>
  );
}

function MediaButton({ label, url, gif, onClick }: Readonly<{ label: string; url: string | null; gif?: boolean; onClick: () => void }>) {
  return (
    <button type="button" className="mpick" onClick={onClick}>
      <span className="pth">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element -- local files and blob: URLs
          <img src={url} alt="" />
        ) : (
          <Icon name={gif ? "gif" : "image"} />
        )}
      </span>
      <span className="grow">
        <b>{label || "Choose a file"}</b>
        <small>Click to change</small>
      </span>
    </button>
  );
}

function CanvasSettings({ design, onChange, onPickMedia, grid, onGrid, media, onClose }: InspectorProps) {
  const warnings = designWarnings(design);
  const [lock, setLock] = useState(false);
  const setSize = (width: number, height: number, key: string) =>
    onChange({ ...design, width: Math.round(width), height: Math.round(height) }, key);

  return (
    <>
      <Head icon="canvas" kind="Canvas" title="Card settings" onClose={onClose} />
      <div className="db">
        <Row label="Size">
          <div className="dimr">
            <NumField
              label="Width"
              prefix="W"
              suffix="px"
              integer
              min={LIMITS.minSide}
              max={LIMITS.maxSide}
              value={design.width}
              onChange={(width) => setSize(width, lock ? (width * design.height) / design.width : design.height, "canvas-w")}
            />
            <SquareButton icon="lock" label={lock ? "Unlock the ratio" : "Keep the ratio"} on={lock} onClick={() => setLock(!lock)} />
            <NumField
              label="Height"
              prefix="H"
              suffix="px"
              integer
              min={LIMITS.minSide}
              max={LIMITS.maxSide}
              value={design.height}
              onChange={(height) => setSize(lock ? (height * design.width) / design.height : design.width, height, "canvas-h")}
            />
          </div>
        </Row>
        <Row label="Presets">
          <div className="pres">
            {SIZES.map(([width, height]) => {
              const k = 22 / Math.max(width, height);

              return (
                <button
                  key={`${width}x${height}`}
                  type="button"
                  className={`pr2${design.width === width && design.height === height ? " on" : ""}`}
                  aria-pressed={design.width === width && design.height === height}
                  onClick={() => setSize(width, height, "canvas-preset")}
                >
                  <span className="asw">
                    <i style={{ width: width * k, height: height * k }} />
                  </span>
                  <span>
                    {width}×{height}
                  </span>
                </button>
              );
            })}
          </div>
        </Row>
        {warnings.map((warning) => (
          <span key={warning} className="hint bad">
            {warning}
          </span>
        ))}
        <Section>Background</Section>
        <Choice
          label="Background"
          value={design.background.kind === "color" ? "color" : "asset"}
          options={[
            { value: "color", label: "Color" },
            { value: "asset", label: "Picture" },
          ]}
          onChange={(kind) => {
            if (kind === "color") onChange({ ...design, background: { kind: "color", color: "#14161a" } });
            if (kind === "asset") onPickMedia("background", "background");
          }}
        />
        {design.background.kind === "color" ? (
          <ColorField
            label="Background"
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
        <Section>Grid</Section>
        <Row label="Grid size">
          <Dropdown
            label="Grid size"
            value={String(grid)}
            options={[4, 8, 10, 16, 20, 32].map((size) => ({ value: String(size), label: `${size} px` }))}
            onChange={(size) => onGrid(Number(size))}
          />
        </Row>
      </div>
    </>
  );
}

function LayerSettings({ design, layer, onChange, media, onPickMedia, onClose, ...actions }: InspectorProps & Readonly<{ layer: Layer }>) {
  const textArea = useRef<HTMLTextAreaElement>(null);
  const [fontsOpen, setFontsOpen] = useState(false);
  const [lock, setLock] = useState(false);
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
  const ratio = layer.h === 0 ? 1 : layer.w / layer.h;
  const gradient = (colorLabel: string) =>
    layer.type === "rect" || layer.type === "progress" ? (
      <>
        <Row label="Gradient" hint="Fade to a second color">
          <Switch
            label="Gradient"
            checked={layer.gradient !== null}
            onChange={(on) => set({ gradient: on ? { to: "#ff7ab6", direction: "horizontal" } : null }, "gradient")}
          />
        </Row>
        {layer.gradient ? (
          <>
            <Row label={colorLabel}>
              <ColorField
                label={colorLabel}
                value={layer.gradient.to}
                onChange={(to) => set({ gradient: { ...layer.gradient!, to } }, "gradient-to")}
              />
            </Row>
            <Choice
              label="Direction"
              value={layer.gradient.direction}
              options={[
                { value: "horizontal", label: "Left to right" },
                { value: "vertical", label: "Top to bottom" },
              ]}
              onChange={(direction) => set({ gradient: { ...layer.gradient!, direction } }, "gradient-direction")}
            />
          </>
        ) : null}
      </>
    ) : null;
  const radius = (label: string, value: number, key: string) => (
    <Row label={label}>
      <div className="radr">
        <input
          type="range"
          min={0}
          max={Math.max(1, Math.round(Math.min(layer.w, layer.h) / 2))}
          value={Math.min(value, Math.round(Math.min(layer.w, layer.h) / 2))}
          aria-label={label}
          onChange={(event) => set({ [key]: Number(event.target.value) } as Partial<Layer>, key)}
        />
        <NumField label={label} small suffix="px" min={0} value={value} onChange={(next) => set({ [key]: next } as Partial<Layer>, key)} />
        <SquareButton
          icon="pill"
          label="Fully rounded"
          on={value >= Math.min(layer.w, layer.h) / 2 && value > 0}
          onClick={() => set({ [key]: Math.round(Math.min(layer.w, layer.h) / 2) } as Partial<Layer>, key)}
        />
      </div>
    </Row>
  );
  const dataOptions = VARIABLE_GROUPS.flatMap((group) =>
    VARIABLES.filter((variable) => variable.group === group && variable.type !== "image").map((variable) => ({
      value: variable.name,
      label: variable.label,
      hint: variable.name,
    })),
  );

  return (
    <>
      <Head icon={KIND_ICON[layer.type]} kind={layerTypeLabel(layer.type)} title={layer.name} onClose={onClose} />
      <div className="db">
        <Row label="Name">
          <input
            className="ti2"
            type="text"
            aria-label="Name"
            value={layer.name}
            maxLength={LIMITS.maxLayerName}
            onChange={(event) => set({ name: event.target.value }, "name")}
          />
        </Row>

        {layer.type === "text" ? (
          <>
            <Section>Text</Section>
            <Row label="Content">
              <textarea
                ref={textArea}
                className="wta"
                aria-label="Content"
                placeholder="Text on the card"
                rows={3}
                maxLength={LIMITS.maxTextLength}
                value={layer.text}
                onChange={(event) => set({ text: event.target.value }, "text")}
              />
              <div className="vrow">
                <span>Insert</span>
                {CHIPS.map((name) => (
                  <button key={name} type="button" className="vr" onClick={() => insert(name)}>
                    {name}
                  </button>
                ))}
              </div>
              <Dropdown label="Insert data" placeholder="More data…" value={null} options={dataOptions} onChange={insert} />
            </Row>
            <Row label="Font">
              <button
                type="button"
                className="ti2 fontbtn"
                data-testid="font-button"
                style={textFontStyle({ font: layer.font })}
                onClick={() => setFontsOpen(true)}
              >
                {layer.font ?? "Default (Geist)"}
              </button>
            </Row>
            <FontPicker
              open={fontsOpen}
              onClose={() => setFontsOpen(false)}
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
              <Row label="Weight">
                <div className="pair">
                  <Dropdown
                    label="Font weight"
                    value={String(layer.weight ?? 400)}
                    options={weightsFor(fontFamilyOf(layer.font)!, layer.italic ?? false).map((weight) => ({
                      value: String(weight),
                      label: weightLabel(weight),
                    }))}
                    onChange={(weight) =>
                      onChange(
                        patchLayers(design, [layer.id], (current) =>
                          current.type === "text" ? withFont(current, { weight: Number(weight) }) : current,
                        ),
                        `${layer.id}:weight`,
                      )
                    }
                  />
                  {(fontFamilyOf(layer.font)?.italicWeights.length ?? 0) > 0 ? (
                    <Choice
                      label="Style"
                      value={layer.italic ? "italic" : "normal"}
                      options={[
                        { value: "normal", label: "Normal" },
                        { value: "italic", label: "Italic" },
                      ]}
                      onChange={(style) =>
                        onChange(
                          patchLayers(design, [layer.id], (current) =>
                            current.type === "text" ? withFont(current, { italic: style === "italic" }) : current,
                          ),
                          `${layer.id}:italic`,
                        )
                      }
                    />
                  ) : null}
                </div>
              </Row>
            ) : null}
            <div className="pair">
              <Row label="Size">
                <NumField
                  label="Font size"
                  suffix="px"
                  min={1}
                  max={LIMITS.maxFontSize}
                  value={layer.size}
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
              </Row>
            </div>
            <Row label="Letter spacing">
              <NumField
                label="Letter spacing"
                suffix="%"
                min={-100}
                max={200}
                step={0.5}
                value={layer.letterSpacing ?? 0}
                onChange={(letterSpacing) =>
                  onChange(
                    patchLayers(design, [layer.id], (current) => {
                      if (current.type !== "text") return current;

                      const { letterSpacing: _previous, ...rest } = current;

                      return (letterSpacing ? { ...rest, letterSpacing } : rest) as Layer;
                    }),
                    `${layer.id}:letterSpacing`,
                  )
                }
              />
            </Row>
            <Row label="Alignment">
              <Choice
                label="Alignment"
                value={layer.align}
                options={[
                  { value: "left", label: "Left" },
                  { value: "center", label: "Center" },
                  { value: "right", label: "Right" },
                ]}
                onChange={(align) => set({ align }, "align")}
              />
            </Row>
            <Row label="Color">
              <ColorField label="Text color" value={layer.color} onChange={(color) => set({ color }, "color")} />
            </Row>
            <span className="hint">Text longer than the layer’s width is cut with an ellipsis.</span>
          </>
        ) : null}

        {layer.type === "rect" ? (
          <>
            <Section>Fill</Section>
            <Row label="Color">
              <ColorField label="Fill color" value={layer.color} onChange={(color) => set({ color }, "color")} />
            </Row>
            {radius("Corner radius", layer.radius, "radius")}
            {gradient("End color")}
          </>
        ) : null}

        {layer.type === "image" ? (
          <>
            <Section>Picture</Section>
            <Choice
              label="Source"
              value={layer.source.kind}
              options={[
                { value: "asset", label: "File" },
                { value: "variable", label: "Live data" },
              ]}
              onChange={(kind) => {
                if (kind === "variable") set({ source: { kind: "variable", name: "member.avatar" } }, "source");
                if (kind === "asset") onPickMedia("image", layer.id);
              }}
            />
            {layer.source.kind === "asset" ? (
              <MediaButton label={layer.source.asset} url={media(layer.source.asset)} onClick={() => onPickMedia("image", layer.id)} />
            ) : (
              <Row label="Data">
                <Dropdown
                  label="Data"
                  value={layer.source.name}
                  options={imageVariables.map((variable) => ({ value: variable.name, label: variable.label }))}
                  onChange={(name) => set({ source: { kind: "variable", name } }, "source")}
                />
              </Row>
            )}
            {radius("Corner radius", layer.radius, "radius")}
            <span className="hint">The picture fills the box, cropped around its center. A radius of half the size makes a circle.</span>
          </>
        ) : null}

        {layer.type === "gif" ? (
          <>
            <Section>Animated GIF</Section>
            <MediaButton label={layer.asset} url={media(layer.asset)} gif onClick={() => onPickMedia("gif", layer.id)} />
            {radius("Corner radius", layer.radius, "radius")}
            <span className="hint">
              The result is an animated GIF (at most {LIMITS.gifMaxFrames} frames, {LIMITS.gifMaxSeconds} s, {LIMITS.gifMaxSide} px). Other
              layers stay still.
            </span>
          </>
        ) : null}

        {layer.type === "progress" ? (
          <>
            <Section>Progress bar</Section>
            <Choice
              label="Value"
              value={layer.value.kind}
              options={[
                { value: "variable", label: "Live data" },
                { value: "fixed", label: "Fixed" },
              ]}
              onChange={(kind) => {
                if (kind === "variable") set({ value: { kind: "variable", name: "activity.progress" } }, "value");
                if (kind === "fixed") set({ value: { kind: "fixed", value: 0.5 } }, "value");
              }}
            />
            {layer.value.kind === "variable" ? (
              <Row label="Data">
                <Dropdown
                  label="Value"
                  value={layer.value.name}
                  options={ratioVariables.map((variable) => ({ value: variable.name, label: variable.label }))}
                  onChange={(name) => set({ value: { kind: "variable", name } }, "value")}
                />
              </Row>
            ) : (
              <Row label="Value">
                <div className="rg">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={0.5}
                    value={layer.value.value * 100}
                    aria-label="Value"
                    onChange={(event) => set({ value: { kind: "fixed", value: Number(event.target.value) / 100 } }, "value")}
                  />
                  <span className="mono">{Math.round(layer.value.value * 1000) / 10}%</span>
                </div>
              </Row>
            )}
            <Row label="Bar color">
              <ColorField label="Bar color" value={layer.color} onChange={(color) => set({ color }, "color")} />
            </Row>
            <Row label="Track color">
              <ColorField label="Track color" value={layer.track} onChange={(track) => set({ track }, "track")} />
            </Row>
            {radius("Bar radius", layer.radius, "radius")}
            {radius("Track radius", layer.trackRadius, "trackRadius")}
            <Row label="Border width">
              <NumField
                label="Border width"
                suffix="px"
                min={0}
                max={LIMITS.maxBorderWidth}
                value={layer.borderWidth}
                onChange={(borderWidth) => set({ borderWidth }, "borderWidth")}
              />
            </Row>
            {layer.borderWidth > 0 ? (
              <Row label="Border color">
                <ColorField
                  label="Border color"
                  value={layer.borderColor}
                  onChange={(borderColor) => set({ borderColor }, "borderColor")}
                />
              </Row>
            ) : null}
            {gradient("Bar end color")}
          </>
        ) : null}

        {layer.type === "group" ? (
          <>
            <Section>Group</Section>
            <span className="hint">
              {layer.children.length} layer{layer.children.length === 1 ? "" : "s"}. Double-click the group on the canvas to edit what is
              inside; resizing the group resizes its content. Positions inside a group are relative to its top-left corner.
            </span>
          </>
        ) : null}

        <Section>Position & size</Section>
        <Row label="Position">
          <div className="pair">
            <NumField label="X" prefix="X" suffix="px" value={layer.x} onChange={(x) => set({ x }, "x")} />
            <NumField label="Y" prefix="Y" suffix="px" value={layer.y} onChange={(y) => set({ y }, "y")} />
          </div>
        </Row>
        <Row label="Size">
          <div className="dimr">
            <NumField
              label="Width"
              prefix="W"
              suffix="px"
              min={1}
              value={layer.w}
              onChange={(w) => setBox(lock ? { w, h: w / ratio } : { w }, "w")}
            />
            <SquareButton icon="lock" label={lock ? "Unlock the ratio" : "Keep the ratio"} on={lock} onClick={() => setLock(!lock)} />
            <NumField
              label="Height"
              prefix="H"
              suffix="px"
              min={1}
              value={layer.h}
              onChange={(h) => setBox(lock ? { h, w: h * ratio } : { h }, "h")}
            />
          </div>
        </Row>
        <Row label="Rotation">
          <div className="rotr">
            <NumField
              label="Rotation"
              prefix="∠"
              suffix="°"
              min={-360}
              max={360}
              value={layer.rotation}
              onChange={(rotation) => set({ rotation }, "rotation")}
            />
            <SquareButton
              icon="rotl"
              label="Rotate 90° left"
              onClick={() => set({ rotation: normalize(layer.rotation - 90) }, "rotation")}
            />
            <SquareButton
              icon="rotr"
              label="Rotate 90° right"
              onClick={() => set({ rotation: normalize(layer.rotation + 90) }, "rotation")}
            />
            <SquareButton
              icon="x"
              label="Reset rotation"
              disabled={layer.rotation === 0}
              onClick={() => set({ rotation: 0 }, "rotation")}
            />
          </div>
        </Row>
      </div>
      <Foot {...actions} design={design} selection={[layer.id]} grouped={layer.type === "group"} />
    </>
  );

  function insert(name: string) {
    if (layer.type !== "text") return;

    const area = textArea.current;
    const start = area?.selectionStart ?? layer.text.length;
    const end = area?.selectionEnd ?? layer.text.length;
    const next = insertVariable(layer.text, start, end, name);

    set({ text: next.text }, "text");
    requestAnimationFrame(() => {
      area?.focus();
      area?.setSelectionRange(next.caret, next.caret);
    });
  }
}

/** Keeps a turned angle inside -180..180 so the field never shows 450°. */
const normalize = (degrees: number) => {
  const wrapped = ((((degrees + 180) % 360) + 360) % 360) - 180;

  return wrapped === -180 ? 180 : wrapped;
};
