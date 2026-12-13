"use client";

import { useSearchParams } from "next/navigation";
import { useWobble } from "@/lib/hooks/useWobble";
import { HistoryExercises } from "./HistoryExercises";
import { HistorySessions } from "./HistorySessions";

type View = "sessions" | "exercises";

// The History tab: a Sessions | Exercises switch, then that view. Sessions answers "what did I do
// on Thursday", Exercises "what did I bench five weeks ago". The choice lives in `?view=`, replaced
// rather than pushed, so back from a lift's page or a summary returns to the same view.
export function HistoryScreen() {
  const view: View = useSearchParams().get("view") === "exercises" ? "exercises" : "sessions";
  const choose = (next: View) =>
    window.history.replaceState(null, "", next === "sessions" ? "/history" : "/history?view=exercises");
  const index = view === "sessions" ? 0 : 1;
  const bubble = useWobble(index);

  return (
    <>
      <div role="tablist" aria-label="History" className="relative mb-6 grid grid-cols-2 rounded-[1rem] bg-card p-1">
        {/* The same lime glass bubble as the tab bar, sliding to the chosen half with its stretch. */}
        <span
          aria-hidden
          className="absolute inset-y-1 left-1 w-[calc((100%-0.5rem)/2)] transition-transform duration-500 ease-[cubic-bezier(0.3,1.3,0.5,1)] motion-reduce:transition-none"
          style={{ transform: `translateX(${index * 100}%)` }}
        >
          <span ref={bubble} className="glass-bubble block h-full w-full rounded-control" />
        </span>
        {(["sessions", "exercises"] as const).map((option) => (
          <button
            key={option}
            type="button"
            role="tab"
            aria-selected={view === option}
            onClick={() => choose(option)}
            // Softly rounded; the chosen half sits in the bubble, in lime like the current tab.
            className={`relative h-10 touch-manipulation rounded-control text-base font-semibold transition-colors duration-300 [-webkit-tap-highlight-color:transparent] outline-none focus-visible:ring-2 focus-visible:ring-primary ${
              view === option ? "text-primary" : "text-body active:text-ink"
            }`}
          >
            {option === "sessions" ? "Sessions" : "Exercises"}
          </button>
        ))}
      </div>
      {view === "sessions" ? <HistorySessions /> : <HistoryExercises />}
    </>
  );
}
