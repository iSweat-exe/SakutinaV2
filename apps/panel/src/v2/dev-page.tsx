import type { ReactNode } from "react";
import { PanelForbiddenError } from "@/lib/panel-db/errors";
import { clockUtc } from "./dev-format";
import { Icon } from "./icon";
import { Banner, PageHeader, Skeleton } from "./primitives";

/**
 * The body of every V2 developer page: loads the data, shows the standard header (with the time of the read) and turns a
 * failure into a banner, never a crash. Reads cookies: render it inside <Suspense>. `now` is the one clock the page
 * reads its relative times against.
 */
export async function DevPage<T>({
  title,
  description,
  load,
  actions,
  ownHeader,
  children,
}: Readonly<{
  title: string;
  description: string;
  load: () => Promise<T>;
  /** Extra header items, left of the sync time. */
  actions?: (data: T) => ReactNode;
  /** The view draws the header itself, because its buttons need the view's state. */
  ownHeader?: boolean;
  children: (data: T, now: number) => ReactNode;
}>) {
  const loaded = await load().then(
    (data) => ({ data }),
    (error: unknown) => ({ error }),
  );

  if ("error" in loaded) {
    return (
      <>
        <PageHeader title={title} description={description} />
        <Banner tone="bad" title={loaded.error instanceof PanelForbiddenError ? "Access denied" : "Data unavailable"}>
          {loaded.error instanceof PanelForbiddenError
            ? "You are not a developer of the bot."
            : "This page could not be loaded. The latest migration may not be applied yet."}
        </Banner>
      </>
    );
  }

  const now = new Date().getTime();

  if (ownHeader) return <>{children(loaded.data, now)}</>;

  return (
    <>
      <PageHeader title={title} description={description}>
        {actions?.(loaded.data)}
        <span className="saved">
          <Icon name="clock" />
          Synced {clockUtc(now)}
        </span>
      </PageHeader>
      {children(loaded.data, now)}
    </>
  );
}

/** Same footprint as a loaded page (header, a strip, a section): nothing shifts when the data arrives. */
export function DevPageFallback() {
  return (
    <>
      <Skeleton width={220} height={36} />
      <Skeleton height={96} />
      <Skeleton height={320} />
    </>
  );
}
