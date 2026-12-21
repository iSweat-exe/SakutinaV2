"use client";

import {
  fillText,
  sampleImageDataUrl,
  variableOf,
  type DesignValues,
  type EmbedDesign,
  type Layer,
  type SampleImageName,
} from "@sakutina/embed-design";
import { TEXT_LINE_HEIGHT } from "@sakutina/embed-design";
import { textFontStyle } from "@/lib/embeds/fonts";

export type MediaResolver = (asset: string) => string | null;

const radiusOf = (layer: { radius: number; w: number; h: number }) => Math.min(layer.radius, layer.w / 2, layer.h / 2);

function Missing({ what }: Readonly<{ what: string }>) {
  return (
    <div
      className="flex size-full items-center justify-center border border-dashed border-white/40 bg-black/30 p-1 text-center text-[10px] leading-tight text-white/70"
      style={{ fontFamily: "var(--font-dm-sans)" }}
    >
      {what}
    </div>
  );
}

function body(layer: Layer, values: DesignValues, imageUrls: Readonly<Record<string, string>>, media: MediaResolver) {
  switch (layer.type) {
    case "rect":
      return (
        <div
          className="size-full"
          style={{
            borderRadius: radiusOf(layer),
            background: layer.gradient
              ? `linear-gradient(${layer.gradient.direction === "vertical" ? "to bottom" : "to right"}, ${layer.color}, ${layer.gradient.to})`
              : layer.color,
          }}
        />
      );
    case "text":
      return (
        <div
          className="overflow-hidden whitespace-nowrap"
          style={{
            width: "100%",
            ...textFontStyle(layer),
            fontSize: layer.size,
            letterSpacing: layer.letterSpacing ? `${layer.letterSpacing / 100}em` : undefined,
            lineHeight: `${layer.size * TEXT_LINE_HEIGHT}px`,
            color: layer.color,
            textAlign: layer.align,
            textOverflow: "ellipsis",
          }}
        >
          {fillText(layer.text, values) || "\u00a0"}
        </div>
      );
    case "image":
    case "gif": {
      const source =
        layer.type === "gif"
          ? media(layer.asset)
          : layer.source.kind === "asset"
            ? media(layer.source.asset)
            : (() => {
                const variable = variableOf(layer.source.name);

                return (
                  imageUrls[layer.source.name] ??
                  (variable?.type === "image" ? sampleImageDataUrl(variable.example as SampleImageName) : null)
                );
              })();

      return source ? (
        // eslint-disable-next-line @next/next/no-img-element -- user pictures of any origin (blob: or data:), the engine never sees next/image
        <img
          src={source}
          alt=""
          draggable={false}
          className="size-full object-cover"
          style={{ borderRadius: radiusOf(layer) }}
          onError={(event) => {
            // A profile picture that cannot be fetched (offline, deleted) shows the catalogue's sample instead of a broken icon.
            const variable = layer.type === "image" && layer.source.kind === "variable" ? variableOf(layer.source.name) : undefined;

            if (variable?.type === "image" && !event.currentTarget.src.startsWith("data:")) {
              event.currentTarget.src = sampleImageDataUrl(variable.example as SampleImageName);
            }
          }}
        />
      ) : (
        <Missing what={layer.type === "gif" ? "Pick a GIF" : "Missing picture"} />
      );
    }
    case "progress": {
      const ratio = Math.min(1, Math.max(0, layer.value.kind === "fixed" ? layer.value.value : (values.ratios[layer.value.name] ?? 0)));

      return (
        <div
          className="size-full"
          style={{
            background: layer.track,
            borderRadius: radiusOf({ ...layer, radius: layer.trackRadius }),
            boxShadow: layer.borderWidth > 0 ? `0 0 0 ${layer.borderWidth}px ${layer.borderColor}` : undefined,
          }}
        >
          <div
            style={{
              width: `${ratio * 100}%`,
              height: "100%",
              background: layer.gradient
                ? `linear-gradient(${layer.gradient.direction === "vertical" ? "to bottom" : "to right"}, ${layer.color}, ${layer.gradient.to})`
                : layer.color,
              borderRadius: radiusOf(layer),
            }}
          />
        </div>
      );
    }
    case "group":
      return null;
  }
}

function LayerNode({
  layer,
  values,
  imageUrls,
  media,
  inert,
}: Readonly<{
  layer: Layer;
  values: DesignValues;
  imageUrls: Readonly<Record<string, string>>;
  media: MediaResolver;
  inert: boolean;
}>) {
  if (!layer.visible) {
    return null;
  }

  const blocked = inert || layer.locked;

  return (
    <div
      data-layer-id={layer.id}
      className="absolute"
      style={{
        left: layer.x,
        top: layer.y,
        width: layer.w,
        height: layer.h,
        transform: layer.rotation ? `rotate(${layer.rotation}deg)` : undefined,
        // A locked layer (or one in a locked group) lets clicks through to what is below; a group itself is only its children.
        pointerEvents: layer.type === "group" ? "none" : blocked ? "none" : "auto",
      }}
    >
      {layer.type === "group"
        ? layer.children.map((child) => (
            <LayerNode key={child.id} layer={child} values={values} imageUrls={imageUrls} media={media} inert={blocked} />
          ))
        : body(layer, values, imageUrls, media)}
    </div>
  );
}

/** Draws the design in the browser. A quick stand-in for the engine: same boxes, colors and font, not pixel-identical. */
export function DesignView({
  design,
  values,
  imageUrls,
  media,
}: Readonly<{ design: EmbedDesign; values: DesignValues; imageUrls: Readonly<Record<string, string>>; media: MediaResolver }>) {
  return (
    <>
      {design.layers.map((layer) => (
        <LayerNode key={layer.id} layer={layer} values={values} imageUrls={imageUrls} media={media} inert={false} />
      ))}
    </>
  );
}

/** Background of the canvas: a color, or a picture covering it. */
export function BackgroundView({ design, media }: Readonly<{ design: EmbedDesign; media: MediaResolver }>) {
  if (design.background.kind === "color") {
    return <div className="absolute inset-0" style={{ background: design.background.color }} />;
  }

  const url = media(design.background.asset);

  return url ? (
    // eslint-disable-next-line @next/next/no-img-element -- see above
    <img src={url} alt="" draggable={false} className="absolute inset-0 size-full object-cover" />
  ) : (
    <div className="absolute inset-0 bg-black" />
  );
}
