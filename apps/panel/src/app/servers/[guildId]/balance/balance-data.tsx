import { TriangleAlert } from "runeicons-react";
import { BalanceView } from "@/components/balance/balance-view";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import { guildIdOrNotFound } from "@/lib/guild-id";
import { getPanelAccess } from "@/lib/panel-db/access";
import { getEconomy } from "@/lib/panel-db/economy/economy";
import { getTreasury } from "@/lib/panel-db/treasury/treasury";

/** Charge l'économie du serveur avec la session de l'utilisateur. Lit les cookies : à rendre dans un <Suspense>. */
export async function BalanceData({ params }: Readonly<{ params: Promise<{ guildId: string }> }>) {
  const guildId = guildIdOrNotFound((await params).guildId);
  const access = await getPanelAccess(guildId);

  if (access.state !== "granted") {
    return (
      <Alert variant="destructive">
        <TriangleAlert />
        <AlertTitle>{access.state === "denied" ? "Access denied" : "Data unavailable"}</AlertTitle>
        <AlertDescription>
          {access.state === "denied" ? "You do not manage this server." : "The database could not be reached. Try again in a moment."}
        </AlertDescription>
      </Alert>
    );
  }

  const [economy, treasury] = await Promise.all([getEconomy(guildId).catch(() => null), getTreasury(guildId).catch(() => null)]);

  if (!economy || !treasury) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Data unavailable</AlertTitle>
        <AlertDescription>The economy could not be loaded.</AlertDescription>
      </Alert>
    );
  }

  return <BalanceView guildId={guildId} economy={economy} treasury={treasury} />;
}

export function BalanceFallback() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-72 w-full" />
    </div>
  );
}
