"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, Copy, Image as Palette, Pencil, Plus, Trash } from "runeicons-react";
import { NAME_PATTERN, assetsOf, parseDesign } from "@sakutina/embed-design";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Empty } from "@/components/kit/empty";
import { newDesign, renameAssets } from "@/lib/embeds/model";
import type { EmbedMode } from "@/lib/embeds/mode";
import { designBlob, download, storeFor, type DesignInfo } from "@/lib/embeds/store";

const SIZES = [
  { label: "Card 700×260", width: 700, height: 260 },
  { label: "Square 512×512", width: 512, height: 512 },
  { label: "Banner 800×300", width: 800, height: 300 },
] as const;

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+/, "")
    .slice(0, 48);

type Dialogs = { kind: "create" } | { kind: "rename"; name: string } | { kind: "delete"; name: string } | null;

/** The list of designs: create, open, duplicate, rename, delete, import and export. */
export function EmbedsHome({ mode }: Readonly<{ mode: EmbedMode }>) {
  const store = useMemo(() => storeFor(mode), [mode]);
  const [designs, setDesigns] = useState<readonly DesignInfo[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const [tick, setTick] = useState(0);
  const refresh = useCallback(async () => setTick((value) => value + 1), []);

  useEffect(() => {
    let cancelled = false;

    void store.listDesigns().then((result) => {
      if (cancelled) {
        return;
      }

      if (result.ok) {
        setDesigns(result.value);
        setError(null);
      } else {
        setError(result.errors.join(" "));
      }
    });

    return () => {
      cancelled = true;
    };
  }, [store, tick]);

  const names = useMemo(() => new Set((designs ?? []).map((design) => design.name)), [designs]);
  const freeName = (base: string) => {
    for (let n = 1; ; n += 1) {
      const candidate = n === 1 ? base : `${base}-${n}`.slice(0, 48);

      if (!names.has(candidate)) return candidate;
    }
  };

  async function duplicate(name: string) {
    const loaded = await store.loadDesign(name);

    if (!loaded.ok) return setError(loaded.errors.join(" "));

    const copy = freeName(`${name}-copy`.slice(0, 48));
    const saved = await store.saveDesign({ ...loaded.value, name: copy });

    if (saved.ok) {
      setNotice(`Created ${copy}.`);
    } else {
      setError(saved.errors.join(" "));
    }

    await refresh();
  }

  async function importFiles(files: FileList) {
    setError(null);
    const messages: string[] = [];
    const renames = new Map<string, string>();
    const list = [...files];

    for (const file of list.filter((candidate) => !candidate.name.toLowerCase().endsWith(".json"))) {
      const result = await store.uploadMedia(file);

      if (result.ok) {
        const wanted = file.name;

        if (result.value !== wanted) renames.set(wanted, result.value);
      } else {
        messages.push(`${file.name}: ${result.errors.join(" ")}`);
      }
    }

    for (const file of list.filter((candidate) => candidate.name.toLowerCase().endsWith(".json"))) {
      let raw: unknown = null;

      try {
        raw = JSON.parse(await file.text());
      } catch {
        messages.push(`${file.name}: not valid JSON.`);
        continue;
      }

      const parsed = parseDesign(raw);

      if (!parsed.ok) {
        messages.push(`${file.name}: ${parsed.errors.slice(0, 3).join("; ")}`);
        continue;
      }

      const name = freeName(parsed.design.name);
      const saved = await store.saveDesign({ ...renameAssets(parsed.design, renames), name });

      messages.push(
        saved.ok
          ? `Imported ${name}${name === parsed.design.name ? "" : ` (renamed, "${parsed.design.name}" already exists)`}.`
          : `${file.name}: ${saved.errors.join(" ")}`,
      );
    }

    setNotice(messages.join("\n") || null);
    await refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      {mode === "local" ? (
        <p className="text-sm text-muted-foreground">
          Designs are the files of <code>apps/bot/assets/embeds/</code>. Make one here, commit it, then put it in a message with{" "}
          <code>renderEmbed(context, &quot;name&quot;, {"{ member }"})</code>. See <code>docs/embed-editor.md</code>.
        </p>
      ) : (
        <Alert>
          <AlertDescription>
            <span className="block">
              <strong>Import / export mode.</strong> This deployed panel cannot write to the repository. Drafts are kept in this browser:
              import a design&apos;s .json (and its pictures), edit it, then export it and commit it to <code>apps/bot/assets/embeds/</code>
              .
            </span>
          </AlertDescription>
        </Alert>
      )}

      <div className="flex flex-wrap gap-2">
        <Button type="button" className="min-h-11 gap-2" onClick={() => setDialog({ kind: "create" })}>
          <Plus size={16} /> New design
        </Button>
        <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => input.current?.click()}>
          <ArrowUpFromLine size={16} /> Import files
        </Button>
        <input
          ref={input}
          type="file"
          hidden
          multiple
          accept=".json,application/json,image/png,image/jpeg,image/webp,image/gif"
          data-testid="import-input"
          onChange={(event) => event.target.files && importFiles(event.target.files).then(() => (event.target.value = ""))}
        />
      </div>

      {error ? (
        <Alert variant="destructive">
          <AlertDescription className="whitespace-pre-line">{error}</AlertDescription>
        </Alert>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm whitespace-pre-line text-muted-foreground">
          {notice}
        </p>
      ) : null}

      {designs === null ? (
        <div className="h-40 animate-pulse rounded-xl bg-muted" />
      ) : designs.length === 0 ? (
        <Empty icon={Palette} tint="violet" title="No designs yet" hint="Create one, or import a .json file." />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-label="Designs">
          {designs.map((design) => (
            <li key={design.name} data-testid="design-card" className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link href={`/dev/embeds/${design.name}`} className="block truncate font-display text-base font-semibold hover:underline">
                    {design.name}
                  </Link>
                  <p className="text-xs text-muted-foreground">
                    {design.problems > 0 ? (
                      <span className="text-destructive">{design.problems} problem(s) in the file</span>
                    ) : (
                      `${design.width}×${design.height} px · ${design.layers} layer${design.layers === 1 ? "" : "s"}`
                    )}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button asChild size="sm" className="min-h-9">
                  <Link href={`/dev/embeds/${design.name}`}>Open</Link>
                </Button>
                <IconButton label={`Duplicate ${design.name}`} onClick={() => void duplicate(design.name)}>
                  <Copy size={14} />
                </IconButton>
                <IconButton label={`Rename ${design.name}`} onClick={() => setDialog({ kind: "rename", name: design.name })}>
                  <Pencil size={14} />
                </IconButton>
                <IconButton
                  label={`Export ${design.name}`}
                  onClick={async () => {
                    const loaded = await store.loadDesign(design.name);

                    if (loaded.ok) {
                      download(designBlob(loaded.value), `${design.name}.json`);

                      for (const asset of assetsOf(loaded.value)) {
                        const blob = await store.mediaBlob(asset);

                        if (blob) download(blob, asset);
                      }
                    }
                  }}
                >
                  <ArrowDownToLine size={14} />
                </IconButton>
                <IconButton label={`Delete ${design.name}`} danger onClick={() => setDialog({ kind: "delete", name: design.name })}>
                  <Trash size={14} />
                </IconButton>
              </div>
            </li>
          ))}
        </ul>
      )}

      <CreateOrRename
        key={dialog ? `${dialog.kind}:${"name" in dialog ? dialog.name : ""}` : "closed"}
        dialog={dialog?.kind === "create" || dialog?.kind === "rename" ? dialog : null}
        names={names}
        onClose={() => setDialog(null)}
        onSubmit={async (name, size) => {
          if (dialog?.kind === "rename") {
            const loaded = await store.loadDesign(dialog.name);

            if (!loaded.ok) return setError(loaded.errors.join(" "));

            const saved = await store.saveDesign({ ...loaded.value, name });

            if (!saved.ok) return setError(saved.errors.join(" "));

            await store.deleteDesign(dialog.name);
            setNotice(`Renamed to ${name}. Update any code that still says "${dialog.name}".`);
          } else {
            const saved = await store.saveDesign(newDesign(name, size.width, size.height));

            if (!saved.ok) return setError(saved.errors.join(" "));

            router.push(`/dev/embeds/${name}`);

            return;
          }

          setDialog(null);
          await refresh();
        }}
      />

      <Dialog open={dialog?.kind === "delete"} onOpenChange={(open) => !open && setDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Delete {dialog?.kind === "delete" ? dialog.name : ""}?</DialogTitle>
            <DialogDescription>
              {mode === "local"
                ? "The file is removed from apps/bot/assets/embeds/. Git can bring it back until you commit."
                : "The draft is removed from this browser."}{" "}
              Code that renders this design will fail until it is updated.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-10" onClick={() => setDialog(null)}>
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="min-h-10"
              onClick={async () => {
                if (dialog?.kind === "delete") {
                  const result = await store.deleteDesign(dialog.name);

                  if (!result.ok) setError(result.errors.join(" "));
                }

                setDialog(null);
                await refresh();
              }}
            >
              Delete
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function IconButton({
  label,
  danger,
  onClick,
  children,
}: Readonly<{ label: string; danger?: boolean; onClick: () => void; children: React.ReactNode }>) {
  return (
    <Button
      type="button"
      variant="outline"
      size="icon"
      className={`size-9 ${danger ? "text-destructive" : ""}`}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function CreateOrRename({
  dialog,
  names,
  onClose,
  onSubmit,
}: Readonly<{
  dialog: { kind: "create" } | { kind: "rename"; name: string } | null;
  names: ReadonlySet<string>;
  onClose: () => void;
  onSubmit: (name: string, size: { width: number; height: number }) => Promise<void>;
}>) {
  const [name, setName] = useState(dialog?.kind === "rename" ? dialog.name : "");
  const [size, setSize] = useState<(typeof SIZES)[number]>(SIZES[0]);

  const taken = names.has(name) && !(dialog?.kind === "rename" && dialog.name === name);
  const valid = NAME_PATTERN.test(name) && !taken;

  return (
    <Dialog open={dialog !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();

            if (valid) void onSubmit(name, size);
          }}
        >
          <DialogHeader>
            <DialogTitle>{dialog?.kind === "rename" ? "Rename design" : "New design"}</DialogTitle>
            <DialogDescription>The name is the file name and what code uses: lowercase letters, digits and dashes.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="design-name">Name</Label>
            <Input
              id="design-name"
              autoFocus
              value={name}
              maxLength={48}
              placeholder="welcome-card"
              onChange={(event) => setName(slug(event.target.value))}
            />
            {taken ? <p className="text-xs text-destructive">A design with this name already exists.</p> : null}
          </div>
          {dialog?.kind === "create" ? (
            <div className="flex flex-col gap-1.5">
              <Label>Size</Label>
              <div className="flex flex-wrap gap-1.5">
                {SIZES.map((option) => (
                  <Button
                    key={option.label}
                    type="button"
                    size="sm"
                    className="min-h-9"
                    variant={option === size ? "default" : "outline"}
                    onClick={() => setSize(option)}
                  >
                    {option.label}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">You can change the size later.</p>
            </div>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" className="min-h-10" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" className="min-h-10" disabled={!valid}>
              {dialog?.kind === "rename" ? "Rename" : "Create"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
