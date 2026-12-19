import { Button } from "@/components/ui/button";
import { SwapLabel } from "@/components/kit/swap-label";

/** La barre Save/Cancel explicite : n'apparaît que s'il y a des changements ou un message à lire. */
export function SaveBar({
  dirty,
  busy,
  notice,
  canSave = true,
  onSave,
  onCancel,
}: Readonly<{
  dirty: boolean;
  busy: boolean;
  notice: { tone: "ok" | "error"; text: string } | null;
  canSave?: boolean;
  onSave: () => void;
  onCancel: () => void;
}>) {
  return (
    <div
      className="sticky bottom-4 z-10 flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-3 data-[idle=true]:hidden"
      data-idle={!dirty && !notice}
    >
      <p role="status" className={`text-sm ${notice?.tone === "error" ? "text-danger" : "text-muted-foreground"}`}>
        {notice ? notice.text : "You have unsaved changes."}
      </p>
      <div className="flex gap-2">
        <Button variant="outline" disabled={!dirty || busy} onClick={onCancel}>
          Cancel
        </Button>
        <Button disabled={!dirty || busy || !canSave} onClick={onSave}>
          <SwapLabel active={busy} idle="Save changes" busy="Saving…" />
        </Button>
      </div>
    </div>
  );
}
