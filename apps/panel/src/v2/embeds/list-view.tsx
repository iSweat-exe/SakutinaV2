"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NAME_PATTERN, assetsOf, exampleValues, parseDesign, type EmbedDesign } from "@sakutina/embed-design";
import { BackgroundView, DesignView } from "@/components/dev/embeds/layer-view";
import { geist } from "@/components/dev/embeds/embed-font";
import { newDesign, renameAssets } from "@/lib/embeds/model";
import type { EmbedMode } from "@/lib/embeds/mode";
import { designBlob, download, storeFor, type DesignInfo, type EmbedStore } from "@/lib/embeds/store";
import { Button, ConfirmDialog, Field, Icon, Input, Modal, PageHeader, Segmented, Skeleton, useToast } from "@/v2";

const SIZES = [
  { value: "card", label: "Card", width: 700, height: 260 },
  { value: "square", label: "Square", width: 512, height: 512 },
  { value: "banner", label: "Banner", width: 800, height: 300 },
] as const;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 48);

const when = (iso: string | null) => {
  if (!iso) return "Draft";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);

  return days <= 0 ? "Edited today" : days === 1 ? "Edited yesterday" : `Edited ${days} days ago`;
};

type Dialog = { kind: "create" } | { kind: "rename"; name: string } | { kind: "delete"; name: string } | null;

