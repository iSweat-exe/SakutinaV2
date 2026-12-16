import { useCallback, useEffect, useRef, useState } from "react";

import { keepNewestBalance } from "@/shared/lib/balance.ts";
import type {
  ClientMessage,
  DiceView,
  ErrorCode,
  HallView,
  PokerView,
  Reaction,
  RouletteView,
  ServerMessage,
  SlotsView,
  SnakeView,
  TableView,
} from "@sakutina/activity-protocol";

export type FloatingReaction = Readonly<{ id: number; memberId: string; emoji: Reaction }>;

export type Connection = Readonly<{
  table: TableView | null;
  /** When `table` was received: the server's `remainingMs` are relative to that instant. */
  tableAt: number;
  hall: HallView | null;
  hallAt: number;
  roulette: RouletteView | null;
  rouletteAt: number;
  slots: SlotsView | null;
  slotsAt: number;
  snake: SnakeView | null;
  dice: DiceView | null;
  diceAt: number;
  poker: PokerView | null;
  pokerAt: number;
  error: ErrorCode | null;
  /** When `error` was received, to tell a fresh refusal from one the screen already showed. */
  errorAt: number;
  /** Shop items this player owns (`slot:id`), pushed by the server. */
  owned: readonly string[];
  /** What each connected member wears (`slot` -> item id), as the server accepted it. */
  looks: Readonly<Record<string, Readonly<Record<string, string>>>>;
  online: boolean;
  reactions: readonly FloatingReaction[];
  send: (message: ClientMessage) => void;
}>;

const REACTION_MS = 1_750;

/**
 * The server is the only judge: this hook sends intents and shows the latest views it received. It reconnects on its
 * own with a growing delay, and the views refresh with the first messages after a reconnect.
 */
export function useGame(token: string): Connection {
  const [table, setTable] = useState<TableView | null>(null);
  const [tableAt, setTableAt] = useState(0);
  const [hall, setHall] = useState<HallView | null>(null);
  const [hallAt, setHallAt] = useState(0);
  const [roulette, setRoulette] = useState<RouletteView | null>(null);
  const [rouletteAt, setRouletteAt] = useState(0);
  const [slots, setSlots] = useState<SlotsView | null>(null);
  const [slotsAt, setSlotsAt] = useState(0);
  const [snake, setSnake] = useState<SnakeView | null>(null);
  const [dice, setDice] = useState<DiceView | null>(null);
  const [diceAt, setDiceAt] = useState(0);
  const [poker, setPoker] = useState<PokerView | null>(null);
  const [pokerAt, setPokerAt] = useState(0);
  const [error, setError] = useState<ErrorCode | null>(null);
  const [errorAt, setErrorAt] = useState(0);
  const [owned, setOwned] = useState<readonly string[]>([]);
  const [looks, setLooks] = useState<Readonly<Record<string, Readonly<Record<string, string>>>>>({});
  const [online, setOnline] = useState(false);
  const [reactions, setReactions] = useState<readonly FloatingReaction[]>([]);
  const socket = useRef<WebSocket | null>(null);
  const reactionId = useRef(0);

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
          setTableAt(Date.now());
          setError(null);
        } else if (message.type === "hall") {
          setHall(message.hall);
          setHallAt(Date.now());
        } else if (message.type === "roulette") {
          setRoulette(message.roulette);
          setRouletteAt(Date.now());
        } else if (message.type === "slots") {
          setSlots((shown) => keepNewestBalance(shown, message.slots));
          setSlotsAt(Date.now());
        } else if (message.type === "snake") {
          setSnake(message.snake);
        } else if (message.type === "dice") {
          setDice(message.dice);
          setDiceAt(Date.now());
        } else if (message.type === "poker") {
          setPoker(message.poker);
          setPokerAt(Date.now());
        } else if (message.type === "cosmetics") {
          setOwned(message.owned);
        } else if (message.type === "looks") {
          setLooks(message.looks);
        } else if (message.type === "react") {
          const id = ++reactionId.current;

          setReactions((current) => [...current, { id, memberId: message.memberId, emoji: message.emoji }]);
          setTimeout(() => setReactions((current) => current.filter((reaction) => reaction.id !== id)), REACTION_MS);
        } else {
          setError(message.code);
          setErrorAt(Date.now());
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

  return {
    table,
    tableAt,
    hall,
    hallAt,
    roulette,
    rouletteAt,
    slots,
    slotsAt,
    snake,
    dice,
    diceAt,
    poker,
    pokerAt,
    error,
    errorAt,
    owned,
    looks,
    online,
    reactions,
    send,
  };
}
