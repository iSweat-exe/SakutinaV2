import { NextResponse } from "next/server";
import { completeVerification } from "@/lib/verification-bot";

const MAX_BODY_BYTES = 4_096;

/** The visitor's address as the hosting platform saw it. Never a value the browser could set in the body. */
function visitorIp(request: Request): string | null {
  const ip = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0];
  return ip?.trim() || null;
}

/**
 * Relays a finished CAPTCHA to the bot with what only this server can see (IP address, browser, country), plus the few
 * browser fields the page declares (see `verify-form.tsx`: they are listed to the visitor before they accept).
 * Open to anyone, like the login page: the link in the body is the proof.
 */
export async function POST(request: Request) {
  const raw = await request.text();

  if (raw.length > MAX_BODY_BYTES) {
    return NextResponse.json({ ok: false, reason: "invalid" }, { status: 400 });
  }

  let body: Record<string, unknown>;

  try {
    body = (JSON.parse(raw) ?? {}) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, reason: "invalid" }, { status: 400 });
  }

  const ip = visitorIp(request);

  if (typeof body.token !== "string" || typeof body.captcha !== "string" || !body.token || !body.captcha || !ip) {
    return NextResponse.json({ ok: false, reason: "invalid" }, { status: 400 });
  }

  const answer = await completeVerification({
    token: body.token,
    captcha: body.captcha,
    ip,
    userAgent: request.headers.get("user-agent") ?? "",
    country: request.headers.get("x-vercel-ip-country"),
    client: body.client,
  });

  return NextResponse.json(answer, { headers: { "cache-control": "no-store" } });
}
