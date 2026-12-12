import { getBotHealth } from "@/lib/bot-health";
import { formatUptime } from "@/lib/format";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

const LOOK = {
  operational: { label: "Bot online", dot: "bg-emerald-500" },
  degraded: { label: "Bot degraded", dot: "bg-amber-500" },
  unreachable: { label: "Bot unreachable", dot: "bg-red-500" },
} as const;

/** Pastille d'état du bot (adresse de santé du bot, mise en cache 30 s). */
export async function BotStatus() {
  const health = await getBotHealth();
  const look = LOOK[health.state];

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex h-9 items-center gap-2 px-2 text-sm">
          <span aria-hidden="true" className={`size-2 rounded-full ${look.dot}`} />
          <span className="hidden sm:inline">{look.label}</span>
          <span className="sr-only sm:hidden">{look.label}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent>
        {health.state === "unreachable"
          ? "The bot's health endpoint does not answer."
          : `Up ${formatUptime(health.uptimeSeconds)}${health.pingMs === null ? "" : ` · ${health.pingMs} ms`}${health.discordConnected ? "" : " · Discord disconnected"}`}
      </TooltipContent>
    </Tooltip>
  );
}

export function BotStatusFallback() {
  return <Skeleton className="h-9 w-9 sm:w-32" />;
}
