import type { Metadata } from "next";
import { Landing } from "@/components/public/landing";
import { botInviteUrl } from "@/lib/discord-guilds";

export const metadata: Metadata = {
  title: { absolute: "Sakutina — Discord bot with a web panel" },
  description:
    "Sakutina stops a compromised admin or bot, puts your channels and roles back, and runs the rest of your Discord server from one web panel.",
};

/** Public: the landing page needs no session. */
export default function HomePage() {
  return <Landing invite={botInviteUrl()} />;
}
