import { describe, expect, test } from "bun:test";
import { handleTurnstileVerify } from "@/http/turnstile.ts";

const post = (body: unknown) => new Request("http://bot/api/v1/turnstile/verify", { method: "POST", body: JSON.stringify(body) });
const cloudflare = (success: boolean) => (async () => Response.json({ success })) as unknown as typeof fetch;

describe("turnstile verify", () => {
  test("answers unavailable without a secret", async () => {
    expect((await handleTurnstileVerify(post({ token: "t" }), null)).status).toBe(503);
  });

  test("rejects other methods and malformed bodies", async () => {
    expect((await handleTurnstileVerify(new Request("http://bot/x"), "s")).status).toBe(405);
    expect((await handleTurnstileVerify(post({}), "s")).status).toBe(400);
    expect((await handleTurnstileVerify(new Request("http://bot/x", { method: "POST", body: "no" }), "s")).status).toBe(400);
  });

  test("relays Cloudflare's verdict", async () => {
    expect(await (await handleTurnstileVerify(post({ token: "t" }), "s", cloudflare(true))).json()).toEqual({ success: true });
    expect(await (await handleTurnstileVerify(post({ token: "t" }), "s", cloudflare(false))).json()).toEqual({ success: false });
  });

  test("treats an unreachable Cloudflare as not verified", async () => {
    const failing = (async () => {
      throw new Error("down");
    }) as unknown as typeof fetch;
    expect(await (await handleTurnstileVerify(post({ token: "t" }), "s", failing)).json()).toEqual({ success: false });
  });
});
