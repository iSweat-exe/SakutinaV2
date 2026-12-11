import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Pages reachable without a session: the lab signs in by itself (Discord through Supabase). */
const PUBLIC_PATHS = ["/login", "/auth/callback"];

/**
 * Deux garde-fous :
 * 1. Local uniquement : en production (`next start`, Vercel…) rien n'est servi.
 * 2. Pas de session : on renvoie vers /login du lab.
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

  const isPublic = PUBLIC_PATHS.some((path) => request.nextUrl.pathname === path);

  if (!signedIn && !isPublic) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  // Already signed in: skip the login page.
  if (signedIn && request.nextUrl.pathname === "/login") {
    return NextResponse.redirect(new URL("/servers", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
