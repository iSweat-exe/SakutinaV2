import { listDesigns, refuseUnlessLocalDeveloper } from "@/lib/embeds/server";

export async function GET() {
  return (await refuseUnlessLocalDeveloper()) ?? Response.json({ designs: await listDesigns() });
}