/** The designs the bot can draw: create, open, duplicate, rename, delete, import and export. */
export function EmbedsList({ mode }: Readonly<{ mode: EmbedMode }>) {
  const store = useMemo(() => storeFor(mode), [mode]);
  const toast = useToast();
  const router = useRouter();
  const [designs, setDesigns] = useState<readonly DesignInfo[] | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [tick, setTick] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const refresh = useCallback(() => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;

    void store.listDesigns().then((result) => {
      if (cancelled) return;
      if (result.ok) setDesigns(result.value);
      else toast.bad(result.errors.join(" "), { key: "embeds-list" });
    });

    return () => {
      cancelled = true;
    };
  }, [store, tick]); // eslint-disable-line react-hooks/exhaustive-deps -- the toaster identity is not a reason to reload

  const names = useMemo(() => new Set((designs ?? []).map((design) => design.name)), [designs]);
  const freeName = (base: string) => {
    for (let n = 1; ; n += 1) {
      const candidate = n === 1 ? base : `${base}-${n}`.slice(0, 48);

      if (!names.has(candidate)) return candidate;
    }
  };

  async function duplicate(name: string) {
    const loaded = await store.loadDesign(name);

    if (!loaded.ok) return toast.bad(loaded.errors.join(" "));

    const copy = freeName(`${name}-copy`.slice(0, 48));
    const saved = await store.saveDesign({ ...loaded.value, name: copy });

    if (saved.ok) toast.ok(`Created ${copy}.`);
    else toast.bad(saved.errors.join(" "));

    refresh();
  }

  async function exportOne(name: string) {
    const loaded = await store.loadDesign(name);

    if (!loaded.ok) return toast.bad(loaded.errors.join(" "));

    download(designBlob(loaded.value), `${name}.json`);

    for (const asset of assetsOf(loaded.value)) {
      const blob = await store.mediaBlob(asset);

      if (blob) download(blob, asset);
    }
  }

  async function importFiles(files: FileList) {
    const renames = new Map<string, string>();
    const list = [...files];
    let imported = 0;

    for (const file of list.filter((candidate) => !candidate.name.toLowerCase().endsWith(".json"))) {
      const result = await store.uploadMedia(file);

      if (result.ok) {
        if (result.value !== file.name) renames.set(file.name, result.value);
      } else {
        toast.bad(`${file.name}: ${result.errors.join(" ")}`);
      }
    }

    for (const file of list.filter((candidate) => candidate.name.toLowerCase().endsWith(".json"))) {
      let raw: unknown = null;

      try {
        raw = JSON.parse(await file.text());
      } catch {
        toast.bad(`${file.name}: not valid JSON.`);
        continue;
      }

      const parsed = parseDesign(raw);

      if (!parsed.ok) {
        toast.bad(`${file.name}: ${parsed.errors.slice(0, 3).join("; ")}`);
        continue;
      }

      const name = freeName(parsed.design.name);
      const saved = await store.saveDesign({ ...renameAssets(parsed.design, renames), name });

      if (saved.ok) {
        imported += 1;
        toast.ok(`Imported ${name}${name === parsed.design.name ? "" : ` (renamed, “${parsed.design.name}” already exists)`}.`);
      } else {
        toast.bad(`${file.name}: ${saved.errors.join(" ")}`);
      }
    }

    if (imported === 0 && renames.size > 0) toast.ok(`Imported ${renames.size} file${renames.size === 1 ? "" : "s"}.`);

    refresh();
  }

  async function submit(name: string, size: (typeof SIZES)[number]) {
    if (dialog?.kind === "rename") {
      const loaded = await store.loadDesign(dialog.name);

      if (!loaded.ok) return toast.bad(loaded.errors.join(" "));

      const saved = await store.saveDesign({ ...loaded.value, name });

      if (!saved.ok) return toast.bad(saved.errors.join(" "));

      await store.deleteDesign(dialog.name);
      toast.ok(`Renamed to ${name}. Update any code that still says “${dialog.name}”.`);
      setDialog(null);
      refresh();

      return;
    }

    const saved = await store.saveDesign(newDesign(name, size.width, size.height));

    if (!saved.ok) return toast.bad(saved.errors.join(" "));

    router.push(`/dev/embeds/${name}`);
  }

  async function remove(name: string) {
    const result = await store.deleteDesign(name);

    if (result.ok) toast.ok(`Deleted ${name}.`);
    else toast.bad(result.errors.join(" "));

    setDialog(null);
    refresh();
  }

  return (
    <div className="pg-embeds">
      <PageHeader title="Embeds" description="Image cards the bot can post, designed here and exported as JSON">
        <Button variant="soft" icon="upload" onClick={() => input.current?.click()}>
          Import files
        </Button>
        <Button icon="plus" onClick={() => setDialog({ kind: "create" })}>
          New design
        </Button>
      </PageHeader>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept=".json,application/json,image/png,image/jpeg,image/webp,image/gif"
        data-testid="import-input"
        onChange={(event) => {
          const files = event.target.files;

          if (files) void importFiles(files).then(() => (event.target.value = ""));
        }}
      />

      {mode === "local" ? (
        <div className="hosting rise">
          <Icon name="info" />
          <p>
            <b>Local mode.</b> Designs are the files of <code>apps/bot/assets/embeds/</code>. Make one here, commit it, then put it in a
            message with <code>renderEmbed(context, &quot;name&quot;, {"{ member }"})</code>.
          </p>
        </div>
      ) : (
        <div className="hosting rise">
          <Icon name="info" />
          <p>
            <b>Import / export mode.</b> The deployed panel cannot write to the repository, so drafts stay in this browser. Export a design,
            then commit the <code>.json</code> and its media to <code>apps/bot/assets/embeds/</code>.
          </p>
        </div>
      )}

      {designs === null ? (
        <section className="dgs" aria-label="Designs">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} height={190} />
          ))}
        </section>
      ) : designs.length === 0 ? (
        <div className="empty2">
          <span className="tile">
            <Icon name="image" />
          </span>
          <b>No designs yet</b>
          <p>Create one, or import a .json file.</p>
          <Button icon="plus" onClick={() => setDialog({ kind: "create" })}>
            New design
          </Button>
        </div>
      ) : (
        <section className="dgs" aria-label="Designs">
          {designs.map((design, index) => (
            <article key={design.name} className="dg" style={{ ["--d" as string]: `${90 + index * 40}ms` }} data-testid="design-card">
              <Link className="dth" href={`/dev/embeds/${design.name}`} aria-label={`Open ${design.name}`}>
                <Thumbnail store={store} name={design.name} width={design.width} height={design.height} />
              </Link>
              <div className="dm">
                <div className="grow">
                  <b>{design.name}</b>
                  <small className="mono">
                    {design.problems > 0
                      ? `${design.problems} problem(s) in the file`
                      : `${design.width}×${design.height} · ${design.layers} layer${design.layers === 1 ? "" : "s"}`}
                  </small>
                </div>
                <div className="dact">
                  <button
                    type="button"
                    className="icb"
                    aria-label={`Rename ${design.name}`}
                    onClick={() => setDialog({ kind: "rename", name: design.name })}
                  >
                    <Icon name="pen" />
                  </button>
                  <button type="button" className="icb" aria-label={`Duplicate ${design.name}`} onClick={() => void duplicate(design.name)}>
                    <Icon name="copy" />
                  </button>
                  <button type="button" className="icb" aria-label={`Export ${design.name}`} onClick={() => void exportOne(design.name)}>
                    <Icon name="download" />
                  </button>
                  <button
                    type="button"
                    className="icb del"
                    aria-label={`Delete ${design.name}`}
                    onClick={() => setDialog({ kind: "delete", name: design.name })}
                  >
                    <Icon name="trash" />
                  </button>
                </div>
              </div>
              <span className="edt">{when(design.updatedAt)}</span>
            </article>
          ))}
          <button type="button" className="dg dnew" onClick={() => setDialog({ kind: "create" })}>
            <span className="np">
              <Icon name="plus" />
            </span>
            <b>New design</b>
            <small>Start from a blank canvas</small>
          </button>
        </section>
      )}

      <NameDialog
        key={dialog ? `${dialog.kind}:${"name" in dialog ? dialog.name : ""}` : "closed"}
        dialog={dialog?.kind === "create" || dialog?.kind === "rename" ? dialog : null}
        names={names}
        onClose={() => setDialog(null)}
        onSubmit={submit}
      />
      <ConfirmDialog
        open={dialog?.kind === "delete"}
        title={`Delete ${dialog?.kind === "delete" ? dialog.name : ""}?`}
        description={`${mode === "local" ? "The file is removed from apps/bot/assets/embeds/. Git can bring it back until you commit." : "The draft is removed from this browser."} Code that renders this design will fail until it is updated.`}
        confirmLabel="Delete"
        danger
        onConfirm={() => dialog?.kind === "delete" && void remove(dialog.name)}
        onClose={() => setDialog(null)}
      />
    </div>
  );
}

