import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { embedMode } from "@/lib/embeds/mode";
import { Skeleton } from "@/v2";
import { EmbedsList } from "@/v2/embeds/list-view";

export const metadata: Metadata = { title: "Embeds · Developer" };

async function EmbedsData() {
  // The mode comes from the runtime environment, never from the build.
  await connection();

  return <EmbedsList mode={embedMode()} />;
}

export default function V2EmbedsPage() {
  return (
    <Suspense fallback={<Skeleton height={240} />}>
      <EmbedsData />
    </Suspense>
  );
}
