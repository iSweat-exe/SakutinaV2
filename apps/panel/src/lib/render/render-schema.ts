/**
 * What the developer page shows of the bot's Render service, and its validation (no I/O).
 *
 * Written against Render's public API as known when this was built; it could not be checked against a live account from
 * the development environment, so every field is optional and a missing one becomes `null`: a change on Render's side
 * shows "—" instead of breaking the page.
 */
export type RenderService = Readonly<{
  name: string;
  /** e.g. "web_service". */
  type: string | null;
  /** Render's region slug, e.g. "frankfurt". */
  region: string | null;
  plan: string | null;
  url: string | null;
  dashboardUrl: string | null;
  suspended: boolean;
}>;

export type RenderDeploy = Readonly<{
  /** Render's own status word, e.g. "live", "build_in_progress", "build_failed". */
  status: string;
  commitId: string | null;
  commitMessage: string | null;
  createdAt: string | null;
  finishedAt: string | null;
}>;

const record = (value: unknown): Record<string, unknown> | null =>
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
const text = (value: unknown): string | null => (typeof value === "string" && value.length > 0 ? value : null);

/** An http(s) address only: the page links to it, so anything else (a `javascript:` URL) is dropped. */
const webUrl = (value: unknown): string | null => {
  const candidate = text(value);

  return candidate !== null && /^https?:\/\//i.test(candidate) ? candidate : null;
};

/** One service, as the API returns it (or wrapped in `{ service }`, as list items are). `null` if it is not an object with a name. */
export function parseRenderService(value: unknown): RenderService | null {
  const outer = record(value);
  const service = record(outer?.service) ?? outer;

  if (!service) {
    return null;
  }

  const name = text(service.name);

  if (name === null) {
    return null;
  }

  const details = record(service.serviceDetails);

  return {
    name,
    type: text(service.type),
    region: text(details?.region) ?? text(service.region),
    plan: text(details?.plan) ?? text(service.plan),
    url: webUrl(details?.url),
    dashboardUrl: webUrl(service.dashboardUrl),
    suspended: service.suspended === "suspended",
  };
}

function parseRenderDeploy(value: unknown): RenderDeploy | null {
  const outer = record(value);
  const deploy = record(outer?.deploy) ?? outer;
  const status = text(deploy?.status);

  if (!deploy || status === null) {
    return null;
  }

  const commit = record(deploy.commit);

  return {
    status,
    commitId: text(commit?.id),
    commitMessage: text(commit?.message),
    createdAt: text(deploy.createdAt),
    finishedAt: text(deploy.finishedAt),
  };
}

/** The deploys list, newest first as the API returns it; `null` if the answer is not a list. Items that do not parse are skipped. */
export function parseRenderDeploys(value: unknown): ReadonlyArray<RenderDeploy> | null {
  if (!Array.isArray(value)) {
    return null;
  }

  return value.map(parseRenderDeploy).filter((deploy): deploy is RenderDeploy => deploy !== null);
}

/** Where a deploy status word puts the service, for display. An unknown word is shown as it is. */
export function deployState(status: string): "live" | "deploying" | "failed" | "other" {
  if (status === "live") {
    return "live";
  }
  if (status === "created" || status.endsWith("_in_progress")) {
    return "deploying";
  }
  if (status === "canceled" || status.endsWith("_failed")) {
    return "failed";
  }

  return "other";
}

const REGIONS: Readonly<Record<string, string>> = {
  frankfurt: "Frankfurt, Germany",
  oregon: "Oregon, USA (west)",
  ohio: "Ohio, USA (east)",
  virginia: "Virginia, USA (east)",
  singapore: "Singapore",
};

/** "frankfurt" → "Frankfurt, Germany"; a region this list does not know is shown as Render writes it. */
export const regionLabel = (region: string): string => REGIONS[region] ?? region;
