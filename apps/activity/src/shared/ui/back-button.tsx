import { BackIcon } from "./icons.tsx";

/** The « Salon » button of every screen; `keep` stays clickable for a spectator. */
export function BackButton({
  onClick,
  label = "Salon",
  keep = true,
  size = "sm",
}: {
  onClick: () => void;
  label?: string;
  keep?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <button className={`btn btn-g${size === "sm" ? " sm" : ""}${keep ? " keep" : ""}`} onClick={onClick}>
      <BackIcon />
      {label}
    </button>
  );
}
