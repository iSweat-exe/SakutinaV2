"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Button } from "./primitives";

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/**
 * Scrim plus a centered surface (a bottom sheet on mobile). Focus is trapped inside, Esc and a click on the scrim close
 * it, and focus returns to what opened it. Render it conditionally or pass `open`.
 */
export function Modal({
  open,
  onClose,
  title,
  description,
  wide,
  actions,
  children,
}: Readonly<{
  open: boolean;
  onClose: () => void;
  title: string;
  description?: string;
  wide?: boolean;
  actions?: ReactNode;
  children?: ReactNode;
}>) {
  if (!open) return null;
  return (
    <ModalBody onClose={onClose} title={title} description={description} wide={wide} actions={actions}>
      {children}
    </ModalBody>
  );
}

/**
 * What every dialog needs: focus moves inside and is trapped, the page behind stops scrolling, Esc closes and focus
 * returns to what opened it. Put `dialog` on the surface and `onKeyDown` on it or on an ancestor.
 */
export function useDialog(onClose: () => void) {
  const dialog = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);

  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    // Without preventScroll, a first button at the end of a long body opens the dialog scrolled down.
    (el.querySelector<HTMLElement>("[data-autofocus]") ?? el.querySelector<HTMLElement>(FOCUSABLE) ?? el).focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = previousOverflow;
      opener?.focus();
    };
  }, []);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") {
      e.stopPropagation();
      close.current();
      return;
    }
    if (e.key !== "Tab" || !dialog.current) return;
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      e.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return { dialog, onKeyDown };
}

function ModalBody({
  onClose,
  title,
  description,
  wide,
  actions,
  children,
}: Readonly<{ onClose: () => void; title: string; description?: string; wide?: boolean; actions?: ReactNode; children?: ReactNode }>) {
  const { dialog, onKeyDown } = useDialog(onClose);

  return (
    <div className="ov center" onKeyDown={onKeyDown} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialog} className={`dlg${wide ? " wide" : ""}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <h2>{title}</h2>
        {description && <p>{description}</p>}
        {children && <div className="body">{children}</div>}
        {actions && <div className="acts">{actions}</div>}
      </div>
    </div>
  );
}

/** Yes/no on a destructive or irreversible action; the confirm button is `data-autofocus` unless it is dangerous. */
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  danger,
  busy,
  onConfirm,
  onClose,
}: Readonly<{
  open: boolean;
  title: string;
  description?: string;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}>) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      actions={
        <>
          <Button variant="quiet" onClick={onClose} data-autofocus={danger ? "" : undefined}>
            Cancel
          </Button>
          <Button variant={danger ? "danger" : "primary"} busy={busy} onClick={onConfirm} data-autofocus={danger ? undefined : ""}>
            {confirmLabel}
          </Button>
        </>
      }
    />
  );
}
