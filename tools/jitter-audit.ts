/**
 * Layout-jitter audit for the panel: loads each page at 390 and 1280 px and reports
 *  - layout shifts during load/hydration (PerformanceObserver `layout-shift`, cumulative score and culprits);
 *  - elements (and their neighbours) whose box moves on hover, keyboard focus and mouse down;
 *  - boxes that move when a dialog, menu or select opens (scrollbar compensation, trigger width);
 *  - horizontal page overflow.
 * Needs `bun run dev:local` and Playwright (`PLAYWRIGHT_DIR` = a directory holding `node_modules/playwright`, when not installed).
 * Usage: bun tools/jitter-audit.ts [--base http://localhost:54321] [--only dashboard,/dev] [--widths 390,1280] [--max 40] [--no-interact]
 * Exit code 1 when a violation is found, so it can guard a regression.
 */
import { createRequire } from "node:module";

type Page = import("playwright").Page;
type Browser = import("playwright").Browser;

const args = process.argv.slice(2);
const flag = (name: string, fallback: string): string => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1]! : fallback;
};
const BASE = flag("base", "http://localhost:54321");
const PANEL = flag("panel", "http://localhost:3000");
const WIDTHS = flag("widths", "390,1280").split(",").map(Number);
const ONLY = flag("only", "").split(",").filter(Boolean);
const MAX = Number(flag("max", "40"));
const INTERACT = !args.includes("--no-interact");
const TOLERANCE = 0.01;
const GUILD = "1317931106993180763";

const requireFrom = createRequire(`${process.env.PLAYWRIGHT_DIR ?? process.cwd()}/`);
const { chromium } = requireFrom("playwright") as typeof import("playwright");

const MEMBER_PAGES = [
  "dashboard",
  "anti-raid",
  "moderation",
  "phaethon",
  "auto-mod",
  "balance",
  "casino",
  "market",
  "shop",
  "activity",
  "profiling",
  "social",
  "community",
  "events",
  "onboarding",
  "invites",
  "presence",
  "tickets",
  "roles",
  "messages",
  "automation",
  "progression",
  "achievements",
  "jobs",
  "quests",
  "history",
  "modules",
  "changelog",
  "play/achievements",
  "play/changelog",
  "play/jobs",
  "play/quests",
];
const DEV_PAGES = [
  "bugs",
  "commands",
  "database",
  "embeds",
  "errors",
  "growth",
  "jobs",
  "permissions",
  "servers",
  "shards",
  "todo",
  "uptime",
];

type Target = Readonly<{ path: string; as: "owner" | "supreme" }>;
const targets: Target[] = [
  { path: "/servers", as: "owner" },
  ...MEMBER_PAGES.map((slug): Target => ({ path: `/servers/${GUILD}/${slug}`, as: "owner" })),
  { path: "/dev", as: "supreme" },
  ...DEV_PAGES.map((slug): Target => ({ path: `/dev/${slug}`, as: "supreme" })),
  { path: "/docs", as: "owner" },
  { path: "/login", as: "owner" },
];

type Violation = { page: string; width: number; kind: string; detail: string };
const violations: Violation[] = [];
const report = (page: string, width: number, kind: string, detail: string) => {
  violations.push({ page, width, kind, detail });
  console.log(`[${kind}] ${width}px ${page}: ${detail}`);
};

/** Installed before any page script: collects layout shifts with the elements that moved. */
const INIT = `
window.__shifts = [];
const describe = (node) => {
  if (!node || !node.tagName) return "?";
  const cls = typeof node.className === "string" ? node.className.trim().split(/\\s+/).slice(0, 4).join(".") : "";
  return node.tagName.toLowerCase() + (node.dataset && node.dataset.slot ? "[" + node.dataset.slot + "]" : "") + (cls ? "." + cls : "");
};
new PerformanceObserver((list) => {
  for (const entry of list.getEntries()) {
    if (entry.hadRecentInput) continue;
    window.__shifts.push({ value: entry.value, at: Math.round(entry.startTime), sources: entry.sources.map((s) => describe(s.node)) });
  }
}).observe({ type: "layout-shift", buffered: true });
`;

/** Runs in the page: tags every element with a stable index and returns a box snapshot. */
const SNAPSHOT = `(() => {
  const all = Array.from(document.querySelectorAll("body *"));
  window.__all = all;
  return all.map((el) => { const r = el.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; });
})()`;

