const HOLD_MS = 900;
const HINT_MS = 1600;
const ARMED_MS = 4000;

type Held = HTMLElement & { disabled?: boolean; dataset: DOMStringMap };

const targetOf = (event: Event): Held | null => {
  const node = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-hold]") : null;
  const button = node as Held | null;
  return button && button.dataset.hold && !button.disabled ? button : null;
};

/**
 * Press and hold to confirm: a button carrying `data-hold="Hold to delete"` only receives its click after being held
 * (pointer or Enter/Space). A short press shows the hint. Assistive technologies, which send a click without a pointer,
 * activate it twice instead. Installed once, on `window` in capture phase, so it runs before React's own listeners.
 */
export function installHoldToConfirm(): () => void {
  let current: Held | null = null;
  let timer = 0;
  let armed: Held | null = null;
  let armedTimer = 0;
  const confirmed = new WeakSet<Held>();
  const heldAt = new WeakMap<Held, number>();

  const hint = (button: Held, text: string) => {
    const host = button.closest(".app") ?? document.body;
    host.querySelectorAll(".holdtip").forEach((node) => node.remove());
    const tip = document.createElement("span");
    tip.className = "holdtip";
    tip.setAttribute("role", "status");
    tip.textContent = text;
    host.appendChild(tip);
    const box = button.getBoundingClientRect();
    const width = tip.offsetWidth;
    tip.style.left = `${Math.max(8, Math.min(window.innerWidth - width - 8, box.left + box.width / 2 - width / 2))}px`;
    tip.style.top = `${box.top > 44 ? box.top - 36 : box.bottom + 8}px`;
    window.setTimeout(() => tip.remove(), HINT_MS);
  };

  const fire = (button: Held) => {
    confirmed.add(button);
    button.click();
  };

  const stop = (withHint: boolean) => {
    if (!current) return;
    window.clearTimeout(timer);
    current.removeAttribute("data-holding");
    if (withHint) hint(current, current.dataset.hold ?? "");
    current = null;
  };

  const start = (button: Held) => {
    stop(false);
    current = button;
    heldAt.set(button, Date.now());
    button.setAttribute("data-holding", "");
    timer = window.setTimeout(() => {
      current = null;
      button.removeAttribute("data-holding");
      if (button.isConnected) fire(button);
    }, HOLD_MS);
  };

  const isKey = (event: KeyboardEvent) => event.key === "Enter" || event.key === " ";

  const onPointerDown = (event: PointerEvent) => {
    const button = targetOf(event);
    if (button && event.button === 0) start(button);
  };
  const onPointerUp = () => stop(true);
  const onPointerCancel = () => stop(false);
  const onPointerMove = (event: PointerEvent) => {
    if (!current) return;
    const box = current.getBoundingClientRect();
    const { clientX: x, clientY: y } = event;
    if (x < box.left - 8 || x > box.right + 8 || y < box.top - 8 || y > box.bottom + 8) stop(false);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const button = targetOf(event);
    if (!button || !isKey(event)) return;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat) start(button);
  };
  const onKeyUp = (event: KeyboardEvent) => {
    if (!current || !isKey(event)) return;
    event.preventDefault();
    stop(true);
  };
  const onContextMenu = (event: Event) => {
    if (targetOf(event)) event.preventDefault();
  };
  const onClick = (event: MouseEvent) => {
    const button = targetOf(event);
    if (!button) return;
    if (confirmed.delete(button)) return;
    const assistive = event.detail === 0 && Date.now() - (heldAt.get(button) ?? 0) > 1500;
    if (assistive && armed === button) {
      // The second activation goes through as is: `click()` from inside a click handler would be ignored.
      window.clearTimeout(armedTimer);
      armed = null;
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (!assistive) return;
    window.clearTimeout(armedTimer);
    armed = button;
    hint(button, "Activate again to confirm");
    armedTimer = window.setTimeout(() => {
      armed = null;
    }, ARMED_MS);
  };

  const events = [
    ["pointerdown", onPointerDown],
    ["pointerup", onPointerUp],
    ["pointercancel", onPointerCancel],
    ["pointermove", onPointerMove],
    ["keydown", onKeyDown],
    ["keyup", onKeyUp],
    ["contextmenu", onContextMenu],
    ["click", onClick],
  ] as const;
  for (const [type, listener] of events) window.addEventListener(type, listener as EventListener, true);

  return () => {
    stop(false);
    window.clearTimeout(armedTimer);
    for (const [type, listener] of events) window.removeEventListener(type, listener as EventListener, true);
  };
}
