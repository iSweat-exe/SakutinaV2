import { useState, type CSSProperties } from "react";

import { colorOf, initialOf } from "@/shared/lib/colors.ts";
import { useSkin } from "@/shared/lib/looks.tsx";

/** Discord profile picture relayed by the server; renders nothing once it failed to load, so the caller's fallback shows. */
export function Photo({ id, className = "avimg", onFail }: { id: string; className?: string; onFail?: () => void }) {
  const [failed, setFailed] = useState(false);

  if (failed) return null;

  return (
    <img
      className={className}
      src={`/api/activity/avatar/${id}`}
      alt=""
      draggable={false}
      onError={() => {
        setFailed(true);
        onFail?.();
      }}
    />
  );
}

export function Avatar({
  id,
  name,
  size,
  font,
  style,
  className = "",
}: {
  id: string;
  name: string;
  size: number;
  font: number;
  style?: CSSProperties;
  className?: string;
}) {
  return (
    <div className={`av ${className}`} style={{ width: size, height: size, fontSize: font, background: colorOf(id), ...style }}>
      {initialOf(name)}
      <Photo id={id} />
    </div>
  );
}

/** An avatar inside a cosmetic frame (`ringav`); without a frame it is the plain avatar. */
export function FramedAvatar({
  id,
  name,
  size,
  font,
  frame,
  ring,
}: {
  id: string;
  name: string;
  size: number;
  font: number;
  frame: Readonly<{ bg?: string; sh?: string }> | null;
  ring: number;
}) {
  if (!frame) return <Avatar id={id} name={name} size={size} font={font} />;

  return (
    <div className="ringav" style={{ width: ring, height: ring, background: frame.bg, boxShadow: frame.sh, flex: "none" }}>
      <Avatar id={id} name={name} size={size} font={font} />
    </div>
  );
}

/** The avatar of a player in a game, inside the cosmetic frame that player wears. */
export function PlayerAvatar({
  id,
  name,
  size,
  font,
  style,
}: {
  id: string;
  name: string;
  size: number;
  font: number;
  style?: CSSProperties;
}) {
  const { frame } = useSkin(id);

  if (!frame) return <Avatar id={id} name={name} size={size} font={font} style={style} />;

  return (
    <div className="ringav" style={{ width: size + 8, height: size + 8, background: frame.bg, boxShadow: frame.sh, flex: "none" }}>
      <Avatar id={id} name={name} size={size} font={font} style={style} />
    </div>
  );
}
