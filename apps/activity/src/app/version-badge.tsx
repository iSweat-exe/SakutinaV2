import { useEffect, useState } from "react";

import { buildLabel, fetchBuildInfo, type BuildInfo } from "@/shared/net/build-info.ts";

/** Release and commit in the bottom-right corner: faint, never in the way (it ignores the pointer). */
export function VersionBadge() {
  const [info, setInfo] = useState<BuildInfo | null>(null);

  useEffect(() => {
    let alive = true;

    void fetchBuildInfo().then((value) => {
      if (alive) setInfo(value);
    });

    return () => {
      alive = false;
    };
  }, []);

  return <div className="version-badge">{buildLabel(info)}</div>;
}
