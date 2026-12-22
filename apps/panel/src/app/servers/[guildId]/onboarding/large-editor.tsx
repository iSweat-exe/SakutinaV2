"use client";

import { useState, type ReactNode } from "react";
import { useDialog } from "@/v2/modal";

/** The whole message in a wide window. The draft only reaches the field on "Save text". */
export function LargeEditor({
  title,
  initial,
  max,
  placeholder,
  variables,
  preview,
  onSave,
  onClose,
}: Readonly<{
  title: string;
  initial: string;
  max: number;
  placeholder: string;
  variables: readonly string[];
  preview: (text: string) => ReactNode;
  onSave: (text: string) => void;
  onClose: () => void;
}>) {
  const [text, setText] = useState(initial);
  const { dialog, onKeyDown } = useDialog(onClose);

  return (
    <div className="bx" onKeyDown={onKeyDown}>
      <button type="button" className="bx-bd" aria-label="Close without saving" tabIndex={-1} onClick={onClose} />
      <div ref={dialog} className="bx-m" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="bx-h">
          <h2>{title}</h2>
          <p>The whole text is visible here. Nothing changes until you save.</p>
        </div>
        <div className="bx-b">
          <textarea
            data-autofocus=""
            className="bx-ta"
            aria-label={title}
            maxLength={max}
            placeholder={placeholder}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="bx-vars">
            {variables.map((variable) => (
              <button key={variable} type="button" className="bx-var" onClick={() => setText(`${text}${variable}`.slice(0, max))}>
                {variable}
              </button>
            ))}
          </div>
          <div className="bx-prev">
            <span className="bx-pl">What will be sent, with example values</span>
            <p>{text ? preview(text) : "Nothing to send yet."}</p>
          </div>
        </div>
        <div className="bx-f">
          <span className="bx-n">
            {text.length} / {max} characters
          </span>
          <button type="button" className="bx-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="bx-btn go" disabled={text === initial} onClick={() => onSave(text)}>
            Save text
          </button>
        </div>
      </div>
    </div>
  );
}
