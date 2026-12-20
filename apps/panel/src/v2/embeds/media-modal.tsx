"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { VARIABLES, isGifAsset } from "@sakutina/embed-design";
import { download, type EmbedStore, type MediaItem } from "@/lib/embeds/store";
import { Icon } from "@/v2";

export type MediaKind = "image" | "gif" | "background";
type Tab = "upload" | "library" | "live";
type Chosen = Readonly<{ kind: "file"; file: string; url: string }> | Readonly<{ kind: "data"; name: string; label: string }>;

const FORMATS = "PNG, JPG, WebP or GIF · up to 4 MB";

/**
 * Picks a picture for a layer or the background: upload (or drop) a file, reuse one from the library, or, for pictures,
 * use live data (avatar, banner, server icon). In local mode files are written to `apps/bot/assets/embeds/media/`; on
 * the deployed panel they stay in this tab until exported.
 */
export function MediaModal({
  open,
  onClose,
  store,
  kind,
  onPick,
  onPickData,
  version,
  onChanged,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  store: EmbedStore;
  kind: MediaKind;
  onPick: (file: string) => void;
  /** Offered for image layers: use a data picture instead of a file. */
  onPickData?: (name: string) => void;
  version: number;
  onChanged: () => void;
}>) {
  const [tab, setTab] = useState<Tab>("upload");
  const [items, setItems] = useState<readonly MediaItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [tick, setTick] = useState(0);
  const dialog = useRef<HTMLDivElement>(null);
  const refresh = useCallback(() => setTick((value) => value + 1), []);
  const tabs: ReadonlyArray<readonly [Tab, string]> = [
    ["upload", "Upload"],
    ["library", "Library"],
    ...(onPickData ? ([["live", "Live data"]] as const) : []),
  ];

  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    void store.listMedia().then((result) => {
      if (cancelled) return;

      setItems(result.ok ? result.value : []);
      setError(result.ok ? null : result.errors.join(" "));
    });

    return () => {
      cancelled = true;
    };
  }, [open, store, version, tick]);

  useEffect(() => {
    if (open) dialog.current?.focus();
  }, [open]);

  if (!open) return null;

  const visible = kind === "gif" ? items.filter((item) => isGifAsset(item.file)) : items;
  const title = kind === "gif" ? "Choose a GIF" : kind === "background" ? "Choose a background" : "Choose a picture";

  async function upload(files: FileList | readonly File[]) {
    setBusy(true);
    setError(null);
    const problems: string[] = [];
    let last: string | null = null;

    for (const file of files) {
      const result = await store.uploadMedia(file);

      if (result.ok) last = result.value;
      else problems.push(`${file.name}: ${result.errors.join(" ")}`);
    }

    setBusy(false);
    setError(problems.length > 0 ? problems.join("\n") : null);
    onChanged();
    refresh();

    const url = last ? store.mediaUrl(last) : null;

    if (last && url && problems.length === 0 && (kind !== "gif" || isGifAsset(last))) {
      setChosen({ kind: "file", file: last, url });
    }
  }

  function confirm() {
    if (!chosen) return;

    if (chosen.kind === "file") onPick(chosen.file);
    else onPickData?.(chosen.name);
  }

  return (
    <div className="wmd" onMouseDown={onClose}>
      <div
        ref={dialog}
        className="mc"
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === "Escape" && onClose()}
      >
        <div className="wmh">
          <span className="tile ac">
            <Icon name={kind === "gif" ? "gif" : "image"} />
          </span>
          <span className="grow">
            <span className="k">{kind === "gif" ? "Animation" : "Picture"}</span>
            <b>{title}</b>
          </span>
          <button type="button" className="icb" aria-label="Close" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="mb2">
          <div
            className="seg segn"
            style={{
              ["--n" as string]: tabs.length,
              ["--x" as string]: Math.max(
                0,
                tabs.findIndex(([id]) => id === tab),
              ),
            }}
          >
            {tabs.map(([id, label]) => (
              <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>
                {label}
              </button>
            ))}
          </div>

          {tab === "upload" ? (
            <label
              className={`drop${over ? " over" : ""}`}
              onDragOver={(event) => {
                event.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(event) => {
                event.preventDefault();
                setOver(false);
                void upload(event.dataTransfer.files);
              }}
            >
              <input
                type="file"
                data-testid="media-input"
                multiple={kind !== "gif"}
                disabled={busy}
                accept={kind === "gif" ? "image/gif" : "image/png,image/jpeg,image/webp,image/gif"}
                onChange={(event) => {
                  const files = event.target.files;

                  if (files) void upload(files).then(() => (event.target.value = ""));
                }}
              />
              <span className="dic">
                <Icon name="upload" />
              </span>
              <b>Drop {kind === "gif" ? "a GIF" : "a file"} here</b>
              <span className="dsub">or click to browse your computer</span>
              <em className="mono">{kind === "gif" ? "GIF · up to 4 MB" : FORMATS}</em>
            </label>
          ) : null}

          {tab === "library" ? (
            visible.length === 0 ? (
              <div className="libe">
                <span className="dic">
                  <Icon name="image" />
                </span>
                <b>No pictures yet</b>
                <span className="dsub">Files you import are kept here so you can reuse them.</span>
              </div>
            ) : (
              <div className="lib">
                {visible.map((item) => {
                  const on = chosen?.kind === "file" && chosen.file === item.file;

                  return (
                    <div key={item.file} className="litw">
                      <button
                        type="button"
                        className={`lit${on ? " on" : ""}`}
                        data-testid="media-item"
                        aria-pressed={on}
                        aria-label={item.file}
                        onClick={() => setChosen({ kind: "file", file: item.file, url: item.url })}
                      >
                        <span className="lth">
                          {/* eslint-disable-next-line @next/next/no-img-element -- local files and blob: URLs */}
                          <img src={item.url} alt="" />
                        </span>
                        <em>{item.file}</em>
                      </button>
                      <span className="litx">
                        <button
                          type="button"
                          className="icb"
                          aria-label={`Download ${item.file}`}
                          onClick={async () => {
                            const blob = await store.mediaBlob(item.file);

                            if (blob) download(blob, item.file);
                          }}
                        >
                          <Icon name="download" />
                        </button>
                        <button
                          type="button"
                          className="icb del"
                          aria-label={`Delete ${item.file}`}
                          onClick={async () => {
                            const result = await store.deleteMedia(item.file);

                            setError(result.ok ? null : result.errors.join(" "));
                            if (chosen?.kind === "file" && chosen.file === item.file) setChosen(null);
                            onChanged();
                            refresh();
                          }}
                        >
                          <Icon name="trash" />
                        </button>
                      </span>
                    </div>
                  );
                })}
              </div>
            )
          ) : null}

          {tab === "live" ? (
            <div className="dyn">
              {VARIABLES.filter((variable) => variable.type === "image").map((variable) => {
                const on = chosen?.kind === "data" && chosen.name === variable.name;

                return (
                  <button
                    key={variable.name}
                    type="button"
                    className={`opt dy${on ? " on" : ""}`}
                    aria-pressed={on}
                    onClick={() => setChosen({ kind: "data", name: variable.name, label: variable.label })}
                  >
                    <span className="tile ac">
                      <Icon name="bolt" />
                    </span>
                    <span className="grow">
                      <b>{variable.label}</b>
                      <small className="mono">{variable.name}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          ) : null}

          {busy ? (
            <div className="busy2">
              <i className="spin" />
              Reading the file…
            </div>
          ) : null}
          {error ? (
            <p className="merr" role="alert">
              <Icon name="alert" />
              {error}
            </p>
          ) : null}
          {chosen ? (
            <div className="prev">
              <span className="pth">
                {chosen.kind === "file" ? (
                  // eslint-disable-next-line @next/next/no-img-element -- local files and blob: URLs
                  <img src={chosen.url} alt="" />
                ) : (
                  <Icon name="bolt" />
                )}
              </span>
              <span className="grow">
                <b>{chosen.kind === "file" ? chosen.file : chosen.label}</b>
                <small>{chosen.kind === "file" ? "File" : "Live data"}</small>
              </span>
              <button type="button" className="icb" aria-label="Remove" onClick={() => setChosen(null)}>
                <Icon name="x" />
              </button>
            </div>
          ) : null}
        </div>
        <p className="hint mnote">
          {store.mode === "local"
            ? "Files are saved in apps/bot/assets/embeds/media/ and are committed with the design."
            : "Files stay in this tab until you export them: download them and add them to apps/bot/assets/embeds/media/."}
        </p>
        <div className="mf">
          <button type="button" className="btn soft" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={!chosen} onClick={confirm}>
            Use {chosen?.kind === "data" ? "live data" : kind === "gif" ? "GIF" : "picture"}
          </button>
        </div>
      </div>
    </div>
  );
}
