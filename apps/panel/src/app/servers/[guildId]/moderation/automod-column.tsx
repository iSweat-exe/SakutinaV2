"use client";

import { useState } from "react";
import { number } from "@/lib/format";
import { muteLength } from "@/lib/panel-db/moderation/moderation-format";
import { AUTOMOD_LIMITS, type Automod } from "@/lib/panel-db/moderation/moderation-schema";
import { Switch, Tile, type IconName } from "@/v2";
import { WordsModal } from "./words-modal";

export type RuleKey = "spam" | "links" | "words" | "mentions";

const RULES: ReadonlyArray<Readonly<{ key: RuleKey; name: string; description: string; icon: IconName }>> = [
  { key: "spam", name: "Spam", description: "Repeated messages", icon: "message" },
  { key: "links", name: "Links", description: "From members without permission", icon: "link" },
  { key: "words", name: "Banned words", description: "Delete matching messages", icon: "doc" },
  { key: "mentions", name: "Mass mentions", description: "Too many members tagged", icon: "users" },
];
/** Chips shown on the page; the rest are in the editor. */
const SHOWN_WORDS = 24;

/** The right column: the four switches of the page, the mute length and the banned words. */
export function AutomodColumn({
  automod,
  minutes,
  onToggle,
  onMinutes,
  onWords,
}: Readonly<{
  automod: Automod;
  /** The raw text of the mute length input, so that a half-typed number stays as typed. */
  minutes: string;
  onToggle: (key: RuleKey, on: boolean) => void;
  onMinutes: (value: string) => void;
  onWords: (words: string[]) => void;
}>) {
  const [editing, setEditing] = useState(false);
  const { min, max } = AUTOMOD_LIMITS.muteMinutes;
  const value = Number(minutes);
  const valid = /^\d+$/.test(minutes.trim()) && value >= min && value <= max;
  const words = automod.bannedWords;
  const off = !automod.words;

  return (
    <section className="col colB" aria-label="Auto-moderation">
      <div className="sh">
        <div>
          <h2 className="t">Auto-moderation</h2>
          <p>Moderators and administrators are never affected.</p>
        </div>
      </div>
      <div>
        {RULES.map(({ key, name, description, icon }) => (
          <div className="mod" key={key}>
            <Tile icon={icon} accent={automod[key]} />
            <span className="grow">
              <b>{name}</b>
              <small>{description}</small>
            </span>
            <Switch checked={automod[key]} label={name} onChange={(on) => onToggle(key, on)} />
          </div>
        ))}
        <div className="mdfld">
          <span className="fl">
            <b>Mute length</b>
            <small>{valid ? `Muted for ${muteLength(value)} · ${min} to ${number(max)} min` : `Minutes, ${min} to ${number(max)}`}</small>
          </span>
          <label className={valid ? "mdmin" : "mdmin err"}>
            <input
              type="text"
              inputMode="numeric"
              aria-label="Mute length in minutes"
              aria-invalid={!valid}
              value={minutes}
              onChange={(event) => onMinutes(event.target.value)}
            />
            <em>min</em>
          </label>
        </div>
        {!valid && (
          <p className="ferr" role="alert">
            Enter a whole number from {min} to {number(max)}.
          </p>
        )}
        <div className="mdfld col">
          <span className="fl">
            <b>Banned words</b>
            <small>{off ? "Turn on Banned words to edit the list" : `Whole words, up to ${AUTOMOD_LIMITS.bannedWords.count}`}</small>
          </span>
          <div className={off ? "ws off" : "ws"}>
            {words.slice(0, SHOWN_WORDS).map((word) => (
              <span className="wc" key={word}>
                {word}
              </span>
            ))}
            {words.length > SHOWN_WORDS && (
              <button type="button" className="wc more" disabled={off} onClick={() => setEditing(true)}>
                +{words.length - SHOWN_WORDS} more
              </button>
            )}
            {words.length === 0 && <span className="wsnone">No words yet. Nothing is blocked.</span>}
          </div>
          <div className="wsft">
            <span>
              <b>{words.length}</b> / {AUTOMOD_LIMITS.bannedWords.count} words
            </span>
            <button type="button" className="bx-btn" disabled={off} onClick={() => setEditing(true)}>
              Edit words
            </button>
          </div>
        </div>
      </div>
      {editing && (
        <WordsModal
          saved={words}
          onCancel={() => setEditing(false)}
          onSave={(next) => {
            setEditing(false);
            onWords(next);
          }}
        />
      )}
    </section>
  );
}
