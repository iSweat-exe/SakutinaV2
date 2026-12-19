"use client";

import { useEffect } from "react";
import { fontCssUrl, fontsOf, type EmbedDesign, type FontRequest } from "@sakutina/embed-design";

const added = new Set<string>();

/** Loads a stylesheet once per URL; the browser then fetches the font file when text uses it. */
function addStylesheet(href: string): void {
  if (added.has(href) || typeof document === "undefined") {
    return;
  }

  added.add(href);
  const link = document.createElement("link");

  link.rel = "stylesheet";
  link.href = href;
  document.head.append(link);
}

/** Makes a font available to the browser preview (the picture the engine draws uses the same font from the same service). */
export const loadGoogleFont = (request: FontRequest): void => addStylesheet(fontCssUrl(request, { swap: true }));

/** A tiny stylesheet with only the letters of the name, to show a family's name in its own font in the picker. */
export const loadFontNamePreview = (family: string): void =>
  addStylesheet(fontCssUrl({ family, weight: 400, italic: false }, { text: family, swap: true }));

/** Loads every Google font the design's texts use, so the canvas shows them. */
export function useGoogleFonts(design: EmbedDesign): void {
  const key = JSON.stringify(fontsOf(design));

  useEffect(() => {
    (JSON.parse(key) as FontRequest[]).forEach(loadGoogleFont);
  }, [key]);
}
