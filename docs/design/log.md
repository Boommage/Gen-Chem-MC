# Study Session Log Design

**Realizes:** [`UC-LOG-log-study-session`](../requirements/use-cases.md#uc-log-log-study-session-log-a-study-session-done-outside-the-app), [`UC-LOG-delete-study-session`](../requirements/use-cases.md#uc-log-delete-study-session-delete-a-logged-study-session), [`UC-LOG-view-study-history`](../requirements/use-cases.md#uc-log-view-study-history-view-historical-study-sessions), and [`UC-LOG-view-study-summary`](../requirements/use-cases.md#uc-log-view-study-summary-view-study-patterns-and-metrics).\
**Depends on:** `FEAT-study-session-log`, `BR-student-information-confidentiality`, `SEC-authentication`, `SEC-student-isolation`, `ROB-invalid-data`, `PER-study-log`, and `PER-page-load`.\
**Designed against:** `origin/main` at `14a1694`, with the authentication integration available on `FEAT-pomodoro-timer` through merge `96575fd`.\
**Decision record:** Team 4 discussion, 2026-12-01. Open questions below remain subject to review.

## Overview

The signed-in student's [Progress page](../../gen-chem-mc/src/pages/Progress.tsx) is the entry point for manual logging, saved history, deletion, and the study summary. Manual and timer entries use one owner-scoped study record. The first implementation slice is manual save and history. Deletion and summary build on that record. The existing timer can use the shared save operation once it captures the required ownership and start time.

## Components & classes

| Component | Responsibility |
|---|---|
| Progress page and Study Log frontend | Present the form, history, delete confirmation, and summary. Reuse [`useAuth`](../../gen-chem-mc/src/features/auth/useAuth.ts) and [`apiRequest`](../../gen-chem-mc/src/lib/api.ts) for authenticated requests. |
| Study record API | Add Study Log routes to the [Worker router](../../gen-chem-mc/backend/app.ts). Reuse [`requireUser`](../../gen-chem-mc/backend/auth/requireUser.ts) and [shared HTTP responses](../../gen-chem-mc/backend/http.ts). |
| Study record repository | Store, list, delete, and summarize the signed-in student's D1 records. |
| Study timer | Keep the stable session ID and selected method from the [timer design](time.md). Add a stable session start and account ownership before sending new timed results. |

## Sequence

```mermaid
sequenceDiagram
    actor S as Student
    participant P as Progress
    participant A as Study record API
    participant DB as D1

    rect rgba(124, 124, 124, 0.08)
        Note over S,DB: UC-LOG-log-study-session
        S->>P: 1. Open manual entry
        P-->>S: 2. Present entry fields
        S->>P: 3. Enter and submit details
        P->>A: 4. Submit the manual record
        A->>DB: 4. Save validated entry for verified owner
        DB-->>A: 4. Return the saved record
        A-->>P: 5. Return the saved record
        P-->>S: 5. Confirm save and update history
    end

    rect rgba(124, 124, 124, 0.08)
        Note over S,DB: UC-LOG-delete-study-session
        S->>P: 1. Select Delete
        P-->>S: 2. Identify the entry in the confirmation
        S->>P: 2. Confirm Delete
        P->>A: 3. Request removal
        A->>DB: 3. Remove entry for verified owner
        A-->>P: 4. Confirm removal
        P-->>S: 4. Update history and summary
    end

    rect rgba(124, 124, 124, 0.08)
        Note over S,DB: UC-LOG-view-study-history
        S->>P: 1. Open history
        P->>A: 2. Request saved sessions
        A->>DB: 2. Query records for verified owner
        DB-->>A: 2. Return ordered records
        A-->>P: 3. Return history
        P-->>S: 3 and 4. Display history for review
    end

    rect rgba(124, 124, 124, 0.08)
        Note over S,DB: UC-LOG-view-study-summary
        S->>P: 1. Open summary
        P->>A: 2. Request summary
        A->>DB: 2 and 3. Calculate metrics over the owner's saved records in range
        DB-->>A: 3. Return metrics
        A-->>P: 3. Return period and metrics
        P-->>S: 3 and 4. Display results for review
    end
```

## API contract

Every operation requires student authentication. The server derives record ownership from the verified account. Errors use the existing JSON shape `{ error: { code, message } }`. An expired or invalid sign-in returns `401`. A temporary authentication or storage failure returns `503` with a retryable message.

| Operation | Request | Success | Operation-specific failure |
|---|---|---|---|
| `POST /api/study-sessions` | Stable session ID, source, method, start time with an offset, and total duration. Timer requests also provide focus and break durations. | Return the saved record. An identical retry returns the same record. | `400` for invalid fields, using stable codes for method, start, duration, and timer totals. Return the first invalid field so the form can identify it within the existing error shape. `409` for the same owner and ID with different values. Preserve form or timer result for retry when the outcome is unknown. |
| `GET /api/study-sessions` | Optional history cursor if pagination is added. | Return only the student's saved records ordered by study start time, newest first, with a stable ID tie-break. An empty result succeeds. | `400` for an invalid cursor when pagination is used. |
| `DELETE /api/study-sessions/:id` | Session ID after student confirmation. | `204` after the owned record is removed from history and summary. | `404` for either a missing record or a record the caller does not own. After an uncertain response, refresh history to confirm removal before reporting success. |
| `GET /api/study-sessions/summary` | No date inputs for the default reporting window. | Return the calculation period, number of sessions, total study time, and study time by method. An empty period succeeds and is shown as an empty state. | Shared auth and storage errors above. |

## Key decisions

- **One record model.** Use a source field for manual and timer sessions. Separate tables would split history, summary, and deletion logic for the same student activity.
- **Study start and save time are separate.** Use study start for history and summary membership. The API assigns audit timestamps and validates the reported start before normalizing it to UTC. Using upload time would misplace a backdated manual session or an offline timer result.
- **Retry the same submission.** Keep one identifier across uncertain retries and use the verified owner plus that ID as the uniqueness boundary. A retry with a fresh ID could count the same session twice.
- **Calculate a rolling seven-day summary.** Start at the API clock's current time and go back exactly 168 hours. Include sessions whose start is at or after the lower bound and at or before the current time. Calculate study time from manual duration or timer focus duration. Counting timer breaks would inflate study time. State the range and time unit in the UI.
- **Keep account changes isolated.** Scope pending form state and history to the verified account. When the account changes or the sign-in expires, clear private state and cancel or ignore requests for the old account. A manual retry reuses the submission only for its original account.
- **Refresh history after save.** Merge the saved response into the displayed history, keyed by session ID and ordered by study start. Cancel or ignore history responses started before the save so they cannot remove the entry from the view.
- **Preserve the timer's actual totals.** Keep total, focus, and break durations in timer history even though the summary uses focus duration. Manual sessions have only the duration the student reports.
- **Leave prior browser records unclaimed.** Legacy pending results have no verified owner. Importing them under the next sign-in could attach one student's activity to another student's account.

## Data model

Add one D1 `study_sessions` table. Store an owner-scoped session ID, source, study method, UTC study start, actual total duration, optional timer focus and break durations, and API-assigned creation and update timestamps. Use integer milliseconds consistently. The manual form accepts positive whole minutes and converts them for submission. Interpret the entered date and time in the device's local zone and submit it with an explicit UTC offset. Ask for an unambiguous valid time if a clock change causes an overlap or a gap. Reject a manual session unless its start plus duration is at or before the server's current time. Timer durations must be nonnegative and total must equal focus plus break. Manual records carry no focus or break values. Use an owner/start/ID index for ordered history and the summary range.

```mermaid
erDiagram
    AUTH_IDENTITY ||--o{ STUDY_SESSION : owns
    AUTH_IDENTITY {
        string subject
    }
    STUDY_SESSION {
        string owner_id
        string session_id
        string source
        string method
        datetime started_at
        integer total_ms
        integer focus_ms
        integer break_ms
        datetime created_at
        datetime updated_at
    }
```

The auth identity is the verified Supabase subject, not a new account table.

## Reuse & cross-cutting

Apply architecture sections 8.1 and 8.2: verified ownership for every query, shared error responses, server-side validation, UTC timestamps, and atomic writes. Keep stable IDs through manual and timer retries. Follow the existing no-request-body logging rule for study methods and timestamps. Reuse the chat tests' owner-isolation and local D1 testing patterns with fabricated accounts.

## Manual entry and history increment

Progress provides manual entry and student-owned history. Manual entries use positive whole minutes with no product-level maximum, and the server rejects sessions that finish in the future. The API accepts manual entries in this increment. Timer result submission, deletion, and the summary are later increments.

## Tests

| Use case and flow | Expected check |
|---|---|
| `UC-LOG-log-study-session` main, 3a, 4a | Valid manual entry appears once in history. Cancel creates no record. Invalid fields, a session ending in the future, and ambiguous local times get a correction message and preserve the form. |
| `UC-LOG-log-study-session` 4b, 4c | Simulate a failed request and a lost success response. Retry with the same ID returns one record. Expired sign-in blocks the save. An account switch clears the draft and prevents retry under the next account. |
| `UC-LOG-delete-study-session` main, 2a | Confirm removal of either source. History and summary exclude the record after success. Cancel keeps it. |
| `UC-LOG-delete-study-session` 3a–3c | Missing and foreign records behave alike. A failed or uncertain delete is recoverable. Expired sign-in blocks the operation. |
| `UC-LOG-view-study-history` main, 2a–2c | Display only the signed-in owner's records in the agreed order, including manual and timed sessions. Verify an empty list, retry after failure, and expired sign-in. Test a stale pre-save history response and an account switch. Check `PER-study-log` separately. |
| `UC-LOG-view-study-summary` main, 2a–2c | Set a fixed clock and test the 168-hour boundaries, session count, manual duration, timer focus, method grouping, deletion, empty period, failure/retry, and expired sign-in. Check `PER-page-load` under expected load. |
| Timer save integration | An owned finalized session appears in history with its method and exact breakdown. Identical retries cannot create a duplicate. Ownerless legacy results stay local. |

## Changes to the architecture-of-record

Clarify section 8.2.2 so the API owns timestamps it generates and validates and normalizes student-reported study times. Use the existing Study record and D1 boundaries.

## Open questions & risks

- **`OI-STUDY-METHODS`** — manual entry uses the timer's preset list and requires a label for Other. Decide how to group equivalent custom labels in the summary.
- **`OI-LOG-DELETE-RETENTION`** — confirm physical deletion, any link to reflections, and how to prevent delayed or concurrent retries from recreating removed entries. Removal from the student's history and summary is required. The retention policy needs resolution before implementing deletion.
- **`OI-LOG-TIMER-HANDOFF`** — coordinate timer checkpoint changes and decide whether there is any supported recovery path for older ownerless results. The first release does not automatically import those results.

## December 1 integration correction

Automatic timer submission is included in this increment, superseding the earlier deferral. Study owns the timer-history sidebar via SidebarContext; Coach shows chat history in the same slot. The existing Progress page retains Amarachi's manual-entry/deletion workflow. Both sources share the authenticated, owner-scoped study_sessions table. Timer records additionally carry endedAt, completed, plannedMs, focusIntervalMs, and breakIntervalMs (migration 0006). Manual records derive endedAt from start plus duration; completion and planned fields are null. Automatic timer retries use immutable same-ID payloads and cannot create duplicates. See time.md for the confirmed paused-recovery and ownerless-data discard decisions.
