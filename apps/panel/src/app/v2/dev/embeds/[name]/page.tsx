import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { embedMode } from "@/lib/embeds/mode";
import { buildPreviewAccount } from "@/lib/embeds/sample-data";
import { getDevEmbedSamples } from "@/lib/panel-db/dev-embed-samples/dev-embed-samples";
import { getPanelUser } from "@/lib/user";
import { Skeleton } from "@/v2";
import { EmbedEditor } from "@/v2/embeds/editor";

export const metadata: Metadata = { title: "Embed editor · Developer" };

async function EditorData({ params }: Readonly<{ params: PageProps<"/v2/dev/embeds/[name]">["params"] }>) {
  await connection();
  const { name } = await params;
  // The preview shows the signed-in developer's own profile; when it cannot be read the editor falls back to its examples.
  const [user, samples] = await Promise.all([getPanelUser().catch(() => null), getDevEmbedSamples().catch(() => null)]);

  return <EmbedEditor name={name} mode={embedMode()} account={buildPreviewAccount(user, samples)} />;
}

export default function V2EmbedEditorPage(props: PageProps<"/v2/dev/embeds/[name]">) {
  return (
    <Suspense fallback={<Skeleton height="100vh" />}>
      <EditorData params={props.params} />
    </Suspense>
  );
}
