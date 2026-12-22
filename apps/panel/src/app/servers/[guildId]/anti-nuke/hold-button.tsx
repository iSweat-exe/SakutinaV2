"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

const HOLD_MS = 900;
const HINT_MS = 1600;
/** How far the pointer may drift off the button before the press is given up. */
const SLACK = 8;

/** A destructive action that only fires when the button is kept pressed; a short click explains it instead. */
export function HoldButton({
  className,
  hint,
  disabled,
  onHeld,
  children,
}: Readonly<{ className: string; hint: string; disabled?: boolean; onHeld: () => void; children: ReactNode }>) {
  const [holding, setHolding] = useState(false);
  const [tip, setTip] = useState<{ x: number; y: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const tipTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(
    () => () => {
      clearTimeout(timer.current);
      clearTimeout(tipTimer.current);
    },
    [],
  );

  const stop = () => {
    clearTimeout(timer.current);
    timer.current = undefined;
    setHolding(false);
  };

  const start = () => {
    if (disabled || timer.current) return;
    setHolding(true);
    setTip(null);
    timer.current = setTimeout(() => {
      stop();
      onHeld();
    }, HOLD_MS);
  };

  const release = (button: HTMLButtonElement) => {
    if (!timer.current) return;
    stop();
    const box = button.getBoundingClientRect();
    setTip({ x: box.left + box.width / 2, y: box.top - 8 });
    clearTimeout(tipTimer.current);
    tipTimer.current = setTimeout(() => setTip(null), HINT_MS);
  };

  const move = (event: PointerEvent<HTMLButtonElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const out =
      event.clientX < box.left - SLACK ||
      event.clientX > box.right + SLACK ||
      event.clientY < box.top - SLACK ||
      event.clientY > box.bottom + SLACK;
    if (out) stop();
  };

  const key = (event: KeyboardEvent<HTMLButtonElement>) => event.key === "Enter" || event.key === " ";

  return (
    <>
      <button
        type="button"
        className={`${className} hold`}
        disabled={disabled}
        data-holding={holding || undefined}
        aria-description={hint}
        onPointerDown={(event) => event.button === 0 && start()}
        onPointerUp={(event) => release(event.currentTarget)}
        onPointerMove={move}
        onPointerCancel={stop}
        onKeyDown={(event) => {
          if (!key(event)) return;
          event.preventDefault();
          if (!event.repeat) start();
        }}
        onKeyUp={(event) => {
          if (key(event)) release(event.currentTarget);
        }}
        onBlur={stop}
        onContextMenu={(event) => event.preventDefault()}
      >
        {children}
      </button>
      {tip && (
        <span className="holdtip" role="status" style={{ left: tip.x, top: tip.y }}>
          {hint}
        </span>
      )}
    </>
  );
}
