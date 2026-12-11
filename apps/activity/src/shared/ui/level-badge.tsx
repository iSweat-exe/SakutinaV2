import { percentOf } from "@/shared/lib/format.ts";

/** « Niv 7 » chip in the design's cyan. */
export function LevelTag({ level, size = 20 }: { level: number; size?: number }) {
  return (
    <div className="dsp level-tag" style={{ fontSize: size }}>
      Niv {level}
    </div>
  );
}

export function LevelBadge({ level, into, needed }: { level: number; into: number; needed: number }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <LevelTag level={level} />
      <div className="xp" style={{ width: 96 }}>
        <i style={{ width: `${percentOf({ into, needed })}%` }} />
      </div>
    </div>
  );
}
