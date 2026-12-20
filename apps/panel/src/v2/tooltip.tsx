"use client";

import { cloneElement, useId, useState, type ReactElement } from "react";

/** Short text on hover and keyboard focus, on the `--ink` surface. Wraps one focusable child (button, link). */
export function Tooltip({
  text,
  below,
  children,
}: Readonly<{ text: string; below?: boolean; children: ReactElement<{ "aria-describedby"?: string }> }>) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span
      className="tipw"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
    >
      {cloneElement(children, { "aria-describedby": open ? id : undefined })}
      {open && (
        <span id={id} role="tooltip" className={`tipb${below ? " below" : ""}`}>
          {text}
        </span>
      )}
    </span>
  );
}
