"use client";

import { useEffect } from "react";

// Long enough to notice a mistaken swipe and take it back, short enough to be gone before the
// next set.
const SHOW_MS = 5000;

// "Set deleted · Undo", just above the Log button after a swipe-delete. Swiping is the one quick
// way to lose a set, so it gets a way back. It covers nothing but itself and leaves by itself;
// the deleted set lives only in the caller's state until then — nothing is stored. A small glass pill,
// like the tab bar it floats over.
export function Snackbar({
  message,
  action,
  onAction,
  onDone,
}: {
  message: string;
  action: string;
  onAction: () => void;
  onDone: () => void;
}) {
  useEffect(() => {
    const timeout = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(timeout);
  }, [onDone]);

  return (
    <div
      role="status"
      className="glass flex min-h-14 items-center justify-between gap-4 rounded-pill pr-2 pl-6 motion-safe:animate-sheet-in"
    >
      <p className="font-semibold text-ink">{message}</p>
      <button
        type="button"
        onClick={onAction}
        className="min-h-11 touch-manipulation rounded-pill px-4 font-bold text-primary [-webkit-tap-highlight-color:transparent] active:bg-line"
      >
        {action}
      </button>
    </div>
  );
}