const COMPARE = `((before) => {
  const scope = document.querySelector("[data-jitter-scope]");
  const all = window.__all;
  const out = [];
  const describe = (node) => {
    const cls = typeof node.className === "string" ? node.className.trim().split(/\\s+/).slice(0, 4).join(".") : "";
    const text = (node.textContent || "").trim().replace(/\\s+/g, " ").slice(0, 24);
    return node.tagName.toLowerCase() + (node.dataset && node.dataset.slot ? "[" + node.dataset.slot + "]" : "") + (cls ? "." + cls : "") + (text ? ' "' + text + '"' : "");
  };
  for (let i = 0; i < all.length; i++) {
    const el = all[i];
    if (!el.isConnected) continue;
    if (scope && !scope.contains(el)) continue;
    if (el.closest("[data-radix-popper-content-wrapper], [role=dialog], [role=menu], [role=listbox], [data-slot=tooltip-content], [data-slot=scroll-area-scrollbar], .recharts-wrapper")) continue;
    if (el.matches("[data-slot=sliding-indicator], [data-slot=switch-thumb]")) continue;
    const r = el.getBoundingClientRect();
    const b = before[i];
    const d = Math.max(Math.abs(r.x - b[0]), Math.abs(r.y - b[1]), Math.abs(r.width - b[2]), Math.abs(r.height - b[3]));
    if (d > ${TOLERANCE}) out.push({ el: describe(el), d: Math.round(d * 100) / 100, from: b.map((n) => Math.round(n * 10) / 10), to: [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10) });
  }
  return out;
})`;

async function login(browser: Browser, as: "owner" | "supreme", width: number) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 }, hasTouch: width < 600 });
  await context.addInitScript(INIT);
  const page = await context.newPage();
  await page.goto(`${BASE}/__dev/login?as=${as}&to=/login`, { waitUntil: "load" }).catch(() => undefined);
  return { context, page };
}

async function settle(page: Page) {
  await page.waitForLoadState("networkidle").catch(() => undefined);
  await page.waitForTimeout(900);
}

