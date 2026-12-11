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
      case "/images/catgirl":
        return Response.json({ image: { original: { url: "https://cdn.nekosia.cat/a.png" } }, tags: ["catgirl"] });
      case "/minor/images/catgirl":
        return Response.json({ image: { original: { url: "https://cdn.nekosia.cat/b.png" } }, tags: ["young-girl"] });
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
  expect(await randomNsfwImage("neko", { nekobot: base, nekosMoe: base, nekosia: dead, random: () => 0 })).toEqual({
    url: "https://i0.nekobot.xyz/neko.jpg",
    source: "nekobot",
  });
  expect(await randomNsfwImage("neko", { nekobot: base, nekosMoe: base, nekosia: dead, random: () => 0.4 })).toEqual({
    url: `${base}/image/abc_123`,
    source: "nekos.moe",
  });
});

test("neko : Nekosia fait partie du tirage et sert de secours", async () => {
  const sources = { nekobot: dead, nekosMoe: dead, nekosia: base };

  expect(await randomNsfwImage("neko", { ...sources, random: () => 0.9 })).toEqual({
    url: "https://cdn.nekosia.cat/a.png",
    source: "nekosia",
  });
  expect((await randomNsfwImage("neko", { ...sources, random: () => 0 }))?.source).toBe("nekosia");
  expect(await randomNsfwImage("neko", { ...sources, nekosia: `${base}/minor`, random: () => 0.9 })).toBeNull();
});

test("neko : si la source tirée est en panne, une autre prend le relais", async () => {
  expect((await randomNsfwImage("neko", { nekobot: dead, nekosMoe: base, nekosia: dead, random: () => 0 }))?.source).toBe("nekos.moe");
  expect((await randomNsfwImage("neko", { nekobot: base, nekosMoe: dead, nekosia: dead, random: () => 0.9 }))?.source).toBe("nekobot");
});

test("nekos.moe : une image étiquetée comme mineure ou non NSFW est écartée", async () => {
  expect(await randomNsfwImage("neko", { nekobot: dead, nekosMoe: `${base}/minor`, nekosia: dead, random: () => 0.4 })).toBeNull();
  expect(await randomNsfwImage("neko", { nekobot: dead, nekosMoe: `${base}/sfw`, nekosia: dead, random: () => 0.4 })).toBeNull();
});

test("waifu : nekobot seul ; adresse non https ou sources muettes : null", async () => {
  expect(await randomNsfwImage("waifu", { nekobot: base })).toBeNull();
  expect(await randomNsfwImage("neko", { nekobot: dead, nekosMoe: dead, nekosia: dead })).toBeNull();
});
