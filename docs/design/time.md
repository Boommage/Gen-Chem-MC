# Study Timer Design

**Realizes:** [`UC-TIME-run-study-session`](../requirements/use-cases.md#uc-time-run-study-session-run-a-timed-study-session), [`UC-TIME-set-timer-lengths`](../requirements/use-cases.md#uc-time-set-timer-lengths-set-focus-and-break-durations), and [`UC-TIME-abandon-study-session`](../requirements/use-cases.md#uc-time-abandon-study-session-end-a-study-session-early), under `FEAT-pomodoro-timer`.  
**Depends on:** `FEAT-study-session-log`, `USE-core-navigation`, `ROB-study-session`, `ROB-invalid-data`, `PER-study-log`, `SEC-authentication`, and `SEC-student-isolation`.  
**Designed against:** `FEAT-pomodoro-timer` at `f861985` (merge from `main`).

## Overview

The three use cases record the November 20 timer design and subsequent decisions about study method selection and paused controls. Setup passes one validated schedule to the running timer. Normal completion and early end pass one finalized result to the same recording operation. The components, storage approach, and API contract below are proposed implementation decisions. Alerts and the remaining focus and break bounds are open.

The timer lets a student choose how much time they have to study, see how that time is divided, and run the session. The current [Study page](../../gen-chem-mc/src/pages/Study.tsx) contains a page header. [App](../../gen-chem-mc/src/App.tsx) already mounts it at `/study`, and [AppLayout](../../gen-chem-mc/src/components/AppLayout.tsx) provides Study navigation. The [architecture-of-record](architectural-design.md#52-use-case-areas-and-components) identifies Study record as a provisional Application API component. This design proposes that boundary for saving timed sessions. Manual entry, deletion, history, and summaries belong to the `LOG` use cases.

## Components & classes

| Responsibility | Component |
|---|---|
| Duration inputs, presets, schedule preview, timer controls, and recovery choices | Timer feature on the existing Study page |
| Schedule calculation, phase advancement, and allocation of active time | Study timer logic shared by the preview and countdown |
| Restore the active session and preserve completion awaiting save | Browser recovery data, scoped to the student and session |
| Validate and store the finalized study session | Study record in the Application API and the Application Database |

## Sequence

### UC-TIME-set-timer-lengths

```mermaid
sequenceDiagram
    actor Student
    participant Study as Study page
    participant Timer as Study timer
    Student->>Study: 1. Open timer setup
    Study-->>Student: 2. Show presets and default period lengths
    Student->>Study: 3. Select a study method and choose or edit durations
    Study->>Timer: 4. Validate durations and calculate schedule
    Timer-->>Study: 4. Return validated schedule
    Study-->>Student: 4. Show or update schedule preview
    Study-->>Student: 5. Enable Start when the schedule and study method are valid
```

### UC-TIME-run-study-session

```mermaid
sequenceDiagram
    actor Student
    participant Study as Study page
    participant Timer as Study timer
    participant API as Study record API
    participant DB as Application Database
    Student->>Study: 1. Start the previewed session
    Study->>Timer: 2. Start first focus period from previewed schedule
    Timer-->>Study: 2. Show current period and remaining time
    Timer-->>Study: 3. Advance through focus and break periods automatically
    Timer-->>Study: 4. End after final focus and freeze accrued times
    Study->>API: 5. Save finalized session
    API->>DB: 5. Save validated result once for this session
    DB-->>API: 5. Return saved record
    API-->>Study: 5. Confirm save
    Study-->>Student: 5. Show saved confirmation
```

### UC-TIME-abandon-study-session

```mermaid
sequenceDiagram
    actor Student
    participant Study as Study page
    participant Timer as Study timer
    participant API as Study record API
    participant DB as Application Database
    Student->>Study: 1. Open paused controls
    Student->>Study: 2. Select End session
    Study->>Timer: 3. Stop the timer and freeze accrued times
    Timer-->>Study: 3. Return finalized session
    Study->>API: 4. Save through the same operation as normal completion
    API->>DB: 4. Save validated result once for this session
    DB-->>API: 4. Return saved record
    API-->>Study: 4. Confirm save
    Study-->>Student: 4. Show saved confirmation and make setup available
```

## State transitions

```mermaid
stateDiagram-v2
    [*] --> Setup
    Setup --> Focus: Start or restore running focus
    Setup --> Break: Restore running break
    Setup --> Paused: Restore a paused session
    Setup --> SavePending: Restore finalized result awaiting save
    Setup --> Saving: Restore an expired session
    Focus --> Break: Focus ends with a break scheduled
    Break --> Focus: Break ends or student skips
    Focus --> Paused: Student pauses
    Break --> Paused: Student pauses
    Paused --> Focus: Resume focus or restart original schedule
    Paused --> Break: Resume break
    Focus --> Saving: Scheduled finish
    Paused --> Saving: End session
    Saving --> SavePending: Save failed
    SavePending --> Saving: Retry same session
    Saving --> Finished: Record saved
    Finished --> Setup: Open setup
```

Setup belongs to `UC-TIME-set-timer-lengths`. `UC-TIME-run-study-session` owns the countdown and restores interrupted or unsaved sessions. The paused timer offers Resume, Restart, and End session. End session invokes `UC-TIME-abandon-study-session`. Restart starts a new attempt with the original schedule and method. Running sessions keep counting through connectivity loss and while the Study view is closed.

## API contract

The Web Application calls this operation with the signed-in student's session. Architecture sections 8.1 and 8.2 specify ownership and validation. The shared URL prefix and error fields still need to be defined by the Application API.

| Operation | Caller (who may) | Request | Success | Errors |
|---|---|---|---|---|
| Record timed study session (`UC-TIME-run-study-session` step 5 and `UC-TIME-abandon-study-session` step 4) | Study page for the signed-in owner. Derive ownership from the authenticated session. | Stable session ID, selected study method, and finalized total, focus, and break durations | Saved record or confirmation of the same record on a retry | Missing credentials or unauthorized access is refused. Invalid totals are rejected. A repeated session ID with different finalized totals is rejected without changing the stored record. Save failure leaves the finalized result available to retry (`UC-TIME-run-study-session` 5a and `UC-TIME-abandon-study-session` 4a). |

## Key decisions

- **Share one schedule between preview and timer.** The saved plan defines one ordered timeline with each instant assigned to a single period. Per-period counters that run independently of the preview could disagree at a boundary.
- **Keep the selected total through a skip.** Reclassify the unspent portion of the current break as focus and begin focus immediately. For the proposed countdown, combine contiguous focus time through the next scheduled break or session end. Later scheduled boundaries retain their original session offsets. The modified schedule is part of recovery data. Discarding the skipped minutes would shorten the session.
- **Persist the countdown state.** Store the accrued time and a running timestamp when starting, resuming, or skipping a break. Restore the running position from the timestamp after reopening. A paused checkpoint has no running timestamp. This keeps the timer independent of connection events and browser scheduling.
- **Finalize once per session.** Freeze the accrued totals on completion or explicit end and use the same session ID and totals for every save attempt. Enforce uniqueness on the authenticated owner and session ID in the save transaction. A new ID on retry could produce duplicate study records.

## Data model

- **Active session recovery data** holds the owner and session identifiers, selected study method, original and current schedules, and elapsed time with a running timestamp when active. It also retains frozen totals for a save awaiting retry. The recovery mechanism must survive refresh and tab or browser closure.
- **Study session record** holds the owner, stable session identity, selected study method, actual total, focus, and break durations, and the timestamps required by architecture sections 8.2.2 and 8.2.9. This is one logical record for `FEAT-study-session-log`. The shared study record design still needs to settle the time-of-day field and endpoint details. The same timed-session record supports `UC-LOG-view-study-history`.

## Reuse & cross-cutting

Reuse Study navigation and `PageHeader`. Apply the Application API's identity and ownership checks (8.1), error and validation conventions (8.2.1, 8.2.3, 8.2.5), server-owned record timestamps (8.2.2), and transaction and test conventions (8.2.8–8.2.10). The browser measures progress for the visible countdown. Durable record timestamps come from the Application API. Session time excludes all time spent paused. Use a controllable clock for timer and recovery tests. Measure recovery error against the expected current timer position when the student returns, including interruptions near phase boundaries.

## Tests

| Use case and flow | Level | Acceptance check |
|---|---|---|
| `UC-TIME-set-timer-lengths` main | Component | Study navigation reaches the timer within three clicks. All four presets and the 25/5 defaults are offered. Editing total, focus, or break updates the preview. Start requires a study method and uses the previewed schedule. Other opens a required textbox and stores the entered method. |
| `UC-TIME-set-timer-lengths` step 4, schedule boundaries | Unit | For 25/5 settings, 25 minutes is one focus period. At 45 minutes the periods are 25 focus, 5 break, and 15 focus. At 56 and 60 minutes the last focus is 26 and 30 minutes respectively. At 61 minutes the periods are 25 focus, 5 break, 25 focus, 5 break, and 1 focus. Periods never overlap and always sum to the selected total. |
| `UC-TIME-set-timer-lengths` 4a | Unit and component | Missing, fractional, nonpositive, and over-180-minute totals are rejected with an error on the affected field. A total of 180 minutes is accepted with otherwise valid settings. An invalid focus or break field likewise prevents Start. |
| `UC-TIME-run-study-session` main | Unit and integration | Focus and break advance automatically using the previewed schedule. The timer completes in focus at the selected total. One record shows actual total, focus, and break time and appears in study history within two seconds of successful save. |
| `UC-TIME-run-study-session` 1a | Browser integration | Refresh or reopen a running session within the `ROB-study-session` tolerance. Recover the last checkpoint paused without counting time while away; Resume is explicit. |
| `UC-TIME-run-study-session` 1b | Browser integration | Reload after a failed save for both normal completion and early end. Retry uses the same frozen result and the countdown cannot resume. |
| `UC-TIME-run-study-session` 3a | Unit and browser integration | Skip two minutes into a five-minute break. Two minutes remain classified as break and three become focus. Focus starts immediately and the total stays fixed. Refresh preserves the modified schedule and accrued times. |
| `UC-TIME-run-study-session` 3b | Unit and component | Pause 15 minutes into the first focus of a 60-minute session. Advance wall time, then resume with 45 minutes of session time remaining and 15 focus minutes accrued. |
| `UC-TIME-run-study-session` 3c | Browser integration | Lose and restore connection during focus and during break. The timer pauses and offers Resume; reconnecting alone does not restart it. |
| `UC-TIME-run-study-session` 3d | Component | Pause offers Resume, Restart, and End session. Restart uses the original schedule and method, including after a skipped break. |
| `UC-TIME-run-study-session` 5a and `UC-TIME-abandon-study-session` 4a | Integration | Simulate a failed save and a lost response after a successful save. In both flows, retrying the same finalized session produces one record with the original accrued times. Different totals for an already saved session ID cannot overwrite that record. |
| `UC-TIME-abandon-study-session` main | Component and integration | End session is available while paused. It preserves the method and accrued total, focus, and break times. Exercise ending after pausing during focus, during break, and before any time accrues. |
| `UC-TIME-abandon-study-session` 1a | Browser integration | Restore a previously paused session and select End session. The frozen result excludes the time spent paused. The timer cannot resume and the accrued totals are saved once. |
| `UC-TIME-abandon-study-session` 2a | Component | From pause, choose Resume or Restart. The original attempt is not finalized. |
| Shared save validation, authentication, and isolation | API unit | Invalid totals cannot create a record. Requests without a valid session or without ownership are refused. |

## Changes to the architecture-of-record

None. The proposed persistence uses the provisional Study record boundary.

## Open questions & risks

- Timer setup accepts whole-minute inputs and caps the total at 180 minutes. `OI-TIMER-DURATION-LIMITS` tracks the remaining focus and break bounds and whether a zero-minute break is allowed. `OI-TIMER-ALERTS` tracks phase and completion alerts.
- The timer and Log owners still need to agree who provides the timed-session recording operation and how the record represents the session time of day, especially if a session ends offline and saves later.
- The Study method options in the frontend are provisional pending alignment with the Log area and `OI-STUDY-METHODS`. Multiple tabs can access the same recovery data. Verify browser tab ownership and recovery on the supported browsers.
- Validate browser recovery against actual tab close and reload behavior. Check the existing refresh and connection-loss tolerance and the completion boundary for a timer that runs out while the Study view is closed.

## December 1 release integration decisions

Victor confirmed per-student retained timers, recovery paused with explicit Resume, and automatic timer history in the shared sidebar when Study is selected. Coach retains its own chat history there. Ownerless v1 browser checkpoints and pending records are discarded; v2 checkpoints, pending saves, confirmation markers, and browser locks include the verified student ID. Signing out unmounts the timer and freezes its checkpoint.

The browser checkpoints the active timer every 250 ms and pauses on offline/pagehide/unmount. It captures the original UTC start, configured total/focus/break intervals, exact active focus/break durations, a stable session ID, and the frozen UTC end. Paused/closed time is excluded. Completed and explicitly ended attempts automatically POST to the authenticated `/api/study-sessions` operation. Completion is true only when the planned duration is exhausted. Restart creates a fresh attempt and does not log the discarded one.

D1 migrations 0004/0005 add owned study records and soft deletion; additive migration 0006 adds end time, completion and configured intervals. The API derives owner from requireUser, validates timestamps and totals, and returns the identical record on same-ID retries. A failed/uncertain save remains in that owner's pending browser queue and retries on reconnect, manual Retry, or reopening Study. A confirmed save clears only its matching pending entry. Unsaved results are labelled pending.

Acceptance coverage: Study.run.test.tsx (pause/recovery/offline/controls), studyTimerStorage.test.ts (legacy discard and owner isolation), Study.history.test.tsx (automatic completion/early end, sidebar, retry and account switch), backend/studySessions.test.ts (validation, exact metadata, deduplication and owner refusal). Real-device and hosted verification remain Partial until exercised after deployment.

### In-app navigation lifetime

Study mounts on its first visit, then stays mounted within the authenticated, per-student AppLayout while its view is hidden on other routes. Dashboard/Coach-only tabs do not acquire the timer lock before Study has been opened. Its timer, browser lock and automatic history sync keep running during Coach/Dashboard/Progress navigation. Only the active Study view places history into SidebarContext. A full reload/pagehide, offline event, sign-out, or account change still checkpoints a paused timer. App.studyTimer.test.tsx covers phase advancement on Coach, completion/save off-page, full-reload recovery and sign-out retention. This supersedes treating ordinary route navigation as recovery.


### Immediate save and browser clock skew

The API previously rejected any timer end timestamp after its own Date.now(), even by one millisecond. An immediate automatic save from a slightly ahead browser could therefore fail while an unchanged manual Retry a moment later succeeded. The December 1 remote diagnostic measured the local clock roughly 0.6 seconds ahead of the Worker using repeated HTTP Date boundaries; the user's Network response confirmed HTTP 400 INVALID_STUDY_START with the future-time validation message.

Automatic timer POSTs now allow at most five seconds of client/server clock skew for start/end timestamps, preserving the original UTC values and exact elapsed totals. End-before-start, inconsistent durations, out-of-range schedules, larger future offsets and owner violations remain rejected. Manual study logs retain strict future-date rejection. The same-ID replay still produces one stored row. This fixes timestamp validation rather than hiding storage/network failures.

backend/studySessions.test.ts covers an immediate early end and completion at +600 ms, the five-second boundary, rejection beyond it, strict manual dates and duplicate-free retry. Study.history.test.tsx checks first-attempt early-end confirmation and automatic sidebar refresh without Retry. A real local Worker/D1 runtime also returned 201 on the first +600 ms request and 200 for its identical replay. Deployed to neocortex-gemma-team on December 1 (America/Chicago), Worker version bfad7fba-ab61-4945-8b43-375abbddc98b, from fc3606a. No migration was required. All 475 tests, lint, backend types, production build and Worker dry-run passed. Victor confirmed the fresh remote early-end save now works on December 1: the Study sidebar updates without manual Retry. This confirms that hosted regression; other outstanding timer acceptance paths remain Partial. Hosted chat interruption is a separate known issue, deferred by Victor for the demo.

Automated review follow-up: App.studyTimer.test.tsx also checks that starting on Dashboard or Coach leaves the per-student Web Lock unclaimed until the first Study visit, and later section changes retain that single lock.
