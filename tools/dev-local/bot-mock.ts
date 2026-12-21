export type BotState = "ok" | "degraded";

/** Imite `GET /api/v1/health` du bot (apps/bot/src/http). `?state=degraded` simule Discord déconnecté. */
export function startBotMock(port: number) {
  let state: BotState = "ok";
  const startedAt = Date.now() - (14 * 86_400 + 6 * 3_600) * 1000;

  const server = Bun.serve({
    port,
    fetch(request) {
      const url = new URL(request.url);
      const next = url.searchParams.get("state");
      if (next === "ok" || next === "degraded") state = next;

      if (url.pathname === "/api/v1/health" || url.pathname === "/api/v1/ready") {
        const body = {
          status: state,
          environment: "development",
          version: "0.26.0",
          commit: "9f3c2ab4e1d07c55a8b6f0e2d1c4b7a93e5f6d80",
          uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
          memoryMb: 180,
          discord: { connected: state === "ok", websocketPingMs: state === "ok" ? 42 : null },
          commands: { samples: 200, p95Ms: 380, refusedBusy: 0 },
        };
        return Response.json(body, { status: url.pathname.endsWith("ready") && state !== "ok" ? 503 : 200 });
      }

      // Verification: the page calls these with a shared secret; "expired" in the token plays a used link.
      if (request.method === "POST" && url.pathname === "/api/v1/verification/inspect") {
        return request.json().then((raw) => {
          const body = raw as { token?: string };

          return Response.json(
            body.token?.startsWith("expired")
              ? { valid: false }
              : {
                  valid: true,
                  guildName: "Uwu Server",
                  guildIcon: null,
                  title: "Verify you are human",
                  expiresAt: new Date(Date.now() + 600_000).toISOString(),
                },
          );
        });
      }

      if (request.method === "POST" && url.pathname === "/api/v1/verification/complete") {
        return Response.json({ ok: true, guildName: "Uwu Server", roleGiven: true });
      }

      // A stand-in for the two Render API calls of the developer page (the real API is not reachable from here).
      if (url.pathname === "/render/v1/services/srv-devlocal") {
        return Response.json({
          id: "srv-devlocal",
          name: "sakutina",
          type: "web_service",
          suspended: "not_suspended",
          dashboardUrl: "https://dashboard.render.com/web/srv-devlocal",
          serviceDetails: { region: "frankfurt", plan: "free", url: "https://sakutina.isweat.xyz" },
        });
      }

      if (url.pathname === "/render/v1/services/srv-devlocal/deploys") {
        const at = (minutesAgo: number) => new Date(Date.now() - minutesAgo * 60_000).toISOString();

        return Response.json([
          {
            deploy: {
              id: "dep-3",
              status: "live",
              createdAt: at(95),
              finishedAt: at(91),
              commit: { id: "9f3c2ab4e1d0", message: "feat(bot): Developer registry\n\nbody" },
            },
          },
          {
            deploy: {
              id: "dep-2",
              status: "deactivated",
              createdAt: at(1_500),
              finishedAt: at(1_496),
              commit: { id: "df9897e5a10c", message: "chore(domain): Switch to isweat.xyz" },
            },
          },
          {
            deploy: {
              id: "dep-1",
              status: "build_failed",
              createdAt: at(2_900),
              finishedAt: at(2_897),
              commit: { id: "e4a9cf2b77aa", message: "fix(ci): Clean Code Verification" },
            },
          },
        ]);
      }

      return Response.json({ service: "sakutina", status: "running (mock)" });
    },
  });

  return { port: server.port ?? port, close: () => server.stop(true) };
}
