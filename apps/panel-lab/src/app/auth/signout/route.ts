import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/** POST uniquement : se déconnecter ne doit pas passer par un simple lien. */
export async function POST() {
  const supabase = await createClient();
  await supabase.auth.signOut();

  return NextResponse.redirect(new URL(process.env.LAB_LOGIN_URL ?? "http://localhost:3000/login"), 303);
}
