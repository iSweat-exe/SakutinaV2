"use client";

import { useState } from "react";

/** Members counted for the community quest: the first 50 fully, the next 450 by half, never under 5. */
const countedFor = (humans: number) => Math.max(5, Math.min(humans, 50) + Math.floor(Math.max(0, Math.min(humans, 500) - 50) / 2));

export function GoalCalculator() {
  const [humans, setHumans] = useState(120);

  return (
    <div className="calc">
      <label htmlFor="hm">
        <span>Human members on your server</span>
        <span className="mono">{humans}</span>
      </label>
      <input id="hm" type="range" min={1} max={500} value={humans} onChange={(event) => setHumans(Number(event.target.value))} />
      <div className="res" aria-live="polite">
        <b>{countedFor(humans)}</b>
        <span>members counted for the community goal</span>
      </div>
    </div>
  );
}
