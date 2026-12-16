import { useEffect, useState } from "react";

import { connect, isPick, type GuildPick, type Session } from "@/shared/net/discord.ts";
import { GuildPicker } from "./guild-picker.tsx";
import { Loading } from "./loading.tsx";
import { ModeRoot } from "./mode-root.tsx";

// The client id is public; the secret never reaches the browser.
const CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;

/** Signs the player in with Discord, then hands over to the mode menu. */
export function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [pick, setPick] = useState<GuildPick | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!CLIENT_ID) {
      setError("VITE_DISCORD_CLIENT_ID n'est pas défini.");

      return;
    }

    connect(CLIENT_ID).then(
      (connected) => (isPick(connected) ? setPick(connected) : setSession(connected)),
      (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)),
    );
  }, []);

  if (error)
    return (
      <p role="alert" style={{ color: "#fff", padding: 24 }}>
        {error}
      </p>
    );
  if (pick && !session) return <GuildPicker pick={pick} onLinked={setSession} />;
  if (!session) return <Loading />;

  return <ModeRoot session={session} />;
}
