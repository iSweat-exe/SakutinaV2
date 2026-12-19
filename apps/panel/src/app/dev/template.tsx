import type { ReactNode } from "react";

/** Re-mounted on every navigation inside the shell: a short fade replaces the hard swap of the content. */
export default function Template({ children }: Readonly<{ children: ReactNode }>) {
  return <div className="page-enter">{children}</div>;
}
