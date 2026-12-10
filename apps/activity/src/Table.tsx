import { useState } from "react";

import type { CardView, SeatView, TableView } from "@sakutina/activity-protocol";
import type { Connection } from "./socket.ts";
import { errors, outcomes, statuses, text } from "./messages.ts";

const RED = new Set(["♥", "♦"]);

function Card({ card }: { card: CardView }) {
  if (!card) return <span className="card card-hidden" aria-label="Carte cachée" />;

  return (
    <span className={`card${RED.has(card.suit) ? " card-red" : ""}`}>
      {card.rank}
      <small>{card.suit}</small>
    </span>
  );
}

function Hand({ cards }: { cards: readonly CardView[] }) {
  return <div className="hand">{cards.map((card, index) => <Card key={index} card={card} />)}</div>;
}

function Seat({ seat, table }: { seat: SeatView; table: TableView }) {
  const mine = seat.memberId === table.you;
  const active = table.turn === seat.memberId;
  const net = seat.net === null ? null : seat.net > 0 ? `+${seat.net}` : String(seat.net);

  return (
    <section className={`seat${mine ? " seat-mine" : ""}${active ? " seat-active" : ""}`}>
      <header>
        <strong>{seat.name}</strong>
        {seat.total !== null && <span className="total">{text.total(seat.total)}</span>}
      </header>
      <Hand cards={seat.hand} />
      <footer>
        {seat.bet > 0 && <span>{seat.bet} pièces</span>}
        <span className="status">{seat.outcome ? `${outcomes[seat.outcome]}${net ? ` (${net})` : ""}` : statuses[seat.status]}</span>
      </footer>
    </section>
  );
}

function Controls({ table, send }: Pick<Connection, "send"> & { table: TableView }) {
  const [amount, setAmount] = useState(table.limits.min);
  const me = table.seats.find((seat) => seat.memberId === table.you);
  const myTurn = table.turn === table.you;
  const canDouble = myTurn && me?.hand.length === 2 && (table.balance ?? 0) >= me.bet;

  if (!me) {
    return table.phase === "betting" ? (
      <button onClick={() => send({ type: "sit" })}>{text.sit}</button>
    ) : (
      <p className="hint">{text.spectating}</p>
    );
  }

  if (table.phase === "betting") {
    return me.status === "ready" ? (
      <div className="controls">
        <p className="hint">{text.waitingBets}</p>
        <button className="secondary" onClick={() => send({ type: "leave" })}>{text.leave}</button>
      </div>
    ) : (
      <form className="controls" onSubmit={(event) => { event.preventDefault(); send({ type: "bet", amount }); }}>
        <label>
          {text.betAmount}
          <input type="number" min={table.limits.min} max={table.limits.max} step={10} value={amount} onChange={(event) => setAmount(Number(event.target.value))} />
        </label>
        <button type="submit">{text.bet}</button>
        <button type="button" className="secondary" onClick={() => send({ type: "leave" })}>{text.leave}</button>
      </form>
    );
  }

  if (table.phase === "playing") {
    return myTurn ? (
      <div className="controls">
        <button onClick={() => send({ type: "hit" })}>{text.hit}</button>
        <button onClick={() => send({ type: "stand" })}>{text.stand}</button>
        <button disabled={!canDouble} onClick={() => send({ type: "double" })}>{text.double}</button>
      </div>
    ) : (
      <p className="hint">{table.turn ? text.turnOf(table.seats.find((seat) => seat.memberId === table.turn)?.name ?? "") : ""}</p>
    );
  }

  return null;
}

export function Table({ connection }: { connection: Connection }) {
  const { table, error, online, send } = connection;

  if (!table) return <p className="hint">{text.connecting}</p>;

  return (
    <main className="table">
      <header className="bar">
        <h1>{text.title}</h1>
        <span>{text.wallet} : {table.balance ?? "—"}</span>
      </header>
      {!online && <p role="status" className="hint">{text.reconnecting}</p>}
      <section className="dealer">
        <h2>{text.dealer}{table.dealerTotal !== null && <span className="total">{text.total(table.dealerTotal)}</span>}</h2>
        <Hand cards={table.dealer} />
      </section>
      <div className="seats">
        {table.seats.length === 0 ? <p className="hint">{text.empty}</p> : table.seats.map((seat) => <Seat key={seat.memberId} seat={seat} table={table} />)}
      </div>
      <Controls table={table} send={send} />
      {error && <p role="alert" className="error">{errors[error]}</p>}
    </main>
  );
}
