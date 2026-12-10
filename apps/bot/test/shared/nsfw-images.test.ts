import { afterAll, expect, test } from "bun:test";

import { randomNsfwImage } from "@/shared/nsfw-images.ts";

const moeImage = (tags: string[], nsfw = true) => Response.json({ images: [{ id: "abc_123", nsfw, tags }] });

const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname, searchParams } = new URL(request.url);

    switch (pathname) {
      case "/api/image":
        return searchParams.get("type") === "hneko"
          ? Response.json({ success: true, message: "https://i0.nekobot.xyz/neko.jpg" })
          : Response.json({ success: true, message: "http://i0.nekobot.xyz/insecure.jpg" });
      case "/api/v1/random/image":
        return moeImage(["1 girl", "cat ears"]);
      case "/minor/api/v1/random/image":
        return moeImage(["Loli"]);
      case "/sfw/api/v1/random/image":
        return moeImage(["1 girl"], false);
      default:
        return new Response("no", { status: 500 });
    }
  },
});
const base = `http://localhost:${server.port}`;
const dead = "http://localhost:1";

afterAll(() => {
  server.stop(true);
});

test("neko : nekobot ou nekos.moe selon le tirage", async () => {
  expect(await randomNsfwImage("neko", { nekobot: base, nekosMoe: base, random: () => 0 })).toEqual({ url: "https://i0.nekobot.xyz/neko.jpg", source: "nekobot" });
  expect(await randomNsfwImage("neko", { nekobot: base, nekosMoe: base, random: () => 0.9 })).toEqual({ url: `${base}/image/abc_123`, source: "nekos.moe" });
});

test("neko : si la source tirée est en panne, l'autre prend le relais", async () => {
  expect((await randomNsfwImage("neko", { nekobot: dead, nekosMoe: base, random: () => 0 }))?.source).toBe("nekos.moe");
  expect((await randomNsfwImage("neko", { nekobot: base, nekosMoe: dead, random: () => 0.9 }))?.source).toBe("nekobot");
});

test("nekos.moe : une image étiquetée comme mineure ou non NSFW est écartée", async () => {
  expect(await randomNsfwImage("neko", { nekobot: dead, nekosMoe: `${base}/minor`, random: () => 0.9 })).toBeNull();
  expect(await randomNsfwImage("neko", { nekobot: dead, nekosMoe: `${base}/sfw`, random: () => 0.9 })).toBeNull();
});

test("waifu : nekobot seul ; adresse non https ou sources muettes : null", async () => {
  expect(await randomNsfwImage("waifu", { nekobot: base })).toBeNull();
  expect(await randomNsfwImage("neko", { nekobot: dead, nekosMoe: dead })).toBeNull();
});
