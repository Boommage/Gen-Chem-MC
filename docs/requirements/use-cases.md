# Use Cases

**Project:** Gen Chem Metacognition
**Team:** Team #4
**Client:** Heidi Conrad - TCU Chemistry
**Version:** 0.5

---

_**How to use this template.** Instructions appear in italic square brackets. Fill in underneath them and leave them in place until the document is stable._

_**What a use case is.** One goal a user can accomplish with your system, written as the dialogue between the actor and the system, including what happens when it goes wrong. It is the unit of work in this course: one use case becomes one issue, one branch, one pull request, and one set of tests._

_**Why the use case and not the user story.** You will meet user stories in industry, and they are a good planning tool: "As a student, I want to submit my report so that I get credit." A story is deliberately under-specified, because it is a **placeholder for a conversation** that happens later, between people. That is exactly the wrong property when the thing building your code is an agent that will implement precisely what the specification says and never ask what you meant. Use stories to plan and prioritize. Build against use cases._

_The difference that matters is the parts a story does not have: preconditions, the step-by-step flow, and above all the **extensions**, which is where the failure paths live. Most defects your team ships this semester will be in a path nobody wrote down._

## Identifiers

_Use cases are identified as `UC-<AREA>-<slug>`, where the area code groups related functionality and the slug is coined from the goal: `UC-RUB-create-rubric`, `UC-WAR-manage-activities`, `UC-STU-invite-students`._

_Pick your own area codes from your project's feature areas, three or four letters each, and list them at the top of the Use Case List. Areas correspond to the `FEAT-*` entries in your [vision and scope](vision-and-scope.md), which is where use cases come from._

_**Never renumber, rename, or repoint an identifier.** Moving a use case between areas would change its identifier, so put it in the right area the first time, and if you get it wrong, leave it. An identifier is an address, not a description._

_Within one use case, `PRE-1`, `POST-1`, and the step numbers are local and may be renumbered freely, because nothing outside the use case cites them._

## Revision History

| Date | Version | Description | Author |
|---|---|---|---|
| 2026-09-11 | 0.1 | Initial use cases derived from the vision and scope feature list | Victor Perez |
| 2026-11-16 | 0.2 | Merged the master use-case inventory into the use-case list and recorded its scope, dependencies, and open items in this document. | Team 4 |
| 2026-11-19 | 0.3 | Add use cases for `CHAT` area code | Giang Tran |
| 2026-11-20 | 0.4 | Applied the client's answers to `BNCH`: the baseline assessment is mandatory, one-time, covers study habits and chemistry knowledge, and uses questions the instructor provides to the team. Revised `UC-BNCH-complete-baseline-assessment` and `UC-BNCH-view-baseline-results`; added `UC-BNCH-view-class-baseline-results` and `UC-BNCH-view-common-terms`; withdrew `UC-BNCH-retake-baseline-assessment`. | Amarachi Chiemela, Sam Shema |
| 2026-11-29 | 0.5 | Specified `UC-ACCT-sign-in` and `UC-ACCT-sign-out` for the Supabase login increment: `@tcu.edu` email and password sign-in, required email verification, password reset deferred, and no baseline gate until `UC-BNCH-complete-baseline-assessment` is built. | Giang Tran, Aria |
| 2026-11-29 | 0.6 | Design review of `UC-ACCT-sign-in` and `UC-ACCT-sign-out`: sign-in opens the requested page or the dashboard (step 8, 8a); added extension 1c (provider unreachable during restore); method-neutral email verification (7b1); stated the revocation window; cited `BR-student-information-confidentiality` as confirmed; filed `OI-ACCT-TCU-ONLY` and `OI-ACCT-BASELINE-GATE`. | Giang Tran, Aria |
| 2026-12-01 | 0.7 | Specified `UC-ACCT-sign-up`: `@tcu.edu` email and password with an 8-character minimum, signed in immediately. Email verification is off for this increment until an email provider is chosen (`OI-ACCT-EMAIL-VERIFICATION`); an already-registered address is reported (`OI-ACCT-SIGNUP-ENUMERATION`). Password reset and research consent deferred. | Giang Tran, Aria |
| 2026-12-01 | 0.8 | Design review of `UC-ACCT-sign-up`: step 8 opens Dashboard after successful sign-up; 5c1 keeps the passwords; replaced the reference to an unlisted password-reset use case with `OI-ACCT-EMAIL-VERIFICATION`. `UC-ACCT-sign-in` PRE-2, 7b, and the token-verification note apply only while Confirm email is on; the dashboard-accounts assumption is superseded. | Giang Tran, Aria |
| 2026-12-01 | 0.9 | Victor requires first/last names at sign-up and completion of missing names on the next sign-in/session restore; Dashboard uses the signed-in student's first name. Navigation, image input and password visibility behavior clarified below. | Victor |
| 2026-12-02 | 0.10 | Design review of `UC-BNCH-complete-baseline-assessment`: the coach's use of the baseline moved out of step 14 into a follow-up awaiting `OI-BNCH-COACH-USE`; extension 12b no longer keeps unsubmitted answers; added extension 12d (a retired question set); linked the new [BNCH design](../design/bnch.md). | Amarachi Chiemela, Sam Shema |

---

## 1. Introduction

### 1.1 Purpose

_[One paragraph: this document specifies the goals users can accomplish with the system, in enough detail that a developer knows what to build and a tester knows what to check.]_

This document identifies the user goals supported by the Gen Chem Metacognition Study Assistant. The use-case list is the authoritative inventory of stable use-case identifiers; each detailed specification defines the normal flow, failure paths, data, and rules needed to implement and test that goal. Items awaiting a client or architecture decision remain in the list with their dependency stated rather than being treated as approved requirements.

### 1.2 Scope

_[Which feature areas from the vision and scope are covered here. Name the `FEAT-*` entries. If a feature has no use cases yet, say so rather than leaving the reader to notice.]_

This document covers the MVP feature areas `FEAT-benchmark-quiz`, `FEAT-guided-chatbot`, `FEAT-course-grounding`, `FEAT-pomodoro-timer`, `FEAT-study-session-log`, and `FEAT-reflection`; the candidate areas `FEAT-chat-modes`, `FEAT-study-planning`, `FEAT-account-consent`, and `FEAT-safety-escalation`; and the postponed areas `FEAT-d2l-grades-read`, `FEAT-assignment-tracker`, `FEAT-notifications`, `FEAT-leaderboard`, and `FEAT-streak`. Candidate and postponed entries reserve identifiers but are not committed MVP work.

### 1.3 Inventory Decisions and Open Items

- The client asked for an instructor (admin) view of baseline results and of common terms in students' responses. Those use cases belong to `FEAT-benchmark-quiz` and are specified under `BNCH`. Any broader instructor view still has no feature and stays excluded; an `INST` area must not be added without one.
- The dashboard is structural navigation (`USE-core-navigation`), not a separate functional use case, while it only aggregates existing widget state.
- Direct-answer requests, message edits after failure, and model-provider timeouts are extensions of `UC-CHAT-work-through-problem`, not independent use cases.
- The business-rules audit found a duplicate `BR-no-direct-answers` entry and a missing `BR-error-reflection` candidate from the client interview notes. Resolve those in [business-rules.md](business-rules.md) before treating the latter as a governing rule.

---

## 2. Use Case Template

_[The field definitions. Every use case below uses exactly these fields, in this order.]_

**UC ID and Name.** _The identifier plus a concise name stating the value this use case provides to a user. Begin with an action verb, followed by an object: "Create a rubric", not "Rubric creation" and not "Rubric management", which is a feature, not a goal._

**Created By** and **Date Created.** _Who wrote it, and when._

**Primary and Secondary Actors.** _An actor is a person or other entity outside the system that interacts with it. The primary actor initiates this use case; secondary actors participate in completing it. Actors usually correspond to the user classes you identified in the vision and scope._

**Trigger.** _The business event, system event, or user action that starts the use case. The trigger tells the system to begin testing the preconditions._

**Description.** _A brief statement of the reason for and the outcome of this use case._

**Preconditions.** _What must already be true before this use case can start. **The system must be able to test each precondition**, which is what separates a precondition from a hope. Label them `PRE-1`, `PRE-2`. Example: PRE-1. The user's identity has been authenticated._

**Postconditions.** _The state of the system at successful conclusion. Label them `POST-1`, `POST-2`. Example: POST-1. The price of the item in the database has been updated with the new value._

**Main Success Scenario.** _The actor's actions and the system's responses under normal, expected conditions, as a numbered list that alternates between the two and ends by accomplishing the goal in the name. Write "The system validates..." not "The system will validate..."; use cases are written in the present tense._

**Extensions.** _Where the real work is. Two kinds, both numbered relative to the step they branch from:_

- _**Alternative flows**, other ways the use case can still succeed. Number them `4a`, `4b` for branches from step 4, with their own sub-steps `4a1`, `4a2`. Say where the flow branches off and, if it does, where it rejoins._
- _**Exceptions**, anticipated error conditions and how the system responds. Numbered the same way._

_**A use case with no extensions is not finished.** For every step, ask: what if the input is invalid, the thing is not found, the user cancels, the user is not allowed, or the external system is down? An agent building from a flow with no failure paths will invent the error handling, and you will not find out until a demo._

**Priority.** _Relative priority of implementing this. Use the same scheme across all your use cases._

**Frequency of Use.** _Roughly how often this is performed, per an appropriate unit of time. An early indicator of load, concurrency, and transaction volume, and it is the field that tells your architecture which use cases matter._

**Business Rules.** _The `BR-*` identifiers that govern this use case. **Identifiers only, never the rule's text**, so the rule has one home in [business-rules.md](business-rules.md) and cannot go stale here._

**Associated Information.** _Everything a developer needs that is not a step: the data fields and their validation rules, quality attributes that apply, display and sort strategies, and what happens if execution fails for a systemic reason such as a network timeout. If the use case makes a durable change, say whether a failure rolls it back, completes it, or leaves it partially done._

_Data fields are specified as a table:_

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| _[field]_ | _[type]_ | _[required, format, range]_ | _[who may see or set it]_ | _[term]_ |

**Related Use Cases.** _Other use cases this one invokes or is invoked by, by identifier and name._

**Assumptions.** _Anything assumed about this use case or how it executes._