async function auditLoad(page: Page, label: string, width: number, path: string) {
  await page.goto(`${PANEL}${path}`, { waitUntil: "load" });
  await settle(page);
  const shifts = (await page.evaluate("window.__shifts")) as Array<{ value: number; at: number; sources: string[] }>;
  const total = shifts.reduce((sum, s) => sum + s.value, 0);
  if (total > 0.001) {
    report(
      label,
      width,
      "cls",
      `${total.toFixed(4)} — ${shifts.map((s) => `${s.value.toFixed(3)}@${s.at}ms ${s.sources.slice(0, 3).join(" | ")}`).join("; ")}`,
    );
  }
  const overflow = (await page.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")) as number;
  if (overflow > 0) report(label, width, "h-overflow", `${overflow}px`);
}

/** Interactive elements worth probing, deduplicated by label so a table of 50 identical buttons costs one probe. */
const CANDIDATES = `(() => {
  const seen = new Set();
  const picked = [];
  const nodes = document.querySelectorAll("a[href], button, [role=tab], [role=switch], [role=combobox], [role=checkbox], input, textarea, [data-slot=card]");
  nodes.forEach((el, index) => {
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4 || r.bottom < 0 || r.right < 0 || r.left > innerWidth) return;
    if (el.closest("[aria-hidden=true], [hidden]") || el.disabled) return;
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.pointerEvents === "none") return;
    const key = el.tagName + "|" + (el.getAttribute("role") || "") + "|" + (el.className || "").toString().slice(0, 80) + "|" + (el.textContent || "").trim().slice(0, 20);
    if (seen.has(key)) return;
    seen.add(key);
    el.setAttribute("data-jitter-probe", String(picked.length));
    picked.push(index);
  });
  return picked.length;
})()`;

async function auditInteractions(page: Page, label: string, width: number) {
  const count = (await page.evaluate(CANDIDATES)) as number;
  const limit = Math.min(count, MAX);
  for (let probe = 0; probe < limit; probe++) {
    const handle = page.locator(`[data-jitter-probe="${probe}"]`).first();
    if (!(await handle.count())) continue;
    const name = (await handle.evaluate(
      (el) =>
        `${el.tagName.toLowerCase()}[${el.getAttribute("data-slot") ?? el.getAttribute("role") ?? ""}] "${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 28)}"`,
    )) as string;
    await handle.scrollIntoViewIfNeeded().catch(() => undefined);
    await page.waitForTimeout(120);
    const isTouch = width < 600;
    const phases: Array<[string, () => Promise<void>]> = [];
    if (!isTouch) phases.push(["hover", async () => void (await handle.hover({ timeout: 1500 }))]);
    const role = (await handle.getAttribute("role")) ?? "";
    if (role !== "tab")
      phases.push([
        "focus",
        async () => void (await handle.evaluate((el) => (el as HTMLElement).focus({ focusVisible: true } as FocusOptions))),
      ]);
    if (role !== "tab")
      phases.push([
        "mousedown",
        async () => {
          const box = await handle.boundingBox();
          if (!box) return;
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
        },
      ]);
    if (role === "tab" || role === "switch") phases.push(["click-local", async () => void (await handle.click({ timeout: 1500 }))]);
    for (const [phase, run] of phases) {
      const before = await page.evaluate(SNAPSHOT);
      const scrollBefore = await page.evaluate("[scrollX, scrollY]");
      try {
        await run();
      } catch {
        continue;
      }
      if (phase === "click-local") {
        await handle.evaluate((el) =>
          (el.closest("[role=tablist]") ?? el.parentElement?.parentElement ?? el).setAttribute("data-jitter-scope", ""),
        );
      }
      await page.waitForTimeout(260);
      const scrollAfter = await page.evaluate("[scrollX, scrollY]");
      const moved = (await page.evaluate(`${COMPARE}(${JSON.stringify(before)})`)) as Array<{
        el: string;
        d: number;
        from: number[];
        to: number[];
      }>;
      // Release away from the target so the click never fires (it would navigate or mutate data).
      if (phase === "mousedown") {
        await page.mouse.move(0, 0);
        await page.mouse.up().catch(() => undefined);
      }
      await page.evaluate("document.querySelector('[data-jitter-scope]')?.removeAttribute('data-jitter-scope')");
      await page.evaluate("document.activeElement && document.activeElement.blur && document.activeElement.blur()");
      await page.mouse.move(0, 0);
      if (JSON.stringify(scrollBefore) !== JSON.stringify(scrollAfter)) continue;
      // A page that scrolled for another reason would move everything; skip it rather than report noise.
      if (moved.length > 0) {
        report(
          label,
          width,
          phase,
          `${name} → ${moved
            .slice(0, 3)
            .map((m) => `${m.el} Δ${m.d} ${m.from.join(",")}→${m.to.join(",")}`)
            .join(" ; ")}${moved.length > 3 ? ` (+${moved.length - 3})` : ""}`,
        );
      }
    }
  }
}

/** Opens each dialog/menu/select trigger once and checks that nothing behind it moves. */
async function auditOverlays(page: Page, label: string, width: number) {
  const triggers = page.locator("[aria-haspopup], [role=combobox], [data-slot=dialog-trigger]");
  const total = Math.min(await triggers.count(), 12);
  for (let i = 0; i < total; i++) {
    const trigger = triggers.nth(i);
    if (!(await trigger.isVisible().catch(() => false))) continue;
    const name = (await trigger
      .evaluate(
        (el) =>
          `${el.tagName.toLowerCase()} "${(el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 28)}" ${el.getAttribute("aria-haspopup") ?? el.getAttribute("role") ?? ""}`,
      )
      .catch(() => "?")) as string;
    await trigger.scrollIntoViewIfNeeded().catch(() => undefined);
    const before = await page.evaluate(SNAPSHOT);
    const clientBefore = (await page.evaluate("document.documentElement.clientWidth")) as number;
    try {
      await trigger.click({ timeout: 1500 });
    } catch {
      continue;
    }
    await page.waitForTimeout(300);
    const moved = (await page.evaluate(`${COMPARE}(${JSON.stringify(before)})`)) as Array<{
      el: string;
      d: number;
      from: number[];
      to: number[];
    }>;
    const clientAfter = (await page.evaluate("document.documentElement.clientWidth")) as number;
    await page.keyboard.press("Escape");
    await page.waitForTimeout(250);
    if (moved.length > 0 || clientAfter !== clientBefore) {
      report(
        label,
        width,
        "overlay-open",
        `${name} → ${moved
          .slice(0, 3)
          .map((m) => `${m.el} Δ${m.d} ${m.from.join(",")}→${m.to.join(",")}`)
          .join(
            " ; ",
          )}${moved.length > 3 ? ` (+${moved.length - 3})` : ""}${clientAfter !== clientBefore ? ` clientWidth ${clientBefore}→${clientAfter}` : ""}`,
      );
    }
  }
}

/** The three menu widths: no horizontal overflow, icons centred in the 60 px column, top row and page height unchanged. */
async function auditSidebar(page: Page, label: string, width: number) {
  if (width < 1024) return;
  const probe = `(() => {
    const rect = (sel) => { const el = document.querySelector(sel); return el ? el.getBoundingClientRect() : null; };
    const side = rect(".app-sidebar");
    const icon = document.querySelector(".app-sidebar nav a svg");
    const link = document.querySelector(".app-sidebar nav a");
    const brand = rect(".app-brand");
    const head = rect("header.panel");
    const iconBox = icon ? icon.getBoundingClientRect() : null;
    const linkBox = link ? link.getBoundingClientRect() : null;
    const root = document.documentElement;
    return {
      sideWidth: side && side.width,
      iconCenter: iconBox && iconBox.x + iconBox.width / 2 - side.x,
      linkHeight: linkBox && linkBox.height,
      linkWidth: linkBox && linkBox.width,
      top: [brand && brand.height, head && head.height],
      overflow: root.scrollWidth - root.clientWidth,
      pageScroll: root.scrollHeight - root.clientHeight,
    };
  })()`;
  type Probe = {
    sideWidth: number;
    iconCenter: number;
    linkHeight: number;
    linkWidth: number;
    top: number[];
    overflow: number;
    pageScroll: number;
  };
  const widths = { collapsed: 60, standard: 240, large: 340 } as const;
  let reference: string | null = null;
  for (const [state, expected] of Object.entries(widths)) {
    await page.evaluate(
      `(() => { const r = document.documentElement; if ("${state}" === "standard") delete r.dataset.sidebar; else r.dataset.sidebar = "${state}"; })()`,
    );
    await page.waitForTimeout(450);
    const got = (await page.evaluate(probe)) as Probe;
    if (Math.abs(got.sideWidth - expected) > 0.5) report(label, width, "sidebar", `${state}: width ${got.sideWidth}, expected ${expected}`);
    if (state === "collapsed" && Math.abs(got.iconCenter - expected / 2) > 1)
      report(label, width, "sidebar", `collapsed: icon off-centre (${got.iconCenter})`);
    if (state === "collapsed" && got.linkWidth < 38) report(label, width, "sidebar", `collapsed: entries too narrow (${got.linkWidth})`);
    if (got.overflow > 0) report(label, width, "sidebar", `${state}: horizontal overflow ${got.overflow}px`);
    if (got.pageScroll > 0) report(label, width, "sidebar", `${state}: the page itself scrolls (${got.pageScroll}px)`);
    const top = JSON.stringify(got.top);
    if (reference === null) reference = top;
    else if (top !== reference) report(label, width, "sidebar", `${state}: top row height ${top} differs from ${reference}`);
  }
  await page.evaluate("delete document.documentElement.dataset.sidebar");
}

/** Every vertical scroll container must keep its scrollbar lane, or content shifts when the bar appears. */
async function auditGutters(page: Page, label: string, width: number) {
  if (width < 1024) return;
  const bad = (await page.evaluate(`(() => {
    const out = [];
    for (const el of document.querySelectorAll("body *")) {
      const style = getComputedStyle(el);
      const scrolls = style.overflowY === "auto" || style.overflowY === "scroll";
      if (!scrolls || el.clientHeight < 40 || el.closest("[data-slot=scroll-area]")) continue;
      // overflow-x:auto computes overflow-y to auto too; only containers that really scroll vertically need the lane.
      if (el.tagName !== "TEXTAREA" && el.scrollHeight <= el.clientHeight + 1 && !/overflow-y/.test(el.className.toString())) continue;
      if (el.closest(".menu-surface, [data-slot=command-list]")) continue;
      if (!style.scrollbarGutter.includes("stable")) out.push((el.className || el.tagName).toString().slice(0, 70));
    }
    return out;
  })()`)) as string[];
  for (const entry of bad) report(label, width, "gutter", `scroll container without scrollbar-gutter: ${entry}`);
}

async function main() {
  const browser = await chromium.launch();
  for (const width of WIDTHS) {
    const sessions = new Map<string, Awaited<ReturnType<typeof login>>>();
    for (const target of targets) {
      if (ONLY.length > 0 && !ONLY.some((needle) => target.path.includes(needle))) continue;
      let session = sessions.get(target.as);
      if (!session) {
        session = await login(browser, target.as, width);
        sessions.set(target.as, session);
        await session.page.goto(`${BASE}/__dev/login?as=${target.as}&to=/login`).catch(() => undefined);
      }
      const label = target.path.replace(`/servers/${GUILD}`, "");
      // Fresh page per target so layout-shift entries only cover this navigation.
      const page = await session.context.newPage();
      try {
        await auditLoad(page, label, width, target.path);
        if (INTERACT) {
          await auditGutters(page, label, width);
          if (label === "/dashboard" || label === "/dev") await auditSidebar(page, label, width);
          await auditInteractions(page, label, width);
          await auditOverlays(page, label, width);
        }
        console.error(`ok ${width} ${label}`);
      } catch (caught) {
        report(label, width, "error", String(caught instanceof Error ? caught.message : caught).split("\n")[0] ?? "");
      } finally {
        await page.close();
      }
    }
    for (const session of sessions.values()) await session.context.close();
  }
  await browser.close();

  const byKind = new Map<string, number>();
  for (const v of violations) byKind.set(v.kind, (byKind.get(v.kind) ?? 0) + 1);
  console.log(`\n${violations.length} violation(s): ${[...byKind].map(([kind, n]) => `${kind}=${n}`).join(", ") || "none"}`);
  process.exit(violations.length > 0 ? 1 : 0);
}

await main();
