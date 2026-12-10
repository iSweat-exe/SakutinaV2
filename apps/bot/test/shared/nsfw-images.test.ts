import { afterAll, expect, test } from "bun:test";

import { randomNsfwImage } from "@/shared/nsfw-images.ts";

const server = Bun.serve({
  port: 0,
  fetch(request) {
    const { pathname } = new URL(request.url);

    switch (pathname) {
      case "/nsfw/neko":
        return Response.json({ url: "https://i.waifu.pics/neko.png" });
      case "/nsfw/waifu":
        return Response.json({ url: "http://i.waifu.pics/insecure.png" });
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

test("neko : waifu.pics ou Nekosia selon le tirage", async () => {
  expect(await randomNsfwImage("neko", { waifuPics: base, nekosia: base, random: () => 0 })).toEqual({ url: "https://i.waifu.pics/neko.png", source: "waifu.pics" });
  expect(await randomNsfwImage("neko", { waifuPics: base, nekosia: base, random: () => 0.9 })).toEqual({ url: "https://cdn.nekosia.cat/a.png", source: "nekosia" });
});

test("neko : si la source tirée est en panne, l'autre prend le relais", async () => {
  expect(await randomNsfwImage("neko", { waifuPics: dead, nekosia: base, random: () => 0 })).toEqual({ url: "https://cdn.nekosia.cat/a.png", source: "nekosia" });
  expect(await randomNsfwImage("neko", { waifuPics: base, nekosia: dead, random: () => 0.9 })).toEqual({ url: "https://i.waifu.pics/neko.png", source: "waifu.pics" });
});

test("une image de Nekosia étiquetée comme mineure est écartée", async () => {
  expect(await randomNsfwImage("neko", { waifuPics: dead, nekosia: `${base}/minor`, random: () => 0.9 })).toBeNull();
});

test("waifu : waifu.pics seul ; adresse non https ou source muette : null", async () => {
  expect(await randomNsfwImage("waifu", { waifuPics: base })).toBeNull();
  expect(await randomNsfwImage("neko", { waifuPics: dead, nekosia: dead })).toBeNull();
});
