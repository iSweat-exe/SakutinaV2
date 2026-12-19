import { Suspense, type ReactNode } from "react";
import { TriangleAlert } from "runeicons-react";
import { IconTile } from "@/components/kit/icon-tile";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { DEV_NAV } from "./dev-nav";

/** Title (with its menu icon) and a Suspense around the page's data, which reads cookies. */
export function DevPage({ title, children }: Readonly<{ title: string; children: ReactNode }>) {
  const found = DEV_NAV.flatMap((group) => group.items.map((item) => ({ item, tint: group.tint }))).find(({ item }) => item.name === title);

  return (
    <div className="flex w-full flex-col gap-4">
      <div className="flex items-center gap-3">
        {found ? <IconTile icon={found.item.icon} tint={found.tint} size="lg" /> : null}
        <h1 className="min-w-0 font-display text-xl font-semibold tracking-tight break-words sm:text-2xl">{title}</h1>
      </div>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>{children}</Suspense>
    </div>
  );
}

export function DataUnavailable() {
  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>Data unavailable</AlertTitle>
      <AlertDescription>This page could not be loaded. The latest migration may not be applied yet.</AlertDescription>
    </Alert>
  );
}

/** "2026-12-12 10:03 UTC", or "—". */
export function utc(value: string | null): string {
  const date = value ? new Date(value) : null;

  return date && !Number.isNaN(date.getTime()) ? `${date.toISOString().slice(0, 16).replace("T", " ")} UTC` : "—";
}

export function megabytes(bytes: number): string {
  return `${(bytes / 1_048_576).toLocaleString("en-US", { maximumFractionDigits: bytes < 10_485_760 ? 2 : 1 })} MB`;
}
