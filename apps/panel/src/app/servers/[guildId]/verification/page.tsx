import type { Metadata } from "next";
import { Suspense } from "react";
import { GuildPageFallback } from "@/v2/guild-page";
import { VerificationData } from "./verification-data";

export const metadata: Metadata = { title: "Verification" };

export default function VerificationPage({ params }: PageProps<"/servers/[guildId]/verification">) {
  return (
    <Suspense fallback={<GuildPageFallback />}>
      <VerificationData params={params} />
    </Suspense>
  );
}