function NameDialog({
  dialog,
  names,
  onClose,
  onSubmit,
}: Readonly<{
  dialog: { kind: "create" } | { kind: "rename"; name: string } | null;
  names: ReadonlySet<string>;
  onClose: () => void;
  onSubmit: (name: string, size: (typeof SIZES)[number]) => Promise<void>;
}>) {
  const renaming = dialog?.kind === "rename";
  const [name, setName] = useState(dialog?.kind === "rename" ? dialog.name : "");
  const [size, setSize] = useState<(typeof SIZES)[number]["value"]>("card");
  const [busy, setBusy] = useState(false);
  const taken = names.has(name) && !(dialog?.kind === "rename" && dialog.name === name);
  const error =
    name === ""
      ? undefined
      : !NAME_PATTERN.test(name)
        ? "Lowercase letters, digits and dashes, up to 48 characters."
        : taken
          ? "A design already has this name."
          : undefined;
  const valid = name !== "" && NAME_PATTERN.test(name) && !taken;

  return (
    <Modal
      open={dialog !== null}
      onClose={onClose}
      title={renaming ? "Rename design" : "New design"}
      description={renaming ? "Code that renders it by name has to be updated too." : "The name is what the bot's code asks for."}
      actions={
        <>
          <Button variant="soft" onClick={onClose}>
            Cancel
          </Button>
          <Button
            busy={busy}
            disabled={!valid || busy}
            onClick={() => {
              setBusy(true);
              void onSubmit(name, SIZES.find((candidate) => candidate.value === size) ?? SIZES[0]).finally(() => setBusy(false));
            }}
          >
            {renaming ? "Rename" : "Create"}
          </Button>
        </>
      }
    >
      <Field label="Name" error={error} hint="For example: profile-card">
        {(id) => (
          <Input
            id={id}
            value={name}
            data-autofocus
            maxLength={48}
            placeholder="profile-card"
            onChange={(event) => setName(slug(event.target.value))}
          />
        )}
      </Field>
      {renaming ? null : (
        <Field label="Size">
          {() => (
            <Segmented
              className="szseg"
              label="Size"
              value={size}
              onChange={setSize}
              options={SIZES.map(({ value, label, width, height }) => ({ value, label: `${label} ${width}×${height}` }))}
            />
          )}
        </Field>
      )}
    </Modal>
  );
}

/** A real drawing of the design, scaled to the card; loaded on its own so one broken file does not hide the others. */
function Thumbnail({ store, name, width, height }: Readonly<{ store: EmbedStore; name: string; width: number; height: number }>) {
  const [design, setDesign] = useState<EmbedDesign | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);
  const values = useMemo(() => exampleValues(), []);
  const media = useCallback((asset: string) => store.mediaUrl(asset), [store]);

  useEffect(() => {
    let cancelled = false;

    void store.loadDesign(name).then((result) => {
      if (!cancelled && result.ok) setDesign(result.value);
    });

    return () => {
      cancelled = true;
    };
  }, [store, name]);

  useLayoutEffect(() => {
    const element = box.current;

    if (!element) return;

    const measure = () => setScale(element.clientWidth / width);

    measure();

    const observer = new ResizeObserver(measure);

    observer.observe(element);

    return () => observer.disconnect();
  }, [width]);

  return (
    <div ref={box} className="stg" style={{ aspectRatio: `${width} / ${height}` }}>
      {design ? (
        <div
          className={geist.variable}
          style={{ left: 0, top: 0, width, height, transformOrigin: "top left", transform: `scale(${scale})`, pointerEvents: "none" }}
        >
          <div style={{ position: "absolute", inset: 0, overflow: "hidden" }}>
            <BackgroundView design={design} media={media} />
            <div style={{ position: "absolute", inset: 0 }}>
              <DesignView design={design} values={values} imageUrls={{}} media={media} />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
