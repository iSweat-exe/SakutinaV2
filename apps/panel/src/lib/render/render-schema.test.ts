import { expect, test } from "bun:test";
import { deployState, parseRenderDeploys, parseRenderService, regionLabel } from "./render-schema";

const service = {
  id: "srv-abc",
  name: "sakutina",
  type: "web_service",
  suspended: "not_suspended",
  dashboardUrl: "https://dashboard.render.com/web/srv-abc",
  serviceDetails: { region: "frankfurt", plan: "free", url: "https://sakutina.onrender.com" },
};

test("parseRenderService lit un service, seul ou enveloppé comme dans la liste", () => {
  const expected = {
    name: "sakutina",
    type: "web_service",
    region: "frankfurt",
    plan: "free",
    url: "https://sakutina.onrender.com",
    dashboardUrl: "https://dashboard.render.com/web/srv-abc",
    suspended: false,
  };

  expect(parseRenderService(service)).toEqual(expected);
  expect(parseRenderService({ cursor: "x", service })).toEqual(expected);
});

test("parseRenderService tolère les champs absents et marque un service suspendu", () => {
  expect(parseRenderService({ name: "sakutina", suspended: "suspended" })).toEqual({
    name: "sakutina",
    type: null,
    region: null,
    plan: null,
    url: null,
    dashboardUrl: null,
    suspended: true,
  });
});

test("parseRenderService refuse ce qui n'est pas un service et n'accepte que des adresses http(s)", () => {
  expect(parseRenderService(null)).toBeNull();
  expect(parseRenderService({ id: "srv-abc" })).toBeNull();
  expect(parseRenderService({ name: "x", dashboardUrl: "javascript:alert(1)", serviceDetails: { url: "ftp://x" } })).toMatchObject({
    dashboardUrl: null,
    url: null,
  });
});

test("parseRenderDeploys lit les déploiements et saute ceux qui n'ont pas la forme attendue", () => {
  const deploys = parseRenderDeploys([
    {
      cursor: "a",
      deploy: {
        id: "d1",
        status: "live",
        createdAt: "2026-12-12T10:00:00Z",
        finishedAt: "2026-12-12T10:03:00Z",
        commit: { id: "abcdef1234", message: "feat: x" },
      },
    },
    { deploy: { id: "d2" } },
    "n'importe quoi",
    { status: "build_failed" },
  ]);

  expect(deploys).toEqual([
    {
      status: "live",
      commitId: "abcdef1234",
      commitMessage: "feat: x",
      createdAt: "2026-12-12T10:00:00Z",
      finishedAt: "2026-12-12T10:03:00Z",
    },
    { status: "build_failed", commitId: null, commitMessage: null, createdAt: null, finishedAt: null },
  ]);
  expect(parseRenderDeploys({})).toBeNull();
});

test("deployState range les mots d'état de Render", () => {
  expect(deployState("live")).toBe("live");
  expect(deployState("build_in_progress")).toBe("deploying");
  expect(deployState("created")).toBe("deploying");
  expect(deployState("build_failed")).toBe("failed");
  expect(deployState("canceled")).toBe("failed");
  expect(deployState("deactivated")).toBe("other");
});

test("regionLabel nomme les régions connues et laisse les autres telles quelles", () => {
  expect(regionLabel("frankfurt")).toBe("Frankfurt, Germany");
  expect(regionLabel("mars")).toBe("mars");
});
