import { cache, type ReactNode } from "react";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { PanelForbiddenError } from "@/lib/panel-db/errors";
import { getMyGuilds } from "@/lib/panel-db/guilds/guilds";
import { Banner, PageHeader, Skeleton } from "./primitives";

const serverNameOf = cache(async (guildId: string) => {
  const guilds = await getMyGuilds().catch(() => null);
  return guilds?.find((g) => g.id === guildId)?.name ?? `Server ${guildId}`;
});

interface Context {
  guildId: string;
  serverName: string;
}

/**
 * The body of every V2 server page: resolves the server, checks the access, loads the data and renders it under the
 * standard header. `scope: "member"` is for the member-side pages (the database checks membership instead of the
 * administrator role). Failures become a banner, never a crash. Reads cookies: render it inside <Suspense>.
 */
export async function GuildPage<T>({
  params,
  title,
  description,
  scope = "admin",
  header = true,
  load,
  actions,
  children,
}: Readonly<{
  params: Promise<{ guildId: string }>;
  title: string;
  /** The line under the title; most pages start with the server name. */
  description: (serverName: string, data: T) => string;
  scope?: "admin" | "member";
  /** `false` for the autosaving settings pages: their client view draws the header itself so the save status can sit in it. */
  header?: boolean;
  load: (guildId: string) => Promise<T>;
  /** The right side of the header: the status slot or the one primary action. */
  actions?: (data: T, context: Context) => ReactNode;
  children: (data: T, context: Context) => ReactNode;
}>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const problem = (heading: string, text: string) => (
    <>
      <PageHeader title={title} description="" />
      <Banner tone="bad" title={heading}>
        {text}
      </Banner>
    </>
  );

  if (scope === "admin") {
    const access = await getPanelAccess(guildId);
    if (access.state !== "granted") {
      return problem(
        access.state === "denied" ? "Access denied" : "Data unavailable",
        access.state === "denied" ? "You do not manage this server." : "The database could not be reached. Try again in a moment.",
      );
    }
  }

  const loaded = await Promise.all([load(guildId), serverNameOf(guildId)]).then(
    ([data, serverName]) => ({ data, serverName }),
    (error: unknown) => ({ error }),
  );

  if ("error" in loaded) {
    if (loaded.error instanceof PanelForbiddenError) {
      return scope === "member"
        ? problem("Not a member", "You are not a member of this server, or the bot has not seen you yet.")
        : problem("Access denied", `You do not have access to ${title}.`);
    }
    return problem("Data unavailable", `${title} could not be loaded. Try again in a moment.`);
  }

  const context = { guildId, serverName: loaded.serverName };
  return (
    <>
      {header && (
        <PageHeader title={title} description={description(loaded.serverName, loaded.data)}>
          {actions?.(loaded.data, context)}
        </PageHeader>
      )}
      {children(loaded.data, context)}
    </>
  );
}

/** Same footprint as a loaded page (header, a strip, a list): nothing shifts when the data arrives. */
export function GuildPageFallback() {
  return (
    <>
      <Skeleton width={220} height={36} />
      <Skeleton height={96} />
      <Skeleton height={320} />
    </>
  );
}
