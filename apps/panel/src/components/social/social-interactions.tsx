"use client";

import { useState } from "react";
import { addGif, changeAction, removeGif } from "@/app/servers/[guildId]/manage/social/actions";
import { BTN_DANGER, BTN_GHOST, BTN_PRIMARY, Field, NoticeLine } from "@/components/shop/shop-ui";
import { Card, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Tag } from "@/components/ui/tag";
import { cn } from "@/lib/cn";
import { number } from "@/lib/format";
import { SOCIAL_LIMITS, gifProblem, type Social, type SocialAction } from "@/lib/panel-db/social/social-schema";
import { ACTION_LABELS, useSocialAction } from "./social-ui";

/** The GIFs the server added to one action, with an address to add and a button to remove. */
function Gifs({ guildId, action, onSocial }: Readonly<{ guildId: string; action: SocialAction; onSocial: (social: Social) => void }>) {
  const { pending, notice, run } = useSocialAction();
  const [url, setUrl] = useState("");
  const problem = url.trim() ? gifProblem(url) : null;
  const full = action.gifs.length >= SOCIAL_LIMITS.gifsPerAction;
  const inputId = `gif-${action.action}`;

  return (
    <div className="flex flex-col gap-3 border-t border-divider pt-3">
      {action.gifs.length === 0 ? (
        <p className="m-0 text-[13px] text-muted">No GIF of your own: members see one from nekos.best. Add some to show yours.</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {action.gifs.map((gif) => (
            <li key={gif.id} className="flex flex-wrap items-center gap-2">
              <a href={gif.url} target="_blank" rel="noreferrer noopener" className="min-w-0 flex-1 truncate text-[13.5px] text-fg-soft underline">
                {gif.url}
              </a>
              <button
                type="button"
                disabled={pending}
                aria-label={`Remove ${gif.url} from ${ACTION_LABELS[action.action]}`}
                className={BTN_DANGER}
                onClick={() => run(() => removeGif(guildId, gif.id), onSocial, "GIF removed.")}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();

          if (url.trim() && !problem && !full) {
            run(() => addGif(guildId, action.action, url), (social) => {
              onSocial(social);
              setUrl("");
            }, "GIF added.");
          }
        }}
      >
        <Field
          label="Add a GIF"
          htmlFor={inputId}
          hint={full ? `${SOCIAL_LIMITS.gifsPerAction} GIFs is the limit for one action.` : (problem ?? `An https:// address, ${SOCIAL_LIMITS.gifsPerAction} per action at most.`)}
        >
          <input
            id={inputId}
            className="field w-[min(420px,80vw)]"
            type="url"
            inputMode="url"
            placeholder="https://media.example.com/hug.gif"
            maxLength={SOCIAL_LIMITS.urlMax}
            autoComplete="off"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            disabled={full}
          />
        </Field>
        <button type="submit" disabled={pending || full || !url.trim() || problem !== null} className={BTN_PRIMARY}>
          Add
        </button>
        <NoticeLine notice={notice} />
      </form>
    </div>
  );
}

/** Every action: an open/closed switch, how many times it was received, and its own GIFs. */
export function SocialInteractions({ guildId, social, onSocial }: Readonly<{ guildId: string; social: Social; onSocial: (social: Social) => void }>) {
  const { pending, notice, run } = useSocialAction();
  const [openAction, setOpenAction] = useState<string | null>(null);

  return (
    <Card labelledBy="h-actions" className="gap-1 px-5 pt-[18px] pb-[14px]">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <CardTitle id="h-actions">Interactions</CardTitle>
        <NoticeLine notice={notice} />
      </div>
      <p className="m-0 pb-2 text-[12.5px] text-muted">Close an interaction to hide it from your members on this server. Their counters and GIFs are kept.</p>

      <ul className="m-0 flex list-none flex-col p-0">
        {social.actions.map((action) => {
          const isOpen = openAction === action.action;
          const label = ACTION_LABELS[action.action];

          return (
            <li key={action.action} className="flex flex-col gap-3 border-t border-divider py-1.5 first:border-0">
              <div className="flex min-h-12 flex-wrap items-center gap-x-3 gap-y-1">
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className={cn("text-[14.5px] font-semibold", !action.enabled && "text-muted line-through")}>{label}</span>
                  <span className="text-[12.5px] text-muted">/interact {action.action}</span>
                </div>
                <Tag>{number(action.received)} received</Tag>
                <Tag>{action.gifs.length === 0 ? "nekos.best" : `${action.gifs.length} own ${action.gifs.length === 1 ? "GIF" : "GIFs"}`}</Tag>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  aria-controls={`gifs-${action.action}`}
                  className={BTN_GHOST}
                  onClick={() => setOpenAction(isOpen ? null : action.action)}
                >
                  GIFs
                </button>
                <Switch
                  label={`${label} ${action.enabled ? "open" : "closed"}`}
                  checked={action.enabled}
                  onChange={(next) => !pending && run(() => changeAction(guildId, action.action, next), onSocial, `${label} is ${next ? "open" : "closed"}.`)}
                />
              </div>
              {isOpen ? (
                <div id={`gifs-${action.action}`} className="pb-2">
                  <Gifs guildId={guildId} action={action} onSocial={onSocial} />
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
