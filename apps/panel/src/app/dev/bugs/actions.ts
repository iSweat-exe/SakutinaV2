"use server";

import { PanelDataError, PanelForbiddenError } from "@/lib/panel-db/errors";
import type { BugReports } from "@/lib/panel-db/developer/bugs-schema";
import { setDevBugStatus } from "@/lib/panel-db/developer/developer";

export type BugActionResult =
  Readonly<{ ok: true; bugs: BugReports }> | Readonly<{ ok: false; error: "forbidden" | "invalid" | "unavailable" }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Opens or resolves a bug report. The database checks the caller is a bot developer and journals the change. */
export async function changeBugStatus(id: string, status: "open" | "resolved"): Promise<BugActionResult> {
  if (typeof id !== "string" || !UUID.test(id) || (status !== "open" && status !== "resolved")) {
    return { ok: false, error: "invalid" };
  }

  try {
    return { ok: true, bugs: await setDevBugStatus(id, status) };
  } catch (error) {
    if (error instanceof PanelForbiddenError) {
      return { ok: false, error: "forbidden" };
    }

    return {
      ok: false,
      error: error instanceof PanelDataError && /unknown bug report|invalid/.test(error.message) ? "invalid" : "unavailable",
    };
  }
}
