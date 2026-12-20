import type { Metadata } from "next";
import { Suspense } from "react";
import { getBotHealth } from "@/lib/bot-health";
import { measureBotPing } from "@/lib/bot-ping";
import { getDevOverview } from "@/lib/panel-db/developer/developer";
import { getRenderInfo } from "@/lib/render/render";
import { DevPage, DevPageFallback } from "@/v2/dev-page";
import { OverviewView } from "./overview-view";

export const metadata: Metadata = { title: "Developer" };

export default function V2DevOverviewPage() {
  return (
    <Suspense fallback={<DevPageFallback />}>
      <DevPage
        title="Overview"
        description="Everything the bot runs on, at a glance"
        load={async () => {
          const [overview, health, pingMs, render] = await Promise.all([
            getDevOverview(),
            getBotHealth(),
            measureBotPing(),
            getRenderInfo(),
          ]);
          return { overview, health, pingMs, render };
        }}
        actions={({ health }) => (
          <span className="pill">
            <i className="dot" style={health.state === "operational" ? undefined : { background: "var(--bad-fg)" }} />
            {health.state === "operational" ? "Bot online" : health.state === "degraded" ? "Bot degraded" : "Bot unreachable"}
          </span>
        )}
      >
        {({ overview, health, pingMs, render }, now) => (
          <OverviewView overview={overview} health={health} pingMs={pingMs} render={render} now={now} />
        )}
      </DevPage>
    </Suspense>
  );
}
