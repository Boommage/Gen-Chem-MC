# Architectural Design

**Project:** Gen Chem Metacognition
**Team:** #4
**Client:** Heidi Conrad, Chemistry Department, Texas Christian University
**Version:** 0.1

---

_**How to use this template.** Instructions appear in italic square brackets. Fill in underneath them and leave them in place until the document is stable. Every section says which checkpoint it is due at. A section that is not due yet stays as it is; do not fill it with guesses to make the document look finished._

_**What this document is.** Your system's **architecture-of-record**: the one map of the whole system, every use case area, every component, every external system, and the few decisions that are expensive to change later. It is **breadth-complete and depth-shallow**. Every part of the system is named, and nothing is designed further than its responsibility. How one use case works inside its component is a design-of-record, which comes in week 7, one per use case area, and it is written against real code._

_**What it is not.** A second copy of your requirements. The specification says what the system must do and how well; this document says how the system is shaped to do it. It **cites** `UC-*`, `CO-*`, `SEC-*`, `PER-*` and the rest by identifier and never restates them. A threshold that appears here and nowhere in the specification is a requirement hiding in the wrong document._

_**The test for what belongs here.** Decide now what is hard to reverse, affects the whole system, and is forced by a quality attribute or a constraint: how many deployables, where the data lives, how users sign in, which external systems you depend on. Leave to per-area design what is local and cheap to change: class names, endpoint shapes, table columns._

_**Structure.** The sections follow **arc42** (Starke and Hruschka), with **C4** diagrams (Simon Brown) for context and containers, written as mermaid so they diff in git. All twelve arc42 sections are here in arc42's order, numbering, and titles. The three subsections whose content another document already owns (the requirements overview, the stakeholders, and the quality requirements overview) are kept as one-line links to that document, so the numbering matches arc42's and nothing is written twice. arc42 orders sections by topic, not by when you write them, so Checkpoint 1 covers sections 1–5, 8, and 9, and sections 6 and 7 come later. The full worked example is Project Pulse's [architecture-of-record](https://github.com/Washingtonwei/project-pulse/blob/main/docs/design/architectural-design.md); read it for the shape, then write your own, because your client's quality attributes are not Project Pulse's.]_

## Identifiers

_[The new identifiers this document creates. Everything else it cites keeps the identifier of the document that owns it.]_

| Space | For | Example |
|---|---|---|
| `KD-<slug>` | Key architectural decisions | `KD-single-deployable` |
| `QS-<slug>` | Quality scenarios | `QS-cross-employee-order-denied` |
| `RISK-<slug>` | Technical risks | `RISK-payroll-api-unavailable` |
| `TD-<slug>` | Technical debt the architecture knowingly carries | `TD-no-rate-limiting` |

_[These are slugs, like every other identifier in your project, so an inserted decision renumbers nothing and a citation says what it points at. Project Pulse uses the same form: `KD-modular-monolith`, `QS-cross-team-denial`.]_

## Revision History

| Version | Date | Author | Change |
|---|---|---|---|
| 0.1 | 2026-10-02 | Team 4 | Initial draft for Checkpoint 1 |
| 0.2 | 2026-11-06 | Team 4 | Replaced the Python API on Vercel with a TypeScript API on Cloudflare Workers (`KD-typescript-worker`). Updated the instructor view. Renamed `SM-no-answer-leak` to `SM-no-answer-given`. |
| 0.3 | 2026-11-29 | Giang Tran, Aria | Designed `UC-ACCT-sign-in` and `UC-ACCT-sign-out`: replaced the provisional sign-in flow in 6.1 with Supabase Auth sign-in and Worker token verification, named Supabase Auth as the Identity and access dependency in 5.2, and recorded the verification method, required project settings, and revocation window in 8.1. |
| 0.4 | 2026-12-01 | Giang Tran, Aria | Designed `UC-ACCT-sign-up`: recorded in 8.1 the temporary deviation from verification by emailed code (Confirm email off, minimum password length 8) until `OI-ACCT-EMAIL-VERIFICATION` is resolved. |
| 0.5 | 2026-12-02 | Amarachi Chiemela, Sam Shema | Designed `UC-BNCH-complete-baseline-assessment` ([bnch.md](bnch.md)): the Baseline assessment component covers study habits and chemistry knowledge, scores by topic, stores the name-sharing choice in D1 (5.2); the runtime view checks the question-set version and scores before saving (6.2); the instructor view is confirmed by the client and includes baseline results under the name-sharing rule (8.1). |

---

## 1. Introduction and Goals
Neocortex is a metacognition, student-success, and study platform for General Chemistry students. The app utilizes a dynamic chat that encourages student growth and development throughout their coursework. 

### 1.1 Requirements overview

The platform's functional requirements live in the requirements specs under ../requirements/ (a Wiegers/Beatty-style SRS plus use cases, glossary, and business rules), not here. This document realizes those requirements and does not restate them.

### 1.2 Quality goals

> The architecturally significant quality attributes that drive the design, in priority order. The full quality-attribute *requirements* live in the requirements specs; this states the architecture's **response** to the ones that most shape the structure, and [10. Quality Requirements](#10-quality-requirements) makes them measurable.


