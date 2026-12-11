import { Suspense, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { PageHeading } from "./page-heading";
import { GuildGate } from "./guild-gate";

/** Standard page of the lab: a title, then the data body under a Suspense with a skeleton. */
export function PageShell({ title, params, children }: Readonly<{ title: string; params: Promise<{ guildId: string }>; children: (guildId: string) => Promise<ReactNode> }>) {
  return (
    <div className="flex w-full flex-col gap-4">
      <PageHeading title={title} />
      <Suspense
        fallback={
          <div className="flex flex-col gap-4">
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-72 w-full" />
          </div>
        }
      >
        <GuildGate params={params} label={title}>
          {children}
        </GuildGate>
      </Suspense>
    </div>
  );
}
