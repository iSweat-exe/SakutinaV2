"use client";

import { useEffect, useRef, useState } from "react";
import { MESSAGE_VARIABLES } from "@/lib/message-variables";
import { Icon } from "@/v2";
import { useDialog } from "@/v2/modal";

/** The whole text of a reply in a dialog. Nothing changes until "Save text". */
export function LargeEditor({
  initial,
  max,
  preview,
  onSave,
  onClose,
}: Readonly<{ initial: string; max: number; preview: (text: string) => string; onSave: (text: string) => void; onClose: () => void }>) {
  const { dialog, onKeyDown } = useDialog(onClose);
  const [text, setText] = useState(initial);
  const area = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  const insert = (value: string) => {
    const el = area.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText((text.slice(0, start) + value + text.slice(end)).slice(0, max));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + value.length, start + value.length);
    });
  };

  return (
    <div className="bx" onKeyDown={onKeyDown}>
      <button type="button" className="bx-bd" tabIndex={-1} aria-label="Close without saving" onClick={onClose} />
      <div className="bx-m" role="dialog" aria-modal="true" aria-label="Reply" ref={dialog} tabIndex={-1}>
        <div className="bx-h">
          <div>
            <h2>Reply</h2>
            <p>The whole text is visible here. Nothing changes until you save.</p>
          </div>
          <button type="button" className="bx-x" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="bx-b">
          <textarea
            ref={area}
            data-autofocus
            className="bx-ta"
            aria-label="Reply"
            maxLength={max}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="bx-vars">
            {MESSAGE_VARIABLES.map((v) => (
              <button key={v.name} type="button" className="bx-var" title={v.description} onClick={() => insert("$" + "{" + v.name + "}")}>
                {"$" + "{" + v.name + "}"}
              </button>
            ))}
          </div>
          <div className="bx-prev">
            <span className="bx-pl">What will be sent, with example values</span>
            <p>{text ? preview(text) : "Nothing to send yet."}</p>
          </div>
        </div>
        <div className="bx-f">
          <span className="st">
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
