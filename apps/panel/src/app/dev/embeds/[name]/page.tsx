import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmbedEditor } from "@/components/dev/embeds/editor";
import { Skeleton } from "@/components/ui/skeleton";
import { embedMode } from "@/lib/embeds/mode";
import { buildPreviewAccount } from "@/lib/embeds/sample-data";
import { getDevEmbedSamples } from "@/lib/panel-db/dev-embed-samples/dev-embed-samples";
import { getPanelUser } from "@/lib/user";

export const metadata: Metadata = { title: "Embed editor · Developer" };

async function EditorData({ params }: Readonly<{ params: PageProps<"/dev/embeds/[name]">["params"] }>) {
  await connection();
  const { name } = await params;
  // The preview shows the signed-in developer's own profile; when it cannot be read the editor falls back to its examples.
  const [user, samples] = await Promise.all([getPanelUser().catch(() => null), getDevEmbedSamples().catch(() => null)]);

  return <EmbedEditor name={name} mode={embedMode()} account={buildPreviewAccount(user, samples)} />;
}

export default function EmbedEditorPage(props: PageProps<"/dev/embeds/[name]">) {
  return (
    <div className="flex w-full flex-col gap-4">
      <Suspense fallback={<Skeleton className="h-[60svh] w-full" />}>
        <EditorData params={props.params} />
      </Suspense>
    </div>
  );
}
