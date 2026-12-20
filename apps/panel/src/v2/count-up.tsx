"use client";

import { useLayoutEffect, useRef, useState } from "react";

const NUMBER = /\d[\d.,\u202f\u00a0]*/g;
const DURATION = 1500;
const STEP = 80;
const START = 160;

type Shape = Readonly<{ value: number; decimals: number; group: string; point: string }>;

/** Reads a formatted number ("1,234.5", "2 072", "64.4") back into a value and the way it was written. */
function parse(token: string): Shape | null {
  const text = token.replace(/[.,\u202f\u00a0]+$/, "");
  const dots = text.split(".").length - 1;
  const commas = text.split(",").length - 1;
  let point = "";
  let group = "";

  if (dots > 0 && commas > 0) {
    point = text.lastIndexOf(".") > text.lastIndexOf(",") ? "." : ",";
    group = point === "." ? "," : ".";
  } else if (dots === 1 && text.length - text.indexOf(".") - 1 !== 3) {
    point = ".";
  } else if (commas === 1 && text.length - text.indexOf(",") - 1 !== 3) {
    point = ",";
  } else {
    group = dots > 0 ? "." : commas > 0 ? "," : /[\u202f\u00a0]/.test(text) ? (text.match(/[\u202f\u00a0]/) as RegExpMatchArray)[0] : "";
  }

  const clean = text
    .split(group || "\u0000")
    .join("")
    .replace(point, ".")
    .replace(/[\u202f\u00a0]/g, "");
  const value = Number(clean);
  if (!Number.isFinite(value)) return null;
  return { value, decimals: point ? text.length - text.lastIndexOf(point) - 1 : 0, group, point };
}

function format({ value, decimals, group, point }: Shape, progress: number): string {
  const [whole = "0", fraction] = (value * progress).toFixed(decimals).split(".");
  const grouped = group ? whole.replace(/\B(?=(\d{3})+(?!\d))/g, group) : whole;
  return fraction ? `${grouped}${point || "."}${fraction}` : grouped;
}

const easeOutExpo = (p: number) => (p >= 1 ? 1 : 1 - 2 ** (-10 * p));

/**
 * The numbers of a KPI count up from zero with a fading blur (the mockups' `cnt` and `blr`), once, when the page appears.
 * The server renders the final text; the animation only runs after hydration, and never under `prefers-reduced-motion`.
 */
export function CountUp({ text, index = 0 }: Readonly<{ text: string; index?: number }>) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(text);
  const played = useRef(false);

  useLayoutEffect(() => {
    const node = ref.current;
    const tokens = [...text.matchAll(NUMBER)].map((match) => ({ at: match.index, raw: match[0], shape: parse(match[0]) }));
    // Later changes of the value (a refresh) swap the text without replaying the entrance.
    if (played.current) {
      setShown(text);
      return;
    }
    if (!node || !tokens.some((token) => token.shape) || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const render = (progress: number) =>
      setShown(
        tokens.reduce((out, token, i) => {
          const before = text.slice(i === 0 ? 0 : tokens[i - 1].at + tokens[i - 1].raw.length, token.at);
          return out + before + (token.shape ? format(token.shape, easeOutExpo(progress)) : token.raw);
        }, "") + text.slice(tokens[tokens.length - 1].at + tokens[tokens.length - 1].raw.length),
      );

    let frame = 0;
    let finished = false;
    const origin = performance.now() + START + index * STEP;
    render(0);
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - origin) / DURATION));
      render(progress);
      node.style.filter = progress >= 1 ? "" : `blur(${Math.min(7, 2 ** (-10 * progress) * 10 * Math.LN2 * 1.4).toFixed(2)}px)`;
      if (progress < 1) frame = requestAnimationFrame(tick);
      else {
        finished = true;
        played.current = true;
      }
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      if (!finished) played.current = false;
      node.style.filter = "";
    };
  }, [text, index]);

  return <span ref={ref}>{shown}</span>;
}