**Open Issues.** _What you do not know yet. Mirror it into [OPEN-ISSUES.md](OPEN-ISSUES.md) so it is visible in one place._

---

## 3. Use Case List

_[Your area codes, then a table of every use case by area. Write this list first, before specifying any single use case in detail. It is the cheapest thing to review with your client, and finding out you missed a whole area costs minutes here rather than a week later.]_

| Area code | Feature area | Use cases |
|---|---|---|
| `BNCH` | `FEAT-benchmark-quiz`: Benchmark Quiz (MVP) | `UC-BNCH-complete-baseline-assessment`: Complete a baseline assessment; `UC-BNCH-view-baseline-results`: View my baseline and growth over time; `UC-BNCH-view-class-baseline-results`: View the class's baseline results; `UC-BNCH-view-common-terms`: View common terms in students' responses; `UC-BNCH-retake-baseline-assessment`: _withdrawn 2026-11-20, the assessment is one-time_ |
| `CHAT` | `FEAT-guided-chatbot`: Guided Chatbot (MVP) | `UC-CHAT-work-through-problem`: Work through a chemistry problem with the coach; `UC-CHAT-check-own-answer`: Have the coach check a student-derived answer; `UC-CHAT-share-problem-image`: Share a problem via photo or screenshot; `UC-CHAT-start-new-conversation`: Start a fresh conversation; `UC-CHAT-resume-conversation`: Resume an existing conversation |
| `GRND` | `FEAT-course-grounding`: Course Grounding (MVP) | `UC-GRND-add-course-material`: Add course material for coach grounding; `UC-GRND-remove-course-material`: Remove or replace outdated course material |
| `TIME` | `FEAT-pomodoro-timer`: Pomodoro Timer (MVP) | `UC-TIME-run-study-session`: Run a timed study session; `UC-TIME-set-timer-lengths`: Set focus and break durations; `UC-TIME-abandon-study-session`: End a study session early |
| `LOG` | `FEAT-study-session-log`: Study Session Log (MVP) | `UC-LOG-log-study-session`: Log a study session done outside the app; `UC-LOG-delete-study-session`: Delete a logged study session; `UC-LOG-view-study-history`: View historical study sessions; `UC-LOG-view-study-summary`: View study patterns and metrics |
| `REFL` | `FEAT-reflection`: Reflection (MVP) | `UC-REFL-reflect-after-session`: Reflect after completing a study session; `UC-REFL-reflect-after-assessment`: Reflect after a quiz or exam; `UC-REFL-view-past-reflections`: Review past reflection entries |
| `MODE` | `FEAT-chat-modes`: Chat Modes (Candidate; `OI-MODES`) | `UC-MODE-choose-coaching-style`: Choose supportive or concise coaching style |
| `PLAN` | `FEAT-study-planning`: Study Planning (Candidate; confirm compliance with `BR-no-content-teaching`) | `UC-PLAN-create-study-plan`: Plan study-session timing and duration; `UC-PLAN-adjust-study-plan`: Modify an existing study plan |
| `ACCT` | `FEAT-account-consent`: Account & Consent (Candidate; `OI-ANONYMITY`, `OI-IRB`, `OI-PRIVACY`) | `UC-ACCT-sign-in`: Sign in to the system; `UC-ACCT-sign-out`: Sign out of the system; `UC-ACCT-use-anonymously`: Use the system without identification; `UC-ACCT-give-research-consent`: Consent to data linking for research; `UC-ACCT-withdraw-research-consent`: Withdraw prior research consent; `UC-ACCT-delete-my-data`: Delete my account data |
| `SAFE` | `FEAT-safety-escalation`: Safety Escalation (Candidate; `OI-SAFETY-ESCALATION`) | `UC-SAFE-respond-to-distress`: Get support resources when expressing distress |
| `GRAD` | `FEAT-d2l-grades-read`: D2L Grades (Postponed) | `UC-GRAD-import-grades`: Import grades from D2L |
| `TRAK` | `FEAT-assignment-tracker`: Assignment Tracker (Postponed) | `UC-TRAK-sync-assignment-deadlines`: Sync assignment deadlines |
| `NOTF` | `FEAT-notifications`: Notifications (Postponed) | `UC-NOTF-receive-study-reminder`: Receive a study reminder; `UC-NOTF-set-reminder-preferences`: Set reminder preferences |
| `GAME` | `FEAT-leaderboard`, `FEAT-streak`: Leaderboard / Streak (Postponed) | `UC-GAME-view-study-streak`: View a study streak; `UC-GAME-view-class-leaderboard`: View the class leaderboard |

### 3.1 Specification Status and Dependencies

The four active `BNCH` use cases, the `CHAT` use cases with a heading in Section 4, and `UC-ACCT-sign-in` and `UC-ACCT-sign-out` are specified there. All other entries above are inventory records awaiting their own full Section 4 specifications; their identifiers and scope classifications are retained here so they can be reviewed and traced without inventing unapproved behavior.

- `UC-BNCH-retake-baseline-assessment` is withdrawn: the client confirmed the assessment is one-time. Its identifier is kept so it is never reused.
- The instructor use cases `UC-BNCH-view-class-baseline-results` and `UC-BNCH-view-common-terms` need instructor sign-in, which no account use case covers yet (`OI-INSTRUCTOR-SIGN-IN`).
- `UC-CHAT-resume-conversation` requires persisted chat-history storage. `UC-CHAT-share-problem-image` accepts JPEG or PNG images up to 2 MB, 4096 px on either side, and 12 MP; no more than two images are retained in recent context.
- `UC-GRND-add-course-material` depends on `AS-training-data`. `UC-TIME-run-study-session` must restore state after refresh (`ROB-study-session`). `UC-LOG-view-study-history` must show a saved session within two seconds (`PER-study-log`).
- The former branch draft `UC-STDY-use-pomodoro-timer` is superseded by the three `TIME` use cases in the inventory.
- `UC-LOG-log-study-session` awaits `OI-STUDY-METHODS`. `UC-REFL-reflect-after-assessment` uses self-reported results because D2L grade import is postponed.
- Account use cases also depend on the stated security and consent decisions: `SEC-authentication`, `SEC-grade-consent`, `BR-student-information-confidentiality`, and the applicable `OI-*` entries. `UC-GAME-view-class-leaderboard` additionally requires confirmation of `BR-leaderboard-professor-only`.

---

## 4. Use Cases

### UC-BNCH-complete-baseline-assessment: The student completes a baseline assessment

