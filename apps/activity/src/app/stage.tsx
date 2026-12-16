import { useEffect, useState, type ReactNode } from "react";

import { VersionBadge } from "./version-badge.tsx";

const WIDTH = 1280;
const HEIGHT = 720;

/**
 * The design is drawn at 1280×720; the Activity window has any size. The whole scene is scaled to fit, never
 * stretched, so every pixel measure of the design stays true.
 */
export function Stage({ children }: { children: ReactNode }) {
  const [scale, setScale] = useState(() => Math.min(innerWidth / WIDTH, innerHeight / HEIGHT));

  useEffect(() => {
    const update = () => setScale(Math.min(innerWidth / WIDTH, innerHeight / HEIGHT));

    addEventListener("resize", update);

    return () => removeEventListener("resize", update);
  }, []);

  return (
    <div className="stage-wrap">
      <div className="stage" style={{ width: WIDTH, height: HEIGHT, transform: `translate(-50%, -50%) scale(${scale})` }}>
        {children}
        <VersionBadge />
      </div>
    </div>
  );
}
