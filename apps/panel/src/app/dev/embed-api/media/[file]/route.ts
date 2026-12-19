import type { NextRequest } from "next/server";
import { contentTypeOf, deleteMedia, designsUsing, readMedia, refuseUnlessLocalDeveloper } from "@/lib/embeds/server";

type Context = { params: Promise<{ file: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  const refusal = await refuseUnlessLocalDeveloper();

  if (refusal) {
    return refusal;
  }

  const file = (await params).file;
  const bytes = await readMedia(file);

  // Never cached: a replaced picture must show up at once. `nosniff` keeps the browser from treating bytes as anything else.
  return bytes
    ? new Response(Buffer.from(bytes), {
        headers: { "Content-Type": contentTypeOf(file), "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
      })
    : Response.json({ error: "No such file." }, { status: 404 });
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const refusal = await refuseUnlessLocalDeveloper();

  if (refusal) {
    return refusal;
  }

  const file = (await params).file;
  const users = await designsUsing(file);

  if (users.length > 0) {
    return Response.json({ error: `Still used by: ${users.join(", ")}.` }, { status: 409 });
  }

  return (await deleteMedia(file)) ? Response.json({ deleted: file }) : Response.json({ error: "Invalid file name." }, { status: 400 });
}
