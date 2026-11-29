# Study Timer Design

**Realizes:** [`UC-TIME-run-study-session`](../requirements/use-cases.md#uc-time-run-study-session-run-a-timed-study-session), [`UC-TIME-set-timer-lengths`](../requirements/use-cases.md#uc-time-set-timer-lengths-set-focus-and-break-durations), and [`UC-TIME-abandon-study-session`](../requirements/use-cases.md#uc-time-abandon-study-session-end-a-study-session-early), under `FEAT-pomodoro-timer`.  
**Depends on:** `FEAT-study-session-log`, `USE-core-navigation`, `ROB-study-session`, `ROB-invalid-data`, `PER-study-log`, `SEC-authentication`, and `SEC-student-isolation`.  
**Designed against:** `FEAT-pomodoro-timer` at `f861985` (merge from `main`).

## Overview

Timer behavior comes from Team 4's November 20, 2026 design discussion. The three use cases record the agreed behavior. Setup passes one validated schedule to the running timer. Normal completion and early end pass one finalized result to the same recording operation. The components, storage approach, and API contract below are proposed implementation decisions. Alerts and the remaining focus and break bounds are open.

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
    Student->>Study: 3. Choose or edit durations
    Study->>Timer: 4. Validate values and calculate schedule
    Timer-->>Study: 4. Return validated schedule
    Study-->>Student: 4. Show or update schedule preview
    Study-->>Student: 5. Make Start available for the previewed schedule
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
    Student->>Study: 1. Select Reset
    Study-->>Student: 2. Explain that Reset ends the session
    Student->>Study: 2. Confirm Reset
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
    Setup --> Focus: Start
    Setup --> Paused: Restore recoverable session
    Setup --> SavePending: Restore finalized result awaiting save
    Focus --> Break: Focus ends with a break scheduled
    Break --> Focus: Break ends or student skips
    Focus --> Paused: Pause or lose connection
    Break --> Paused: Pause or lose connection
    Paused --> Focus: Resume or continue focus
    Paused --> Break: Resume or continue break
    Focus --> Saving: Scheduled finish or confirmed reset
    Break --> Saving: Confirmed reset
    Paused --> Saving: End restored session or confirm reset
    Saving --> SavePending: Save failed
    SavePending --> Saving: Retry same session
    Saving --> Finished: Record saved
    Finished --> Setup: Open setup
```

Setup belongs to `UC-TIME-set-timer-lengths`. `UC-TIME-run-study-session` owns the countdown and restores interrupted or unsaved sessions. Manual pause offers Resume. A recovered pause offers Continue session and End session. Confirmed Reset and End session after recovery invoke `UC-TIME-abandon-study-session`. Canceling the Reset prompt leaves the prior running or paused state in effect.

## API contract

The Web Application calls this operation with the signed-in student's session. Architecture sections 8.1 and 8.2 specify ownership and validation. The shared URL prefix and error fields still need to be defined by the Application API.

| Operation | Caller (who may) | Request | Success | Errors |
|---|---|---|---|---|
| Record timed study session (`UC-TIME-run-study-session` step 5 and `UC-TIME-abandon-study-session` step 4) | Study page for the signed-in owner. Derive ownership from the authenticated session. | Stable session ID, Pomodoro method, and finalized total, focus, and break durations | Saved record or confirmation of the same record on a retry | Missing credentials or unauthorized access is refused. Invalid totals are rejected. A repeated session ID with different finalized totals is rejected without changing the stored record. Save failure leaves the finalized result available to retry (`UC-TIME-run-study-session` 5a and `UC-TIME-abandon-study-session` 4a). |

## Key decisions

- **Share one schedule between preview and timer.** The saved plan defines one ordered timeline with each instant assigned to a single period. Per-period counters that run independently of the preview could disagree at a boundary.
- **Keep the selected total through a skip.** Reclassify the unspent portion of the current break as focus and begin focus immediately. For the proposed countdown, combine contiguous focus time through the next scheduled break or session end. Later scheduled boundaries retain their original session offsets. The modified schedule is part of recovery data. Discarding the skipped minutes would shorten the session.
- **Freeze accrued time before resuming.** Preserve the phase and elapsed session position across pause and recovery. Resuming a continuously running countdown after an interruption could count time the student did not spend in the session.
- **Finalize once per session.** Freeze the accrued totals on completion or explicit end and use the same session ID and totals for every save attempt. Enforce uniqueness on the authenticated owner and session ID in the save transaction. A new ID on retry could produce duplicate study records.

## Data model

- **Active session recovery data** holds the owner and session identifiers, selected schedule, current position, and accrued focus and break times. It also retains frozen totals for a save awaiting retry. The recovery mechanism must survive refresh and tab or browser closure.
- **Study session record** holds the owner, stable session identity, Pomodoro method, actual total, focus, and break durations, and the timestamps required by architecture sections 8.2.2 and 8.2.9. This is one logical record for `FEAT-study-session-log`. The shared study record design still needs to settle the time-of-day field and endpoint details. The same timed-session record supports `UC-LOG-view-study-history`.

## Reuse & cross-cutting

Reuse Study navigation and `PageHeader`. Apply the Application API's identity and ownership checks (8.1), error and validation conventions (8.2.1, 8.2.3, 8.2.5), server-owned record timestamps (8.2.2), and transaction and test conventions (8.2.8–8.2.10). The browser measures progress for the visible countdown. Durable record timestamps come from the Application API. Session time excludes all time spent paused. Use a controllable clock for timer and recovery tests. Measure recovery error as the difference between expected accrued session time at interruption and accrued time first shown after recovery, including interruptions near phase boundaries.

## Tests

| Use case and flow | Level | Acceptance check |
|---|---|---|
| `UC-TIME-set-timer-lengths` main | Component | Study navigation reaches the timer within three clicks. All four presets and the 25/5 defaults are offered. Editing total, focus, or break updates the preview. Start uses the previewed schedule. |
| `UC-TIME-set-timer-lengths` step 4, schedule boundaries | Unit | For 25/5 settings, 25 minutes is one focus period. At 45 minutes the periods are 25 focus, 5 break, and 15 focus. At 56 and 60 minutes the last focus is 26 and 30 minutes respectively. At 61 minutes the periods are 25 focus, 5 break, 25 focus, 5 break, and 1 focus. Periods never overlap and always sum to the selected total. |
| `UC-TIME-set-timer-lengths` 4a | Unit and component | Missing, fractional, nonpositive, and over-180-minute totals are rejected with an error on the affected field. A total of 180 minutes is accepted with otherwise valid settings. An invalid focus or break field likewise prevents Start. |
| `UC-TIME-run-study-session` main | Unit and integration | Focus and break advance automatically using the previewed schedule. The timer completes in focus at the selected total. One record shows actual total, focus, and break time and appears in study history within two seconds of successful save. |
| `UC-TIME-run-study-session` 1a | Browser integration | Refresh restores paused within the `ROB-study-session` tolerance. Reopening in the same browser offers Continue and End. Continue uses the restored position. End hands the restored session to the early-end flow. |
| `UC-TIME-run-study-session` 1b | Browser integration | Reload after a failed save for both normal completion and early end. Retry uses the same frozen result and the countdown cannot resume. |
| `UC-TIME-run-study-session` 3a | Unit and browser integration | Skip two minutes into a five-minute break. Two minutes remain classified as break and three become focus. Focus starts immediately and the total stays fixed. Refresh preserves the modified schedule and accrued times. |
| `UC-TIME-run-study-session` 3b | Unit and component | Pause 15 minutes into the first focus of a 60-minute session. Advance wall time, then resume with 45 minutes of session time remaining and 15 focus minutes accrued. |
| `UC-TIME-run-study-session` 3c | Browser integration | Lose and restore connection during focus and during break. The session pauses, retains its position within the required tolerance, and offers Continue or End. |
| `UC-TIME-run-study-session` 3d | Component | Reset opens the early-end confirmation for both a running session and a paused session. |
| `UC-TIME-run-study-session` 5a and `UC-TIME-abandon-study-session` 4a | Integration | Simulate a failed save and a lost response after a successful save. In both flows, retrying the same finalized session produces one record with the original accrued times. Different totals for an already saved session ID cannot overwrite that record. |
| `UC-TIME-abandon-study-session` main | Component and integration | Confirmed Reset stops the timer, logs the accrued total, focus, and break times once, and returns the student to setup after save. Exercise Reset during focus, during break, while paused, and before any time accrues. |
| `UC-TIME-abandon-study-session` 1a | Browser integration | Select End session after recovery. The frozen result excludes time spent away or paused. The timer cannot resume and the accrued totals are saved once. |
| `UC-TIME-abandon-study-session` 2a | Component | Cancel Reset. A running session remains running and a paused session remains paused. |
| Shared save validation, authentication, and isolation | API unit | Invalid totals cannot create a record. Requests without a valid session or without ownership are refused. |

## Changes to the architecture-of-record

None. The proposed persistence uses the provisional Study record boundary.

## Open questions & risks

- Timer setup accepts whole-minute inputs and caps the total at 180 minutes. `OI-TIMER-DURATION-LIMITS` tracks the remaining focus and break bounds and whether a zero-minute break is allowed. `OI-TIMER-ALERTS` tracks phase and completion alerts.
- The timer and Log owners still need to agree who provides the timed-session recording operation and how the record represents the session time of day, especially if a session ends offline and saves later.
- Multiple tabs can access the same recovery data. Decide which tab controls a shared active timer and how the other tabs behave. Specify what happens when the student navigates away from Study or the browser suspends the tab, so the page lifecycle cannot silently change accrued time.
- Validate browser recovery against actual tab close and reload behavior. Preserve enough progress to meet the existing refresh and temporary connection-loss tolerance, and verify the restore cutoff for an interrupted session before implementation is considered ready.
