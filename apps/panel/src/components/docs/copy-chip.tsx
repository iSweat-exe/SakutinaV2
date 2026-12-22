"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/v2/icon";

/** A command written as a button that copies it. */
export function CopyChip({ text }: Readonly<{ text: string }>) {
  const [done, setDone] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = () => {
    // The argument placeholder is not part of what is pasted.
    void navigator.clipboard?.writeText(text.replace(" <action>", " ")).catch(() => {});
    setDone(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setDone(false), 1200);
  };

  return (
    <button type="button" className={done ? "cmd done" : "cmd"} title="Copy" onClick={copy}>
      {done ? "Copied" : text}
      <Icon name="copy" />
    </button>
  );
}
