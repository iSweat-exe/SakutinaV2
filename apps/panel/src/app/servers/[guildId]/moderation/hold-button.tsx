"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

/** How long the button has to be held. The CSS fill on `[data-holding]` lasts the same. */
const HOLD_MS = 900;
const TIP_MS = 1_600;
/** A second activation from assistive technology is accepted within this delay. */
const ARMED_MS = 4_000;

/**
 * A destructive action confirmed by holding the button (pointer, Enter or Space). Letting go early shows the hint; a
 * click with neither pointer nor key (assistive technology) asks for a second activation instead.
 */
export function HoldButton({
  hint,
  onConfirm,
  children,
  ...rest
}: Readonly<Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & { hint: string; onConfirm: () => void; children: ReactNode }>) {
  const button = useRef<HTMLButtonElement>(null);
  const timer = useRef<number | null>(null);
  const armed = useRef(0);
  const [holding, setHolding] = useState(false);
  const [tip, setTip] = useState<Readonly<{ text: string; x: number; y: number }> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
    },
    [],
  );

  useEffect(() => {
    if (!tip) return;

    const hide = window.setTimeout(() => setTip(null), TIP_MS);

    return () => window.clearTimeout(hide);
  }, [tip]);

  const showTip = (text: string) => {
    const box = button.current?.getBoundingClientRect();

    if (box) setTip({ text, x: box.left + box.width / 2, y: box.top - 8 });
  };

  const start = () => {
    if (rest.disabled || timer.current !== null) return;

    setTip(null);
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setHolding(false);
      onConfirm();
    }, HOLD_MS);
  };

  const stop = () => {
    if (timer.current === null) return;

    window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
    showTip(hint);
  };

  const key = (event: KeyboardEvent) => event.key === "Enter" || event.key === " ";

  return (
    <>
      <button
        {...rest}
        ref={button}
        type="button"
        data-hold={hint}
        data-holding={holding ? "" : undefined}
        onPointerDown={(event) => event.button === 0 && start()}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onContextMenu={(event) => event.preventDefault()}
        onKeyDown={(event) => {
          if (!key(event)) return;
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) start();
        }}
        onKeyUp={(event) => {
          if (!key(event)) return;
          event.preventDefault();
          stop();
        }}
        onClick={(event) => {
          event.preventDefault();

          // A pointer or a key has its own path above; `detail` is 0 only for a synthetic activation.
          if (event.detail !== 0) return;

          if (event.timeStamp - armed.current < ARMED_MS) {
            armed.current = 0;
            onConfirm();
          } else {
            armed.current = event.timeStamp;
            showTip("Activate again to confirm");
          }
        }}
      >
        {children}
      </button>
      {tip && (
        <span className="holdtip" role="status" style={{ left: tip.x, top: tip.y }}>
          {tip.text}
        </span>
      )}
    </>
  );
}
