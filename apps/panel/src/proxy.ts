import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Pages reachable without a session: the panel signs in by itself (Discord through Supabase). */
const PUBLIC_PATHS = ["/login", "/auth/callback", "/api/turnstile", "/api/verification/complete"];
/** Anti-bot verification links are opened by members who have no panel account: the link itself is the proof. */
const isVerify = (pathname: string) => pathname.startsWith("/verify/");
/** The documentation (guides, terms of service, privacy policy) is readable by anyone. */
const isDocs = (pathname: string) => pathname === "/docs" || pathname.startsWith("/docs/");
const SITE_PATHS = ["/", "/legal-notice", "/terms", "/privacy"];

/** Sans session, on renvoie vers /login ; avec une session, /login renvoie vers la liste des serveurs. */
export async function proxy(request: NextRequest) {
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

  const isPublic =
    [...PUBLIC_PATHS, ...SITE_PATHS].includes(request.nextUrl.pathname) ||
    isDocs(request.nextUrl.pathname) ||
    isVerify(request.nextUrl.pathname);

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
