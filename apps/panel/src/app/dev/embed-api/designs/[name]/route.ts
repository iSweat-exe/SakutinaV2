import type { NextRequest } from "next/server";
import { deleteDesign, readDesign, refuseUnlessLocalDeveloper, writeDesign, MAX_DESIGN_BYTES } from "@/lib/embeds/server";

type Context = { params: Promise<{ name: string }> };

export async function GET(_request: NextRequest, { params }: Context) {
  const refusal = await refuseUnlessLocalDeveloper();

  if (refusal) {
    return refusal;
  }

  const result = await readDesign((await params).name);

  return result.ok ? Response.json({ design: result.design }) : Response.json({ errors: result.errors }, { status: result.status });
}

export async function PUT(request: NextRequest, { params }: Context) {
  const refusal = await refuseUnlessLocalDeveloper();

  if (refusal) {
    return refusal;
  }

  const text = await request.text();

  if (text.length > MAX_DESIGN_BYTES) {
    return Response.json({ errors: ["The design file is too large."] }, { status: 413 });
  }

  const body: unknown = (() => {
    try {
      return JSON.parse(text);
    } catch {
      return null;
    }
  })();
  const result = await writeDesign((await params).name, body);

  return result.ok ? Response.json({ design: result.design }) : Response.json({ errors: result.errors }, { status: result.status });
}

export async function DELETE(_request: NextRequest, { params }: Context) {
  const refusal = await refuseUnlessLocalDeveloper();

  if (refusal) {
    return refusal;
  }

  const name = (await params).name;

  return (await deleteDesign(name))
    ? Response.json({ deleted: name })
    : Response.json({ errors: ["Invalid design name."] }, { status: 400 });
}
