"use client";

import { useState } from "react";
import { useAppUpdate } from "@/lib/hooks/useAppUpdate";

// "New version ready · Update": a glass card at the top of the screen once a new version of the app
// has downloaded in the background. Update reloads straight into it, keeping the screen you're on
// (a sheet's ?log= included); Later hides it until the next launch, when the new version starts by
// itself anyway. It never blocks: everything around it stays tappable, so it can wait mid-set.
export function UpdatePrompt() {
  const { ready, update } = useAppUpdate();
  // Throwaway UI state: hidden for now. Never stored.
  const [later, setLater] = useState(false);
  const [updating, setUpdating] = useState(false);
  if (!ready || later) return null;

  return (
    <div
      role="status"
      className="glass fixed inset-x-4 top-[max(1rem,env(safe-area-inset-top))] z-50 mx-auto flex max-w-md items-center gap-3 rounded-card py-3 pr-3 pl-5 motion-safe:animate-drop-in"
    >
      <p className="min-w-0 flex-1">
        <span className="block font-semibold text-ink">New version ready</span>
        <span className="block text-sm text-body">Update to see what&apos;s new.</span>
      </p>
      <button
        type="button"
        onClick={() => setLater(true)}
        className="min-h-11 shrink-0 touch-manipulation rounded-pill px-3 text-sm font-semibold text-body [-webkit-tap-highlight-color:transparent] active:text-ink"
      >
        Later
      </button>
      <button
        type="button"
        disabled={updating}
        onClick={() => {
          setUpdating(true);
          update();
        }}
        className="min-h-11 shrink-0 touch-manipulation rounded-pill bg-primary px-5 font-bold text-on-primary [-webkit-tap-highlight-color:transparent] active:bg-primary-active"
      >
        {updating ? "Updating…" : "Update"}
      </button>
    </div>
  );
}
