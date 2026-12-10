import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Où se connecter : le panneau actuel (même session Supabase ; les cookies de `localhost` sont partagés entre ports). */
const LOGIN_URL = process.env.LAB_LOGIN_URL ?? "http://localhost:3000/login";

/**
 * Deux garde-fous :
 * 1. Local uniquement : en production (`next start`, Vercel…) rien n'est servi.
 * 2. Pas de session : on renvoie vers la connexion du panneau actuel.
 */
export async function proxy(request: NextRequest) {
  if (process.env.NODE_ENV === "production") {
    return new NextResponse("Not found", { status: 404 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  let response = NextResponse.next({ request });
  let signedIn = false;

  if (url && key) {
    const supabase = createServerClient(url, key, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(cookiesToSet) {
          for (const { name, value } of cookiesToSet) {
            request.cookies.set(name, value);
          }
          response = NextResponse.next({ request });
          for (const { name, value, options } of cookiesToSet) {
            response.cookies.set(name, value, options);
          }
        },
      },
    });

    const { data } = await supabase.auth.getClaims();
    signedIn = data !== null;
  }

  if (!signedIn) {
    return NextResponse.redirect(new URL(LOGIN_URL));
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
