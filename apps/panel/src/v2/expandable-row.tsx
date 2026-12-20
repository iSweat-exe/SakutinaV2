"use client";

import { useId, useState, type ReactNode } from "react";

/** A full-width button: the summary stays on one line with an ellipsis, the details open under it on demand. */
export function ExpandableRow({
  rank,
  tag,
  summary,
  meta,
  children,
}: Readonly<{ rank?: string; tag?: string; summary: string; meta?: ReactNode; children: ReactNode }>) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <button type="button" className={`er${open ? " open" : ""}`} aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
      <span className="rk">{rank}</span>
      <span className="m">
        {tag && <span className="src">{tag}</span>}
        <span className="msg">{summary}</span>
      </span>
      <span className="rt">{meta}</span>
      <span className="ex" id={id} hidden={!open}>
        {children}
      </span>
    </button>
  );
}
