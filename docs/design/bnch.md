# Baseline Assessment Design

**Project:** Gen Chem Metacognition
**Team:** Team #4 (BNCH owners Amarachi Chiemela and Sam Shema; Victor coordinates shared files)
**Area:** `UC-BNCH`

> **Realizes:** `UC-BNCH-complete-baseline-assessment`. No `FR-BNCH-*` requirement exists.
> **Depends on:** `FEAT-benchmark-quiz`; `BR-student-information-confidentiality`; `BR-no-content-teaching`; `SEC-authentication`; `SEC-student-isolation`; `SEC-instructor-visibility` (the stored name-sharing choice); `ROB-invalid-data`; `USE-study-plan`; `USE-accessibility`; `UC-ACCT-sign-in` and `UC-ACCT-sign-up` (a verified student whose profile is complete).
> **See:** [use cases](../requirements/use-cases.md#uc-bnch-complete-baseline-assessment-the-student-completes-a-baseline-assessment), [business rules](../requirements/business-rules.md), [architecture-of-record](architectural-design.md) (5.2, 6.2, 8.1, 8.2), [team guide](auth-chat-team-guide.md), [account design](acct.md)
> **Designed against:** `main` at `f797f82`, updated to `8375e01` (2026-12-02), which includes the merged foundation (#36), sign-in and sign-out (#40), sign-up (#48), saved chats (#37, #42), and the study log (#41, #49). This design uses their interfaces (`AuthUser`, `apiRequest`, the `{ error: { code, message } }` envelope, `requireUser`) and changes none of them. It adds one route family to `backend/app.ts`, which Victor applies.
> **Supersedes:** [design-of-record.md](design-of-record.md), the earlier study-habits-only design.

---

## Overview

On first opening the application after sign-in, a student without a completed baseline assessment sees the assessment instead of the application. They choose whether the instructor may see their name, answer the study-habits and chemistry questions one at a time, review, and submit. The Worker checks the answers against the question set, scores the chemistry part by topic, and stores the responses, the per-topic scores, the name-sharing choice, and completion in one D1 transaction. Only then is the student let in.

Three things are deliberately not here:

- **The coach does not use the baseline yet.** How it should is open (`OI-BNCH-COACH-USE`), and using it means changing `backend/model.ts` and `policy.ts`. This design stores the baseline so that follow-up needs no schema change. The use case records this split.
- **The instructor views** (`UC-BNCH-view-class-baseline-results`, `UC-BNCH-view-common-terms`) wait for `OI-INSTRUCTOR-SIGN-IN`. The stored name-sharing choice is what they will read.
- **The real questions** wait for `OI-BNCH-QUESTIONS`. A short sample set, marked `SAMPLE` in code and on screen, stands in for them.

## Components & classes

```mermaid
classDiagram
    direction LR
    class questions {
        <<new, backend/baseline, server only>>
        QUESTION_SETS by version
        CURRENT_VERSION
        publicQuestionSet(version)
    }
    class validation {
        <<new, backend/baseline>>
        parseSubmission(body, questionSet)
    }
    class scoring {
        <<new, backend/baseline>>
        scoreByTopic(questionSet, responses)
    }
    class BaselineRepository {
        <<new, backend/baseline>>
        completion(userId)
        complete(userId, submission, scores, now)
    }
    class routes {
        <<new, backend/baseline>>
        handleBaseline(request, env, user)
    }
    class baselineTypes {
        <<new, shared/baseline.ts>>
        request and response types only
    }
    class createAppHandler {
        <<reused, backend/app.ts, Victor adds route>>
    }
    class BaselineGate {
        <<new, features/baseline>>
    }
    class BaselineAssessment {
        <<new, features/baseline>>
    }
    class baselineApi {
        <<new, features/baseline>>
    }
    class apiRequest {
        <<reused, src/lib/api.ts>>
    }
    class RequireAuth {
        <<reused, features/auth>>
    }
    createAppHandler --> routes : /api/baseline, verified AuthUser
    routes --> questions
    routes --> validation
    routes --> scoring
    routes --> BaselineRepository
    RequireAuth --> BaselineGate : children when authenticated
    BaselineGate --> baselineApi
    BaselineGate --> BaselineAssessment : when required
    BaselineAssessment --> baselineApi
    baselineApi --> apiRequest
    baselineApi ..> baselineTypes
    routes ..> baselineTypes
```

Paths are under `gen-chem-mc/`.

- **`backend/baseline/questions.ts`** (new, **server only**): every question set the application still accepts, keyed by version, and `CURRENT_VERSION`. Each question has an ID, a part (`habits` or `chemistry`), text, options, and whether it is required; a chemistry question also has a topic and its correct option, and always allows "I'm not sure". `publicQuestionSet(version)` returns the set without correct options or topics' answers. Until `OI-BNCH-QUESTIONS` is answered, the only set is `sample-1`, marked `SAMPLE`.
- **`backend/baseline/validation.ts`** (new): `parseSubmission` checks the body against the question set the student started: every question ID exists, options belong to their question, a single-choice question has one option, "not sure" only on chemistry questions, short text at most 500 characters, every required question answered, and `shareName` is a boolean. It returns the submission or a `BaselineError` naming the question numbers (7d, 12a).
- **`backend/baseline/scoring.ts`** (new): for each chemistry topic, counts correct, incorrect, not sure, and unanswered answers.
- **`backend/baseline/repository.ts`** (new): all SQL, every statement bound to `user.id`. `complete()` writes the assessment, its responses, and its topic scores in one `DB.batch()`.
- **`backend/baseline/routes.ts`** (new): `handleBaseline(request, env, user)`, the two operations below, and the mapping of `BaselineError` to `failure()`.
- **`shared/baseline.ts`** (new): request and response types only. It holds no answers, because everything in `shared/` is bundled into the browser.
- **`src/features/baseline/BaselineGate.tsx`** (new): rendered by the coordinator patch inside `RequireAuth`, around the app shell. It asks `GET /api/baseline`; on `complete` or `not-required` it renders the shell (14, 14a); on `required` it renders `BaselineAssessment` instead (2, 2a); on failure it shows the unavailable message with Try again (2b).
- **`src/features/baseline/BaselineAssessment.tsx`** (new): the explanation (2), the name-sharing choice (3, 4), one question at a time with "Question N of M" (6 to 9), back navigation (7c), review with change links (10, 10a), and submit with a busy state (11, 11a). Answers live only in component state until submitted. Built on `PageHeader`, the existing tokens and buttons, and the 760 px breakpoint.
- **`src/features/baseline/baselineApi.ts`** (new): `getBaseline(token)` and `submitBaseline(token, body)` through `apiRequest`.
- **`src/features/baseline/baseline.css`** (new): `baseline-` selectors only.
- **`migrations/0007_baseline.sql`** (new; Victor and DJ own `migrations/` and set the number; 0007 is the next free number on `8375e01`): the three tables below.
- **Reused unchanged:** `shared/api.ts`, `shared/auth.ts`, `backend/http.ts`, `backend/env.ts`, `src/lib/api.ts`, `RequireAuth`, `AppLayout`, `PageHeader`.

**Coordinator patch (Victor applies):**

- `backend/app.ts`: route `/api/baseline` the way `/api/study-sessions` is routed: through the same team-token, bearer, and `requireUser` checks, then call `handleBaseline` imported from `backend/baseline/routes.ts`. A missing token says "Sign in to take the baseline assessment." and a thrown error returns `BASELINE_UNAVAILABLE` (503). `AppHandlers` is unchanged.
- `App.tsx`: inside `RequireAuth`, wrap the shell in `<BaselineGate>`. `RequireAuth` renders `CompleteProfile` until the student has a first and last name, so the gate runs after that step, including straight after sign-up (`UC-ACCT-sign-up` step 8 opens the Dashboard, which the gate replaces while the assessment is required).
- `wrangler.jsonc`: add the `BASELINE_GATE` variable, `"off"` in every environment until the setup checklist is done.

## Sequence

### UC-BNCH-complete-baseline-assessment: completing the baseline assessment

```mermaid
sequenceDiagram
    actor S as Student
    participant G as BaselineGate
    participant A as BaselineAssessment
    participant W as Worker /api/baseline
    participant DB as D1
    S->>G: opens the application, signed in (1)
    G->>W: GET /api/baseline (2)
    W->>DB: completion for the verified user (2, 14a)
    DB-->>W: none
    W-->>G: required, current question set without answers (2)
    G->>A: show the assessment instead of the application (2, 2a)
    A-->>S: explanation and name-sharing choice (2, 3)
    S->>A: chooses yes or no (4), begins (5)
    loop until every question is answered (6 to 9)
        A-->>S: question N of M; "I'm not sure" on chemistry (6)
        S->>A: answers (7)
        A->>A: keeps the answer in page memory, no feedback (8)
    end
    A-->>S: review: every answer and the choice (10)
    S->>A: submit (11)
    A->>W: POST /api/baseline: version, shareName, responses (11)
    W->>W: validate against the started version (12)
    W->>W: score chemistry by topic (13)
    W->>DB: batch: assessment, responses, topic scores (13, POST-1 to POST-5)
    DB-->>W: committed
    W-->>A: 201 completedAt (13)
    A-->>S: completion confirmed (13)
    A->>G: complete
    G-->>S: the application (14)
```

### Gate states

```mermaid
stateDiagram-v2
    [*] --> checking
    checking --> application: complete (14a) or gate off
    checking --> assessment: required (2)
    checking --> unavailable: request failed (2b)
    unavailable --> checking: Try again (2b1)
    assessment --> application: 201 or BASELINE_ALREADY_COMPLETE (14, 12c)
    assessment --> checking: QUESTION_SET_RETIRED (12d)
```

A 401 from either request goes to the sign-in page through `AuthProvider` (2c, 12b). Unsubmitted answers are not kept; after signing in, the gate starts again at `checking`.

## API contract

Errors use the 8.2.1 envelope through `failure()` in `backend/http.ts`. Both operations run after `app.ts`'s team-token, bearer, and `requireUser` checks, so a missing or invalid token is the existing 401 (2c, 12b) and an auth outage is the existing 503.

| Operation | Caller (who may) | Request | Success | Errors, by extension |
|---|---|---|---|---|
| Get baseline status (`GET /api/baseline`, steps 2, 14a) | The Web Application via `apiRequest`, for the signed-in student; identity only from the verified token | None | `{ status: "complete", completedAt }`; `{ status: "not-required" }` when `BASELINE_GATE` is not `"on"`; or `{ status: "required", questionSet: { version, sample, questions: [{ id, number, part, text, options: [{ id, text }], multiple, required, allowsNotSure, maxLength? }] } }`. Never a correct option. | No `DB` binding or a query failure: `BASELINE_UNAVAILABLE` 503 → 2b. |
| Submit the assessment (`POST /api/baseline`, steps 11 to 13) | Same | JSON `{ questionSetVersion, shareName, responses: [{ questionId, optionIds?, notSure?, text? }] }`; any user identifier in the body is ignored | 201 `{ completedAt }` (UTC, Worker clock) | Not JSON or unreadable: `INVALID_BODY` 400. Over the body limit: `BODY_TOO_LARGE` 413. `shareName` missing: `INVALID_RESPONSES` 400 → 4a. Unknown option, wrong part, too long: `INVALID_RESPONSES` 400 naming the question numbers → 7d. Required question unanswered: `INVALID_RESPONSES` 400 naming them → 12a. Version no longer accepted: `QUESTION_SET_RETIRED` 409 → 12d. Already complete, including a parallel second submit: `BASELINE_ALREADY_COMPLETE` 409 → 11a, 12c, nothing changed. Batch failure: `BASELINE_UNAVAILABLE` 503 → 13a, nothing stored. |

Messages are written for the student and never include an exception's text (8.2.1).

## Key decisions

**Questions are versioned server code, not database rows.** The instructor provides them to the team, and the use case says the set changes only in a new release. Rejected: a questions table with an admin screen, which no use case asks for.

**A student finishes the version they started.** `QUESTION_SETS` keeps every accepted version; the browser sends the version it was given, and the Worker validates and scores against that version. A version is removed only in a later release, after anyone could still be in the middle of it, so 12d is rare. Rejected: refusing any submission that is not the current version, which would restart students whenever a release lands.

**Correct answers never leave the Worker.** `publicQuestionSet` strips them, and scoring runs only in `scoring.ts` (use case, Associated Information). Rejected: putting the question set in `shared/`, which is bundled into the browser.

**The baseline is stored as per-topic counts, not a level.** How the coach turns a baseline into a level is open (`OI-BNCH-COACH-USE`). Counts of correct, incorrect, not sure, and unanswered answers per topic let that be decided later with no schema change. Rejected: computing a level now and guessing its scale.

**One D1 batch writes everything.** The assessment row, its responses, and its topic scores commit together or not at all (POST-5, 8.2.8). `user_id` is the assessment's primary key, so a double click, a second tab, or a second device cannot store a second set (11a, 12c). The page also disables Submit while busy. Rejected: writing completion after the responses in a second request.

**Unsubmitted answers live only in page memory.** Leaving stores nothing (8a). When a session ends mid-assessment the answers are not kept, and the student starts again after signing in (12b, revised in the use case). Rejected: drafts in browser storage, which breaks the sign-out promise that no student content stays on the device (`UC-ACCT-sign-out` POST-2); and server-side drafts, which add a table and an endpoint for a rare case. Server drafts can be added later without changing this design.

**The Worker's validation is the one that counts** (8.2.5). The page marks unanswered required questions itself, so the frozen error envelope needs no per-question fields; the server message names question numbers as the backstop.

**The gate has an off switch.** `BASELINE_GATE` must be `"on"` for the gate to block anyone; otherwise `GET` returns `not-required`. This keeps a broken or sample question set from locking every student out, and lets the team admit students before the real questions arrive (`OI-ACCT-BASELINE-GATE`). Rejected: an always-on gate, which turns any baseline fault into an outage of the whole application.

**When the status check fails, the student waits.** With the gate on, a failed `GET` shows the unavailable message and Try again rather than letting the student in (2b1). Whether the student may use the application meanwhile is still open (2b2); this is the safe default until it is answered.

## Data model

New tables in `migrations/0007_baseline.sql`, following `0001_conversations.sql`: text IDs, `user_id` is the verified Supabase subject, timestamps are ISO 8601 UTC from the Worker clock (8.2.2), and every row carries its owner and created and updated times (8.2.9).

```mermaid
erDiagram
    baseline_assessments ||--|{ baseline_responses : has
    baseline_assessments ||--o{ baseline_topic_scores : has
    baseline_assessments {
        text user_id PK "verified Supabase subject"
        text question_set_version
        int share_name "0 or 1"
        text completed_at
        text created_at
        text updated_at
    }
    baseline_responses {
        text user_id PK
        text question_id PK
        text option_ids "JSON array or null"
        int not_sure "0 or 1"
        text answer_text "null or at most 500 characters"
        text created_at
    }
    baseline_topic_scores {
        text user_id PK
        text topic PK
        int correct
        int incorrect
        int not_sure
        int unanswered
        text created_at
    }
```

`baseline_responses` and `baseline_topic_scores` reference `baseline_assessments (user_id)` with `ON DELETE CASCADE`, so deleting a student's assessment removes everything with it. A skipped optional question has no response row (7b). "I'm not sure" is `not_sure = 1` with no options, kept apart from a wrong answer (7a).

## Reuse & cross-cutting

- **Authentication and authorization:** `requireUser` in `app.ts`; identity only from the verified `sub` (8.1). The instructor's access to these tables belongs to the instructor use cases and follows `SEC-instructor-visibility` and the stored `share_name`.
- **Error handling:** `failure()` and the shared envelope (8.2.1).
- **API conventions:** `/api/baseline` under the existing prefix and router (8.2.3).
- **Validation:** `validation.ts` is the check that counts (8.2.5).
- **Time:** `completed_at` and every timestamp from the Worker clock, in UTC; tests pass the time in (8.2.2).
- **Persistence and concurrency:** one batch per submission (8.2.8).
- **Logging:** nothing in this area logs a response, a score, the name-sharing choice, or an error object (8.2.7, `AGENTS.md`). A completed submission may log `baseline_completed` with the question-set version only.
- **Configuration:** `BASELINE_GATE` (8.2.6). It is not a secret.
- **Testing:** made-up students, a fake D1, and a fake `apiRequest` (8.2.10).
- **Web Application shell:** `PageHeader`, the tokens in `index.css`, and the existing button and focus styles (guide §7).

## Setup checklist

Before `BASELINE_GATE` is set to `"on"` in any environment:

- [ ] The instructor's question set is in `questions.ts` as a new version and is `CURRENT_VERSION` (`OI-BNCH-QUESTIONS`). The sample set is never gated on in production.
- [ ] `0007_baseline.sql` is applied to that environment's D1 database.
- [ ] The client has agreed when the gate goes on (`OI-ACCT-BASELINE-GATE`).

## Dependencies on other teams

- **Coordinator (Victor):** the coordinator patch above, the migration number, and the `wrangler.jsonc` variable. The BNCH build PR includes the patch for him to apply.
- **Login (Giang and Aria):** `RequireAuth` must render its children only when authenticated, and a 401 from `apiRequest` must end in the sign-in page (their design already does both).
- **Build order:** nothing blocks the build. The foundation, sign-in, sign-up, and the D1 binding are on `main`; the build PR adds the BNCH files and the coordinator patch for Victor.

## Tests

| Use case, flow | Level | Asserts |
|---|---|---|
| Main flow | component (`BaselineGate` with a fake API) and unit (`routes` with a fake D1) | `required` shows the explanation, choice, numbered questions, and review; submit sends the version, choice, and answers; 201 shows the confirmation and then the application; the three tables hold one assessment for that user with the right counts |
| 2a | component | While required, the application's navigation is not rendered; nothing outside the assessment is reachable |
| 2b | component | A failed `GET` shows the unavailable message and Try again; Try again repeats the request; nothing is sent to `POST` |
| 2c, 12b | component | A 401 from either request reaches the sign-in path; after signing in the assessment starts again at the explanation |
| 4a | component and unit | Begin is disabled until yes or no is chosen; a `POST` without `shareName` returns `INVALID_RESPONSES` and stores nothing |
| 7a | unit (`validation`, `scoring`) | "Not sure" is stored as `not_sure` and counted separately from incorrect; it is refused on a study-habits question |
| 7b | unit | A skipped optional question stores no response row and counts as unanswered |
| 7c, 10a | component | Back shows the earlier question with its answer; a change from review returns to review with the new answer |
| 7d | unit | Unknown question or option IDs, two options on a single-choice question, and text over 500 characters return `INVALID_RESPONSES` naming the question numbers; nothing stored |
| 8a | component | Unmounting before submit sends nothing; mounting again starts at the explanation |
| 11a | component and unit | A double click sends one request; two parallel submissions store one set and the second gets `BASELINE_ALREADY_COMPLETE` |
| 12a | unit and component | A missing required answer returns `INVALID_RESPONSES` naming it; the page marks it before sending |
| 12c | unit and component | A completed student's `POST` returns `BASELINE_ALREADY_COMPLETE`, changes nothing, and the page continues to the application |
| 12d | unit and component | A submission for a version no longer in `QUESTION_SETS` returns `QUESTION_SET_RETIRED`; the page explains and restarts with the current set. A submission for an older version still accepted is scored against that version |
| 13a | unit and component | A failing batch stores no row in any table and leaves the student required; the page keeps the answers and Retry succeeds |
| 14a | component and unit | A completed student's `GET` returns `complete` and the application renders without the assessment |
| Gate off | unit | With `BASELINE_GATE` unset or not `"on"`, `GET` returns `not-required` and the application renders |
| `SEC-student-isolation` | unit | A `userId` in the body is ignored; reads and writes use only the verified user; another user's assessment is never returned |
| Correct answers stay on the server | unit | The `GET` body contains no correct option for any question |
| `AGENTS.md` logging rule | unit | No log line contains a response, a score, or the name-sharing choice |
| `USE-accessibility` | component | Every question is a labelled group; the position "Question N of M" and errors are announced |

## Changes to the architecture-of-record

Applied in this branch to [architectural-design.md](architectural-design.md):

- **5.2:** the Baseline assessment component owns both parts, scoring by topic, and the name-sharing choice, and stores them in D1 (was "Database protocol TBD" and study habits only).
- **6.2:** the runtime view adds the scoring step and the version check.
- **8.1 Authorization:** the instructor view is no longer provisional; the client confirmed it with `BR-student-information-confidentiality` (2026-11-20).

## Follow-up: the coach uses the baseline

When `OI-BNCH-COACH-USE` is answered: read the student's `baseline_topic_scores` in the coaching request path and pass a summary to the model under `BR-no-content-teaching`. That touches `backend/model.ts` and `policy.ts` (Victor's files, and `AGENTS.md` requires `policy.ts`'s tests to keep passing), so it is its own design change and pull request. No schema change is expected.

## Open questions & risks

**For the client** (in [`OPEN-ISSUES.md`](../requirements/OPEN-ISSUES.md)):

- The questions, with the topic and correct answer for each chemistry question, and by when (`OI-BNCH-QUESTIONS`). Suggested: send the instructor a template and ask for it by 2026-12-05.
- How the coach uses the baseline (`OI-BNCH-COACH-USE`).
- When the gate must go on (`OI-ACCT-BASELINE-GATE`), and whether a student may use the application while the assessment cannot load (use case 2b2).
- Whether a student can change their name-sharing choice later.

**For the team:**

- Victor to confirm the migration number and to apply the coordinator patch.
- Amarachi and Sam to agree the sample questions are clearly marked as samples on screen.

**Risks accepted:**

- Without the instructor's questions, demonstrations use the sample set.
- A student whose session ends mid-assessment loses their unsubmitted answers (12b).
