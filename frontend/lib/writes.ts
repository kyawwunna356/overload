import Dexie from 'dexie';
import { LOCAL_USER_ID } from './constants';
import { db } from './db';
import { movePick, nextSortOrder } from './domain/list';
import { endMarkerTime, type DerivedSession } from './domain/sessions';
import type { Exercise, Pattern, Session, SetKind, SetLog, Template, TemplateItem } from './domain/types';
import { outboxRow } from './outbox';
import { newId } from './uuid';

// The write path (Hard Rule 5). Every write goes to Dexie first and enqueues an outbox
// row for the sync layer (milestone 6) to push later. Both happen inside ONE transaction,
// so a set can never exist without its outbox row or the reverse — and nothing here ever
// waits on the network.

export type NewSet = {
  exercise_id: string;
  weight: number;
  reps: number;
  kind: SetKind;
};

export async function logSet(input: NewSet): Promise<SetLog> {
  // The write layer stamps the time; the domain layer never reads the clock.
  const now = Date.now();
  const set: SetLog = {
    id: newId(now),
    user_id: LOCAL_USER_ID,
    exercise_id: input.exercise_id,
    // Sessions are derived by the gap rule (milestone 2); nothing assigns one here.
    session_id: null,
    logged_at: now,
    weight: input.weight,
    reps: input.reps,
    rpe: null,
    kind: input.kind,
    updated_at: now,
  };
  await db.transaction('rw', db.set_logs, db.outbox, async () => {
    await db.set_logs.add(set);
    await db.outbox.add(outboxRow('set_logs', 'upsert', set, now));
  });
  return set;
}

// Removes a set (e.g. a mistaken tap). The outbox row carries the set as it was, so the
// remote copy can be deleted later. Deleting a set that's already gone does nothing.
export async function deleteSet(id: string): Promise<void> {
  await db.transaction('rw', db.set_logs, db.outbox, async () => {
    const set = await db.set_logs.get(id);
    if (!set) return;
    await db.set_logs.delete(id);
    await db.outbox.add(outboxRow('set_logs', 'delete', set, Date.now()));
  });
}

// Changes a set's numbers in place (tap a row on the log sheet to fix a mistyped set). Only the
// weight and reps change: logged_at stays, so the set keeps its place in its session and neither
// timer moves (Hard Rule 4). Everything built on it — PRs, levels, last time — is derived and
// follows. updated_at moves on, so last write wins keeps this version. A set that's gone does
// nothing.
export async function updateSet(id: string, entry: { weight: number; reps: number }): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.set_logs, db.outbox, async () => {
    const set = await db.set_logs.get(id);
    if (!set) return;
    const updated: SetLog = { ...set, weight: entry.weight, reps: entry.reps, updated_at: now };
    await db.set_logs.put(updated);
    await db.outbox.add(outboxRow('set_logs', 'upsert', updated, now));
  });
}

// Undo for a delete: puts the set back exactly as it was — same id, time and numbers — so it
// returns to its place in the session. The outbox pushes in write order, so the remote copy is
// deleted and then written again. Restoring a set that's already back does nothing.
export async function restoreSet(set: SetLog): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.set_logs, db.outbox, async () => {
    if (await db.set_logs.get(set.id)) return;
    const restored: SetLog = { ...set, updated_at: now };
    await db.set_logs.add(restored);
    await db.outbox.add(outboxRow('set_logs', 'upsert', restored, now));
  });
}

// Finishes a session by writing an end marker (Hard Rule 2). The summary's End session button only
// opens the Resume / Finish choice; this runs when you choose Finish, and it's final — nothing
// deletes a marker. It's never required: an idle gap closes a forgotten session on its own. The
// marker is the one stored session fact; the session itself stays derived from its sets. Ending a
// session that's already ended does nothing (returns null), so a double tap writes one row: the
// second transaction runs after the first and finds its marker.
export async function endSession(
  session: Pick<DerivedSession, 'started_at' | 'last_set_at'>,
): Promise<Session | null> {
  const now = Date.now();
  return db.transaction('rw', db.sessions, db.outbox, async () => {
    const markers = (await db.sessions.toArray()).flatMap((row) =>
      row.ended_at === null ? [] : [row.ended_at],
    );
    const endedAt = endMarkerTime(session, markers, now);
    if (endedAt === null) return null;

    const marker: Session = {
      id: newId(now),
      user_id: LOCAL_USER_ID,
      // Informational: when the session began. template_id is a label and is never read.
      started_at: session.started_at,
      ended_at: endedAt,
      template_id: null,
      updated_at: now,
    };
    await db.sessions.add(marker);
    await db.outbox.add(outboxRow('sessions', 'upsert', marker, now));
    return marker;
  });
}

