# Gym Tracker — Project Context

A personal strength log. Its only job: **show me what I lifted last time, let me record
today's set in under three seconds, and never make me set anything up.**

Built for me first, installed as a PWA on iOS, used in a gym basement with no signal. Friends
can sign in too, each with their own private log (RLS); nothing is ever shared between them.

---

## TIER 1: HARD RULES

These are load-bearing architectural decisions, not preferences. Violating one is a bug
even if the code works. If a change requires breaking one of these, stop and ask.

### 1. A set is the only thing that exists

`set_logs` is the single source of truth. Sessions, timers, PRs, streaks, coverage,
staleness and "previous weight" are all **derived** from it. Do not introduce stored
state for anything that can be computed from `set_logs`. The one stored session fact is
the optional end marker in Rule 2, because it records a choice rather than a computation.

### 2. Sessions are derived, never started

There is **no "Start Workout" button.** A session is a run of sets with no gap larger than
`SESSION_GAP_MINUTES` (90). The first set logged opens a session implicitly; an idle gap
closes it, whether or not anything is tapped.

Ending it yourself is **optional**. On the session summary, **End session** opens a choice:
**Resume session** (nothing changes) or a red **Finish session**, which writes an end marker
(`ended_at`) to `sessions`. Finishing is final: nothing deletes the marker, and the next set
opens a new session even within 90 minutes. End must **always** be available while a session
is active, never conditional on what the session contains, and is never required: a forgotten
session closes on its own after 90 minutes.

### 3. Templates are a view, never a constraint

`templates` / `template_items` decide **what appears on screen and in what order.** They
have zero authority over what gets saved.

- `set_logs` must **never** reference a template or template item.
- An exercise in the template with no logged sets simply does not exist in that session.
  There is nothing to skip, nothing to delete, nothing to clean up.
- `sessions.template_id` may exist as a **label only**. Never read it to validate anything.

### 4. Timers are timestamp arithmetic, never counters

Both timers are pure functions of `set_logs`:

- Session timer = `now − firstSetOfSession.logged_at`
- Rest timer = `now − lastSet.logged_at` (counts **up**, no target, no expiry)

`setInterval` may **only** be used to trigger a repaint. It is never the source of truth.
Never store a timer, never `start()` or `stop()` one, never accumulate elapsed time in
state. This must survive the phone locking, the tab backgrounding, and the webview being
killed — because the truth is a timestamp in the database.

Also re-read the clock on `visibilitychange` so the value snaps to correct on resume.

### 5. Local is the source of truth; the network is never in the hot path

- Every **read** in the UI comes from Dexie. Never from Supabase.
- Every **write** goes to Dexie first, then enqueues an `outbox` row.
- The UI must never await the network, show a network spinner, or behave differently
  offline. Assume there is no signal.
