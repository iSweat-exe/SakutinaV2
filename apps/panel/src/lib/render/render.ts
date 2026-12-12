import "server-only";
import { cacheLife } from "next/cache";
import { parseRenderDeploys, parseRenderService, type RenderDeploy, type RenderService } from "./render-schema";

export type RenderInfo =
  | Readonly<{ state: "unconfigured" }>
  | Readonly<{ state: "error"; reason: string }>
  | Readonly<{ state: "ok"; service: RenderService; deploys: ReadonlyArray<RenderDeploy> }>;

const DEFAULT_API = "https://api.render.com/v1";
const DEPLOYS_SHOWN = 5;

/**
 * The bot's service on Render: its region, plan and latest deploys, read with `RENDER_API_KEY` for the service
 * `RENDER_SERVICE_ID` (`srv-…`). Both are optional: without them the page simply does not show Render.
 *
 * Read-only on purpose: only two GET requests, never a restart or a deploy. The key stays on the server and is never put in
 * an error message. Cached for 30 s, so a few developers share one pair of requests. Never throws.
 */
export async function getRenderInfo(): Promise<RenderInfo> {
  "use cache";
  cacheLife({ stale: 15, revalidate: 30, expire: 300 });

  const key = process.env.RENDER_API_KEY?.trim();
  const serviceId = process.env.RENDER_SERVICE_ID?.trim();

  if (!key || !serviceId) {
    return { state: "unconfigured" };
  }

  // The id goes into a URL path: refuse anything that is not a Render service id.
  if (!/^srv-[a-z0-9]+$/.test(serviceId)) {
    return { state: "error", reason: "RENDER_SERVICE_ID is not a Render service id (srv-…)." };
  }

  const base = (process.env.RENDER_API_URL?.trim() || DEFAULT_API).replace(/\/+$/, "");
  const get = async (path: string): Promise<unknown> => {
    const response = await fetch(`${base}${path}`, {
      headers: { accept: "application/json", authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(5_000),
    });

    if (!response.ok) {
      throw new Error(
        response.status === 401 || response.status === 403 ? "Render refused the API key." : `Render answered ${response.status}.`,
      );
    }

    return response.json();
  };

  try {
    const [serviceBody, deploysBody] = await Promise.all([
      get(`/services/${serviceId}`),
      get(`/services/${serviceId}/deploys?limit=${DEPLOYS_SHOWN}`),
    ]);
    const service = parseRenderService(serviceBody);
    const deploys = parseRenderDeploys(deploysBody);

    if (service === null || deploys === null) {
      return { state: "error", reason: "Render's answer did not have the expected shape." };
    }

    return { state: "ok", service, deploys };
  } catch (error) {
    return { state: "error", reason: error instanceof Error && error.name !== "TimeoutError" ? error.message : "Render did not answer." };
  }
}
