import { Suspense } from "react";
import { Skeleton, V2Root } from "@/v2";
import { GuildFrame } from "./frame";

/**
 * V2 shell of a server. The pages rebuilt in V2 live under `/v2/servers/<id>/…` next to the current panel, which stays
 * the default until every page is migrated; the menu points to the current panel for the pages not migrated yet.
 */
export default function V2GuildLayout({ children, params }: LayoutProps<"/v2/servers/[guildId]">) {
  return (
    <Suspense
      fallback={
        <V2Root>
          <div style={{ padding: 48, display: "flex", flexDirection: "column", gap: 16 }}>
            <Skeleton width={240} height={32} />
            <Skeleton height={160} />
          </div>
        </V2Root>
      }
    >
      <GuildFrame params={params}>{children}</GuildFrame>
    </Suspense>
  );
}
