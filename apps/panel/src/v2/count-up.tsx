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
    .replace(point || "\u0000", ".")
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
 * The numbers of a KPI count up from zero with a fading blur (the mockups' `cnt` and `blr`) each time the page appears.
 * The server renders the final text; the animation only runs after hydration, and never under `prefers-reduced-motion`
 * or in a hidden tab. A timer always lands on the final text, so a throttled `requestAnimationFrame` can never leave a 0.
 */
export function CountUp({ text, index = 0 }: Readonly<{ text: string; index?: number }>) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(text);
  // The text of the last completed entrance: a different text later (a refresh) is swapped in without replaying it.
  const settled = useRef<string | null>(null);

  useLayoutEffect(() => {
    const node = ref.current;
    const tokens = [...text.matchAll(NUMBER)].map((match) => ({ at: match.index, raw: match[0], shape: parse(match[0]) }));
    const skip =
      !node ||
      !tokens.some((token) => token.shape) ||
      document.hidden ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      document.documentElement.dataset.motion === "off" ||
      (settled.current !== null && settled.current !== text);

    if (skip) {
      settled.current = text;
      setShown(text);
      return;
    }

    const last = tokens[tokens.length - 1];
    const render = (progress: number) =>
      setShown(
        progress >= 1
          ? text
          : tokens.reduce((out, token, i) => {
              const before = text.slice(i === 0 ? 0 : tokens[i - 1].at + tokens[i - 1].raw.length, token.at);
              return out + before + (token.shape ? format(token.shape, easeOutExpo(progress)) : token.raw);
            }, "") + text.slice(last.at + last.raw.length),
      );

    const delay = START + index * STEP;
    const origin = performance.now() + delay;
    let frame = 0;
    const finish = () => {
      cancelAnimationFrame(frame);
      settled.current = text;
      node.style.filter = "";
      setShown(text);
    };
    const tick = (now: number) => {
      const progress = Math.min(1, Math.max(0, (now - origin) / DURATION));
      if (progress >= 1) return finish();
      render(progress);
      node.style.filter = `blur(${Math.min(7, 2 ** (-10 * progress) * 10 * Math.LN2 * 1.4).toFixed(2)}px)`;
      frame = requestAnimationFrame(tick);
    };

    render(0);
    frame = requestAnimationFrame(tick);
    const safety = window.setTimeout(finish, delay + DURATION + 250);

    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(safety);
      node.style.filter = "";
      // Interrupted (the page was hidden or the value changed): never leave a half-counted number behind.
      setShown(text);
    };
  }, [text, index]);

  return <span ref={ref}>{shown}</span>;
}
