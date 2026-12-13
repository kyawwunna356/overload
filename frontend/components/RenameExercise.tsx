"use client";

import { useState } from "react";
import { renamedName } from "@/lib/domain/custom";
import type { Exercise } from "@/lib/domain/types";
import { patternLabel } from "@/lib/format";
import { renameExercise } from "@/lib/writes";

// Fixing the name of an exercise you added: the name in a box, Cancel and Save. Every set stays
// with it, because sets know the exercise by id. A name another exercise already has is refused,
// like when adding one, so a name never lives in two places.
export function RenameExercise({
  exercise,
  catalogue,
  onDone,
}: {
  exercise: Exercise;
  // Every exercise in use, to check the new name against.
  catalogue: readonly Exercise[];
  onDone: () => void;
}) {
  const [name, setName] = useState(exercise.name);
  const [failed, setFailed] = useState(false);
  const checked = renamedName(name, exercise, catalogue);

  async function submit() {
    if (checked.kind === "same") return onDone();
    if (checked.kind !== "ok") return;
    setFailed(false);
    try {
      await renameExercise(exercise.id, checked.name);
      onDone();
    } catch {
      setFailed(true);
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      className="w-full px-5 pt-4 pb-4"
    >
      <input
        autoFocus
        value={name}
        onChange={(event) => setName(event.target.value)}
        aria-label={`New name for ${exercise.name}`}
        autoCapitalize="words"
        enterKeyHint="done"
        className="h-12 w-full rounded-control bg-raised px-4 text-base text-ink placeholder:text-body"
      />
      {checked.kind === "taken" && (
        <p role="status" className="pt-2 text-sm text-body">
          {checked.exercise.name} already exists in {patternLabel(checked.exercise.pattern)}.
        </p>
      )}
      {failed && (
        <p role="alert" className="pt-2 text-sm font-semibold text-negative-deep">
          Couldn&apos;t save that. Try again.
        </p>
      )}
      <div className="flex gap-2 pt-3">
        <button
          type="button"
          onClick={onDone}
          className="h-12 flex-1 touch-manipulation rounded-pill bg-raised text-base font-semibold text-ink active:bg-line"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={checked.kind === "empty" || checked.kind === "taken"}
          className="h-12 flex-1 touch-manipulation rounded-pill bg-primary text-base font-semibold text-on-primary active:bg-primary-active disabled:bg-raised disabled:text-mute"
        >
          Save
        </button>
      </div>
    </form>
  );
}