// Adds an exercise to your list, at the end of its group so it never disturbs an order you set
// (Hard Rule 3: this decides what the board shows, nothing about what can be logged). Adding one
// that's already listed does nothing, so a double tap is one row.
export async function addToList(exerciseId: string, pattern: Pattern): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.templates, db.template_items, db.outbox, async () => {
    const template = await defaultTemplate(now);
    const items = await db.template_items.where('template_id').equals(template.id).toArray();
    if (items.some((item) => item.exercise_id === exerciseId)) return;

    const item: TemplateItem = {
      id: newId(now),
      user_id: LOCAL_USER_ID,
      template_id: template.id,
      exercise_id: exerciseId,
      // A label, copied from the exercise; the board groups by the exercise's own pattern.
      pattern,
      sort_order: nextSortOrder(items),
      updated_at: now,
    };
    await db.template_items.add(item);
    await db.outbox.add(outboxRow('template_items', 'upsert', item, now));
  });
}

// Your own exercise, added to the catalogue and straight onto your list, in one transaction so it
// can't exist without being on the board you made it from. `name` is already checked
// (`customName`). The rest time is the catalogue's usual 120 s; nothing shows it as a target.
export async function addCustomExercise(name: string, pattern: Pattern): Promise<Exercise> {
  const now = Date.now();
  const exercise: Exercise = {
    id: newId(now),
    user_id: LOCAL_USER_ID,
    name,
    pattern,
    default_rest_sec: 120,
    archived: false,
    updated_at: now,
  };
  await db.transaction('rw', [db.exercises, db.templates, db.template_items, db.outbox], async () => {
    await db.exercises.add(exercise);
    await db.outbox.add(outboxRow('exercises', 'upsert', exercise, now));
    await addToList(exercise.id, pattern);
  });
  return exercise;
}

// Renames an exercise you added. `name` is already checked (`renamedName`). Sets point at the
// exercise by id, so its whole history follows the new name, and so does its place on the board.
// Renaming one that's gone, or to the name it already has, does nothing.
export async function renameExercise(exerciseId: string, name: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.exercises, db.outbox, async () => {
    const exercise = await db.exercises.get(exerciseId);
    if (!exercise || exercise.archived || exercise.name === name) return;
    const renamed: Exercise = { ...exercise, name, updated_at: now };
    await db.exercises.put(renamed);
    await db.outbox.add(outboxRow('exercises', 'upsert', renamed, now));
  });
}

// Deletes an exercise for good, the user's choice: every set of it, its place on your board, and
// the exercise itself, in one transaction. The sets and list entries are deleted outright, set
// deletes queued first. The exercise row is archived rather than deleted: archiving syncs where a
// delete wouldn't (see lib/domain/repair.ts), so every device hides it, and a later catalogue
// update, which matches by name, never brings it back. Nothing reads an archived exercise as one in
// use (`customName`, repair, the board, the picker), so adding the name again makes a new exercise
// with no history. Session end markers stay: they're final (Hard Rule 2), and one left with no
// sets around it changes nothing. Deleting one that's already gone does nothing.
export async function deleteExercise(exerciseId: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', [db.exercises, db.template_items, db.set_logs, db.outbox], async () => {
    const exercise = await db.exercises.get(exerciseId);
    if (!exercise || exercise.archived) return;

    const sets = await db.set_logs
      .where('[exercise_id+logged_at]')
      .between([exerciseId, Dexie.minKey], [exerciseId, Dexie.maxKey])
      .toArray();
    const listed = await db.template_items.where('exercise_id').equals(exerciseId).toArray();
    const archived: Exercise = { ...exercise, archived: true, updated_at: now };

    await db.set_logs.bulkDelete(sets.map((set) => set.id));
    await db.template_items.bulkDelete(listed.map((item) => item.id));
    await db.exercises.put(archived);
    await db.outbox.bulkAdd([
      ...sets.map((set) => outboxRow('set_logs', 'delete', set, now)),
      ...listed.map((item) => outboxRow('template_items', 'delete', item, now)),
      outboxRow('exercises', 'upsert', archived, now),
    ]);
  });
}