**UC ID and Name:** `UC-BNCH-complete-baseline-assessment`: Complete a baseline assessment
**Created By:** Team 4 (Amarachi Chiemela, Sam Shema)
**Date Created:** 2026-09-18 (revised 2026-11-20 from the client's answers)
**Primary Actor:** student
**Secondary Actors:** none
**Trigger:** The student opens the application for the first time after signing up.
**Description:** Before using the rest of the application, the student takes a one-time baseline assessment with two parts, their current study habits and their general chemistry knowledge. The instructor provides the questions and the team includes them in the application. The system records the result as the student's baseline, so the coach can pitch its guiding questions at the student's level and the student can later see their growth against it.

**Preconditions:**

- PRE-1. The student has signed up and is signed in.
- PRE-2. The student has no completed baseline assessment.
- PRE-3. The application includes the question set the instructor provided to the team.

**Postconditions:**

- POST-1. The student's validated responses are stored and associated with the student, together with the version of the question set they answered.
- POST-2. The student's baseline is stored: their study-habit answers and a knowledge level per chemistry topic, scored from their knowledge answers.
- POST-3. The student's choice about showing their name to the instructor is stored.
- POST-4. The baseline assessment is marked complete for the student, with the date it was completed, and the student can use the rest of the application.
- POST-5. POST-1 to POST-4 are all true or none is: a failed submission stores nothing and leaves the student not complete.

**Main Success Scenario:**

1. The student opens the application for the first time after signing up.
2. The system shows that the baseline assessment is required before continuing and explains it: a one-time, ungraded assessment with a study-habits part and a general chemistry part; it has no effect on the course grade; "I'm not sure" is an acceptable answer to a chemistry question; and the coach uses the result to match its questions to what the student already knows.
3. The system asks whether the student allows the instructor to see their name with their results, explaining that otherwise the instructor sees them anonymously.
4. The student chooses yes or no.
5. The student begins the assessment.
6. The system presents a question from the question set, with its answer options and its position in the assessment (for example, "Question 3 of 12"). A chemistry question also offers "I'm not sure".
7. The student answers the question.
8. The system keeps the response in the in-progress assessment, without showing whether a chemistry answer is correct, and presents the next question.
9. The student repeats steps 7 and 8 until all questions are answered.
10. The system displays the completed assessment for review, showing every question with the student's answer and the student's name-sharing choice.
11. The student submits the completed assessment.
12. The system validates the required responses.
13. The system scores the chemistry answers by topic, stores the responses, the baseline, and the name-sharing choice, marks the assessment complete, and confirms completion to the student.
14. The system lets the student into the application.
15. Use case ends.

**Extensions:**

- **2a. The student tries to skip the assessment or go to another page:**
    - 2a1. The system explains that the assessment is required first and returns the student to it.
- **2b. The questions cannot be loaded:**
    - 2b1. The system explains that the assessment is unavailable right now and offers to try again. Nothing is stored.
    - 2b2. Whether the student waits or may use the rest of the application meanwhile is open (see Open Issues).
- **2c. The student's session has expired:**
    - 2c1. The system asks the student to sign in again and returns them to step 2 afterwards.
- **4a. The student does not choose:**
    - 4a1. The system treats the choice as required and does not continue until the student chooses yes or no.
- **7a. The student chooses "I'm not sure" on a chemistry question:**
    - 7a1. The system records the response as not known, separately from a wrong answer, and the flow continues at step 8.
- **7b. The student skips an optional question:**
    - 7b1. The system records no response for that question and the flow continues at step 8.
- **7c. The student goes back to an earlier question:**
    - 7c1. The system shows the earlier question with the student's current answer, and the student may change it. The flow continues at step 8.
- **7d. A response is not one of the offered options, or a text answer is longer than allowed:**
    - 7d1. The system rejects it with a message explaining what is accepted and keeps the student on the question (`ROB-invalid-data`).
- **8a. The student leaves or closes the application before submitting:**
    - 8a1. Nothing is stored and the assessment remains not complete.
    - 8a2. The next time the student opens the application, the flow starts again at step 2.
- **10a. The student changes an answer or their name-sharing choice during review:**
    - 10a1. The system shows that question or choice again, the student changes it, and the flow returns to step 10.
- **11a. The student submits more than once** (for example, by double-clicking):
    - 11a1. The system processes one submission and stores one set of responses.
- **12a. A required response is missing:**
    - 12a1. The system identifies the unanswered question or questions and asks the student to complete them.
    - 12a2. The student provides the missing response or responses.
    - 12a3. The flow rejoins at step 12.
- **12b. The student's session expired before submission:**
    - 12b1. The system asks the student to sign in again. Unsubmitted responses are not kept, so that no student content stays on the device; after signing in, the flow starts again at step 2.
- **12c. The student already completed the assessment** (for example, on another device):
    - 12c1. The system does not store a second set of responses or change the baseline, tells the student their assessment is already complete, and continues at step 14.
- **12d. The question set the student started is no longer accepted** (a later release retired it):
    - 12d1. The system explains that the questions have been updated, stores nothing, and the flow starts again at step 2 with the current question set. A student on a question set that is still accepted finishes it and is scored against it.
- **13a. The system cannot save the responses or calculate the baseline:**
    - 13a1. The system informs the student that the assessment could not be saved, stores nothing, and preserves the entered responses for another attempt where feasible (POST-5).
    - 13a2. The student retries submission or terminates the use case. The student stays at the assessment until it is saved.
- **14a. A student with a completed assessment opens the application:**
    - 14a1. The system does not show the assessment again and goes straight into the application. The assessment is one-time; there is no retake.

**Priority:** High
**Frequency of Use:** Once per student, on first opening the application after sign-up; about 185 students in the pilot course, mostly at the start of the semester.
**Business Rules:** `BR-student-information-confidentiality`, `BR-no-content-teaching`

**Associated Information:**

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| question | Text, part (study habits or chemistry), answer options; for chemistry, a topic and a correct option | Provided by the instructor and included in the application by the team | The correct option is never sent to the student's browser; chemistry answers are scored on the server | Benchmark Quiz |
| baseline response | One or more selected options, "not sure", or short text | Must match the question's options; required for required questions; short text has a maximum length | Visible to the student; visible to the instructor named or anonymously according to the name-sharing choice; never written to logs | Benchmark Quiz |
| name-sharing choice | Yes or no | Required | Set by the student; decides whether the instructor sees the student's name | — |
| baseline | Study-habit answers and a knowledge level per chemistry topic | Derived on the server only from the student's responses | Sent to the language model service with the student's coaching requests; visible to the instructor as the name-sharing choice allows | Benchmark Quiz |
| question-set version | Identifier | The version included in the application when the student started; changes only in a new release | — | — |
| assessment completion status and date | Boolean and date-time (UTC) | Set to complete only after the responses, baseline, and choice are stored together | Student-specific; checked every time the student opens the application | Benchmark Quiz |

The chemistry part calibrates the coach; it does not teach. The coach uses the baseline only to choose the level of its guiding questions, never to explain content or give answers (`BR-no-content-teaching`). Every request requires a signed-in student and reaches only that student's records (`SEC-authentication`, `SEC-student-isolation`); the instructor's access follows `SEC-instructor-visibility`. The submission is one transaction: if any part fails, nothing is stored and the assessment is not marked complete. The assessment should be short enough that a first-time student reaches their study plan within five minutes of finishing onboarding (`USE-study-plan`), and the page meets `USE-accessibility`. Using the baseline in coaching is a follow-up awaiting `OI-BNCH-COACH-USE`; this use case stores it. The [BNCH design](../design/bnch.md) records how this is built.

**Related Use Cases:** `UC-ACCT-sign-in`, `UC-BNCH-view-baseline-results`, `UC-BNCH-view-class-baseline-results`, `UC-CHAT-work-through-problem` (will use the baseline once `OI-BNCH-COACH-USE` is answered)
**Assumptions:** Students answer on their own, without looking answers up; the "I'm not sure" option reduces guessing.
**Open Issues:**

- How does the coach use the baseline, for example how many topics and levels, and how the baseline is added to coaching requests? (`OI-BNCH-COACH-USE`)
- If the questions cannot be loaded (extension 2b), does the student wait, or use the rest of the application until they load?
- In what form will the instructor provide the questions, with the correct answer and topic for each chemistry question, and by when? (`OI-BNCH-QUESTIONS`)
- Can a student change their name-sharing choice later, and where?

---

### UC-BNCH-view-baseline-results: The student views their baseline and growth

**UC ID and Name:** `UC-BNCH-view-baseline-results`: View my baseline and growth over time
**Created By:** Team 4 (Amarachi Chiemela, Sam Shema)
**Date Created:** 2026-11-16 (revised 2026-11-20)
**Primary Actor:** student
**Secondary Actors:** none
**Trigger:** The student finishes the baseline assessment, or later chooses to view their baseline.
**Description:** The student sees where they started, in study habits and in chemistry knowledge by topic, and how they have grown since, so they can recognize their own progress.

**Preconditions:**

- PRE-1. The student is signed in.
- PRE-2. The student has a completed baseline assessment.

**Postconditions:**

- POST-1. The student has seen their own baseline, its date, and any growth measured since.
- POST-2. Nothing is changed.

**Main Success Scenario:**

1. The student chooses to view their baseline.
2. The system retrieves the student's baseline and any later measurements of the same topics and habits.
3. The system displays the baseline by topic and habit, with its date, and shows the change since the baseline over time, in neutral and encouraging language that presents it as progress, not a grade.
4. Use case ends.

**Extensions:**

- **2a. The student has not completed the assessment:**
    - 2a1. The system takes the student to `UC-BNCH-complete-baseline-assessment`, which is required first.
- **2b. There are no later measurements yet:**
    - 2b1. The system shows the baseline alone and explains that growth appears as the student keeps using the application.
- **2c. The results cannot be loaded:**
    - 2c1. The system explains that the results are unavailable right now and offers to try again. Nothing is changed.
- **2d. The student's session has expired:**
    - 2d1. The system asks the student to sign in again and returns them to step 2 afterwards.
- **3a. The question set has changed since the student answered:**
    - 3a1. The system shows the baseline as the student answered it, not the current questions.

**Priority:** Medium
**Frequency of Use:** Once after completing the assessment, then occasionally, for example after an exam.
**Business Rules:** `BR-student-information-confidentiality`

**Associated Information:**

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| baseline | As in `UC-BNCH-complete-baseline-assessment` | Read only | The student sees only their own (`SEC-student-isolation`) | Benchmark Quiz |
| later measurement | Same topics and habits as the baseline, with a date | Source not yet decided (see Open Issues) | Student-specific | — |

The view never ranks the student or compares them with other students, consistent with the client's goal that students recognize their own patterns without feeling judged (`BO-self-reflection`, `BO-study-awareness`). It does not reveal the correct answers to the chemistry questions.

**Related Use Cases:** `UC-BNCH-complete-baseline-assessment`
**Assumptions:** The view is reachable within three clicks of the dashboard (`USE-core-navigation`).
**Open Issues:**

- The assessment is one-time, so where do the later measurements that show growth come from: study sessions, reflections, Coach conversations, or short periodic check-ins? (`OI-BNCH-GROWTH`)
- Where does the view live: on the Progress page, or in a separate profile view?

---

### UC-BNCH-view-class-baseline-results: The instructor views the class's baseline results

**UC ID and Name:** `UC-BNCH-view-class-baseline-results`: View the class's baseline results
**Created By:** Team 4 (Amarachi Chiemela, Sam Shema)
**Date Created:** 2026-11-20
**Primary Actor:** instructor
**Secondary Actors:** none
**Trigger:** The instructor wants to see where her students are starting from.
**Description:** The instructor sees the class's baseline results in the admin view, with the names of only the students who agreed to show them, so she understands her students' starting habits and knowledge while respecting each student's choice.

**Preconditions:**

- PRE-1. The instructor is signed in with instructor access.

**Postconditions:**

- POST-1. The instructor has seen class-level results and each student's results, named only where the student agreed.
- POST-2. Nothing is changed.

**Main Success Scenario:**

1. The instructor opens the class's baseline results in the admin view.
2. The system retrieves every completed baseline assessment for the course.
3. The system displays class-level results: the number of students who completed the assessment, the spread of study-habit answers, and the average knowledge level per chemistry topic.
4. The system lists each student's results, showing the student's name if they chose to share it and an anonymous label otherwise.
5. The instructor opens one student's results.
6. The system shows that student's answers and knowledge levels, under the same naming rule.
7. Use case ends.

**Extensions:**

- **1a. Someone without instructor access opens the results:**
    - 1a1. The system refuses access and shows no results.
- **2a. No student has completed the assessment yet:**
    - 2a1. The system says so and shows no results.
- **2b. The results cannot be loaded:**
    - 2b1. The system explains that the results are unavailable right now and offers to try again.
- **3a. Students answered different versions of the question set:**
    - 3a1. The system groups results by version, or shows only questions common to the versions, so that answers to different questions are not combined.
- **4a. So few students are anonymous that one could be identified:**
    - 4a1. How the system protects them is open (see Open Issues).

**Priority:** Medium
**Frequency of Use:** A few times per semester, mostly after most students have signed up.
**Business Rules:** `BR-student-information-confidentiality`

**Associated Information:**

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| student label | Name or anonymous label | The name appears only if the student's name-sharing choice is yes | Instructor only | — |
| class-level results | Counts and averages | Calculated from completed assessments only | Instructor only | Benchmark Quiz |

The anonymous label is stable, so the instructor can follow one anonymous student's results without learning who they are. Access follows `SEC-instructor-visibility`; students never see other students' results (`SEC-student-isolation`).

**Related Use Cases:** `UC-BNCH-complete-baseline-assessment`, `UC-BNCH-view-common-terms`
**Assumptions:** The pilot has one course and one instructor.
**Open Issues:**

- Should the instructor also see each student's growth since the baseline, or only the baseline?
- How are anonymous students protected when only a few students are anonymous (extension 4a)?

---

### UC-BNCH-view-common-terms: The instructor views common terms in students' responses

**UC ID and Name:** `UC-BNCH-view-common-terms`: View common terms in students' responses
**Created By:** Team 4 (Amarachi Chiemela, Sam Shema)
**Date Created:** 2026-11-20
**Primary Actor:** instructor
**Secondary Actors:** Language model service (Gemma on Cloudflare Workers AI)
**Trigger:** The instructor wants to know what her students commonly say about how they study and what they find hard.
**Description:** The coach pulls out the terms and themes that come up most often in students' own words, and the instructor sees them in the admin view, so she can spot shared habits and difficulties without reading every response.

**Preconditions:**

- PRE-1. The instructor is signed in with instructor access.

**Postconditions:**

- POST-1. The instructor has seen the most common terms and themes, with how often each appears.
- POST-2. No term is attributed to an individual student.

**Main Success Scenario:**

1. The instructor opens common terms in the admin view.
2. The system collects the students' text responses for the selected period.
3. The system asks the language model service to group them into common terms and themes.
4. The system displays the terms and themes, most frequent first, with how often each appears.
5. Use case ends.

**Extensions:**

- **1a. Someone without instructor access opens common terms:**
    - 1a1. The system refuses access and shows nothing.
- **2a. There are too few responses to show common terms:**
    - 2a1. The system says so and shows nothing.
- **3a. The language model service is unavailable, times out, or its allowance is exhausted:**
    - 3a1. The system explains that common terms are unavailable right now and offers to try again (`ROB-external-service`).
- **3b. The model's output names or quotes an identifiable student:**
    - 3b1. The system does not show that term (POST-2).
- **4a. The instructor selects a term:**
    - 4a1. How much detail the system shows, for example anonymized example phrases, is open (see Open Issues).

**Priority:** Low
**Frequency of Use:** Occasionally, for example after the first exam.
**Business Rules:** `BR-student-information-confidentiality`

**Associated Information:**

Student text is sent to the language model service to find common terms, so it leaves the application; this needs the same privacy approval as coaching requests (`OI-PRIVACY`). Terms are shown only in aggregate. The result may be generated again each time or stored; if it is stored, it is refreshed when new responses arrive.

**Related Use Cases:** `UC-BNCH-view-class-baseline-results`, `UC-BNCH-complete-baseline-assessment`
**Assumptions:** Enough students answer in their own words for patterns to appear.
**Open Issues:**

- Which responses are included: only text answers in the baseline assessment, or also Coach conversations? Coach conversations are not stored today, so including them needs chat-history storage first (`OI-BNCH-COMMON-TERMS`).
- Does this belong in `BNCH` if it includes Coach conversations? If so, it may need its own area and feature.
- What is the minimum number of responses before terms are shown, and can the instructor see example phrases?

---

## UC-CHAT-work-through-problem — Work Through a Chemistry Problem

**Created By:** Team 4  
**Date Created:** November 19, 2026  
**Primary Actor:** Student  
**Secondary Actors:** AI Model Service

**Trigger:** The student submits a chemistry problem or requests help solving one through the chat interface.

**Description:** The student works through a General Chemistry problem with guidance from the AI coach. Rather than immediately providing the solution, the system encourages the student to explain their understanding, identify relevant concepts, and determine the next steps. The AI coach is not allowed to provide the student with a direct solution. 

### Preconditions
- **PRE-1.** The chat interface is accessible to the student.
- **PRE-2.** The AI coaching service is configured and available to receive requests.

### Postconditions
- **POST-1.** The system displays a coaching response relevant to the student's chemistry problem.
- **POST-2.** The conversation contains the student's submitted problem and the AI coach's response in the active session.
- **POST-3.** The student can continue the conversation to work through subsequent steps.

### Main Success Scenario
1. The student opens the chat interface.
2. The system displays the active conversation and message input.
3. The student enters a chemistry problem and submits it.
4. The system validates the input and sends the problem with available conversation context to the AI coaching service.
5. The AI coaching service returns a response that guides the student's reasoning without immediately providing the complete solution.
6. The system displays the coaching response.
7. The student explains their reasoning or proposes the next step.
8. The system sends the student's response and available conversation context to the AI coaching service.
9. The AI coaching service evaluates the student's reasoning and returns targeted guidance or a follow-up question.
10. The system displays the guidance, allowing the student to continue working toward a solution.

### Extensions
**3a. Empty message — Exception**
- **3a1.** The system detects that the message contains no meaningful content.
- **3a2.** The system does not submit the request to the AI service.
- **3a3.** The system prompts the student to enter a question or problem.
- **3a4.** The flow returns to step 3.

**4a. AI service unavailable — Exception**
- **4a1.** The system detects a service error or timeout.
- **4a2.** The system displays an error indicating that coaching is temporarily unavailable.
- **4a3.** The system retains the student's entered problem in the current interface where possible.
- **4a4.** The student may retry from step 3.

**5a. Student requests complete answer — Alternative flow**
- **5a1.** The AI coach recognizes the request for a direct solution.
- **5a2.** The AI coach redirects the interaction toward identifying what the student knows and which step to attempt next.
- **5a3.** The flow rejoins at step 6.

**7a. Student expresses uncertainty — Alternative flow**
- **7a1.** The student indicates that they do not know how to proceed.
- **7a2.** The system forwards the response to the AI coach.
- **7a3.** The AI coach provides a smaller guiding question or conceptual hint.
- **7a4.** The flow rejoins at step 10.

**7b. Student stops participating — Alternative flow**
- **7b1.** The student leaves the conversation or stops responding.
- **7b2.** The current interaction ends without requiring the student to complete the problem.
- **7b3.** Conversation retention depends on the confirmed session-storage design.

### Priority
**High** — Core educational functionality.

### Frequency of Use
Estimated multiple times per study session, potentially several times per week per active student.

### Business Rules
- `BR-no-direct-answers` (identifier to verify against `business-rules.md`).

### Associated Information
| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| Conversation ID | String / UUID | Required if conversations are persistently identified; unique | Authorized session/user only | Conversation |
| Student message | String | Required; nonempty after trimming | Treat as untrusted input | Student Message |
| AI response | String | Required for successful response | Display only in appropriate conversation | Coaching Response |
| Conversation context | Array of messages | Valid roles and content | Do not expose other students' conversations | Conversation Context |
| Message timestamp | DateTime | Valid timestamp if recorded | Subject to retention policy | Message Timestamp |

**Quality attributes:** Understandable guidance, graceful AI failures, and continuity in the active session.

**Display strategy:** Chronological messages with clear distinction between student and AI.

**Systemic failure handling:** A failed AI request is not displayed as successful. Whether messages persist before or after successful processing remains a storage decision.

### Related Use Cases
- `UC-CHAT-check-own-answer` — Check Own Chemistry Answer
- `UC-CHAT-share-problem-image` — Share Chemistry Problem Image
- `UC-CHAT-start-new-conversation` — Start New Conversation

### Assumptions
- Students use a text-based chat interface.
- The AI receives sufficient context for multi-turn coaching.
- Coaching focuses on reasoning and reflection.
- Students may stop before completing a problem.

### Open Issues
- **OI-CHAT-01:** What are the maximum student message length and context limits?
- **OI-CHAT-02:** May students request full worked solutions in any circumstances?
- **OI-CHAT-03:** Are conversations stored permanently, temporarily, or only for the session?
- **OI-CHAT-04:** What AI response-time or timeout threshold is required?

---

## UC-CHAT-check-own-answer — Check Own Chemistry Answer

**Created By:** Team 4
**Date Created:** November 19, 2026  
**Primary Actor:** Student  
**Secondary Actors:** AI Model Service

**Trigger:** The student submits a chemistry problem with an attempted answer and requests feedback.

**Description:** The student uses the AI coach to evaluate an attempted answer. The system offers feedback on reasoning, identifies possible misconceptions, and encourages reflection and correction rather than merely revealing a solution.

### Preconditions
- **PRE-1.** The chat interface is accessible to the student.
- **PRE-2.** The AI coaching service is configured and available to receive requests.

### Postconditions
- **POST-1.** The system displays feedback addressing the attempted answer.
- **POST-2.** The answer and feedback appear in the active conversation.
- **POST-3.** The student can revise the answer or continue discussing their reasoning.

### Main Success Scenario
1. The student opens the chat interface.
2. The system displays the active conversation and message input.
3. The student submits a chemistry problem, attempted answer, and feedback request.
4. The system validates the message and sends relevant information to the AI coaching service.
5. The AI coaching service examines the answer and available reasoning.
6. The system displays feedback indicating whether the answer appears correct, incorrect, or requires clarification, with coaching guidance.
7. The student reviews the feedback and submits a revision or explanation.
8. The system forwards the student's response to the AI coaching service.
9. The AI coaching service evaluates the revision and returns guidance.
10. The system displays the feedback to help the student identify improvements.

### Extensions
**3a. Answer without original problem — Alternative flow**
- **3a1.** The system accepts the message.
- **3a2.** The AI coach determines whether available context is sufficient.
- **3a3.** If insufficient, the AI coach requests the problem or additional information.
- **3a4.** The system displays the clarification request.
- **3a5.** The student supplies the missing information and returns to step 3.

**3b. Empty message — Exception**
- **3b1.** The system detects the empty message.
- **3b2.** The system prompts for an answer or question.
- **3b3.** The flow returns to step 3.

**4a. AI service unavailable — Exception**
- **4a1.** The system detects a timeout or service failure.
- **4a2.** The system informs the student that feedback is unavailable.
- **4a3.** The student may retry.
- **4a4.** The flow returns to step 3 on retry.

**5a. Correct answer — Alternative flow**
- **5a1.** The AI coach identifies the answer as correct based on available information.
- **5a2.** The AI coach reinforces relevant concepts and asks about the reasoning.
- **5a3.** The flow rejoins at step 6.

**5b. Incorrect answer — Alternative flow**
- **5b1.** The AI coach identifies a likely error or misconception.
- **5b2.** The AI coach provides a targeted hint or question.
- **5b3.** The flow rejoins at step 6.

**5c. Uncertain evaluation — Alternative flow**
- **5c1.** The AI coach identifies ambiguity or missing information.
- **5c2.** The AI coach requests clarification instead of asserting correctness.
- **5c3.** The system displays the request at step 6.
- **5c4.** The student clarifies at step 7.

**7a. Student does not revise — Alternative flow**
- **7a1.** The student ends the interaction.
- **7a2.** The use case concludes with feedback displayed.
- **7a3.** No additional AI request is made.

### Priority
**High** — Supports reflection and learning from mistakes.

### Frequency of Use
Estimated several times per study session, especially during homework and exam preparation.

### Business Rules
- `BR-no-direct-answers` (identifier to verify).

### Associated Information
| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| Conversation ID | String / UUID | Required if persistent identifiers are used | Authorized session/user only | Conversation |
| Chemistry problem | String | Sufficient context; may come from earlier messages | Protect student content | Chemistry Problem |
| Attempted answer | String | Nonempty; format varies by problem | Appropriate conversation only | Attempted Answer |
| Student reasoning | String | Optional; may be requested | Protect student content | Student Reasoning |
| AI feedback | String | Required on success | Appropriate conversation only | Coaching Feedback |
| Revised answer | String | Optional; nonempty if submitted | Same access restrictions | Revised Answer |
| Message timestamp | DateTime | Valid if recorded | Subject to retention policy | Message Timestamp |

**Quality attributes:** Understandable, relevant, and appropriately cautious feedback.

**Display strategy:** Feedback appears after the student's submission in chronological order.

**Systemic failure handling:** Do not fabricate correctness feedback on service failure. Persistence and rollback depend on the storage architecture.

### Related Use Cases
- `UC-CHAT-work-through-problem` — Work Through a Chemistry Problem
- `UC-CHAT-share-problem-image` — Share Chemistry Problem Image
- `UC-CHAT-start-new-conversation` — Start New Conversation

### Assumptions
- Students can submit attempted answers through chat.
- AI evaluations are not guaranteed to be correct.
- Feedback develops understanding rather than assigning formal grades.
- No gradebook integration is required.

### Open Issues
- **OI-CHAT-05:** Should AI explicitly state correctness or guide self-assessment?
- **OI-CHAT-06:** Should structured math notation, equations, and units be supported?
- **OI-CHAT-07:** Should revisions be tracked separately or only as messages?
- **OI-CHAT-08:** How should ambiguous or unverifiable answers be handled?

---

## UC-CHAT-share-problem-image — Share Chemistry Problem Image

**Created By:** Team 4
**Date Created:** November 19, 2026  
**Primary Actor:** Student  
**Secondary Actors:** AI Model Service; Image Processing Service (if separate)

**Trigger:** The student selects an image of a chemistry problem to share in chat.

**Description:** The student uploads a photographed or saved chemistry problem. The system processes recognizable contents and makes them available to the AI coach so the student can receive guidance without manually transcribing the problem. This is intended behavior, not a verified implementation.

### Preconditions
- **PRE-1.** The student can access the chat interface.
- **PRE-2.** Image upload is enabled and configured.
- **PRE-3.** The configured AI or image-processing service is available to accept image inputs.

### Postconditions
- **POST-1.** The selected image is associated with the active conversation for the interaction.
- **POST-2.** The system displays the image or an attachment representation.
- **POST-3.** The AI coach displays a response based on recognizable content or requests clarification.
- **POST-4.** The student can continue discussing the problem.

### Main Success Scenario
1. The student opens the chat interface.
2. The system displays the conversation and image-attachment control.
3. The student selects the image-attachment control.
4. The system shows an image chooser with file browsing and a drag-and-drop area.
5. The student selects or drops an image containing a chemistry problem. Pasting an image into the composer follows the same validation and preview flow.
6. The system validates the image file type and size.
7. The system displays an attachment preview.
8. The student submits the image with optional text.
9. The system sends the image and accompanying text to the configured service.
10. The AI service interprets recognizable chemistry content and generates coaching guidance.
11. The system displays the image and coaching response.
12. The student continues working through the problem with the coach.

### Extensions
**5a. File selection canceled — Alternative flow**
- **5a1.** The student closes file selection without choosing an image.
- **5a2.** The system returns to chat without an attachment.
- **5a3.** The use case ends without changing the conversation.

**6a. Unsupported format — Exception**
- **6a1.** The system detects an unsupported file type.
- **6a2.** The system displays accepted formats.
- **6a3.** The system rejects the file.
- **6a4.** The student may return to step 5.

**6b. Oversized file — Exception**
- **6b1.** The system detects a file above the configured limit.
- **6b2.** The system explains the size restriction.
- **6b3.** The system rejects the file.
- **6b4.** The student may return to step 5.

**7a. Attachment removed before submission — Alternative flow**
- **7a1.** The student removes the selected image.
- **7a2.** The system clears the preview.
- **7a3.** The student may return to step 3 or end the use case.

**9a. Transmission or processing fails — Exception**
- **9a1.** The system detects an upload failure, service error, or timeout.
- **9a2.** The system displays a processing error.
- **9a3.** The system does not display a successful processing result.
- **9a4.** The student may retry from step 8.

**10a. Image unclear — Alternative flow**
- **10a1.** The AI service cannot reliably read some or all content.
- **10a2.** The AI requests a clearer image or textual clarification.
- **10a3.** The system displays the request at step 11.
- **10a4.** The student supplies clarification and returns to step 8.

**10b. Multiple problems in image — Alternative flow**
- **10b1.** The AI coach identifies multiple possible questions.
- **10b2.** The AI asks which one to discuss.
- **10b3.** The system displays the question at step 11.
- **10b4.** The student identifies the intended problem at step 12.

### Priority
**Medium (provisional)** — Useful but dependent on image-processing capabilities.

### Frequency of Use
Estimated one to several times per study session for students using printed or handwritten materials.

### Business Rules
- `BR-no-direct-answers` (identifier to verify; applies to image-based coaching).

### Associated Information
| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| Conversation ID | String / UUID | Required if persistently identified | Authorized session/user only | Conversation |
| Image file | Binary / File | Required; within supported type and size limits | Treat as untrusted upload | Problem Image |
| Image MIME type | String | Supported format; validate content, not filename alone | Prevent malicious uploads | File Type |
| Image size | Integer | Positive and within configured maximum | Enforce resource limits | File Size |
| Image attachment ID | String / UUID | Unique if stored/tracked | Prevent unauthorized access | Attachment |
| Accompanying text | String | Optional; nonempty if provided | Same restrictions as chat | Student Message |
| AI response | String | Required on successful coaching | Appropriate conversation only | Coaching Response |
| Upload timestamp | DateTime | Valid if recorded | Subject to retention policy | Upload Timestamp |

**Quality attributes:** Reliable validation, understandable errors, and cautious interpretation of unreadable notation.

**Display strategy:** Show the image alongside its message in chronological order, with a preview before submission.

**Systemic failure handling:** Reject invalid files before processing. Never report failed uploads or AI requests as successful. Storage and cleanup policies remain undecided.

### Related Use Cases
- `UC-CHAT-work-through-problem` — Work Through a Chemistry Problem
- `UC-CHAT-check-own-answer` — Check Own Chemistry Answer
- `UC-CHAT-start-new-conversation` — Start New Conversation

### Assumptions
- Students select existing images from their devices.
- A vision-capable model or service interprets image contents.
- Images may include printed or handwritten text, equations, and diagrams.
- Some images cannot be interpreted reliably.
- Image-based coaching follows the same metacognitive principles as text chat.

### Open Issues
- **OI-CHAT-09:** Which image formats are supported?
- **OI-CHAT-10:** What is the maximum image size?
- **OI-CHAT-11:** Will the existing model, a vision model, or another service process images?
- **OI-CHAT-12:** Are images stored, and for how long?
- **OI-CHAT-13:** Are multiple images per message supported?
- **OI-CHAT-14:** Is direct camera capture required or only file selection?
- **OI-CHAT-15:** How should images containing identifying or sensitive information be handled?

---

## UC-CHAT-start-new-conversation — Start New Conversation

**Created By:** Team 4
**Date Created:** November 19, 2026  
**Primary Actor:** Student  
**Secondary Actors:** None

**Trigger:** The student selects the option to start a new conversation.

**Description:** The signed-in student starts a separate saved conversation without carrying previous messages into its model context. Confirmed by Victor on November 27, 2026: discard unsent drafts on chat changes, let in-flight replies finish in their original chats, and let Gemma generate chat titles.

### Preconditions
- **PRE-1.** The student has an authenticated account and can access the saved-chat interface.
- **PRE-2.** The interface provides an enabled new-conversation option.

### Postconditions
- **POST-1.** The system displays an empty conversation ready for input.
- **POST-2.** Previous conversation messages are excluded from the new active context.
- **POST-3.** The student can submit a new message without continuing the previous conversation.
- **POST-4.** Previous conversation retention follows the configured storage policy.

### Main Success Scenario
1. The student opens the chat interface.
2. The system displays the active conversation or an empty chat.
3. The student opens the Coach sidebar panel if needed and selects "New chat."
4. The system initializes a new conversation state separate from the previous one.
5. The system clears previous messages from the active chat display.
6. The system displays an empty conversation and message input.
7. The student enters a new chemistry question or problem.
8. The system validates the input and atomically saves the owned conversation, pending turn, user message, and attachment metadata on first submission. Empty chats create no database record. Image bytes must be saved before requesting coaching for that image.
9. The AI coaching service generates a response without previous conversation messages as active context.
10. The system saves the accepted reply before displaying it. Gemma generates a short title; title failure leaves the usable fallback "New chat".
11. The conversation becomes available in the student's history. It and its images expire fourteen days after its last saved message.

### Extensions
**3a. Current conversation already empty — Alternative flow**
- **3a1.** The system determines that the active conversation has no messages.
- **3a2.** The system keeps the empty state instead of requiring another empty record.
- **3a3.** The flow rejoins at step 6.

**3b. Unsent text exists — Alternative flow**
- **3b1.** The system discards unsent text and image selections without confirmation.
- **3b2.** The flow rejoins at step 4. Previously saved messages are retained.

**3c. A response is running — Alternative flow**
- **3c1.** The student may still start a new chat or select another saved chat.
- **3c2.** The response continues and is saved only in its original conversation. It cannot replace the selected chat's contents.

**4a. Conversation initialization fails — Exception**
- Conversation IDs are prepared on first submission at step 8. A local ID-preparation failure preserves the draft and current saved conversation before any request is sent.
- **4a1.** The system detects initialization failure.
- **4a2.** The system displays an error.
- **4a3.** The system preserves the existing conversation where possible.
- **4a4.** The student may retry from step 3.

**7a. Student leaves before sending — Alternative flow**
- **7a1.** The student navigates away.
- **7a2.** The system follows its empty-conversation persistence policy.
- **7a3.** The use case ends without an AI request.

**8a. Empty message — Exception**
- **8a1.** The system detects empty input.
- **8a2.** The system prompts for a message.
- **8a3.** The flow returns to step 7.

**8b. AI service unavailable — Exception**
- **8b1.** The system detects a service error or timeout.
- **8b2.** The system displays an error.
- **8b3.** The submitted user message remains saved with a failed turn status.
- **8b4.** Retry uses the same turn ID and content. Editing a failed message creates a new turn and retains the failed record.

**8c. Message or image storage fails — Exception**
- **8c1.** The system reports the save failure and preserves the draft or unconfirmed submitted text for retry.
- **8c2.** It does not claim unsaved bytes are stored. A failed image upload can require reattaching the original file after a reload.
- **8c3.** Storage limits refuse further image operations while text chat remains available.

**10a. Response delivery is lost — Exception**
- **10a1.** The system checks the saved turn by its stable ID before offering Retry. A replay returns the accepted result without another model request.
- **10a2.** Interrupted pending attempts become retryable after two minutes. An older attempt cannot overwrite a newer attempt's reply.

### Priority
**High** — Basic chat separation and context isolation.

### Frequency of Use
Estimated one to several times per study session.

### Business Rules
No verified rule identifier specifically governs starting a new conversation.

### Associated Information
| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| Conversation ID | String / UUID | Unique if persisted; may be assigned on first message | Authorized session/user only | Conversation |
| Session/User ID | String / UUID | Valid if session/account association is used | Prevent cross-user access | User Session |
| Conversation creation time | DateTime | Valid if recorded | Subject to retention policy | Conversation Timestamp |
| Conversation messages | Array of messages | Initially empty | Isolated from other conversations | Conversation History |
| Active conversation ID | String / UUID / Null | References a valid active conversation when assigned | Prevent unauthorized selection | Active Conversation |
| Unsent draft | String | Optional; follow draft policy | Do not transfer unintentionally | Message Draft |

**Quality attributes:** Responsive transition and isolation of prior conversation context.

**Display strategy:** Show an empty message area and input beside the student's history. New chat stays available during generation. The active conversation and account scope determine which messages are displayed.

**Systemic failure handling:** Do not report a saved conversation if creation fails. Preserve previous conversation where possible. Rollback depends on whether records are created immediately or on the first message.

### Related Use Cases
- `UC-CHAT-work-through-problem` — Work Through a Chemistry Problem
- `UC-CHAT-check-own-answer` — Check Own Chemistry Answer
- `UC-CHAT-share-problem-image` — Share Chemistry Problem Image

### Assumptions
- Students can initiate separate conversations.
- New conversations exclude previous messages from active context.
- Starting a new conversation does not automatically delete the previous one.
- Saved conversations require verified student authentication; the existing stateless prototype remains a separate compatibility path.
- Empty conversations may exist only in frontend state until the first message.

### Open Issues
- **OI-CHAT-16 resolved:** save on first submitted message.
- **OI-CHAT-17 resolved:** offer the student's own saved chat history.
- **OI-CHAT-18 resolved:** require verified authentication for persistence.
- **OI-CHAT-19 resolved:** discard unsent drafts without confirmation.
- **OI-CHAT-20 resolved:** Gemma generates titles, with a safe fallback.
- **OI-CHAT-21 resolved:** let in-flight replies finish in their original chat.

---

## UC-CHAT-resume-conversation — Resume Saved Conversation

**Primary Actor:** Authenticated student. **Secondary Actors:** Supabase Auth, D1, private R2 storage, Gemma.

**Trigger:** The student opens Coach and selects a saved conversation.

**Preconditions:** The student is authenticated and admitted to the app. The selected conversation belongs to that student and has not expired.

**Postconditions:** Saved messages are shown in chronological order, private images can be reopened, and follow-up coaching uses bounded server-loaded context from this conversation only. Chat content is not exposed to other students or the instructor.

### Main Success Scenario
1. The student opens Coach and expands the sidebar if needed. The Coach panel lists the student's latest saved chats, with titles and last-message dates.
2. The student selects a chat. Any unsent draft in the previous chat is discarded without confirmation.
3. The system verifies ownership and expiration, then loads the latest message page in chronological order. Older pages remain available.
4. The system retrieves private attachments through authenticated requests and displays them alongside the saved text. Assistant Markdown and math formatting are preserved.
5. The student submits a follow-up. The system saves the user turn, obtains a reply using completed earlier pairs and the current message, and saves the accepted reply.
6. The system displays the reply and updates history activity. Saving a message renews the fourteen-day retention period; merely opening a chat or changing its title does not.

### Extensions
- **1a. No saved chats:** show the empty-history state and New chat.
- **1b/3a. Loading fails:** show a usable error and a retry control; a failed request cannot replace another selected conversation's contents.
- **2a. Generation is running:** allow switching; completion updates only its original chat.
- **3b. Missing, expired, or another student's ID:** return the same unavailable/404 response and no private fields.
- **3c. More history exists:** load bounded cursor pages, preserving order and avoiding duplicates.
- **4a. Attachment unavailable or usage-limited:** keep text usable; show image failure and an image retry control. Never put credentials into an image URL.
- **5a. Saved pending/failed turn:** show pending or failed status. Recover pending work by its known ID. Explicit Retry uses the same input/turn ID; edited input starts a separate turn.
- **5b. A response is lost or two tabs send:** recover committed results without duplicate inference; reject a competing pending turn. Conditional finalization rejects stale attempts.
- **Any step, session ends or account changes:** clear private messages, drafts, pending UI updates, and image object URLs; ignore late responses from the previous account.

**Rules and qualities:** `SEC-authentication`, `SEC-student-isolation`, `ROB-external-service`; existing coaching policy continues to govern model replies.

**Limits:** twenty conversations per list page, fifty messages per message page; existing text/image inference bounds are independent of retained display history. Retention is fourteen days from the last saved message, with immediate access refusal at expiration and bounded hourly physical cleanup.

**Open integration:** real Supabase session verification and the app-entry/baseline gate are owned by the login team. End-to-end two-real-account verification is required before this use case is marked Verified.

---

### UC-TIME-run-study-session: Run a timed study session

**UC ID and Name:** `UC-TIME-run-study-session`, Run a timed study session  
**Created By:** Team 4 (Amarachi Chiemela, Sam Shema)  
**Date Created:** 2026-11-20  
**Primary Actor:** student  
**Secondary Actors:** none  
**Trigger:** The student selects **Start** or opens the Study timer with a session to recover.  
**Description:** The student follows a timed schedule of focus and breaks and saves the time spent in each.

**Preconditions:**

- PRE-1. The student can access the Study tab.
- PRE-2. A valid schedule and a selected study method from `UC-TIME-set-timer-lengths` are ready to start.

**Postconditions:**

- POST-1. The timer has stopped after the final focus period.
- POST-2. The student's study log contains one timed-session record with actual total, focus, and break times.

**Main Success Scenario:**

1. The student starts the previewed session.
2. The system starts the first focus period and shows the selected study method, current period, and remaining time.
3. The student studies or takes a break as indicated. The system advances automatically between scheduled focus and break periods.
4. When the selected session time is used, the system stops the timer after the final focus period and freezes the accrued times.
5. The system records the study method and the actual total, focus, and break times once and confirms that the session was saved.

**Extensions:**

- **1a. The student reloads or reopens the application with a recoverable session.** The system restores the last saved position paused, excludes time while away, and offers Resume, Restart, and End session as in 3b.
- **1b. The student returns while a finalized session is awaiting save.** The system offers to retry the save with the frozen totals. For a normally completed session, retry rejoins step 5. For an early-ended session, retry rejoins step 4 of `UC-TIME-abandon-study-session`.
- **3a. The student skips an active break.** The system starts focus immediately and converts the unused part of the break to focus, preserving the selected total. Time already spent on the break remains break time. The flow continues at step 3.
- **3b. The student pauses.** The system freezes both clocks and offers **Resume**, **Restart**, and **End session**. Resume continues at step 3 from the paused position. Restart follows 3d. End session invokes `UC-TIME-abandon-study-session`. Paused time is excluded.
- **3c. The connection is temporarily lost.** The system pauses the timer and offers Resume after connection returns. Time spent disconnected is excluded. The position must satisfy `ROB-study-session`.
- **3d. The student selects Restart while paused.** The system starts a new attempt from the beginning of the original schedule with the same study method. The previous unfinished attempt does not create a log entry. The flow returns to step 2.
- **3e. The student navigates to Coach, Dashboard, or Progress in the same signed-in app.** The timer continues through focus and break periods, and automatically saves on completion. Returning to Study displays its current position or completed result. Only Study shows study history in the shared sidebar.
- **5a. Saving fails.** The system reports the failure and retains the finalized totals. The student can retry step 5 for the same session. A retry cannot create a duplicate record.

**Priority:** High (MVP)  
**Frequency of Use:** Once per timed study session.  
**Business Rules:** none

---

### UC-ACCT-sign-in: The student signs in to the system

**UC ID and Name:** `UC-ACCT-sign-in`: Sign in to the system
**Created By:** Team 4 (Giang Tran, Aria)
**Date Created:** 2026-11-29
**Primary Actor:** student
**Secondary Actors:** Supabase Auth (identity provider)
**Trigger:** The student opens the application without an active session, or opens a page that requires sign-in.
**Description:** The student proves their identity with their TCU email and password so the system can keep their saved chats and other data private to them. After a successful sign-in the system restores the session on later visits until it expires or the student signs out.

**Preconditions:**

- PRE-1. The student has an account with a `@tcu.edu` email address.
- PRE-2. The student's email address has been verified, when the identity provider's Confirm email setting is on. In this increment it is off and this precondition does not apply (`OI-ACCT-EMAIL-VERIFICATION`).
- PRE-3. The application has no active session for this browser.

**Postconditions:**

- POST-1. The browser holds a valid session for the student, managed by the auth client.
- POST-2. The application shows the student as signed in, with their email address in the account menu.
- POST-3. Requests to saved-data endpoints carry the student's access token, and the server accepts them as that student.
- POST-4. On failure, no session is stored and no private data is shown.

**Main Success Scenario:**

1. The student opens the application.
2. The system finds no active session and shows the sign-in page.
3. The student enters their email address and password.
4. The student submits the form.
5. The system checks that both fields are filled in and that the email is a `@tcu.edu` address.
6. The system sends the credentials to the identity provider and shows that sign-in is in progress.
7. The identity provider confirms the credentials and returns a session.
8. The system stores the session, shows the student as signed in, and opens the requested page (Dashboard when no valid page was requested), after collecting missing profile names as described in 8b.
9. Use case ends.

**Extensions:**

- **1a. The browser already holds a valid session:**
    - 1a1. The system restores the session without showing the sign-in page and continues at step 8.
- **1b. The stored session has expired and cannot be refreshed:**
    - 1b1. The system clears the stored session and continues at step 2, explaining that the student needs to sign in again.
- **1c. The identity provider is unreachable while the system restores a stored session:**
    - 1c1. The system explains that sign-in is unavailable right now and offers to try again. It keeps the stored session so that a retry can restore it, and shows no private data until it does.
- **5a. A field is empty:**
    - 5a1. The system marks the empty field, explains that it is required, and returns to step 3 without contacting the identity provider.
- **5b. The email is not a `@tcu.edu` address:**
    - 5b1. The system explains that only TCU email addresses can sign in and returns to step 3.
- **7a. The email or password is wrong:**
    - 7a1. The system shows one message for both cases ("Email or password is incorrect") so it does not reveal which accounts exist, keeps the email field filled in, clears the password, and returns to step 3.
- **7b. The email address has not been verified** (only when Confirm email is on; not reachable in this increment, `OI-ACCT-EMAIL-VERIFICATION`):
    - 7b1. The system explains that the student must confirm their email address first, using the verification email sent when they signed up, and returns to step 3.
- **7c. The identity provider is unreachable or paused:**
    - 7c1. The system explains that sign-in is unavailable right now and offers to try again. Nothing is stored.
- **7d. Too many failed attempts (the identity provider rate-limits the request):**
    - 7d1. The system explains that there have been too many attempts and asks the student to wait before trying again.
- **8a. The student did not request a specific page, or requested a page that does not exist:**
    - 8a1. After sign-in, the system opens the dashboard.
- **8b. The existing account has no complete first/last name profile (including session restore):**
    - 8b1. Before showing the app, the system asks for both names. Each is required, trimmed, and at most 100 characters.
    - 8b2. The student saves the names to their own identity-provider profile and continues to the requested page; Dashboard greets them by first name.
    - 8b3. A save failure keeps the entered names and offers retry. An expired session returns to sign-in. Sign out remains available; a late save cannot restore a signed-out or different account.
- **Any step after 8. The server rejects the student's access token (invalid, expired, or revoked):**
    - The system treats the student as signed out, clears private content from the screen, and continues at step 2.
    - A revoked session is rejected once its access token expires. Until then, for at most the identity provider's default access-token lifetime (one hour), the server may still accept it.

**Priority:** High. Saved chats (`UC-CHAT-*` saved-history work) can't be released without it.

**Frequency of Use:** Roughly once per student per study session on a new device or after expiry. Sessions are restored automatically otherwise. Expect up to one class section signing in around the same time before a deadline or exam.

**Business Rules:** `BR-student-information-confidentiality`. Restricting sign-in to `@tcu.edu` addresses is a team design decision pending client confirmation.

**Associated Information:**

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| Session schedule | Ordered focus and break periods | Uses the previewed schedule. Skipping a break preserves its elapsed break time and the full selected total. | Belongs to the student's session | — |
| Actual total, focus, and break times | Durations | Nonnegative. Total equals focus plus break. Paused time is excluded. | Access follows `SEC-student-isolation` | — |

Applicable requirements include `USE-core-navigation`, `ROB-study-session`, `ROB-invalid-data`, `PER-study-log`, and `SEC-student-isolation`.

**Related Use Cases:** `UC-TIME-set-timer-lengths` supplies the schedule. `UC-TIME-abandon-study-session` handles early end. `UC-LOG-view-study-history` displays the saved record.  
**Assumptions:** Normal completion and early end use the same operation to record a timed session. The timer and Log owners still need to agree who provides that operation.  
**Open Issues:** `OI-TIMER-ALERTS`

---

### UC-TIME-set-timer-lengths: Set focus and break durations

**UC ID and Name:** `UC-TIME-set-timer-lengths`, Set focus and break durations  
**Created By:** Team 4 (Amarachi Chiemela, Sam Shema)  
**Date Created:** 2026-11-20  
**Primary Actor:** student  
**Secondary Actors:** none  
**Trigger:** The student opens the Study timer setup.  
**Description:** The student chooses the total time available and the focus and break lengths for the upcoming session.

**Preconditions:**

- PRE-1. The student can access the Study tab.
- PRE-2. The timer is in setup.

**Postconditions:**

- POST-1. The student can preview a valid ordered schedule for the selected durations.
- POST-2. The previewed schedule is ready for `UC-TIME-run-study-session`.

**Main Success Scenario:**

1. The student opens timer setup.
2. The system presents the 25-, 45-, 60-, and 90-minute presets and the default 25-minute focus and 5-minute break lengths.
3. The student selects a study method and a total-duration preset or enters a custom total. Selecting **Other** opens a field for the student to enter their study method. The student can edit the focus and break lengths.
4. The system validates the inputs and previews the ordered focus and break periods. It updates the preview as the student changes valid values.
5. The student can start the previewed schedule through `UC-TIME-run-study-session`.

**Extensions:**

- **4a. A duration is invalid or incomplete, or the study method is missing.** The system identifies the affected field and prevents Start until the inputs are valid. A valid schedule can still be previewed while the method is missing. The student returns to step 3.

**Priority:** High (MVP)  
**Frequency of Use:** When a student prepares a timed study session.  
**Business Rules:** none

**Associated Information:**

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| Study method | Selection or text | A student must select one method before starting. Other requires a nonblank description. | Entered by the student | — |
| Total session duration | Whole minutes | Required. The total must be greater than zero and at most 180 minutes, including scheduled breaks. | Entered by the student | — |
| Focus and break settings | Whole minutes | Required. See `OI-TIMER-DURATION-LIMITS` for remaining bounds and whether zero is valid for a break. | Entered by the student | — |
| Session schedule | Ordered focus and break periods | Periods are sequential, begin and end with focus, and sum to the chosen total. | Belongs to the upcoming session | — |

Use the configured period lengths until reaching the end of the schedule. Shorten a final focus period to fit. If the remaining time at the end of a focus period would only form a final break, add it to that focus period. A short final focus period after a full break is allowed. Invalid inputs follow `ROB-invalid-data`.

**Related Use Cases:** `UC-TIME-run-study-session` starts the previewed schedule.  
**Assumptions:** The student can preview the schedule before deciding whether to start.  
**Open Issues:** `OI-TIMER-DURATION-LIMITS` for the remaining focus and break bounds.

---

### UC-TIME-abandon-study-session: End a study session early

**UC ID and Name:** `UC-TIME-abandon-study-session`, End a study session early  
**Created By:** Team 4 (Amarachi Chiemela, Sam Shema)  
**Date Created:** 2026-11-20  
**Primary Actor:** student  
**Secondary Actors:** none  
**Trigger:** The student selects **End session** while the timer is paused.  
**Description:** The student stops a timed session before its scheduled finish and saves the time accrued so far.

**Preconditions:**

- PRE-1. A paused timed session exists for the student and has not been finalized.

**Postconditions:**

- POST-1. The timer has stopped and the ended countdown cannot resume.
- POST-2. The student's study log contains one record with the actual total, focus, and break times accrued before the session ended.

**Main Success Scenario:**

1. The student opens the paused timer controls.
2. The student selects **End session**.
3. The system ends the timer and freezes the accrued focus and break times at the paused position.
4. The system saves the study method and the accrued total, focus, and break times once, confirms the save, and makes timer setup available again.

**Extensions:**

- **1a. The student reopens an already paused session and selects End session.** The system continues at step 3 from the saved paused position.
- **2a. The student chooses Resume or Restart.** The system follows `UC-TIME-run-study-session` and does not finalize a record for the paused attempt.
- **4a. Saving fails.** The system reports the failure and retains the finalized totals for retry. If the student returns later, the timer offers to retry the save. Each retry uses the same finalized session and can produce only one record.

**Priority:** High (MVP)  
**Frequency of Use:** When a student chooses to end a timed session early.  
**Business Rules:** none

**Associated Information:**

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| Actual total, focus, and break times | Durations | Nonnegative. Total equals focus plus break. Paused and unused scheduled time are excluded. | Access follows `SEC-student-isolation` | — |

The student may end during focus or break. The save uses the same timed-session recording operation as normal completion. Applicable requirements include `ROB-invalid-data` and `SEC-student-isolation`.

**Related Use Cases:** `UC-TIME-run-study-session` provides the running or recovered session. `UC-LOG-view-study-history` displays the saved record.  
**Assumptions:** The same recording operation accepts both normally completed and early-ended sessions.  
**Open Issues:** The timer and Log owners still need to agree who provides the timed-session recording operation.
**Related Use Cases:** no study log use case is defined yet. The record supports `FEAT-study-session-log`.  
**Assumptions:** The study log can receive a single record for a timed session.  
**Open Issues:** `OI-TIMER-DURATION-LIMITS`, `OI-TIMER-ALERTS`
| Email address | string | Required; valid email format; ends in `@tcu.edu` | Shown only to the student it belongs to. Display data, not the identity key. | — |
| Password | string | Required; length and strength rules are set by the identity provider | Never stored or logged by the application; sent only to the identity provider | — |
| Student ID (`AuthUser.id`) | string (UUID) | Issued by the identity provider | Stable identity used to own records; never accepted from the client | — |

- **Systemic failure:** Sign-in makes no durable change in the application. A failure at any step leaves the student signed out with nothing stored (POST-4).
- **Security:** Satisfies `SEC-authentication`.
- **Token verification:** The server verifies the access token's signature, issuer, expiry, and audience on every saved-data request. It requires a verified email only while Confirm email is on; in this increment the email is not verified (`OI-ACCT-EMAIL-VERIFICATION`). A user ID supplied by the client never establishes ownership. Revocation takes effect when the access token expires, within the identity provider's default lifetime of one hour.
- **Accessibility:** Labeled inputs, keyboard-only operation, and announced loading and error messages. The layout works at 320 px wide.
- **Visual design:** Reuses the existing components, colors, fonts, and CSS conventions.

**Related Use Cases:** `UC-ACCT-sign-out` (ends the session this use case starts); `UC-BNCH-complete-baseline-assessment` (will follow sign-in once built); `UC-CHAT-work-through-problem` and the saved-chat use cases (need a signed-in student); `UC-ACCT-use-anonymously` (alternative to signing in, not yet specified).

**Assumptions:**

- Accounts are created by `UC-ACCT-sign-up`.
- Students use one account each and don't share devices during a session.

**Open Issues:**

- Confirm with Heidi that sign-in is limited to `@tcu.edu` addresses (`OI-ACCT-TCU-ONLY`).
- Skipping the baseline gate in this increment differs from the client's requirement that the baseline comes before general use. Record the impact and when the gate will be added (`OI-ACCT-BASELINE-GATE`).
- How does `UC-ACCT-use-anonymously` (`OI-ANONYMITY`) relate to sign-in? Is anonymous use still in scope?
- Instructor sign-in is not covered (`OI-INSTRUCTOR-SIGN-IN`).

---

### UC-ACCT-sign-out: The student signs out of the system

**UC ID and Name:** `UC-ACCT-sign-out`: Sign out of the system
**Created By:** Team 4 (Giang Tran, Aria)
**Date Created:** 2026-11-29
**Primary Actor:** student
**Secondary Actors:** Supabase Auth (identity provider)
**Trigger:** The student chooses Sign out from the account menu.
**Description:** The student ends their session so the next person using the browser cannot see or change their data.

**Preconditions:**

- PRE-1. The student is signed in (`UC-ACCT-sign-in` succeeded).

**Postconditions:**

- POST-1. The browser holds no session for the student.
- POST-2. No private content (saved chats, messages, images, drafts) remains on screen or in application memory.
- POST-3. Browser requests in progress for the student are cancelled. Server-side work already started is left recoverable, as the chat design describes.
- POST-4. The sign-in page is shown.

**Main Success Scenario:**

1. The student opens the account menu and chooses Sign out.
2. The system cancels the student's in-progress browser requests.
3. The system ends the session with the identity provider and removes it from the browser.
4. The system clears private content from the screen and from application memory.
5. The system shows the sign-in page with a short confirmation that the student has signed out.
6. Use case ends.

**Extensions:**

- **2a. A coach response is still generating:**
    - 2a1. The system stops waiting for it in the browser and continues at step 3. The saved chat records the turn as pending or failed so the student can recover it after signing in again.
- **3a. The identity provider is unreachable:**
    - 3a1. The system still removes the session from the browser and continues at step 4, so the student is signed out on this device. The server-side session expires on its own.
- **Any step. The student is signed in in another tab:**
    - The other tab detects the sign-out, clears its private content, and shows the sign-in page.

**Priority:** High. Ships with `UC-ACCT-sign-in`.

**Frequency of Use:** Occasional. Most students close the tab instead. More common on shared or lab computers.

**Business Rules:** `BR-student-information-confidentiality`.

**Associated Information:**

- **Systemic failure:** Sign-out always completes locally (3a1). Losing the network never leaves a student's data visible.
- **Account switch:** If a different student then signs in, none of the previous student's content appears at any point.

**Related Use Cases:** `UC-ACCT-sign-in`; saved-chat use cases (their state is cleared here).

**Assumptions:** Signing out on one device does not need to sign the student out on their other devices in this increment.

**Open Issues:**

- Should sign-out end sessions on all of the student's devices? Proposed: no, this device only.

---

### UC-ACCT-sign-up: The student creates an account

**UC ID and Name:** `UC-ACCT-sign-up`: Create an account
**Created By:** Team 4 (Giang Tran, Aria)
**Date Created:** 2026-12-01
**Primary Actor:** student
**Secondary Actors:** Supabase Auth (identity provider)
**Trigger:** A student without an account chooses Create an account on the sign-in page.
**Description:** The student registers with their first and last names, TCU email address and a password and is signed in immediately. In this increment the email address is not verified; verification by emailed code is required before the system is released to students (`OI-ACCT-EMAIL-VERIFICATION`).

**Preconditions:**

- PRE-1. The student is not signed in.

**Postconditions:**

- POST-1. An account exists for the student's email address.
- POST-2. The student is signed in, as in `UC-ACCT-sign-in` POST-1 to POST-3.
- POST-3. On failure, no account is created by this attempt and no session is stored.

**Main Success Scenario:**

1. The student chooses Create an account on the sign-in page.
2. The system shows the create-account form, with the password rules visible.
3. The student enters their first name, last name, email address, a password, and the password again to confirm it.
4. The student submits the form.
5. The system checks that every field is filled in, both trimmed names are at most 100 characters, the email is a `@tcu.edu` address, the password meets the rules, and both passwords match.
6. The system sends the registration with names as profile metadata to the identity provider and shows that it is in progress.
7. The identity provider creates the account and returns a session.
8. The system stores the session, shows the student as signed in, and opens Dashboard with a greeting using their first name.
9. Use case ends.

**Extensions:**

- **1a. The student already has an account:**
    - 1a1. The student chooses Sign in instead, and `UC-ACCT-sign-in` begins.
- **5a. A field is empty:**
    - 5a1. The system marks the empty field as required and returns to step 3 without contacting the identity provider.
- **5b. The email is not a `@tcu.edu` address:**
    - 5b1. The system explains that only TCU email addresses can create an account and returns to step 3.
- **5c. The password doesn't meet the rules:**
    - 5c1. The system shows which rule is not met, keeps both passwords, and returns to step 3.
- **5d. The two passwords don't match:**
    - 5d1. The system says the passwords don't match, clears both password fields, and returns to step 3.
- **7a. The email address already has an account:**
    - 7a1. The system says an account couldn't be created with this email address and offers Sign in. It keeps the email and clears both passwords.
- **7b. The identity provider rejects the password as too weak:**
    - 7b1. The system explains the password requirement, clears both passwords, and returns to step 3.
- **7c. The identity provider is unreachable or paused:**
    - 7c1. The system explains that account creation is unavailable right now and offers to try again. It keeps the email, clears both passwords, and stores nothing.
- **7d. Too many requests (the identity provider rate-limits registration):**
    - 7d1. The system explains that there have been too many attempts and asks the student to wait before trying again.
- **7e. The identity provider creates the account but returns no session** (Confirm email has been turned back on without this use case being updated):
    - 7e1. The system tells the student the account was created and asks them to sign in, and continues at `UC-ACCT-sign-in`. Nothing private is shown.

**Priority:** High. Without it, nobody outside the team can get an account.

**Frequency of Use:** About once per student per course, concentrated in the first week a class starts using the system. Expect a whole class section signing up within the same hour.

**Business Rules:** `BR-student-information-confidentiality`. Restricting accounts to `@tcu.edu` addresses is a team design decision pending client confirmation (`OI-ACCT-TCU-ONLY`).

**Associated Information:**

| Property name | Data type | Validation rule | Security or access concerns | Glossary reference |
|---|---|---|---|---|
| First and last names | string | Both required; trimmed; at most 100 characters each | Private profile/display metadata, never an authorization or ownership identifier | — |
| Email address | string | Required; valid email format; ends in `@tcu.edu` | Shown only to its owner. Not verified in this increment, so it does not prove the student owns the address. | — |
| Password | string | Required; at least 8 characters; the identity provider may add strength rules | Never stored or logged by the application; sent only to the identity provider (`SEC-passwords`) | — |
| Password confirmation | string | Must equal Password | Never sent anywhere | — |

- **Systemic failure:** Until step 7 succeeds, nothing is stored and the student is not signed in. If the identity provider creates the account but the session can't be stored, the student can sign in with the same email and password.
- **Security:** Satisfies `SEC-passwords`. `SEC-authentication` is met for sessions, but in this increment an account does not prove ownership of its email address, so someone could register a TCU address that isn't theirs. Acceptable only while the system holds team test data (`OI-ACCT-EMAIL-VERIFICATION`).
- **Accessibility:** Labeled inputs, keyboard-only operation, announced loading and error messages, and a layout that works at 320 px wide.
- **Visual design:** Reuses the sign-in page's layout and the existing components, colors, fonts, and CSS conventions.

**Related Use Cases:** `UC-ACCT-sign-in` (1a; 7a; 7e); password reset (after an email provider exists, `OI-ACCT-EMAIL-VERIFICATION`); `UC-ACCT-give-research-consent` (not part of sign-up in this increment).

**Assumptions:**

- The Supabase project has Confirm email off for this increment.
- Only the team and test users create accounts until `OI-ACCT-EMAIL-VERIFICATION` is resolved.

**Open Issues:**

- `OI-ACCT-EMAIL-VERIFICATION`: choose an email provider and restore verification by emailed code before release to students.
- `OI-ACCT-TCU-ONLY`: confirm with Heidi that only `@tcu.edu` addresses can register.
- Should research consent be collected at sign-up once `OI-IRB` is resolved?

### December 1 usability clarification

Navigating between app sections does not cancel an in-flight Coach response. It continues in its original conversation, saves, and replaces Thinking when finished; returning before completion shows its live pending state. Sign-out/account changes still clear private UI and cancel browser requests. A full reload remains a separate saved-turn recovery path.

Sign-in, sign-up, and confirmation password fields begin masked and offer individually labelled eye buttons inside the input. Toggling does not submit or change the value, and clearing a field resets it to masked. Image paste/drop/browse share the existing single-image MIME, size, dimension and browser-decode validation; ordinary text paste is preserved.


### December 1 automatic study-save timestamp clarification

For UC-TIME-run-study-session and UC-TIME-abandon-study-session, automatic browser timer saves accept start/end times at most five seconds ahead of the server to accommodate clock skew. The captured timestamps and elapsed totals are retained unchanged. Invalid ordering, inconsistent durations, larger future offsets and unauthorized saves still fail visibly; manual study logging retains strict future-date validation. A successful save updates the Study sidebar automatically without requiring Retry.
