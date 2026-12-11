import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** POST uniquement : se déconnecter ne doit pas passer par un simple lien. */
export async function POST(request: Request) {
  const supabase = await createClient();
  await supabase.auth.signOut();

  return NextResponse.redirect(new URL("/login", request.url), 303);
}