_[The **three** quality attributes that most shape your system, in priority order. Pick them from section 9 of your [specification](../requirements/software-requirements-specification.md) and cite their identifiers. If you cannot rank them, ask your client which one they would give up first; that answer is the ranking._

_These are usually the top rows of the table in section 9.1, and the two do different jobs. Here, say why each goal matters to your client. There, say which decision it forces._

_Example, from the Cafeteria Ordering System:]_

| Priority | Quality goal | Specification handles | Why it shapes the architecture |
|---|---|---|---|
| 1 | The chatbot guides and never hands over the answer | `SAF-ai-guidance` | The client calls giving the answer a "hard stop" (`SM-no-answer-given`), and it is the product's one difference from general AI tools. The rule lives mainly in instructions to a general-purpose model, which students can get around by rephrasing (`RI-chatbot-gives-answer`). |
| 2 | A student's study data is seen only by that student and, as usage figures, the instructor | `SEC-authentication`, `SEC-student-isolation` | The system stores identifiable study and reflection data, which is FERPA-protected once combined with grades (`RI-privacy-exposure`). Students already avoid help when they fear judgment, so the content of chats and reflections has to stay private to the student. |
| 3 | An outage of an external service does not take the rest down | `ROB-external-service` | The chatbot depends on a hosted language model service the team does not control (`AS-llm-service`). The study timer and study log have to keep working when it is unavailable. |

### 1.3 Stakeholders

Stakeholders are profiled in section 3.1 of [vision and scope](../requirements/vision-and-scope.md).

## 2. Architecture Constraints