- **The one exception (the user's choice):** the sign-in screen (`/account`), used once per
  device, awaits Supabase auth and says so plainly when offline. Nothing on the logging path
  does, and backup itself runs in the background. The UI reaches sync only through
  `lib/hooks`, never by importing `lib/sync` or `@supabase`.

### 6. The domain layer is pure

Nothing in `lib/domain/**` may import from `lib/db`, `lib/sync`, `next/*`, or `react`.
Pure functions over plain data, no I/O. This boundary is what makes the logic testable and
portable. Enforce it in review; if it's awkward, the function is in the wrong folder.

---

## NON-GOALS

Do not build these, do not suggest them, do not leave hooks for them:

- Charts, graphs, analytics dashboards, volume trends — **one exception, the user's choice:**
  a single session's muscle-balance star on the recap. Nothing across sessions.
- Workout programs, AI-generated workouts, periodisation
- Social features, sharing, feeds, following
- Nutrition, bodyweight, measurements, photos
- Push notifications of any kind (rest timer is visual only)
- Native app wrappers, App Store distribution

---

## STACK

| Layer | Choice |
|---|---|
| Framework | Next.js 16 (App Router) as a static export, React 19 — no server at all |
| Language | TypeScript, strict |
| Local store | Dexie over IndexedDB, `useLiveQuery` for reactivity |
| Remote | Supabase Postgres + RLS. No custom backend server. |
| Sync | Hand-rolled outbox, last-write-wins on `updated_at`, pull by server-set `synced_at` |
| Offline | Hand-rolled service worker that precaches the whole export |
| Hosting | Vercel; every push to `main` deploys production (the installed app) |
| IDs | Client-generated UUIDv7 (time-sortable, no reconciliation) |
| Styling | Tailwind |
| Tests | Vitest, domain layer only |

---

## ARCHITECTURE

```
UI (app/, components/)          never imports lib/sync or @supabase
  ↓
Domain (lib/domain/)            pure functions, no I/O, fully tested
  ↓
Local store (lib/db.ts)         Dexie — the single read path for the UI
  ↓
Sync (lib/sync/)                push the outbox, pull, repair — on open, `online`, foreground
  ↓
Supabase Postgres               durable archive only
```

```
app/
  (app)/layout.tsx               the frame: tab bar, live session bar, sheets (?log=, ?live)
  (app)/page.tsx                 board (home) — the Train tab
  (app)/exercise/page.tsx        log sheet (?id=… — a static page, so it opens offline;
                                 kept for old links, the sheet is ?log=… over any page)
  (app)/session/page.tsx         session summary (?id=… — a static page, so it opens offline)
  (app)/exercises/page.tsx       edit board: the catalogue, a page of its own (not a sheet)
  (app)/history/page.tsx         the History tab: sessions + exercises
  (app)/history/exercise/page.tsx  exercise detail (?id=…, static like the others)
  (app)/account/page.tsx         the Me tab: backup, sign-in, install, version
  theme.css                      every colour, font and radius (semantic tokens only)
lib/
  db.ts                          Dexie schema + migrations (v1–v5), a reader on every table
  writes.ts                      every write: Dexie + its outbox row in one transaction
  outbox.ts  sheets.ts  page.ts  flags.ts  seed.ts  format.ts
  domain/                        PURE. no db, no sync, no react.
    previous.ts  sessions.ts  timers.ts  prs.ts  coverage.ts  staleness.ts  week.ts
    mastery.ts  board.ts  list.ts  custom.ts  recap.ts  muscles.ts  history.ts
    sessionHistory.ts  exerciseHistory.ts  firstRun.ts  rows.ts  replica.ts  repair.ts …
    fixtures/                    frozen history-vN.json samples, never edited
  sync/                          the only code that imports @supabase
    sync.ts  push.ts  pull.ts  adopt.ts  repair.ts  auth.ts  owner.ts  triggers.ts  supabase.ts
  hooks/                         the UI's only way to read Dexie or reach sync
    useBoard.ts  useLogSheet.ts  useActiveSession.ts  useSessionSummary.ts  useHistory.ts
    useCatalogue.ts  useNow.ts  useAccount.ts  useSyncAgent.ts …
components/
  AppFrame.tsx  TabBar.tsx  Sheet.tsx  SheetHost.tsx  Board.tsx  PatternGroup.tsx
  ExerciseRow.tsx  LogSheet.tsx  SetTable.tsx  SetEntry.tsx  RestTimer.tsx  RecordBanner.tsx
  LiveSession.tsx  SessionSummary.tsx  HistoryScreen.tsx  ExerciseDetail.tsx
  ExercisePicker.tsx  MeScreen.tsx  Snackbar.tsx …
scripts/
  build-sw.mjs                   writes out/sw.js after next build
```

---

## DATA MODEL

```sql
exercises       (id, user_id, name, pattern, default_rest_sec, archived, updated_at)
                -- pattern: squat | hinge | push | pull | shoulder | accessory | core

templates       (id, user_id, name, is_default, updated_at)
template_items  (id, user_id, template_id, exercise_id, pattern, sort_order, updated_at)
                -- YOUR list: which exercises the board shows, and sort_order is the
                -- order you put them in. set_logs NEVER references these

set_logs        (id, user_id, exercise_id, session_id, logged_at,
                 weight, reps, rpe, kind, updated_at)
                -- kind: warmup | working | drop | failure

sessions        (id, user_id, started_at, ended_at, template_id?, updated_at)
                -- holds manual end markers only (ended_at); sessions are derived from
                -- set_logs by the gap rule. template_id is a label only

outbox          (id, table, op, payload, created_at)   -- local only, never synced
sync_state      (key, at, id)                          -- local only: where each pull stopped
```

In Supabase every synced table also has a server-set `synced_at` (the pull cursor). A deleted
exercise is **archived**, never deleted, because an archive syncs and a delete doesn't; its sets
are deleted.

Critical index — the query the entire app is built around:

```sql
create index on set_logs (user_id, exercise_id, logged_at desc);
```

Units are kilograms. Default increment 2.5 kg, reps ±1.

---

## DOMAIN LAYER CONTRACT

```ts
previousSet(exerciseId, logs)      // last WORKING set → prefill values
previousSession(exerciseId, logs, before, gapMinutes)
                                   // working sets, in order, of that exercise's most recent
                                   // earlier session → the Last time column; set N prefills
                                   // from its set N
elapsed(sinceTimestamp, now)       // seconds; powers both timers
assignSession(logs, gapMinutes)    // gap rule → session_id per log
staleness(exerciseId, logs, now)   // days since last performed → the row's `· 4d`
coverage(sessionLogs, exercises)   // { squat: true, hinge: false, ... }
detectPR(set, history)             // weight | reps | e1RM PR → reward moment
weekOf(anchor, setTimes, now)      // Mon–Sun: which days you trained → week strip
masteryLevel(exerciseId, logs)     // days you did it → level (1, 3, 6, 10 … sessions)
deriveSessions(logs, gapMinutes, endMarkers)
                                   // the gap rule + end markers → the sessions themselves
rowState(exerciseId, sessionSets, history, now)
                                   // a board row: last time, or today's sets and best
customName(input, catalogue)       // a new lift's name: tidy, and refused if already taken
```

All take data in, return data out. No fetching, no dates from `new Date()` inside —
pass `now` as an argument so tests are deterministic.

---

## UI RULES

**Board (home).** Grouped by movement pattern. Each group holds the exercises **you picked**,
in the order **you put them in** — never alphabetically, never re-sorted by what you did last,
and logging a set never moves a row. Each row still shows its last-performed weight inline —
value before any tap — and how long ago (`82.5 kg × 5 · 4d`, grey); once done this session it
reads `3 sets · 102.5 × 5` (the heaviest set) in lime with a round tick badge instead. No labels
and no level on the row: the colour tells the two apart (the user's choice), and a lift never
done is just its name. The header is the date plus a lime **Edit**; the week strip sits at the
top. Coverage is a ✓ on each pattern heading the session has
touched. A group you haven't picked for is hidden; an empty board shows one card that offers to
pick. Session time lives in the live session bar, not the board.

**Log sheet.** Previous set shown as large ghost values. One tap to repeat identical.
± buttons for weight/reps (2.5 kg, 1 rep); tapping a number types it. **Target: logging a set requires one tap and no
keyboard in the common case.** Rest timer prominent; session timer quiet. Never two
prominent counters on screen at once. It is a full-screen sheet over the page you came from, so
closing it (a swipe back from the edge, or back) keeps your place. It has no grab strip and no swipe or slide; weight and
reps sit pinned just above Log, so they never scroll away however long the set table grows (the
user's choice). Today's sets are a numbered set table with a **Last time** column (the same set
number from the previous session). There is no Next up row (removed — the user's choice).

**Navigation.** Three tabs at the bottom: Train (the board), History, Me (`/account`). A live
session bar sits above them only while a session is active (never before a set); tapping it
opens the live session screen, where **End session** lives. Mid-set screens (log sheet, live
session) are sheets opened with a query param on the current page (`?log=`, `?live`) via
`history.pushState`, so back closes them and a reload reopens them offline. Edit board is a
normal page (`/exercises`), never a sheet — the user's choice.

**Rewards never block.** The record banner does not dim the page or catch input; you can log
the next set while it shows. The finish deck is the only overlay, and only right after Finish.

**Coverage, not completion.** Never show `5/8 exercises done` or any progress bar against
the template — that frames deviation as failure. Show pattern coverage instead
(`Squat ✓ Hinge ✓ Push ✓ Pull — Accessory —`). It is informative, never prescriptive, and
impossible to fail.

**Streaks are weekly, not daily.** Daily streaks punish rest days. Track sessions per week
against a target. Never use loss-aversion mechanics.

**Thumb-first.** Primary actions in the bottom third. Large tap targets. One-handed,
sweaty-fingered, mid-set.

---

## CONVENTIONS

- Always `pnpm` (or whichever is in the lockfile — never mix).
- Domain functions get Vitest tests. UI does not.
- Prefer `useLiveQuery` over manual state sync with Dexie.
- No `any`. No `as` casts to silence the compiler.
- Dexie schema changes require a version bump + migration, never a silent edit.
- **Schema changes are additive only**, locally and in Supabase: add tables and optional
  columns; never rename, drop or retype one, or change what a value means. A new field gets its
  default in its table's reader (`lib/domain/rows.ts`), so old rows are never rewritten, and
  each schema version adds a frozen `lib/domain/fixtures/history-vN.json` that must keep
  passing. History must stay readable through every future change.
- Commit per milestone with a descriptive message, so reverting is cheap.

---

## BUILD ORDER

Work strictly in this order. Do not start a later step before an earlier one runs
end-to-end on a real device.

1. **Dexie schema + seeded exercises + board + one-tap logging with previous-value
   prefill.** ← replaces SetGraph
2. **Gap-rule sessions + both timers + session summary.** ← replaces Hevy
3. Patterns, staleness sort, coverage strip
4. **My exercises**: pick your list from the catalogue, order it yourself, and the board
   shows that list in that order
5. PR flash, a week calendar on the session summary, mastery levels, and a recap at the top
   of a session's summary once it's over (total weight lifted, PRs, level-ups)
6. Supabase + outbox sync + PWA install + `navigator.storage.persist()`
7. **Shell and live session**: tab bar (Train, History, Me), sheets over any page, a live
   session bar after the first set and a live screen that holds End
8. **Log sheet as a set table**: last time's set N beside today's, per-set prefill, edit and
   undo, a record banner that never blocks (Next up was built, then removed)
9. **Board, picker and summary**: two row states, pattern ticks, the week strip on the board, an
   edit-board page with chips (no Done: it saves as you go), a read-only summary with the
   rewards open
10. **History and first run**: sessions and exercises, exercise detail, a welcome, the install
    card, a backup prompt, custom exercises
11. **Liquid glass** (on the `liquid-glass` branch until approved on the phone): a floating glass
    tab bar with a sliding bubble, a glass live session pill, entry card, record banner and Undo
    snackbar, and the bubble on History's switch. `before-liquid-glass` tags the design before it

**Current milestone: none.** All ten steps are built and released as 2.0.0 (2026-10-04). A new
step goes in this list before any new work starts.

Seed ~6 weeks of realistic full-body training data early, before building UI. Without it
the board sorting and prefill behaviour can't be evaluated.

---

## PROGRESS LOG

[progress.md](progress.md) records what has been built, the decisions behind it, and what
comes next. **Read it at the start of every session**, before planning or coding. **Update
it with every commit**: add the Log entry and refresh the summary sections before
committing, so it lands in the same commit (the commit skill has the step).

---

## KNOWN TRAPS

- **`setInterval` as the timer's source of truth.** The default pattern everywhere. Wrong
  here. See Hard Rule 4.
- **Rebuilding session-first design.** Most workout-app code on the internet has a
  `startWorkout()`. This app doesn't. See Hard Rule 2.
- **Letting the template constrain the log.** See Hard Rule 3.
- **Putting Supabase calls in components.** See Hard Rule 5.
- **Assuming IndexedDB is permanent.** Safari evicts script-written storage. Supabase is the
  durable copy, but only once you sign in on Me; a device that never signed in has none.
- **A flat list of 20 exercises.** Defeats the entire point. Group by pattern, collapse to
  likely picks.