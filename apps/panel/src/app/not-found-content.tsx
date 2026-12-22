"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/v2/icon";
import { GoBack } from "./go-back";

/** `guildId` of the address, when the broken link pointed inside a server. */
const guildOf = (pathname: string) => /^\/servers\/(\d{5,25})(\/|$)/.exec(pathname)?.[1] ?? null;

function Jump({ href, icon, label, note }: Readonly<{ href: string; icon: IconName; label: string; note: string }>) {
  return (
    <Link href={href} className="nfj">
      <span className="ti">
        <Icon name={icon} />
      </span>
      <span className="grow">
        {label}
        <small>{note}</small>
      </span>
      <Icon name="right" />
    </Link>
  );
}

/** The address that failed, the way back, and two places to go. Reads the address: render it inside <Suspense>. */
export function NotFoundContent() {
  const pathname = usePathname();
  const guildId = guildOf(pathname);
  const dashboard = guildId ? `/servers/${guildId}/dashboard` : null;

  return (
    <>
      <div className="nfr" style={{ ["--d" as string]: "90ms" }}>
        <h1>This page doesn’t exist</h1>
        <p className="nfsub">The link may be old, or the page may have moved. Nothing is wrong with your servers or your bot.</p>
        <span className="nfpath">
          <Icon name="link" />
          <span>{pathname}</span>
        </span>
      </div>
      <div className="nfacts nfr" style={{ ["--d" as string]: "150ms" }}>
        <Link href={dashboard ?? "/servers"} className="btn">
          {dashboard ? "Back to dashboard" : "Back to your servers"}
          <Icon name="right" />
        </Link>
        <GoBack />
      </div>
      <nav className="nfjump nfr" style={{ ["--d" as string]: "210ms" }} aria-label="Pages you may be looking for">
        <div className="nfl">Or jump to</div>
        {dashboard && <Jump href={dashboard} icon="home" label="Dashboard" note="Activity, moderation and modules" />}
        <Jump href="/servers" icon="grid" label="All servers" note="Pick another server to manage" />
      </nav>
    </>
  );
}