_[The constraints the architecture has to honor. They are already written as `CO-*` in section 2.4 of your specification, and `OE-*` in section 2.3; **list the identifiers here, do not restate them.** Add one sentence only where a constraint narrows an architectural choice in a way that is not obvious from its text._

_Your technology stack is a constraint only if something external fixes it: the client's IT department, an existing system, or the person who maintains this after you graduate. A stack your team chose is a decision, and it goes in section 9 with the alternative you rejected.]_

- `OE-web-browser`
No `CO-*` constraint is recorded. Nothing outside the team fixes the technology stack: Cloudflare Workers, Supabase, TypeScript, and React are the team's choices (section 4), not constraints. Who hosts, pays for, and maintains the system after the team graduates is still open with the client (`OI-HOSTING`, `OI-MAINTENANCE` in vision and scope section 5), and the answer may add a constraint.

## 3. Context and Scope

_Due: Checkpoint 1._

_[One C4 context diagram: your system as a single box, every kind of user, and **every external system** it talks to (email, payment, an identity provider, a client database, an LLM, a file store). An external system discovered halfway through the build is a schedule risk you could have seen at the start._

_Your specification already lists the external systems. Every system named in a software interface (`SI-*`, section 8.3), a communications interface (`CI-*`, section 8.5), or a dependency (`DE-*`, section 2.5) is a box here. A box with none of those behind it is an interface your specification is missing, so add it there too._

_This is your project's one context diagram. Section 4.1 of [vision and scope](../requirements/vision-and-scope.md) holds the first draft: redraw it here in C4, then replace the drawing there with a link to this section, so there is one diagram to keep current._

_arc42 divides context into a **business context** (who and what crosses the boundary) and a **technical context** (the channels and protocols). This diagram is the business context. The protocols go on the arrows of the container diagram in section 5.1._

Redrawn from the first draft in vision and scope 4.1.

```mermaid
C4Context
    title System Context: Gen Chem Metacognition Study Assistant

    Person(instructor, "Instructor", "Owns the course materials and views usage figures")
    
    System(sa, "Study Assistant", "Coaches students to break down problems themselves, records study sessions, prompts reflection")

    System_Ext(llm, "Language Model Service", "Produces draft coaching replies")
    System_Ext(materials, "Course Material Sources", "The client's YouTube lecture videos, D2L materials, and Google Drive content")
    System_Ext(auth, "Supabase Auth", "Issues sign-in credentials and emails verification codes")

    Rel(student, sa, "Chats, logs study sessions, reflects")
    Rel(instructor, sa, "Views usage figures")
    Rel(materials, sa, "Grounding content, loaded by the team")ials")
    Rel(sa, llm, "Sends prompts and grounding content")
    Rel(sa, auth, "Verifies identity")
```
Behind each external system: the Language Model Service is `DE-llm-service` and `SI-llm-service`, the Course Material Sources are `DE-course-materials`, and Supabase Auth is `DE-supabase-auth`. The team loads the course materials by hand; the system does not fetch them. Reading D2L grades is postponed (`FEAT-d2l-grades-read`), so D2L grades are not a box here.

## 4. Solution Strategy

_Due: Checkpoint 1._

_[Three to five bullets: the few moves that shape everything else. arc42 suggests four kinds: the technology you build on, how the system is divided at the top level, how the quality goals in section 1.2 are met, and any organizational choice that shapes the code (who maintains what, what you buy instead of build)._

_Each bullet is one sentence, and it cites what explains it: the key decision in section 9.2 where one exists, and otherwise the quality goal and the building block in section 5 it shapes. Keep it short; the reasoning lives in section 9. A bullet that cites nothing is either not load-bearing, or it is a decision you have not written down yet._

- **One Application API on Cloudflare Workers with one managed database** (`KD-typescript-worker`), because the load is small (`SCA-concurrent-users`) and the future maintainer is unknown (`OI-MAINTENANCE`).
- **A React and TypeScript single-page application in the browser, with every rule enforced in a TypeScript Application API** (section 5.1), because browser code cannot safely reach the language model or enforce student isolation (quality goal 2).
- **Sign-in is bought, not built**: Supabase Auth issues credentials and stores passwords (section 8.1), so the system never handles a password itself (`SEC-passwords`).
- **One component is the only path to the Language Model Service** (Coach and model gateway, section 5.2), so the reply check that `RI-chatbot-gives-answer` calls for runs in one place (quality goal 1) and a model outage is contained there (quality goal 3).
- **Divided by use case area, with identity resolved in one cross-cutting component** (Identity and access, section 5.2), so the rule that a student reaches only their own records is enforced the same way for every area (quality goal 2).

## 5. Building Block View

_Due: Checkpoint 1. This section is most of what your TA checks._

### 5.1 Containers

```mermaid
C4Container
    title Container Diagram: Neocortex General Chemistry Study Assistant

    Person(student, "Student", "General Chemistry student who plans and records study, reflects, and uses the coach")
    Person(instructor, "Instructor", "Owns the course materials and views usage figures")

    System_Boundary(neocortex, "Neocortex") {
        Container(spa, "Web Application", "React 19 / TypeScript / Vite", "Browser UI for dashboard, study planning and sessions, coaching, and progress")
        Container(api, "Application API", "TypeScript on Cloudflare Workers", "Every business rule; enforces student-data access and is the only container that reaches the database, the language model, and the course materials")
        ContainerDb(db, "Application Database", "Cloudflare D1", "Owned conversations, turns, messages, and private attachment metadata; future student study records")
    }

    System_Ext(llm, "Language Model Service", "Produces draft coaching replies")
    System_Ext(materials, "Course Material Sources", "Client YouTube videos, D2L materials, and Google Drive content")
    System_Ext(auth, "Supabase Auth", "Issues sign-in credentials and emails verification codes")

    Rel(student, spa, "Uses", "HTTPS")
    Rel(spa, api, "Calls application APIs", "JSON/HTTPS")
    Rel(spa, auth, "Signs up and signs in", "HTTPS")
    Rel(api, auth, "Verifies the session", "HTTPS")
    Rel(instructor, spa, "Views usage figures", "HTTPS")
    Rel(api, db, "Reads and writes", "D1 binding")
    Rel(api, llm, "Requests a grounded coaching reply", "Workers AI binding")
    Rel(materials, api, "Grounding content", "Loaded by hand by the team")
```

The system is one application and one database because the load is small and nobody is yet identified to operate more (`KD-typescript-worker`). The Web Application is a separate container because it runs in the browser; its production host has not been chosen. The browser reaches student data only through the Application API, because browser code cannot safely reach the language model or enforce student isolation. The Web Application is already implemented as a front-end shell. The Application API exists only as the coach prototype in `gen-chem-mc/backend/`, which calls Gemma through Cloudflare Workers AI, and the chat database now has its initial schema. Student-authenticated persistence routes and the history UI are subsequent integrations. See [chat database design](chat.md).

### 5.2 Use case areas and components

The component view zooms into the proposed Application API. `BNCH` is the only use-case area currently defined in [the use-case list](../requirements/use-cases.md#3-use-case-list); the remaining rows are cross-cutting homes for the external systems and system-wide rules already in scope. They are all provisional until a use case establishes and tests their boundaries. The React implementation currently has page-level prototype components under `gen-chem-mc/src/`; the Worker in `gen-chem-mc/backend/` covers only a prototype of the Coach and model gateway, so these names are responsibilities rather than claimed code packages.

```mermaid
C4Component
    title Component Diagram: proposed Application API for Neocortex

    Container(spa, "Web Application", "React 19 / TypeScript", "Student dashboard, study, coach, and progress views")

    Container_Boundary(api, "Application API (TypeScript on Cloudflare Workers)") {
        Component(identity, "Identity and access", "Authentication and authorization", "Identifies the caller, records consent, and applies student-level access control")
        Component(baseline, "Baseline assessment", "BNCH use-case component", "Presents the study-habits and chemistry assessment, validates and scores responses, and records completion")
        Component(study, "Study record", "Future feature component", "Owns study-session, plan, reflection, and progress records when their use cases are specified")
        Component(coach, "Coach and model gateway", "Cross-cutting integration component", "The only path to the language model; adds approved course context and applies coaching safety checks")
        Component(content, "Course-material gateway", "Cross-cutting integration component", "Obtains, records provenance for, and makes approved grounding material available to the coach")
    }

    ContainerDb(db, "Application Database", "Cloudflare D1", "Conversations and attachment metadata; future student study records")
    System_Ext(llm, "Language Model Service", "Draft coaching replies")
    System_Ext(materials, "Course Material Sources", "YouTube, D2L, and Google Drive course content")
    System_Ext(auth, "Supabase Auth", "Sign-in credentials and verification codes")            

    Rel(spa, identity, "Signs in and sends authenticated requests through", "JSON/HTTPS")
    Rel(identity, baseline, "Passes an authorized student's request to")
    Rel(identity, study, "Passes an authorized student's request to")
    Rel(identity, coach, "Passes an authorized student's request to")
    Rel(identity, auth, "Verifies the session", "HTTPS")
    Rel(materials, content, "Grounding content", "Loaded by hand by the team")
    Rel(baseline, db, "Stores and reads student-specific responses and scores", "D1 binding")
    Rel(study, db, "Stores and reads student-specific records", "Database protocol TBD")
    Rel(coach, content, "Requests approved grounding context from")
    Rel(coach, llm, "Requests constrained coaching replies", "Workers AI binding; Gemma")
    Rel(content, db, "Stores material references and provenance", "Database protocol TBD")
```

Every student-specific request first reaches **Identity and access**, which is the intended enforcement point for `SEC-authentication`, `SEC-student-isolation`, and consent before any future D2L grade use (`SEC-grade-consent`). The **Baseline assessment** component is the home of `UC-BNCH-complete-baseline-assessment`: it owns assessment questions, response validation, the student association, and completion state. It depends on Identity and access for the caller's identity, rather than accepting a student identifier supplied by the browser.

The other components exist because their responsibilities cut across individual screens and feature use cases. **Coach and model gateway** is the sole integration path to the Language Model Service, concentrating the guidance and transparency safeguards required by `SAF-ai-guidance` and `SAF-ai-transparency` and isolating an LLM failure from study recording (`ROB-external-service`). **Course-material gateway** is the sole home for the three external content sources named in section 3. **Study record** is a deliberately provisional home for the planned timer, manual study log, study plan, reflections, and progress view; it must be split or revised when their use cases are written, rather than treating the current prototype pages as a completed backend design. No D2L grade-reading component is drawn: that feature is postponed and requires approval and explicit student consent.

| Use case area | Component | Responsibility | Depends on | Status |
|---|---|---|---|---|
| `BNCH` | Baseline assessment | Owns the baseline assessment (study habits and chemistry knowledge), its versioned question sets, response validation, scoring by topic, the student's name-sharing choice, and each student's completion state ([bnch.md](bnch.md)). | Identity and access; Application Database | designed |
| _(cross-cutting)_ | Identity and access | Identifies each caller, records consent, and ensures a student can reach only their own private records. | Supabase Auth (sign-in in the browser, token verification in the Worker; [account design](acct.md)); Application Database for future consent records | provisional |
| _(cross-cutting)_ | Coach and model gateway | Is the only component that sends coaching requests to the Language Model Service and applies approved course context and safety checks. | Identity and access; Course-material gateway; Language Model Service | provisional |
| _(cross-cutting)_ | Course-material gateway | Obtains approved course material and preserves the source/provenance needed to ground coaching. | Course Material Sources; Application Database | provisional |
| _(future use-case areas)_ | Study record | Owns study sessions, plans, reflections, and progress records after their use cases define the boundaries. | Identity and access; Application Database | provisional |

## 6. Runtime View

Key runtime scenarios show how Neocortex's building blocks collaborate. The physical topology belongs in [Deployment View](#7-deployment-view). The current frontend prototype has no authentication, API, database, or external integrations, so these are target flows derived from the confirmed use case and quality requirements; the API routes, identity mechanism, and provider contracts remain to be designed.

### 6.1 Authentication and an authorized request

```mermaid
sequenceDiagram
    actor S as Student (browser)
    participant SPA as Web Application
    participant AUTH as Supabase Auth
    participant API as Application API
    participant DB as Application Database

    S->>SPA: enters TCU email and password
    SPA->>AUTH: password sign-in (HTTPS, publishable key)
    AUTH-->>SPA: session: access token (JWT) and refresh token
    SPA->>SPA: Supabase client stores and refreshes the session
    S->>SPA: opens a private student view
    SPA->>API: request private resource, Authorization: Bearer access token (JSON/HTTPS)
    API->>AUTH: fetch signing keys (JWKS, cached)
    API->>API: verify signature, issuer, expiry, audience, TCU email; derive student from subject
    API->>DB: read only that student's records
    API-->>SPA: requested data or authorization error
```

The Application API is the trust boundary. The browser never selects the student whose private records it can read; the API derives that identity from the verified access token's subject and scopes every data access to it. This is the runtime enforcement point intended for `SEC-authentication`, `SEC-student-isolation`, and, before any future D2L grade use, `SEC-grade-consent`. The browser signs in directly with Supabase Auth; the Application API never receives a password. The API verifies each token locally with `supabase.auth.getClaims()` against the project's published asymmetric signing keys, so a normal request makes no call to Supabase Auth beyond the cached key fetch. No account or consent state is loaded in this increment. The per-step design is in the [account design](acct.md).

### 6.2 Baseline-assessment submission — `UC-BNCH-complete-baseline-assessment`

```mermaid
sequenceDiagram
    actor S as Student (browser)
    participant SPA as Web Application
    participant API as Application API
    participant ID as Identity and access
    participant BNCH as Baseline assessment
    participant DB as Application Database

    S->>SPA: begins and completes assessment
    SPA->>API: submit responses (JSON/HTTPS)
    API->>ID: authenticate caller and establish student scope
    ID-->>API: authorized student identity
    API->>BNCH: validate and save responses for that student
    BNCH->>BNCH: check every required response against the question-set version the student started
    BNCH->>BNCH: score the chemistry answers by topic
    alt responses are incomplete or invalid
        BNCH-->>API: validation errors by question
        API-->>SPA: display missing or invalid responses
    else responses are valid
        BNCH->>DB: save responses and completion state atomically
        alt database save succeeds
            DB-->>BNCH: save confirmed
            BNCH-->>API: assessment completed
            API-->>SPA: confirmation and updated completion state
        else database save fails
            DB-->>BNCH: failure
            BNCH-->>API: no completion recorded
            API-->>SPA: understandable retry error and preserve entered responses where feasible
        end
    end
```

This is the first confirmed end-to-end server flow. Completion is returned only after the database has saved both the valid responses and the completion state, so a failed save cannot leave the student marked complete. The browser may retain unsaved responses for retry, but the exact client-storage mechanism remains a design decision; the required behavior is the retry-preservation rule in `UC-BNCH-complete-baseline-assessment` and `ROB-invalid-data`.

### 6.3 AI coaching request — future feature flow

```mermaid
sequenceDiagram
    actor S as Student (browser)
    participant SPA as Web Application
    participant API as Application API
    participant Coach as Coach and model gateway
    participant Content as Course-material gateway
    participant LLM as Language Model Service

    S->>SPA: submits a chemistry question
    SPA->>API: request coaching (JSON/HTTPS)
    API->>Coach: authorized request and student context
    Coach->>Content: request approved course grounding
    Content-->>Coach: relevant approved material and provenance
    Coach->>Coach: apply coaching and answer-safety policy
    Coach->>LLM: constrained prompt with grounding (Workers AI binding)
    alt LLM replies
        LLM-->>Coach: draft reply
        Coach->>Coach: check and label response as AI guidance
        Coach-->>API: safe coaching response
        API-->>SPA: show coaching response
    else LLM times out or is unavailable
        LLM-->>Coach: timeout or failure
        Coach-->>API: integration unavailable outcome
        API-->>SPA: understandable error and study features remain usable
    end
```

The coach gateway is the only component that contacts the Language Model Service. It obtains only approved course context from the course-material gateway and applies the product's guidance and transparency controls before a response reaches the browser (`SAF-ai-guidance`, `SAF-ai-transparency`). A language-model failure ends only the coaching request; it does not block study-session, assessment, planning, reflection, or progress operations (`ROB-external-service`). This flow is provisional until the coach use case, provider API, and safety-review design are established.

## 7. Deployment View

_Due: Checkpoint 3. [Filled in once your pipeline exists, after week 11. Three things:_

- _**Where each container runs.** Every container in section 5.1 is mapped to the host, service, or device it runs on, in each environment you have (at least development and production). A table is enough; a diagram helps once there are more than two hosts._
- _**How a change gets there.** From a merged pull request to production: what builds it, what tests it, and where it is released first._
- _**What survives a restart.** Which state is in the database or a file store, and which is lost when the application restarts._

_Section 4.4 of [vision and scope](../requirements/vision-and-scope.md) says who can operate the system and where its users are. Cite it; this section says how the deployment meets it.]_

## 8. Crosscutting Concepts

_[arc42 leaves this section an open list of concepts. This template fixes its first entry, 8.1 Security, because Checkpoint 1 asks for the trust boundary; 8.2 holds every other concept.]_

### 8.1 Security

_Due: named at Checkpoint 1, detailed at Checkpoint 2._

_[Four short paragraphs. The last three each cite the `SEC-*` requirement they answer:_

**Trust boundary.** The Application API is the trust boundary. The Web Application in the browser, Supabase Auth, the Language Model Service, and the Course Material Sources sit outside it. Every request that crosses it is authenticated and authorized, and that covers every path the Application API answers, framework endpoints included. The Web Application never reads the Application Database directly.

**Authentication.** _Provisional (`OI-ANONYMITY`)._ A student signs up with their TCU email address and a password, and confirms the address with a verification code sent by email. Supabase Auth issues the credential, stores the password as a hash (`SEC-passwords`), and sends the code. The Application API answers a request for student data only when it carries a valid Supabase session (`SEC-authentication`). It verifies the access token with `supabase.auth.getClaims()` and the publishable key, never a JWT secret, and checks its signature, issuer, expiry, audience, and `@tcu.edu` email. Two Supabase project settings are part of this design: **Confirm email** is on (off for now; see the temporary deviation below), so an unverified account never receives a session, and the project signs tokens with **asymmetric JWT signing keys**, so verification is local. Because verification is local, a revoked session is refused only when its access token expires, within the default one-hour lifetime (`UC-ACCT-sign-in`). See the [account design](acct.md).

_Temporary deviation (`OI-ACCT-EMAIL-VERIFICATION`):_ until an email provider is configured, `UC-ACCT-sign-up` registers students without the verification code. In that period, **Confirm email** is off and the minimum password length is 8. A valid token then proves who holds the session, not that the student owns its email address, so no component may treat the `email` claim as verified. Identity and ownership still come only from the token's subject. Confirm email is turned back on, with the code step, before release to students; the [account design](acct.md) records the settings and the release gate.

**Authorization.** The client confirmed the instructor view on 2026-11-20 (`BR-student-information-confidentiality`); how long student data is kept remains open (`OI-PRIVACY`). There are two roles, student and instructor. A student reaches only their own records (`SEC-student-isolation`), and the Application API scopes every request by the signed-in identity, never by an identifier the browser supplies. The instructor sees the number of users and, per student and as class averages, confidence ratings, chatbot usage, and study-session usage. If a student chooses "Private," their data is still shown, but anonymously: the Application API replaces their identity with an anonymous label before returning it. The instructor also sees students' baseline results, as the instructor `BNCH` use cases specify, with a student's name only if that student agreed to share it and anonymously otherwise. The instructor does not see the content of chats or reflections.

**Sensitive data.** The Application Database stores each student's email address, baseline responses, study sessions, confidence ratings, reflections, and a compressed form of their chat history, all identifiable (`RI-privacy-exposure`). How the chat history is compressed is not yet decided. The Language Model Service receives a student's baseline responses and compressed chat history along with the current message, and never the student's email address. No grades are stored in the MVP (`SEC-grade-consent`). Retention and disposal are not yet defined: section 7.4 of the specification is empty and the question is open with the client (`OI-PRIVACY`).

**Secrets.** The Supabase keys and any API tokens live in Cloudflare Worker secrets and never in the repository. The language model needs no key of its own, because the Worker reaches it through its Workers AI binding.
_Secrets (passwords, API keys, connection strings) never appear in this document or in the repository. Say where they will live, not what they are.]_

### 8.2 Other concepts

_Due: Checkpoint 1, a subsection for every concept in the table below; then kept current, adding the file that shows each rule once code exists and a new concept whenever one appears. [Anything every component must do the same way. Your agent starts every session with no memory of the last, so a convention that is not written here gets reinvented each time. Write every concept now, while each is still cheap to choose; the last column says when a missing one would start to hurt._

_One short subsection each: the rule in one sentence, why, and the file that shows it done right once one exists. Put the one-line instruction in your charter too, citing this subsection, because the charter is what your agent always reads. Project Pulse's Crosscutting Concepts section is a worked example; its headings differ from this template's.]_

| Concept | The question it settles | When it usually bites |
|---|---|---|
| _Error handling_ | _What does a failure look like to the caller, and where is it caught?_ | _The second endpoint_ |
| _Time and time zones_ | _Whose clock decides a deadline, what zone is stored, and can a test set the time?_ | _The first deadline or "submitted late"_ |
| _API conventions_ | _What shape does every response take, and how are endpoints named?_ | _The second endpoint_ |
| _Code conventions_ | _Which libraries and idioms does every file use, and which are banned? (Formatting belongs to a formatter, not here.)_ | _The first file an agent writes_ |
| _Validation_ | _Where is input checked, and which check is the one that counts?_ | _The first form_ |
| _Configuration and secrets_ | _What differs between development and production, and where does it live?_ | _The first deploy_ |
| _Logging_ | _What is logged, at what level, and what must never be?_ | _The first bug you cannot reproduce_ |
| _Persistence and concurrency_ | _Where does a transaction begin and end, and what happens when two people edit at once?_ | _The first shared record_ |
| _Auditing_ | _Who changed what, and when?_ | _The first "who did this?"_ |
| _Testing_ | _Which kinds of test, at which layer, with what data?_ | _The first pull request_ |

**8.2.1 Error handling.** Every failure reaches the caller in one error shape produced in one place in the Application API, and no response carries an exception's own message. Why: `ROB-external-service` requires an understandable message when an external service is down while the rest of the system stays usable, and an exception's message can reveal what is behind the Application API.

**8.2.2 Time and time zones.** The Application API's clock decides every timestamp, times are stored in one standard format in UTC, and tests can set the clock. Why: `INT-calendar` requires a standardized date and time format, and the study log records time of day (`FEAT-study-session-log`), which is wrong if each browser's clock is trusted.

**8.2.3 API conventions.** Every Application API endpoint sits under one URL prefix and returns JSON, and a failure uses the error shape in 8.2.1. Why: the Web Application has one way to call the API and one way to read a failure, and the prefix keeps API routes apart from the front end's routes inside one deployable (`KD-deployment-shape`).

**8.2.4 Code conventions.** The Web Application is written in TypeScript with React and the Application API in TypeScript for the Cloudflare Workers runtime, with Node.js used for local tooling and tests; the browser calls only the Application API and Supabase Auth, and no component except Coach and model gateway calls the Language Model Service. Why: the browser cannot safely reach the language model (section 5.1), and the reply check has to run in one place (`SAF-ai-guidance`).

**8.2.5 Validation.** Input is checked in the Application API before anything is saved, and that check is the one that counts; a check in the Web Application is only a convenience. Why: `ROB-invalid-data` requires invalid or incomplete data to be rejected with a message, and the browser sits outside the trust boundary (section 8.1).

**8.2.6 Configuration and secrets.** Everything that differs between development and production, and every secret, is read from environment variables, set as Cloudflare Worker variables and secrets for production and in an uncommitted local file for development. Why: the Supabase keys and API tokens are secrets (section 8.1), and `MNT-setup` requires a new developer to configure the system from the README.

**8.2.7 Logging.** The Application API logs failures as errors, refused requests and external-service failures as warnings, and sign-ins and completed actions as information, and it never logs the content of chat messages, reflections, or baseline responses. Why: that content is the identifiable student data named in `RI-privacy-exposure`, and a log is a second copy of it that `SEC-student-isolation` does not protect.

**8.2.8 Persistence and concurrency.** Ordinary data writes, including baseline completion, commit or roll back as a transaction. Saved chat uses two short D1 transactions around external inference: reserve the owned turn and user message first, then conditionally save the reply and completion. Turn IDs and attempt IDs prevent duplicate sends or late completions from overwriting accepted work. One account can have multiple tabs, so ownership does not eliminate write races. See the [chat design](chat.md) for pending leases, image-operation reservations, and cleanup. `UC-BNCH-complete-baseline-assessment` still records completion only after valid responses are stored, and all operations preserve `SEC-student-isolation`.

**8.2.9 Auditing.** Every stored record carries the student who owns it and the time it was created and last changed, and the MVP keeps no separate audit trail. Why: only the owner can change their own records (`SEC-student-isolation`), so the owner and the timestamps already answer who changed what and when.

**8.2.10 Testing.** Every pull request runs unit tests for the Application API's components and component tests for the Web Application, using made-up student data only, and every release runs the team-maintained adversarial prompt set against the chatbot. Why: `SM-no-answer-given` is measured by that prompt set with a target of zero prompts that get the answer, and real student data in a test is the exposure `RI-privacy-exposure` describes.


## 9. Architecture Decisions

_Due: the table and one decision at Checkpoint 1; more as they are made._

### 9.1 Architecturally significant requirements

_[Not every requirement shapes the architecture. The **architecturally significant requirements** are the few that do: quality attributes and constraints where a wrong guess costs a redesign, not a bug fix. Functionality can be delivered by many structures; these are what choose among them._

_Your quality goals from section 1.2 are usually the top rows; cite them by identifier and do not explain them again. This table can also hold what is nobody's goal but still forces structure, such as a `CO-*` constraint._

_List three to six, ranked by importance to your client times difficulty to achieve. Reuse the specification's identifiers, never new ones. **At least one row is a `SEC-*` attribute.** Every system your team builds this year holds some personal data, and if no security requirement appears here, that data's protection was never designed; it will be added later, which is where security bugs come from.]_

| Rank | Requirement | Specification handles | Importance × difficulty | Drives |
|---|---|---|---|---|
| 1 | The chatbot guides and never hands over the answer | `SAF-ai-guidance` | High × High | Coach and model gateway as the only path to the model (section 5.2) |
| 2 | A student's data is reached only by that student and, as usage figures, the instructor | `SEC-authentication`, `SEC-student-isolation` | High × Medium | The trust boundary and the authorization rule (section 8.1) |
| 3 | An external outage does not take the rest down | `ROB-external-service` | Medium × Medium | Coach and model gateway isolating the Language Model Service (section 5.2) |
| 4 | The expected load is small and known | `SCA-concurrent-users`, `AVL-uptime` | Medium × Low | `KD-deployment-shape` |
| 5 | A new developer can set it up from the README | `MNT-setup` | Medium × Low | `KD-deployment-shape` |

### 9.2 Key decisions

_[One entry per key decision (`KD-*`), in the form below; it is what the wider industry calls an architecture decision record (ADR). Checkpoint 1 requires exactly one: **`KD-deployment-shape`**, whether your system ships as one deployable or several, and why. Every team makes this decision, and it is where over-engineering usually shows up first. Add others when you make them; do not invent them to fill the section._

_A decision without a **rejected alternative** is not a decision, it is a description. Name what you did not do and why not, so the next person does not redo the argument._

_A decision that turns out wrong is not deleted or rewritten. Mark it **Superseded by `KD-<new-slug>`** and write the new decision as its own entry, so the reasoning behind both stays readable._

**`KD-typescript-worker`: a TypeScript Application API on Cloudflare Workers.** _Accepted 2026-11-06; revisit when `OI-HOSTING` is answered._

- **Driving requirements:** `SCA-concurrent-users`; `MNT-setup`.
- **Context:** The only backend code that exists is the coach Worker in `gen-chem-mc/backend/`, written in TypeScript. It calls Gemma through Cloudflare Workers AI, shares types with the Web Application through `gen-chem-mc/shared/`, and is already built by the pull request checks. No Python code exists.
- **Decision:** The Application API is TypeScript running on Cloudflare Workers, with one managed database on Supabase. Node.js is used for local tooling and tests. The Workers runtime is not Node.js, so production code must use what Workers supports. The production host for the Web Application is not yet chosen.
- **Rejected:** The Python Application API on Vercel in `KD-deployment-shape`. It would mean rewriting the working coach gateway and maintaining a second language, with no requirement that calls for either.
- **Trade-off:** Node-only libraries may not run on Workers, the coach depends on Cloudflare's Workers AI allowance, and the Web Application may deploy separately from the API. Checking a Supabase session from a Worker has not been tried yet.

**`KD-deployment-shape`: one deployable.** _Superseded by `KD-typescript-worker`; no longer applicable._

- **Driving requirements:** `SCA-concurrent-users`; `MNT-setup`.
- **Context:** About 185 students in one course with one instructor (vision and scope 3.2), an MVP limited to that course (`AS-freshman-scope`), and nobody yet identified to host or maintain the system after the team graduates (`OI-HOSTING`, `OI-MAINTENANCE`).
- **Decision:** The Web Application and the Application API ship together as one Vercel project, with one managed database on Supabase. The three containers in section 5.1 remain, but the team deploys only one thing.
- **Rejected:** Separately deployed services, with the Coach and model gateway running apart from the rest of the Application API. That would add network calls, a second deployment, and failure modes between the two, to solve a scaling problem that the load in `SCA-concurrent-users` does not create. The isolation `ROB-external-service` asks for is met inside one deployable, because the gateway is the only component that calls the Language Model Service (section 5.2).
- **Trade-off:** The system scales only as a whole, and a bad deploy takes coaching and study recording down together. A scalability requirement well beyond `SCA-concurrent-users`, such as a school-wide rollout (`FEAT-school-wide`, postponed), would have forced separate services.

**`KD-chat-storage` — D1 for conversations, Supabase Auth for identity.** _Database foundation, November 20, 2026._

- The selected storage setup uses a D1 `DB` binding in the existing Worker, with Supabase Auth issuing the student identity used for ownership.
- This replaces the application-storage portion of the Supabase database proposal in `KD-typescript-worker`. Its TypeScript Worker decision continues to apply.
- The owner confirmed saving on first submission, preserving failed turns for Retry, saved text and images, and expiration fourteen days after the last saved message.
- R2 is the proposed private image store. The owner's zero-overage requirement needs an explicit storage decision because R2 has no hard spending cap.
- Application queries must enforce ownership from verified sessions. The new schema covers conversations and attachment metadata. The [chat design](chat.md) records remaining API, image, and scheduled cleanup integration.
- Supabase PostgreSQL would integrate database access policies with Auth. D1 was selected to keep conversation storage directly accessible to the existing Worker.

## 10. Quality Requirements

### 10.1 Quality requirements overview

The quality requirements are in section 9 of the [specification](../requirements/software-requirements-specification.md).

### 10.2 Quality scenarios

_Due: one scenario at Checkpoint 2; one per top-ranked requirement in section 9.1 by Checkpoint 3._

_[A quality attribute says how good; a scenario says how you will know. Each one is: a **source** does a **stimulus** in an **environment**, the system gives a **response**, and a **measure** tells you it worked. The measure cites the specification's attribute for its number; it never introduces one._

_**Verified by** names the test, or the repeatable manual check, that shows the measure holds. Leave it empty until that test exists; an empty cell is an honest "not yet verified".]_

| ID | Source and stimulus | Environment | Response | Measure | Verified by |
|---|---|---|---|---|---|
| _`QS-cross-employee-order-denied`_ | _A signed-on patron requests another patron's order by its ID_ | _Normal operation_ | _Refused before any order data is read_ | _Every such request is refused and returns no order fields (`SEC-employee-own-orders`)_ | _An integration test that signs in as one patron and requests another patron's order_ |
## 11. Risks and Technical Debt

_Due: Checkpoint 2, kept current after._

_[**Technical** risks and debt only. Business risks are `RI-*` in [vision and scope](../requirements/vision-and-scope.md); do not copy them here. Project risks, such as a teammate dropping the course, belong in neither document. Seed this list from the technical `RI-*` items and from any [OPEN-ISSUES.md](../requirements/OPEN-ISSUES.md) entry whose answer could change the architecture._

_A **risk** might happen: an external system you have never called, a client dataset you have never seen. **Debt** has already happened: a shortcut you took on purpose and intend to pay back. Each row says how you would find out, or how you would fix it._

_A risk written as a category ("security", "performance") is not a risk. Write the mechanism: what fails, and what that breaks.]_

| ID | Type | What could go wrong, and what it breaks | Mitigation or fix | Cites |
|---|---|---|---|---|
| _`RISK-payroll-api-unavailable`_ | _Risk_ | _Nobody has seen the Payroll System's interface. If it only accepts a nightly batch file, ordering cannot confirm payment at order time._ | _Ask for the interface document at the next client meeting; build Payment against a stub until then._ | _`DE-payroll-integration`, `OI-4`_ |

## 12. Glossary

Domain terms are defined in the [project glossary](../requirements/project-glossary.md).

---

## Working this document with your agent

_[Delegate: drawing the C4 diagrams in mermaid from your use case list and your specification's interfaces; checking that every use case area has a component and every external system has a component that depends on it; checking that every identifier this document cites exists in the document that owns it; drafting the rejected alternative for a decision you have already made._

_Keep human: the ranking in section 9.1 and every `KD-*`. The decisions are the part of this document your client and the team that inherits this system will hold you to, and they depend on facts about your client that are not in any file._

_**The specific failure to watch for: over-engineering.** Ask an agent for an architecture and it will propose the one it has seen most often in writing, which is built for a company a thousand times your size: microservices, a message queue, Kubernetes, a cache in front of a database that holds ten thousand rows. Every one of those is a real answer to a problem you do not have, and each one adds something that can break at 2 a.m. with nobody to fix it. For every container and every decision the agent proposes, ask which requirement in section 9.1 forces it. If the answer is none, cut it.]_
