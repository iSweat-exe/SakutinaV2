import type { ReactNode } from "react";

/** Drops from the top of the screen. `alert` is pink, the default is cyan. */
export function Toast({
  children,
  tone = "alert",
  role = "alert",
  size = 26,
}: {
  children: ReactNode;
  tone?: "alert" | "info";
  role?: "alert" | "status";
  size?: number;
}) {
  return (
    <div className="toast" style={tone === "alert" ? { background: "var(--p)", fontSize: size } : undefined} role={role}>
      {children}
    </div>
  );
}

/** Shown on every game screen while the socket is down. */
export function ConnectionToast({ online }: { online: boolean }) {
  if (online) return null;

  return (
    <Toast role="status" size={24}>
      Connexion perdue, reconnexion…
    </Toast>
  );
}
