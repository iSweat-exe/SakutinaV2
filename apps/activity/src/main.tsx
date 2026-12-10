import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { connect, type Session } from "./discord.ts";

// Le Client ID est public ; le secret n'est jamais dans le navigateur.
const CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!CLIENT_ID) {
      setError("VITE_DISCORD_CLIENT_ID n'est pas défini.");
      return;
    }

    connect(CLIENT_ID).then(setSession, (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason)));
  }, []);

  if (error) return <p role="alert">{error}</p>;
  if (!session) return <p>Connexion à Discord…</p>;

  return <p>Connecté en tant que {session.username}. La table arrive.</p>;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
