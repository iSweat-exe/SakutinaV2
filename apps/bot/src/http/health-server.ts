import type { AppConfig } from "@sakutina/config";
import { logger } from "@/shared/logger.ts";
import type { HealthService } from "@/domain/health/health-service.ts";
import type { ActivityHandler, SocketData } from "@/http/activity-server.ts";
import { handleTurnstileVerify } from "@/http/turnstile.ts";
import { handleVerification } from "@/http/verification.ts";
import type { VerificationApi } from "@/domain/verification/verification-api.ts";

function json(body: unknown, status = 200): Response {
  return Response.json(body, { status });
}

export function startHealthServer(
  config: AppConfig,
  healthService: HealthService,
  activity?: ActivityHandler,
  verification: VerificationApi | null = null,
): ReturnType<typeof Bun.serve> {
  const server = Bun.serve<SocketData>({
    port: config.port,
    // Without the Activity no WebSocket is ever accepted, so this handler never receives anything.
    websocket: activity?.websocket ?? { message() {} },
    async fetch(request, server) {
      const handled = await activity?.handle(request, server);

      // Either answered already, or a WebSocket handed over to the handler (Bun expects no response then).
      if (
        handled ||
        (activity && request.headers.get("upgrade")?.toLowerCase() === "websocket" && new URL(request.url).pathname === "/ws")
      ) {
        return handled as Response;
      }

      const { pathname } = new URL(request.url);

      if (pathname === "/api/v1/turnstile/verify") {
        return handleTurnstileVerify(request, config.turnstileSecretKey);
      }

      if (pathname === "/api/v1/verification/inspect" || pathname === "/api/v1/verification/complete") {
        return handleVerification(request, pathname.endsWith("/inspect") ? "inspect" : "complete", {
          api: verification,
          apiSecret: config.verificationApiSecret,
          turnstileSecret: config.turnstileSecretKey,
        });
      }

      if (pathname === "/") {
        return json({ service: "sakutina", status: "running" });
      }

      const snapshot = healthService.snapshot();

      if (pathname === "/api/v1/health") {
        return json(snapshot);
      }

      if (pathname === "/api/v1/ready") {
        return json(snapshot, snapshot.status === "ok" ? 200 : 503);
      }

      return json({ error: "Not found" }, 404);
    },
    error(error) {
      logger.error("Unhandled HTTP request error", {
        error: error instanceof Error ? error.message : String(error),
      });
      return json({ error: "Internal server error" }, 500);
    },
  });

  logger.info("Health server started", {
    port: config.port,
    healthEndpoint: "/api/v1/health",
    readinessEndpoint: "/api/v1/ready",
  });

  return server;
}
