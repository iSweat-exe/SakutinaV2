"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Trash } from "runeicons-react";
import { isGifAsset } from "@sakutina/embed-design";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { download, type EmbedStore, type MediaItem } from "@/lib/embeds/store";
import { InsertData } from "./insert-data";

export type MediaKind = "image" | "gif" | "background";

/**
 * The picture library: upload (or drop) PNG, JPG, WebP and GIF files and pick one. In local mode files are written to
 * `apps/bot/assets/embeds/media/`; on the deployed panel they stay in this tab until exported.
 */
export function MediaDialog({
  open,
  onOpenChange,
  store,
  kind,
  onPick,
  onPickData,
  version,
  onChanged,
}: Readonly<{
  open: boolean;
  onOpenChange: (open: boolean) => void;
  store: EmbedStore;
  kind: MediaKind;
  onPick: (file: string, item: MediaItem) => void;
  /** Offered for image layers: use a data picture (avatar, banner, icon) instead of a file. */
  onPickData?: (name: string) => void;
  version: number;
  onChanged: () => void;
}>) {
  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const [tick, setTick] = useState(0);
  const refresh = useCallback(async () => setTick((value) => value + 1), []);

  useEffect(() => {
    if (!open) {
      return;
    }

    let cancelled = false;

    void store.listMedia().then((result) => {
      if (!cancelled) {
        setItems(result.ok ? result.value : []);
        setMessage(result.ok ? null : result.errors.join(" "));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, store, version, tick]);

  async function upload(files: FileList | readonly File[]) {
    setBusy(true);
    setMessage(null);
    const problems: string[] = [];
    let last: string | null = null;

    for (const file of files) {
      const result = await store.uploadMedia(file);

      if (result.ok) {
        last = result.value;
      } else {
        problems.push(`${file.name}: ${result.errors.join(" ")}`);
      }
    }

    setBusy(false);
    setMessage(problems.length > 0 ? problems.join("\n") : null);
    onChanged();
    await refresh();

    if (last && problems.length === 0 && files.length === 1) {
      const items = await store.listMedia();
      const item = items.ok ? items.value.find((candidate) => candidate.file === last) : undefined;

      if (item && (kind !== "gif" || isGifAsset(item.file))) {
        onPick(item.file, item);
      }
    }
  }

  const visible = kind === "gif" ? items.filter((item) => isGifAsset(item.file)) : items;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>{kind === "gif" ? "Choose a GIF" : kind === "background" ? "Choose a background" : "Choose a picture"}</DialogTitle>
          <DialogDescription>
            {store.mode === "local"
              ? "Files are saved in apps/bot/assets/embeds/media/ and are committed with the design."
              : "Files stay in this tab until you export them: download them and add them to apps/bot/assets/embeds/media/."}
          </DialogDescription>
        </DialogHeader>

        <div
          className="flex flex-col items-center gap-2 rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground"
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            void upload(event.dataTransfer.files);
          }}
        >
          <p>Drop files here, or</p>
          <Button type="button" variant="secondary" className="min-h-11 gap-2" disabled={busy} onClick={() => input.current?.click()}>
            <ArrowUpFromLine size={16} /> Upload {kind === "gif" ? "a GIF" : "pictures"}
          </Button>
          <input
            ref={input}
            type="file"
            hidden
            multiple={kind !== "gif"}
            accept={kind === "gif" ? "image/gif" : "image/png,image/jpeg,image/webp,image/gif"}
            data-testid="media-input"
            onChange={(event) => event.target.files && upload(event.target.files).then(() => (event.target.value = ""))}
          />
          <p className="text-xs">PNG, JPG, WebP or GIF, at most 4 MB.</p>
        </div>

        {message ? (
          <p role="alert" className="text-sm whitespace-pre-line text-destructive">
            {message}
          </p>
        ) : null}

        {onPickData ? (
          <div className="flex items-center gap-2">
            <InsertData types={["image"]} label="Use live data instead" onPick={(name) => onPickData(name)} />
            <span className="text-xs text-muted-foreground">Avatar, banner or server icon of whoever the bot draws for.</span>
          </div>
        ) : null}

        {visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No pictures yet.</p>
        ) : (
          <ul className="grid max-h-72 grid-cols-3 gap-2 overflow-y-auto sm:grid-cols-4">
            {visible.map((item) => (
              <li key={item.file} className="group relative">
                <button
                  type="button"
                  data-testid="media-item"
                  className="flex w-full flex-col gap-1 rounded-lg border p-1.5 text-left hover:bg-accent focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                  onClick={() => onPick(item.file, item)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- local files and blob: URLs */}
                  <img src={item.url} alt="" className="aspect-square w-full rounded-md bg-muted object-contain" />
                  <span className="truncate text-xs">{item.file}</span>
                </button>
                <div className="absolute top-1.5 right-1.5 hidden gap-1 group-hover:flex group-focus-within:flex">
                  <button
                    type="button"
                    aria-label={`Download ${item.file}`}
                    className="flex size-8 items-center justify-center rounded-md bg-background/90 hover:bg-background"
                    onClick={async () => {
                      const blob = await store.mediaBlob(item.file);
                      if (blob) download(blob, item.file);
                    }}
                  >
                    <ArrowDownToLine size={14} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${item.file}`}
                    className="flex size-8 items-center justify-center rounded-md bg-background/90 text-destructive hover:bg-background"
                    onClick={async () => {
                      const result = await store.deleteMedia(item.file);

                      setMessage(result.ok ? null : result.errors.join(" "));
                      onChanged();
                      await refresh();
                    }}
                  >
                    <Trash size={14} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </DialogContent>
    </Dialog>
  );
}
