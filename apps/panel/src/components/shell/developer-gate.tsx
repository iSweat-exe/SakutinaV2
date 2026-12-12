import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { TriangleAlert } from "runeicons-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { getDeveloperAccess } from "@/lib/panel-db/developer/developer";

/**
 * Opens /dev to the bot's developers only. Anyone else gets a plain 404: the page does not admit that it exists.
 * The database is the real guard (`panel_dev_*` refuse a non-developer); this only decides what to show.
 * Reads cookies: render it inside a <Suspense>.
 */
export async function DeveloperGate({ children }: Readonly<{ children: ReactNode }>) {
  const access = await getDeveloperAccess();

  if (access.state === "denied") {
    notFound();
  }

  if (access.state === "unavailable") {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The database could not be reached. Try again in a moment.</AlertDescription>
      </Alert>
    );
  }

  return children;
}
