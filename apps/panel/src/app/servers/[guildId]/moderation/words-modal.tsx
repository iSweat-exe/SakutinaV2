"use client";

import { useState } from "react";
import { AUTOMOD_LIMITS } from "@/lib/panel-db/moderation/moderation-schema";
import { addWords, matchParts, splitWords } from "@/lib/panel-db/moderation/banned-words";
import { Icon } from "@/v2";
import { useDialog } from "./use-dialog";

const MAX = AUTOMOD_LIMITS.bannedWords.count;

/** The banned words editor: add or paste, remove, try a message, then save the whole list. */
export function WordsModal({
  saved,
  onCancel,
  onSave,
}: Readonly<{ saved: ReadonlyArray<string>; onCancel: () => void; onSave: (words: string[]) => void }>) {
  const { ref, onKeyDown } = useDialog(onCancel);
  const [list, setList] = useState<ReadonlyArray<string>>(saved);
  const [query, setQuery] = useState("");
  const [test, setTest] = useState("");
  const [note, setNote] = useState("");
  const added = list.filter((word) => !saved.includes(word));
  const removed = saved.filter((word) => !list.includes(word));
  const clean = added.length === 0 && removed.length === 0 && !query.trim();
  const { parts, caught } = matchParts(test, list);

  const add = (text: string) => {
    const result = addWords(list, text);
    setList(result.list);
    setQuery("");
    setNote(result.note);
  };

  return (
    <div className="bx">
      <button type="button" className="bx-bd" aria-label="Close without saving" tabIndex={-1} onClick={onCancel} />
      <div ref={ref} className="bx-m" role="dialog" aria-modal="true" aria-label="Banned words" tabIndex={-1} onKeyDown={onKeyDown}>
        <div className="bx-h">
          <div>
            <h2>Banned words</h2>
            <p>A message is caught when it contains one of these as a whole word. Capitals do not matter.</p>
          </div>
          <button type="button" className="bx-x" aria-label="Close without saving" onClick={onCancel}>
            <Icon name="x" />
          </button>
        </div>
        <div className="bx-b">
          <div>
            <div className="wadd">
              <input
                className="bx-in"
                type="text"
                data-autofocus=""
                aria-label="Add words"
                placeholder="Type a word or paste a list, then press Enter"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  event.preventDefault();
                  add(event.currentTarget.value);
                }}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData("text");
                  if (!/[\n,;]/.test(pasted)) return;
                  event.preventDefault();
                  add(pasted);
                }}
              />
              <button type="button" className="bx-btn go" onClick={() => add(query)}>
                Add
              </button>
            </div>
            <p className="wnote" role="status">
              {note}
            </p>
          </div>
          <div className="wlist">
            {list.map((word) => (
              <span key={word} className={added.includes(word) ? "wc new" : "wc"}>
                {word}
                <button
                  type="button"
                  aria-label={`Remove ${word}`}
                  onClick={() => {
                    setList(list.filter((other) => other !== word));
                    setNote(`“${word}” removed`);
                  }}
                >
                  <Icon name="x" />
                </button>
              </span>
            ))}
            {list.length === 0 && <span className="wsnone">The list is empty. Add your first word above.</span>}
          </div>
          <div className="wtest">
            <label htmlFor="wtest">Try a message</label>
            <input
              id="wtest"
              className="bx-in"
              type="text"
              placeholder="Write what a member might send"
              value={test}
              onChange={(event) => setTest(event.target.value)}
            />
            {test && (
              <div className={caught ? "wres bad" : "wres ok"}>
                <b>{caught ? "This message is caught" : "This message goes through"}</b>
                <p>
                  {parts.map((part, index) => (
                    <span key={index} className={part.hit ? "hit" : undefined}>
                      {part.text}
                    </span>
                  ))}
                </p>
              </div>
            )}
          </div>
        </div>
        <div className="bx-f">
          <span className="bx-st">
            {list.length} / {MAX} words
            {added.length > 0 ? ` · ${added.length} new` : ""}
            {removed.length > 0 ? ` · ${removed.length} removed` : ""}
          </span>
          <button type="button" className="bx-btn" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="bx-btn go"
            disabled={clean}
            onClick={() => onSave(query.trim() ? addWords(list, splitWords(query).join("\n")).list : [...list])}
          >
            Save words
          </button>
        </div>
      </div>
    </div>
  );
}
