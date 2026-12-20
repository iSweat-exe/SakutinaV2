import { ICON_PATHS, type IconName } from "./icon-paths";

/** Renders every icon once as an SVG sprite; `<Icon>` then points at it with `<use>`. Mounted by `V2Root`. */
export function IconSprite() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true" focusable="false">
      <defs>
        {(Object.keys(ICON_PATHS) as IconName[]).map((name) => (
          <symbol key={name} id={`v2-i-${name}`} viewBox="0 0 24 24" dangerouslySetInnerHTML={{ __html: ICON_PATHS[name] }} />
        ))}
      </defs>
    </svg>
  );
}

export function Icon({ name, className, size }: Readonly<{ name: IconName; className?: string; size?: number }>) {
  return (
    <svg
      className={className ? `ic ${className}` : "ic"}
      style={size ? { width: size, height: size } : undefined}
      aria-hidden="true"
      focusable="false"
    >
      <use href={`#v2-i-${name}`} />
    </svg>
  );
}

export type { IconName };
