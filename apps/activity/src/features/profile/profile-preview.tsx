import type { HallView } from "@sakutina/activity-protocol";
import { chipRing } from "@/shared/lib/colors.ts";
import { fmt, percentOf } from "@/shared/lib/format.ts";
import { Avatar } from "@/shared/ui/avatar.tsx";
import { LevelTag } from "@/shared/ui/level-badge.tsx";
import { find, type Equipped } from "@/shared/lib/cosmetics.ts";

type Props = Readonly<{ hall: HallView; name: string; equipped: Equipped; flash: number }>;

/** Left panel: the player's avatar in its frame, level, and a live preview of the table with the chosen skins. */
export function ProfilePreview({ hall, name, equipped, flash }: Props) {
  const frame = find("frames", equipped.frames);
  const back = find("backs", equipped.backs);
  const chip = find("chips", equipped.chips);
  const felt = find("felt", equipped.felt);
  const ring = chipRing(chip.c ?? "#ff4f8b");

  return (
    <div
      className="panel"
      style={{
        position: "absolute",
        left: 28,
        top: 86,
        width: 380,
        height: 610,
        padding: 24,
        zIndex: 10,
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        gap: 14,
      }}
    >
      <div style={{ position: "relative", width: 152, height: 152, display: "grid", placeItems: "center" }}>
        <div className="ringav" style={{ width: 152, height: 152, background: frame.bg, boxShadow: frame.sh }}>
          <Avatar id={hall.you} name={name} size={128} font={64} />
        </div>
      </div>
      <div className="dsp" style={{ fontSize: 32, lineHeight: 1 }}>
        {name}
      </div>
      {hall.level && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, width: "100%" }}>
          <LevelTag level={hall.level.level} />
          <div className="xp" style={{ flex: 1 }}>
            <i style={{ width: `${percentOf(hall.level)}%` }} />
          </div>
          <span style={{ fontSize: 14, color: "var(--muted)" }}>
            {fmt(hall.level.into)} / {fmt(hall.level.needed)}
          </span>
        </div>
      )}
      <div
        style={{
          width: "100%",
          height: 230,
          marginTop: 8,
          borderRadius: 24,
          border: "4px solid var(--ink)",
          position: "relative",
          background: felt.bg,
          boxShadow: "inset 0 0 0 6px rgba(255,255,255,.14),inset 0 -22px 40px rgba(0,0,0,.22)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 26,
          transition: "background .3s",
        }}
      >
        <div
          className="pvcard"
          style={{ background: back.bg, boxShadow: "inset 0 0 0 5px #fffdf5,0 7px 0 rgba(23,11,56,.4)", transform: "rotate(-8deg)" }}
        />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", marginTop: 30 }}>
          <div className="pvchip" style={{ background: ring }}>
            <i style={{ background: chip.c }} />
          </div>
          <div className="pvchip" style={{ background: ring, marginTop: -44, transform: "translateX(8px)" }}>
            <i style={{ background: chip.c }} />
          </div>
        </div>
        {flash > 0 && <div key={flash} className="flash" />}
      </div>
      <span style={{ fontSize: 15, color: "var(--muted)", textAlign: "center" }}>
        Aperçu en direct sur la table. Visible sur ton écran uniquement.
      </span>
    </div>
  );
}
