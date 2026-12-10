import { useCallback, useEffect, useRef, useState } from "react";

import type { ClientMessage, ErrorCode, ServerMessage, TableView } from "@sakutina/activity-protocol";

export type Connection = Readonly<{
  table: TableView | null;
  error: ErrorCode | null;
  online: boolean;
  send: (message: ClientMessage) => void;
}>;

/**
 * Connexion de jeu : le serveur est seul juge, ce crochet envoie des intentions et affiche la dernière vue reçue. Il se
 * reconnecte seul avec un délai croissant ; la table se remet à jour dès la première vue.
 */
export function useTable(token: string): Connection {
  const [table, setTable] = useState<TableView | null>(null);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [online, setOnline] = useState(false);
  const socket = useRef<WebSocket | null>(null);

  useEffect(() => {
    let closed = false;
    let attempt = 0;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const open = () => {
      const url = `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws?token=${encodeURIComponent(token)}`;
      const ws = new WebSocket(url);
      socket.current = ws;

      ws.onopen = () => {
        attempt = 0;
        setOnline(true);
      };
      ws.onmessage = (event) => {
        const message = JSON.parse(String(event.data)) as ServerMessage;

        if (message.type === "table") {
          setTable(message.table);
          setError(null);
        } else {
          setError(message.code);
        }
      };
      ws.onclose = () => {
        setOnline(false);

        if (!closed) {
          retry = setTimeout(open, Math.min(10_000, 500 * 2 ** attempt++));
        }
      };
    };

    open();

    return () => {
      closed = true;
      clearTimeout(retry);
      socket.current?.close();
    };
  }, [token]);

  const send = useCallback((message: ClientMessage) => {
    if (socket.current?.readyState === WebSocket.OPEN) {
      socket.current.send(JSON.stringify(message));
    }
  }, []);

  return { table, error, online, send };
}
