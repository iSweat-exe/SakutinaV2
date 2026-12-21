import { NextResponse } from "next/server";
import { botBaseUrl } from "@/lib/bot-health";

/**
 * Relays a Turnstile token to the bot, the only place that holds the secret. If the bot is unreachable or has no
 * secret, this fails open: a bot outage must never lock administrators out of the panel.
 */
export async function POST(request: Request) {
  const { token } = (await request.json().catch(() => ({}))) as { token?: unknown };
  if (typeof token !== "string" || !token) {
    return NextResponse.json({ success: false }, { status: 400 });
  }

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();

  try {
    const response = await fetch(`${botBaseUrl()}/api/v1/turnstile/verify`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token, ip }),
      signal: AbortSignal.timeout(8_000),
    });
    // Only a 200 carries a verdict; 404 (bot not redeployed yet), 503 (no secret) or 5xx are not one.
    if (!response.ok) {
      return NextResponse.json({ success: true, skipped: true });
    }
    const body = (await response.json()) as { success?: boolean };
    return NextResponse.json({ success: body.success === true });
  } catch {
    return NextResponse.json({ success: true, skipped: true });
  }
}
