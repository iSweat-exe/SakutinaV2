import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";

import { connect, type Session } from "./discord.ts";
import { text } from "./messages.ts";
import { useTable } from "./socket.ts";
import { Table } from "./Table.tsx";
import "./styles.css";

// Le Client ID est public ; le secret n'est jamais dans le navigateur.
const CLIENT_ID = import.meta.env.VITE_DISCORD_CLIENT_ID as string | undefined;

function Game({ session }: { session: Session }) {
  return <Table connection={useTable(session.token)} />;
}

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
  if (!session) return <p>{text.connecting}</p>;

  return <Game session={session} />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
