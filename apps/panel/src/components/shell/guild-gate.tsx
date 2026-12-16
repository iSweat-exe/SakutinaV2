import { TriangleAlert } from "runeicons-react";
import type { ReactNode } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { PanelForbiddenError } from "@/lib/panel-db/errors";

/**
 * Resolves the server from the route and checks the caller manages it, then renders the page body with the guild id.
 * Reads cookies: render it inside a <Suspense>. A body that throws shows "Data unavailable" instead of crashing the page.
 */
export async function GuildGate({
  params,
  label,
  children,
}: Readonly<{ params: Promise<{ guildId: string }>; label: string; children: (guildId: string) => Promise<ReactNode> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return (
      <Problem
        title={access.state === "denied" ? "Access denied" : "Data unavailable"}
        text={access.state === "denied" ? "You do not manage this server." : "The database could not be reached. Try again in a moment."}
      />
    );
  }

  try {
    return await children(guildId);
  } catch (error) {
    // The database refuses an area the supreme administrator has locked (the layout shows the notice around this).
    if (error instanceof PanelForbiddenError) {
      return <Problem title="Access denied" text={`You do not have access to ${label}.`} />;
    }

    return <Problem title="Data unavailable" text={`${label} could not be loaded.`} />;
  }
}

function Problem({ title, text }: Readonly<{ title: string; text: string }>) {
  return (
    <Alert variant="destructive">
      <TriangleAlert />
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{text}</AlertDescription>
    </Alert>
  );
}
