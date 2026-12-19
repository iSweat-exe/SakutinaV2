import type { NextRequest } from "next/server";
import { listMedia, MAX_MEDIA_BYTES, refuseUnlessLocalDeveloper, writeMedia } from "@/lib/embeds/server";

export async function GET() {
  return (await refuseUnlessLocalDeveloper()) ?? Response.json({ media: await listMedia() });
}

/** Multipart upload: field `file`, optional `name` (defaults to the file's own name). */
export async function POST(request: NextRequest) {
  const refusal = await refuseUnlessLocalDeveloper();

  if (refusal) {
    return refusal;
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");

  if (!(file instanceof File) || file.size > MAX_MEDIA_BYTES) {
    return Response.json({ error: `Send one picture of at most ${MAX_MEDIA_BYTES / 1024 / 1024} MB.` }, { status: 413 });
  }

  const requested = form?.get("name");
  const name = typeof requested === "string" && requested ? requested : file.name;
  const result = await writeMedia(name, new Uint8Array(await file.arrayBuffer()));

  return result.ok ? Response.json({ file: result.file }) : Response.json({ error: result.error }, { status: result.status });
}
