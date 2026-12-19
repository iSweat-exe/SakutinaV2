import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { EmbedEditor } from "@/components/dev/embeds/editor";
import { Skeleton } from "@/components/ui/skeleton";
import { embedMode } from "@/lib/embeds/mode";

export const metadata: Metadata = { title: "Embed editor · Developer" };

async function EditorData({ params }: Readonly<{ params: PageProps<"/dev/embeds/[name]">["params"] }>) {
  await connection();
  const { name } = await params;

  return <EmbedEditor name={name} mode={embedMode()} />;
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