// Takes an exercise off your list. Its sets are untouched — history is never a casualty of
// tidying the board, and adding it back brings the history straight with it. Removing one that
// isn't listed does nothing. Remaining positions are left as they are: they only have to be in
// the right order, not dense.
export async function removeFromList(exerciseId: string): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.template_items, db.outbox, async () => {
    const listed = await db.template_items.where('exercise_id').equals(exerciseId).toArray();
    if (listed.length === 0) return;
    await db.template_items.bulkDelete(listed.map((item) => item.id));
    await db.outbox.bulkAdd(listed.map((item) => outboxRow('template_items', 'delete', item, now)));
  });
}

// Writes a group's order: `orderedExerciseIds` become positions 0, 1, 2 … in that order. Dense
// positions mean they never drift however often you reorder. Only rows that actually moved are
// written, so dropping a row back where it started costs nothing — no write, no outbox row. Ids
// that aren't on your list are ignored, and no other pattern is touched. Order is the one thing on
// the board you set by hand, so it's stored, never inferred.
export async function setListOrder(orderedExerciseIds: readonly string[]): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.templates, db.template_items, db.outbox, async () => {
    const template = await db.templates.filter((row) => row.is_default).first();
    if (!template) return;
    const items = await db.template_items.where('template_id').equals(template.id).toArray();
    await writeOrder(items, orderedExerciseIds, now);
  });
}

// One step up or down, for the keyboard: dragging is the pointer's way to do the same thing.
export async function moveInList(exerciseId: string, direction: 'up' | 'down'): Promise<void> {
  const now = Date.now();
  await db.transaction('rw', db.templates, db.template_items, db.outbox, async () => {
    const template = await db.templates.filter((row) => row.is_default).first();
    if (!template) return;

    const items = await db.template_items.where('template_id').equals(template.id).toArray();
    const moving = items.find((item) => item.exercise_id === exerciseId);
    if (!moving) return;

    const group = inOrder(items.filter((item) => item.pattern === moving.pattern));
    await writeOrder(items, movePick(group.map((item) => item.exercise_id), exerciseId, direction), now);
  });
}

// The single definition of "store this order", shared by dragging and the arrow keys.
async function writeOrder(
  items: readonly TemplateItem[],
  orderedExerciseIds: readonly string[],
  now: number,
): Promise<void> {
  const byExercise = new Map(items.map((item) => [item.exercise_id, item]));
  const rewritten = orderedExerciseIds.flatMap((id, index) => {
    const item = byExercise.get(id);
    return item === undefined || item.sort_order === index
      ? []
      : [{ ...item, sort_order: index, updated_at: now }];
  });
  if (rewritten.length === 0) return;

  await db.template_items.bulkPut(rewritten);
  await db.outbox.bulkAdd(rewritten.map((item) => outboxRow('template_items', 'upsert', item, now)));
}

// Your order, with the same tie-break the board uses, so both agree on what "first" means.
function inOrder(items: readonly TemplateItem[]): TemplateItem[] {
  return [...items].sort(
    (a, b) => a.sort_order - b.sort_order || (a.exercise_id < b.exercise_id ? -1 : 1),
  );
}

// The list's owner. Seeded on first run; created here only if a database somehow has none, so
// adding an exercise can never fail for want of it.
async function defaultTemplate(now: number): Promise<Template> {
  const existing = await db.templates.filter((row) => row.is_default).first();
  if (existing) return existing;

  const template: Template = {
    id: newId(now),
    user_id: LOCAL_USER_ID,
    name: 'My Exercises',
    is_default: true,
    updated_at: now,
  };
  await db.templates.add(template);
  await db.outbox.add(outboxRow('templates', 'upsert', template, now));
  return template;
}
