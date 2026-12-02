# Account Design

**Project:** Gen Chem Metacognition
**Team:** Team #4 (login owners Giang Tran and Aria; Victor coordinates shared files)
**Area:** `UC-ACCT`

> **Realizes:** `UC-ACCT-sign-in`, `UC-ACCT-sign-out`, `UC-ACCT-sign-up`. No `FR-ACCT-*` requirement exists.
> **Depends on:** `FEAT-account-consent`; `BR-student-information-confidentiality`; `SEC-authentication` (for sign-up, sessions only while `OI-ACCT-EMAIL-VERIFICATION` is open); `SEC-student-isolation`; `SEC-passwords` (met by Supabase Auth storing the password); `ROB-external-service` (sign-in 1c, 7c; sign-out 3a; sign-up 7c); `ROB-invalid-data` (sign-up 5a–5d); `USE-accessibility`; `OI-ACCT-TCU-ONLY`; `OI-ACCT-EMAIL-VERIFICATION`; `OI-ACCT-SIGNUP-ENUMERATION`.
> **See:** [use cases](../requirements/use-cases.md#uc-acct-sign-in-the-student-signs-in-to-the-system), [sign-up use case](../requirements/use-cases.md#uc-acct-sign-up-the-student-creates-an-account), [business rules](../requirements/business-rules.md), [architecture-of-record](architectural-design.md) (6.1, 8.1, 8.2), [team guide](auth-chat-team-guide.md), [chat design](chat.md)
> **Designed against:** sign-in and sign-out: `main` at `575ae20`; shared foundation `codex/auth-chat-foundation` at `f2864e9` (PR #36, unmerged); chat branch `codex/chat-history` at `0e8067f`. Sign-up: `main` at `f797f82`, with `feat/acct-sign-in` (PR #40, unmerged) merged in at `42c123b`, and `@supabase/supabase-js` 2.119.2. This design consumes the foundation's frozen interfaces and changes none of them.

---

## Overview

Sign-in and sign-out belong to **Identity and access** ([components](architectural-design.md#52-use-case-areas-and-components)). The Web Application signs in directly with Supabase Auth using the student's `@tcu.edu` email and password; the Application API never sees a password ([6.1](architectural-design.md#61-authentication-and-an-authorized-request)). All browser Supabase SDK calls live in the auth feature (`src/features/auth/`). `AuthProvider` is the one source of session state and publishes it through the foundation's `AuthContext`; every other feature reads it with `useAuth()`. On the server, `backend/auth/requireUser.ts` verifies the bearer token with `supabase.auth.getClaims()` and the publishable key, and returns an `AuthUser` to the existing router in `backend/app.ts`, which passes it to the chat team's `handleConversations`.

Clearing private chat state on sign-out needs no call from the auth feature into chat: the chat branch's `Coach.tsx` renders `SavedCoach` keyed by `user.id` only while the state is `authenticated`, so leaving that state unmounts it and aborts its requests. Sign-up uses the same pieces. The create-account page calls Supabase Auth through `authClient`, and the resulting session reaches `AuthProvider` through the same `SIGNED_IN` path as sign-in. The sign-in and create-account screens are two views of the signed-out state inside `RequireAuth`, so neither the URL nor `App.tsx` changes. Email verification is off for sign-up in this increment (`OI-ACCT-EMAIL-VERIFICATION`). That is a recorded deviation from 8.1, described under Key decisions.

This design adds no D1 data. It changes the architecture-of-record in 5.2, 6.1, and 8.1 (listed at the end).

## Components & classes

```mermaid
classDiagram
    direction LR
    class authClient {
        <<new, features/auth>>
        signInWithPassword(email, password)
        signUp(email, password)
        restoreSession()
        getAccessToken()
        signOutLocal()
        clearLocalSession()
        onChange(listener)
    }
    class AuthProvider {
        <<new, features/auth>>
        AuthState
        internal notice
    }
    class AuthContext {
        <<reused, frozen>>
    }
    class RequireAuth {
        <<new, features/auth>>
        signed-out view: sign-in or sign-up
    }
    class SignIn {
        <<new, pages>>
    }
    class SignUp {
        <<new, pages>>
    }
    class AccountMenu {
        <<new, features/auth>>
    }
    class AppLayout {
        <<reused, accountMenu slot>>
    }
    class tcuEmail {
        <<new, shared>>
        isTcuEmail(email)
    }
    class requireUser {
        <<new, backend/auth>>
    }
    class createAppHandler {
        <<reused, backend/app.ts>>
    }
    class SavedCoach {
        <<reused, chat branch>>
    }
    AuthProvider --> authClient
    AuthProvider --> AuthContext : provides
    RequireAuth --> AuthContext : reads state
    RequireAuth --> SignIn : when anonymous, sign-in view
    RequireAuth --> SignUp : when anonymous, sign-up view
    SignIn --> AuthProvider : signIn() via authInternal
    SignIn --> tcuEmail
    SignUp --> AuthProvider : signUp() via authInternal
    SignUp --> tcuEmail
    AccountMenu --> AuthContext : user.email, signOut()
    AppLayout --> AccountMenu : slot
    SavedCoach --> AuthContext : getAccessToken(), user.id
    createAppHandler --> requireUser
    requireUser --> tcuEmail
```

Paths are under `gen-chem-mc/`.

- **`src/features/auth/authClient.ts`** (new): the only browser module that imports `@supabase/supabase-js`. Creates the client from `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` with the SDK's default persistence and auto-refresh, a fixed `storageKey`, and a fetch wrapper with a timeout. Maps SDK results to the sign-in and sign-up outcomes in the API contract, so no SDK message reaches the screen. Sign-up has its own result mapper, because the sign-in mapper treats every 4xx as wrong credentials. It also exports `MIN_PASSWORD_LENGTH = 8`, which must match the project setting (setup checklist).
- **`src/features/auth/AuthProvider.tsx`** (new): mounted once around the app. Restores the session, subscribes to `onAuthStateChange`, implements `getAccessToken()` and `signOut()` from the frozen `AuthContextValue`, and holds an auth-internal notice (`signed-out`, `session-ended`, or none) and a sign-out-settling flag for the sign-in page. Neither is added to `AuthState`. The session rules below are part of the design:
  - **Start-up:** subscribe to `onAuthStateChange` first, then call `getSession()` once; the duplicate `INITIAL_SESSION` event is ignored.
  - **Restore classification (1b vs 1c):** the fetch wrapper turns a timeout or network failure into the SDK's retryable fetch error, so the SDK keeps the stored session; that, and a 5xx, is 1c. Only an explicit refusal of the refresh token (4xx) is 1b. The pinned SDK already treats 500–504 and 520–530 as retryable, so the wrapper converts no status codes.
  - **Restore deadline:** restore and `getAccessToken()` have a 10 s overall deadline, because the SDK retries a failed refresh with backoff for up to 30 s. After its retries end, the SDK reuses that failure for 60 s, so Try again (1c1) reaches the provider again only after that cooldown.
  - **1b at start-up:** the SDK refreshes an expired stored session while it starts, before the first restore, and removes it if refused. `authClient` remembers that a session was stored, so restore still reports 1b rather than step 2 until this device signs in or out.
  - **Leaving `authenticated`:** a `SIGNED_OUT` event this tab did not start (refresh refused, or another tab signed out) and a non-retryable error inside `getAccessToken()` both set `anonymous` with the `session-ended` notice ("Your session ended. Sign in again."). A retryable error inside `getAccessToken()` throws a safe error and leaves the state unchanged.
  - **`signOut()`** sets the `signed-out` notice, worded so it also fits a forced sign-out after a 401: "You are signed out. Sign in to continue." The frozen `signOut()` takes no reason, so the two cases share this text.
  - **While sign-out settles,** every SDK event except `SIGNED_OUT` is ignored, so a late `TOKEN_REFRESHED` or `SIGNED_IN` for the old session cannot return the state to `authenticated`.
  - Entering `anonymous` drops the `AuthUser` (ID and email) from state immediately.
  - **`signUp()`** (sign-up) mirrors `signIn()`. It is refused while sign-out settles. When registration returns a session, it clears the notice and sets `authenticated` (step 8). The SDK's `SIGNED_IN` event for the same session may arrive first. Whichever arrives second is a no-op, because the provider already ignores an event for the student already shown, exactly as for sign-in.
- **`src/features/auth/authInternal.ts`** (new): the auth-internal context holding the notice, the sign-out-settling flag, sign-in, sign-up, and retry, read only by `RequireAuth`, `SignIn`, and `SignUp`.
- **`src/features/auth/RequireAuth.tsx`** (new): renders its children only when `authenticated`, keyed by the student ID so no page state survives an account change; renders an announced status line when `loading`, and the message with a Try again button when `error`. It does not change the URL. When `anonymous`, it holds a local view state, `sign-in` (the default) or `sign-up`, plus an optional handoff (the email and an `account-exists` or `account-created` notice). It renders `SignIn` or `SignUp` from that state, and moves focus to the new page's heading when the view changes. The view state is discarded when the state leaves `anonymous`.
- **`src/pages/SignIn.tsx`** (new): a standalone page outside the app shell, with labelled email and password fields, per-field errors, a busy state, and one announced error region. For sign-up, it gains a "Create an account" button (sign-up step 1) and accepts the handoff's email (prefilled) and notice. Its sign-in behavior is unchanged.
- **`src/pages/SignUp.tsx`** (new, sign-up): the create-account page, using `SignIn`'s layout, `auth-` classes, and error-region pattern. It has labelled email, password, and confirm-password fields (`autocomplete` `email`, `new-password`, `new-password`), with the password rule shown under the password field and linked to it with `aria-describedby` (step 2). It runs the step-5 checks in order (5a, then 5b, 5c, 5d), with a busy state while registering and submit disabled while sign-out settles. It has a "Sign in instead" button (1a1), and hands off to the sign-in view with the email for 7a1 and 7e1. It sends the normalized email. It also follows these rules:
  - **Step-5 checks.** Like `SignIn`, it runs every check and shows every field's error at once, focusing the first invalid field. A whitespace-only email counts as empty (5a). Password length is the entered string's `length`, untrimmed. If the passwords differ (5d), both are cleared even when 5c also fails.
  - **Clearing passwords.** Both passwords are cleared after every provider failure (7a–7d), and the email is kept.
  - **Try again (7c1)** moves focus to the password field, as on the sign-in page. The student re-enters the password and submits again.
  - **7d** shows a static message with no countdown, as in sign-in 7d.
  - **7b** explains each reason Supabase returns: `length` with the 8-character rule, `characters` with "use a mix of letters, numbers, and symbols", and `pwned` with "this password has appeared in a data leak; choose another". Any other reason gets the general requirement.
  - **While registration is in flight,** "Sign in instead" is disabled, so a late 7a or 7e handoff never arrives on an unmounted page.
- **`src/features/auth/AccountMenu.tsx`** (new): a menu button showing the student's email with a Sign out item, rendered in `AppLayout`'s `accountMenu` slot.
- **`src/features/auth/auth.css`** (new): `auth-` selectors only, built on the `index.css` tokens, the existing focus styles, and the 760 px breakpoint; verified at 320 px (guide §7). Sign-up adds at most a hint style for the password rule and a style for the line that links the two pages.
- **`backend/auth/requireUser.ts`** (new): implements `AppHandlers.requireUser` (see API contract). Before calling `getClaims()`, it rejects any token whose header `alg` is not `ES256` or `RS256` or that has no `kid`. Its SDK client fetches only the project's JWKS (5 s timeout) and refuses every other request locally, so the SDK's network `getUser()` fallback for a symmetric, missing, or unknown key never sends the token out of the Worker. It logs nothing (decided at build; adding auth events to the `logUsage` allowlist is a coordinator follow-up). The Worker cannot see sign-ins, which happen in the browser, so 8.2.7's sign-in information log has no source in this increment. Sign-up needs no change here, and like sign-in it happens in the browser, so it has no Worker log source either. While email verification is off, the `email` claim is the address the account claims, not a verified one (see "Email verification depends on the Confirm email setting").
- **`shared/tcuEmail.ts`** (new, applied by Victor): pure `isTcuEmail(email)` and `normalizeEmail(email)`, used by `SignIn`, `SignUp`, and `requireUser`. It trims and lowercases, requires exactly one `@`, a non-empty local part without whitespace, and exactly the `tcu.edu` domain (`OI-ACCT-TCU-ONLY`); this is the use case's format and domain check. The sign-in and create-account pages send the normalized email to Supabase. It imports nothing.
- **Reused unchanged:** `shared/auth.ts`, `AuthContext.ts`, `useAuth.ts`, `backend/app.ts` routing and checks, `backend/env.ts`, `backend/http.ts`, `src/lib/api.ts`, `AppLayout`, `Icon`.

**Coordinator patch (Victor applies; feature code does not edit these files):** wrap the app in `<AuthProvider>` in `main.tsx`; in `App.tsx`, wrap the shell in `<RequireAuth>` and pass `<AccountMenu />` to `accountMenu`, keeping the existing route mechanism and its `/dashboard` fallback; compose the real `requireUser` in `backend/app.ts`; add `shared/tcuEmail.ts`; add `@supabase/supabase-js` to `package.json` for the browser and the Worker. Sign-up needs no coordinator patch: it changes no shared file, no route, and no dependency.

## Sequence

### UC-ACCT-sign-in: signing in

The sign-in page replaces the protected shell in place and the URL is kept, so the page the student requested is shown once they are signed in (step 8). `App.tsx` already sends a missing or unknown path to `/dashboard` (8a).

```mermaid
sequenceDiagram
    actor S as Student
    participant RA as RequireAuth and SignIn
    participant AP as AuthProvider
    participant AC as authClient
    participant SB as Supabase Auth
    S->>RA: Opens the application (step 1)
    AP->>AC: restoreSession() (step 1)
    alt valid stored session (1a)
        AC-->>AP: session
        AP-->>RA: authenticated (1a1, continue at step 8)
    else stored session expired and refresh refused (1b)
        AC->>SB: refresh
        SB-->>AC: refused, SDK clears the session
        AP-->>RA: anonymous, notice "session ended, sign in again" (1b1)
    else provider unreachable during restore (1c)
        AC->>SB: refresh
        SB--xAC: network error or timeout
        AP-->>RA: error "sign-in unavailable", Try again, stored session kept (1c1)
    else no stored session
        AP-->>RA: anonymous, show sign-in page (step 2)
    end
    S->>RA: Enters email and password and submits (steps 3, 4)
    RA->>RA: Both fields filled, isTcuEmail (step 5)
    alt a field is empty (5a)
        RA-->>S: Mark the field as required, no provider call (5a1)
    else not a @tcu.edu address (5b)
        RA-->>S: Only TCU addresses can sign in (5b1)
    else valid
        RA->>AC: signInWithPassword, form shows busy and announces it (step 6)
        AC->>SB: password sign-in (step 6)
        alt wrong email or password (7a)
            RA-->>S: "Email or password is incorrect", keep email, clear password (7a1)
        else email not confirmed (7b)
            RA-->>S: Confirm your email address first (7b1)
        else unreachable, timeout, or server error (7c)
            RA-->>S: Sign-in unavailable, Try again, nothing stored (7c1)
        else rate limited (7d)
            RA-->>S: Too many attempts, wait before trying again (7d1)
        else session returned (step 7)
            SB-->>AC: session (step 7)
            AC-->>AP: SIGNED_IN, SDK stores the session (step 8)
            AP-->>RA: authenticated, requested page or dashboard, email in menu (step 8, 8a1)
        end
    end
```

**Any step after 8: the server rejects the token.**

```mermaid
sequenceDiagram
    participant CH as Chat (SavedCoach)
    participant AP as AuthProvider
    participant W as Worker (app.ts)
    participant RU as requireUser
    participant SB as Supabase Auth
    CH->>AP: getAccessToken() (POST-3)
    AP-->>CH: current access token
    CH->>W: saved-data request, Authorization: Bearer token (POST-3)
    W->>RU: requireUser(request, env)
    RU->>SB: signing keys (JWKS, cached)
    RU->>RU: getClaims, then iss, aud, role, sub, is_anonymous, isTcuEmail
    alt token rejected (any step after 8)
        RU-->>W: 401 UNAUTHORIZED
        W-->>CH: 401
        CH->>AP: signOut() (chat-team dependency, see below)
        AP-->>CH: anonymous, SavedCoach unmounts, sign-in page (continue at step 2)
    else accepted
        RU-->>W: AuthUser (id = sub, email)
        W->>W: handleConversations(request, env, user)
    end
```

### UC-ACCT-sign-out: signing out

```mermaid
sequenceDiagram
    actor S as Student
    participant M as AccountMenu
    participant AP as AuthProvider
    participant CH as SavedCoach (chat)
    participant AC as authClient
    participant SB as Supabase Auth
    participant T2 as Another tab
    S->>M: Opens the account menu and chooses Sign out (step 1)
    M->>AP: signOut()
    AP->>AP: state anonymous, notice signed-out, sign-out settling
    AP-->>CH: unmounts: aborts browser requests, drops chats and drafts (steps 2, 2a1, 4)
    AP->>AC: signOutLocal(), with timeout (step 3)
    AC->>SB: end this session (step 3)
    alt provider unreachable or timed out (3a)
        AC->>AC: clearLocalSession(): remove the stored key (3a1)
    end
    AP->>AP: sign-out settled
    AP-->>S: Sign-in page with "You are signed out. Sign in to continue." (step 5)
    AC-->>T2: SIGNED_OUT broadcast, or storage event on the key
    T2->>T2: anonymous, private content unmounted, sign-in page (any step)
```

### UC-ACCT-sign-up: creating an account

The create-account page replaces the sign-in page inside `RequireAuth`, and the URL is kept. After sign-up, the page the student requested opens, or the dashboard (step 8, as in sign-in step 8 and 8a).

```mermaid
sequenceDiagram
    actor S as Student
    participant RA as RequireAuth (signed-out view)
    participant SU as SignUp
    participant AP as AuthProvider
    participant AC as authClient
    participant SB as Supabase Auth
    S->>RA: Chooses Create an account on the sign-in page (step 1)
    RA-->>SU: view sign-up, focus on heading (step 2)
    SU-->>S: Form with the password rule shown (step 2)
    opt already has an account (1a)
        S->>SU: Chooses Sign in instead
        SU->>RA: view sign-in, UC-ACCT-sign-in begins (1a1)
    end
    S->>SU: Enters email, password, and confirmation and submits (steps 3, 4)
    SU->>SU: All filled, isTcuEmail, at least 8 characters, passwords match (step 5)
    alt a field is empty (5a)
        SU-->>S: Mark the field as required, no provider call (5a1)
    else not a @tcu.edu address (5b)
        SU-->>S: Only TCU addresses can create an account (5b1)
    else password too short (5c)
        SU-->>S: Show the unmet rule, keep the passwords (5c1)
    else passwords differ (5d)
        SU-->>S: Passwords don't match, clear both (5d1)
    else valid
        SU->>AP: signUp(normalized email, password), busy announced (step 6)
        AP->>AC: signUp (step 6)
        AC->>SB: register (step 6)
        alt already registered (7a)
            SU-->>S: Couldn't create an account with this email, offer Sign in, keep email, clear passwords (7a1)
            opt student chooses Sign in
                SU->>RA: view sign-in, email prefilled (7a1)
            end
        else password rejected as weak (7b)
            SU-->>S: Explain the requirement, clear passwords (7b1)
        else unreachable, timeout, or server error (7c)
            SU-->>S: Account creation unavailable, Try again, keep email, clear passwords, nothing stored (7c1)
        else rate limited (7d)
            SU-->>S: Too many attempts, wait before trying again (7d1)
        else account created, no session (7e)
            SU->>RA: view sign-in, "account created, sign in" notice, email prefilled (7e1)
        else session returned (step 7)
            SB-->>AC: user and session (step 7)
            AC-->>AP: SDK stores the session, SIGNED_IN (step 8)
            AP-->>RA: authenticated, requested page or dashboard, email in menu (step 8)
        end
    end
```

### Session state

The sign-in and create-account views are a sub-state of `anonymous`, held by `RequireAuth`, not by `AuthState`.

```mermaid
stateDiagram-v2
    [*] --> loading
    loading --> authenticated: stored session valid (1a)
    loading --> anonymous: none stored, or refresh refused (2, 1b)
    loading --> error: configuration missing, or provider unreachable (1c)
    error --> loading: Try again (1c1)
    state anonymous {
        [*] --> signInView
        signInView --> signUpView: Create an account (sign-up 1)
        signUpView --> signInView: Sign in instead (sign-up 1a1), or Sign in after 7a1, 7e1
    }
    anonymous --> authenticated: SIGNED_IN (sign-in 7, 8; sign-up 7, 8)
    authenticated --> anonymous: signOut(), SIGNED_OUT, or refresh refused
```

## API contract

This area adds no endpoint. It adds token verification to the existing `/api/conversations` route family and calls Supabase Auth from the browser. Errors use the 8.2.1 envelope through `failure()` in `backend/http.ts`.

| Operation | Caller (who may) | Request | Success | Errors, by extension |
|---|---|---|---|---|
| Verify a saved-data request (`requireUser`), run by `app.ts` for every `/api/conversations*` request after its team-token and bearer-presence checks | The Web Application via `apiRequest`, for the signed-in student | `Authorization: Bearer <Supabase access token>`; no user identifier is read from the request | `AuthUser { id: sub, email }` passed to `handleConversations` (POST-3) | Any step after 8: `alg` not `ES256`/`RS256`; bad signature, malformed, or expired token; `iss` not `${SUPABASE_URL}/auth/v1`; `aud` not containing `authenticated`; `role` not `authenticated`; `sub` not a UUID; `is_anonymous` true; or `email` missing or failing `isTcuEmail` → 401 `UNAUTHORIZED`, "Your session is no longer valid. Sign in again." Signing keys cannot be fetched or Auth is paused → 503 `AUTH_UNAVAILABLE`. `SUPABASE_URL` or `SUPABASE_PUBLISHABLE_KEY` unset → 503 `AUTH_NOT_CONFIGURED`. |
| Sign in (`auth.signInWithPassword`, external) | The sign-in page, after step 5 passes | Normalized email and password, sent only to Supabase Auth | Session stored by the SDK (steps 7, 8) | `invalid_credentials` → 7a; `email_not_confirmed` → 7b; network error, timeout, or 5xx → 7c; 429 or `over_request_rate_limit` → 7d (a static message, no countdown). The page shows the application's message, never the SDK's, and clears the password after every failure. |
| Restore and refresh the session (`auth.getSession`, auto-refresh, external) | `AuthProvider` on load and inside `getAccessToken()` | Stored session | Current session (1a) or none (step 2) | Non-retryable refresh error → anonymous with the session-ended notice (1b). Network error or timeout on load → `error` state with Try again (1c). Inside `getAccessToken()`, a retryable failure throws a safe error, as the guide requires. |
| Sign out (`auth.signOut({ scope: 'local' })`, external) | `AuthProvider.signOut()` | Current session | This device's session ended (step 3) | Any error or timeout → the stored key is removed locally and sign-out completes (3a1). |
| Register (`auth.signUp`, external, through the same timed fetch, about 10 s) | The create-account page through `AuthProvider.signUp()`, after sign-up step 5 passes | Normalized email and password, sent only to Supabase Auth; no user metadata and no redirect URL | User and session; the SDK stores the session and emits `SIGNED_IN` (sign-up 7, 8) | Code `user_already_exists` or `email_exists` → 7a. Code `weak_password` (`AuthWeakPasswordError`, with its reasons) → 7b. Retryable fetch error, timeout, or 5xx → 7c. 429 or `over_request_rate_limit` → 7d. No error and no session → 7e. Any other error, for example `signup_disabled` or `email_address_invalid` → 7c's message. The page shows the application's message, never the SDK's. |

## Key decisions

**Server verification uses `getClaims()` with the publishable key, plus explicit claim checks.** `requireUser` calls `getClaims(token)` and then checks `iss`, `aud`, `role`, `sub`, `is_anonymous`, and the email domain itself rather than relying on the SDK's defaults, so every check in the use case's token-verification note is visible in this code. Rejected: `auth.getUser(token)` on every request, which makes a network call per request, depends on the Auth rate limit, and lets a paused Auth service stop chat reads (`ROB-external-service`); and verifying with a JWT secret, which keeps a secret in the Worker. Consequences: the project must use asymmetric signing keys (setup checklist), and a revoked session is accepted until its access token expires (use case, any step after 8). One module-level SDK client is created with persistence and auto-refresh off and is never given a session, so no request's user or token is kept in shared Worker state (guide §4).

**Email verification depends on the project's Confirm email setting, which is off in this increment.** When the setting is on, Supabase Auth never issues a session to an unconfirmed address (sign-in 7b), so every valid token belongs to a verified address. `UC-ACCT-sign-up` ships with the setting **off** until an email provider is chosen (`OI-ACCT-EMAIL-VERIFICATION`). This deviates from 8.1, which calls for an emailed verification code, and the deviation is recorded there. With the setting off, Supabase confirms each new account as it is created. A token for a self-registered address therefore looks exactly like a token for a verified one, and nothing in it can tell them apart. So neither `requireUser` nor any other component may assume that the `email` claim belongs to the student. `requireUser` is unchanged. Identity and ownership come only from `sub`, so `SEC-student-isolation` holds. What is lost is proof that the student owns the address: anyone can register a `@tcu.edu` address that isn't theirs, which keeps its real owner from registering it (7a). This is accepted only while the system holds team test data, and the setup checklist's release gate closes it. In this increment, sign-in PRE-2 and 7b apply only when the setting is on. Rejected: reading `user_metadata.email_verified` from the token, because a student can edit their own user metadata; and `getUser` on every request, rejected above.

**Verification returns as a new step after the form, not a new form.** When an email provider exists, the project turns Confirm email back on with code-based email templates. `signUp()` then returns no session, which today is extension 7e. The next revision of `UC-ACCT-sign-up` replaces 7e1 with a `verify-code` view in the same `RequireAuth` switcher. That view calls a new `authClient.verifySignUpCode(email, code)` (the SDK's `verifyOtp`) and reaches `authenticated` through the same `SIGNED_IN` path. Sign-in 7b gains a link to the same view. The create-account form and its checks, `requireUser`, and the decision above stay as they are, and turning the setting on restores sign-in PRE-2 and 7b. Rejected: designing the code step now, which the use case doesn't specify.

**The sign-in and create-account pages switch in place, inside `RequireAuth`.** `RequireAuth` holds the signed-out view (`sign-in` or `sign-up`) and a handoff carrying the email for 7a1 and 7e1. The URL and `App.tsx` don't change, and successful sign-up opens Dashboard using the existing history/popstate routing (sign-up step 8). Ordinary sign-in preserves the requested page. Rejected: a `/sign-up` path read by `RequireAuth`, which adds a second route mechanism next to `App.tsx`'s, as the `/sign-in?next=` decision below already rejects. Consequence: the browser's Back button doesn't move between the two pages.

**The create-account page is a separate page, not a mode of `SignIn`.** `SignIn` keeps its behavior and tests; it only gains the Create an account button and the handoff. Rejected: one form with a mode flag, which mixes the two use cases' extensions.

**The 8-character minimum is checked in the browser and set in the project.** The browser checks the minimum so that 5c needs no provider call, and step 2 shows it. The project's minimum password length is also 8 (setup checklist), and any stricter rule the project adds reaches the student as 7b. Rejected: relying on the provider alone, which leaves step 2 with no rule to show. Code cannot keep the two values in sync; the checklist does.

**The 7a and 7e outcomes come from the server, as passed on by the SDK.** In the pinned supabase-js 2.119.2, `signUp()` interprets nothing: it posts the registration, stores a session and emits `SIGNED_IN` only if one is returned, and otherwise returns the server's result. Its documentation states that with Confirm email off, an existing **confirmed** user gets the error "User already registered" (code `user_already_exists`, status 422). With Confirm email on, the result is a user with no session, including an obfuscated user for an existing address; both reach 7e. The documentation doesn't cover an existing **unconfirmed** account while Confirm email is off, so the setup checklist requires that none exist. The unit tests pin the mapping, and the integration PR checks 7a against the project.

**The sign-in page replaces the shell in place; the URL is kept.** After sign-in the requested page renders and the existing `/dashboard` fallback covers a missing or unknown path (step 8, 8a). Rejected: a separate `/sign-in?next=` route, which changes the route mechanism the guide says to preserve and needs open-redirect checks.

**Sign-out clears the screen before contacting the identity provider.** `signOut()` sets the state to `anonymous` first, which unmounts chat and aborts its requests (steps 2 and 4), and then ends the session with Supabase (step 3). The postconditions are unchanged. Rejected: waiting for the provider first, which would leave private content visible for as long as an unreachable provider takes to time out (sign-out Associated Information, systemic failure). The sign-in form's submit stays disabled until sign-out settles, so a late session removal cannot erase the next student's new session (account switch).

**The 3a fallback removes the stored session itself.** In the pinned supabase-js 2.119.2, `signOut({ scope: 'local' })` removes the stored session before its network call, but the call can still throw, wait on the SDK's lock, or exceed the 5 s deadline. In any of those cases `authClient.clearLocalSession()` removes every `localStorage` entry whose name starts with the fixed `storageKey` (the session plus related entries such as the code verifier). The client persists its session, so it reads it from storage and keeps no separate in-memory copy. Other tabs learn of sign-out from the SDK's `SIGNED_OUT` broadcast or, after the fallback, from the `storage` event on that key. Rejected: trusting the SDK alone, which earlier versions left the session on the device in 3a, and which would leave sign-out waiting on the SDK. These SDK behaviors are checked against the pinned version by the 3a and other-tab tests.

**Sign-in notices live inside the auth feature.** The signed-out confirmation (sign-out step 5) and the session-ended explanation (sign-in 1b) are internal `AuthProvider` state read by `RequireAuth`. Rejected: a `reason` field on `AuthState`'s `anonymous` variant, which changes the frozen interface.

**The `@tcu.edu` rule is checked in the browser and on the server through one shared function.** The server check is the one that counts (8.2.5), because anyone can call Supabase Auth with the publishable key. Rejected: a browser-only check, and two copies of the rule.

**Every auth network call has a timeout.** The fetch wrapper in `authClient` bounds sign-in, sign-up, restore, and sign-out (about 10 s for sign-in, sign-up, and restore, about 5 s for sign-out; tune in the build). Rejected: the SDK default of no timeout, which would leave sign-in 1c and 7c, sign-out 3a, and sign-up 7c waiting indefinitely.

## Data model

No change. Supabase Auth owns accounts, password hashes, and verification state, and these use cases need no application profile record. Sign-up creates the account only in Supabase Auth.

## Reuse & cross-cutting

- **Authentication and authorization:** Supabase Auth and local token verification (8.1); identity comes only from the verified `sub`.
- **Error handling:** `failure()` and the shared envelope (8.2.1); safe messages only.
- **API conventions:** the existing `/api/` prefix and router (8.2.3).
- **Validation:** the server's domain and claim checks count; the form checks are a convenience (8.2.5).
- **Configuration and secrets:** the existing `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY` (8.2.6, guide §8). Both keys are public; no secret is added.
- **Logging:** nothing in this area logs a token, email, password, claim set, or SDK error object (8.2.7, `AGENTS.md`).
- **Testing:** fabricated users, test-generated signing keys, and a replaced Supabase transport (8.2.10).
- **Web Application shell:** `AppLayout`'s `accountMenu` slot, `Icon`, and the existing tokens and fonts (guide §7).

## Setup checklist

Required before the integrated build is enabled on any environment. Code cannot enforce these settings, so the integration PR confirms each one.

- [ ] Supabase Auth, Email provider: **Confirm email: off** for this increment (`OI-ACCT-EMAIL-VERIFICATION`). It is turned back on only together with the verification-code revision of `UC-ACCT-sign-up` (Key decisions).
- [ ] Before Confirm email is turned off: **no unconfirmed accounts exist** in the project. Confirm or delete each one in the dashboard, because the provider's handling of a registration for an existing unconfirmed address is undocumented (Key decisions).
- [ ] Supabase Auth, Email provider: **minimum password length 8**, matching `MIN_PASSWORD_LENGTH` in `authClient.ts`, and **no required character types**, so step 2's rule is the whole rule. If the team later adds a requirement, step 2's text changes with it; until then, sign-up 7b explains it.
- [ ] Supabase Auth: **new user sign-ups allowed**.
- [ ] Supabase Auth, Rate Limits: the per-IP limit for sign-ups and sign-ins reviewed before a class section registers together, because a shared campus network address would send the whole section to sign-up 7d and sign-in 7d.
- [ ] Supabase project: **asymmetric JWT signing keys** (for example ES256) in use, with the legacy symmetric secret not used to sign current tokens.
- [ ] Access-token lifetime left at the default (one hour), which is the revocation window stated in `UC-ACCT-sign-in`.
- [ ] `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` set for the Web Application; `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` set for the Worker in each Wrangler environment, all pointing at the same project.

**Release gate (before release to students, `OI-ACCT-EMAIL-VERIFICATION`):**

- [ ] An email provider is configured, Confirm email is on, and the verification-code revision of `UC-ACCT-sign-up` is built.
- [ ] Every account created while verification was off is reviewed, and deleted unless its owner is known, so no unverified address remains.

## Dependencies on other teams

**Integration update, November 30:** Victor applied the coordinator patch and the chat 401/503 requirements on `codex/auth-chat-integration`. The tests now mount the actual SavedCoach under AuthProvider/RequireAuth and cover pending-response sign-out and private-image 401s. The authenticated account menu remains visible on phones. See [integration setup and remaining rollout checks](../auth-chat-integration.md). The dependency descriptions below record the feature handoff; they are implemented on this integration branch.

- **Chat team (Victor and DJ): call `signOut()` on a 401.** `useConversations.sessionFailure` on `codex/chat-history` clears chat state on a 401 but leaves the student signed in, so the shell stays signed in and the sign-in page is not shown. Sign-in's "any step after 8" extension needs it to also call `useAuth().signOut()`. This uses the frozen interface unchanged. Until it lands, the client-side test for that extension cannot pass.
- **Chat team: private state lives only under `SavedCoach`.** Sign-out POST-2 relies on chat keeping no student content in `localStorage`, `sessionStorage`, or module-level stores that outlive the `SavedCoach` unmount (guide §4: scope client caches to the user ID). The server-side record of an interrupted turn (sign-out 2a1, POST-3) is the chat design's pending-turn recovery. This design covers only the browser abort.
- **Chat team: 503 responses are not sign-outs.** On `AUTH_UNAVAILABLE` or `AUTH_NOT_CONFIGURED`, chat stays signed in and shows the envelope message (`ROB-external-service`). Only a 401 calls `signOut()`.
- **Coordinator (Victor):** the coordinator patch above, the dependency addition, and the shared documents changed by this design. `requireUser` guards only the saved-data routes. The legacy `/api/coach` and `/api/health` routes stay behind the team token because they store and return no student records. A future route that serves student data must go through `requireUser` (8.1 trust boundary).

## Tests

| Use case, flow | Level | Asserts |
|---|---|---|
| UC-ACCT-sign-in main | component (`SignIn` with `AuthProvider`, fake client) | Valid credentials show an announced busy state, reach `authenticated`, show the email in `AccountMenu`, and leave no password in the form |
| UC-ACCT-sign-in 1a | component | A stored valid session is restored without rendering the sign-in page |
| UC-ACCT-sign-in 1b | component | A refused refresh leads to `anonymous` with the session-ended notice and no stored session |
| UC-ACCT-sign-in 1b vs 1c | unit (`authClient` fetch wrapper) | A timeout surfaces as the SDK's retryable error and the stored session survives; a 4xx refresh refusal clears it |
| UC-ACCT-sign-in 1c | component | A network failure while restoring shows the unavailable message with Try again, renders no private content, keeps the stored session, and Try again restores it |
| UC-ACCT-sign-in 5a | component | Each empty field is marked required and the client is not called |
| UC-ACCT-sign-in 5b | unit (`isTcuEmail`) and component | `a@gmail.com`, `a@my.tcu.edu`, and `a@tcu.edu.example` are rejected; ` A@TCU.EDU ` is accepted; a rejected address makes no client call |
| UC-ACCT-sign-in 7a | component | A wrong password and an unknown email show the same message; email kept, password cleared |
| UC-ACCT-sign-in 7b | component | `email_not_confirmed` shows the confirm-your-email message |
| UC-ACCT-sign-in 7c | component | A network error or timeout shows the unavailable message with Try again; nothing is stored and the state stays `anonymous` |
| UC-ACCT-sign-in 7d | component | A 429 shows the too-many-attempts message |
| UC-ACCT-sign-in step 8, 8a | component (`App` with `RequireAuth`) | Opening `/study` while signed out shows Study after sign-in; opening `/` or an unknown path shows the dashboard |
| UC-ACCT-sign-in any step after 8 | unit (`requireUser`, test-generated ES256 keys, mocked key fetch) | A valid token returns `AuthUser` from `sub`. An `HS256` token (with no network call made), an expired token, a bad signature, wrong `iss`, wrong `aud`, wrong `role`, a non-UUID `sub`, an anonymous user, and a non-TCU or missing email each return 401 `UNAUTHORIZED`. Unreachable keys return 503 `AUTH_UNAVAILABLE`; missing configuration returns 503 `AUTH_NOT_CONFIGURED`. Nothing is logged |
| UC-ACCT-sign-in any step after 8 (refresh refused mid-session) | component | A `SIGNED_OUT` event this tab did not start, or a non-retryable `getAccessToken()` error, leads to `anonymous` with the session-ended notice; a retryable error leaves the student signed in |
| UC-ACCT-sign-in any step after 8 | integration (`createAppHandler` with the real `requireUser`) | An unsigned or forged token, or a token from another project, never reaches `handleConversations` |
| UC-ACCT-sign-in any step after 8 | component (with the chat dependency) | A 401 from a saved-data request leads to `anonymous`, unmounts chat, and shows the sign-in page |
| UC-ACCT-sign-out main | component | Sign out unmounts saved chats and aborts their requests, then ends the session, then shows the sign-in page with the signed-out confirmation |
| UC-ACCT-sign-out 2a | component | A pending turn request is aborted and no late result renders after sign-out |
| UC-ACCT-sign-out 3a | component | A failed or timed-out provider sign-out still removes every entry under the storage key, and a reload finds no session |
| UC-ACCT-sign-out settling | component | A `TOKEN_REFRESHED` or `SIGNED_IN` event for the old session that arrives while sign-out settles does not return the state to `authenticated` |
| UC-ACCT-sign-out any step (other tab) | component | A `SIGNED_OUT` event or a `storage` removal of the key leads to `anonymous` and clears private content |
| UC-ACCT-sign-out account switch | component | After student A signs out and student B signs in, none of A's content renders at any point, and sign-in is disabled until A's sign-out settles |
| Accessibility (sign-in, sign-out) | component | Inputs are labelled, errors are announced (`role="alert"`), busy state is announced, and the account menu works from the keyboard with `aria-expanded` |
| UC-ACCT-sign-up main | component (`RequireAuth` with `AuthProvider`, fake client) | Create an account shows the form with the password rule; a valid submit shows an announced busy state, reaches `authenticated`, shows the email in `AccountMenu`, and leaves no password in the form |
| UC-ACCT-sign-up step 8 | component (`App` inside `RequireAuth`) | Creating an account from `/study`, `/coach`, `/`, or an unknown path always opens Dashboard |
| UC-ACCT-sign-up 1, 1a | component | Create an account and Sign in instead switch views and move focus to the new heading, with no client call |
| UC-ACCT-sign-up 5a | component | Each empty field is marked required and the client is not called |
| UC-ACCT-sign-up 5b | component | A non-TCU address is rejected with the create-account message and no client call; ` A@TCU.EDU ` is sent normalized |
| UC-ACCT-sign-up 5c | component | A 7-character password shows the rule, keeps both passwords, and makes no client call; 8 characters passes |
| UC-ACCT-sign-up 5d | component | Different passwords show the mismatch message, clear both password fields, and make no client call |
| UC-ACCT-sign-up 7a | unit (`authClient`, replaced fetch returning 422 `user_already_exists`) and component | The result is `already-registered`; the page keeps the email, clears both passwords, and Sign in shows `SignIn` with the email prefilled |
| UC-ACCT-sign-up 7b | unit (422 `weak_password` with reasons) and component | Each reason is explained and both passwords are cleared |
| UC-ACCT-sign-up 7c | unit (timeout, network error, and 503 map to `unavailable`) and component | The unavailable message with Try again; email kept, passwords cleared, nothing stored, state stays `anonymous` |
| UC-ACCT-sign-up 7d | unit (429) and component | The too-many-attempts message |
| UC-ACCT-sign-up 7e | unit (200 with a user and no session) and component | Nothing is stored and no event fires; `SignIn` shows the account-created notice with the email prefilled; nothing private renders |
| UC-ACCT-sign-up settling | component | While sign-out settles, the create-account submit is disabled and `signUp()` refuses |
| Accessibility (sign-up) | component | Inputs are labelled, the password rule is linked with `aria-describedby`, errors are announced (`role="alert"`), the busy state is announced, and both password fields use `autocomplete="new-password"` |

## Changes to the architecture-of-record

- **6.1** Replaced the provisional sign-in flow (credentials sent to the API, mechanism and storage TBD, account and consent load) with direct Supabase Auth sign-in and local token verification in the Worker.
- **5.2** Identity and access now depends on Supabase Auth instead of "identity-provider decision TBD".
- **8.1** Authentication now records verification with `getClaims()` and the publishable key, the two required project settings, and the revocation window.
- **8.1** (sign-up) Records the temporary deviation: sign-up without the emailed verification code, with Confirm email off and a minimum password length of 8 until `OI-ACCT-EMAIL-VERIFICATION` is resolved. In that period a token doesn't prove that the student owns its email address.

## Open questions & risks

**For the client** (in [`OPEN-ISSUES.md`](../requirements/OPEN-ISSUES.md)):

- Is sign-in limited to exactly `@tcu.edu`? (`OI-ACCT-TCU-ONLY`)
- Is admitting students before the baseline assessment acceptable for this increment, and when is the gate due? (`OI-ACCT-BASELINE-GATE`)
- Is anonymous use in scope (`OI-ANONYMITY`), and how does the instructor sign in (`OI-INSTRUCTOR-SIGN-IN`)? Neither is designed here.
- Which email provider will send verification codes, and who owns its account? (`OI-ACCT-EMAIL-VERIFICATION`, team-owned; blocks release to students)
- Is revealing that an address already has an account (sign-up 7a) acceptable until verification returns? (`OI-ACCT-SIGNUP-ENUMERATION`)

**For the team:**

- The chat-team dependency above.
- `DE-supabase-auth` is cited by the architecture-of-record but missing from the specification (section 2.5). Victor owns that document.
- Both `ACCT` rows are set to release v1.0.0 because the saved-chat use cases in v1.0.0 need them; Victor to confirm.

- **Account menu on narrow screens.** Below 760 px, `App.css` hides `.sidebar-footer`, which holds `AppLayout`'s `accountMenu` slot, so Sign out is not visible on a phone. Both files are coordinator-owned; Victor to choose where the menu appears at that width.
- **Coordinator follow-ups from the build:** compose `requireUser` with `handleConversations` in `backend/app.ts`; add student sign-in to the local mock (`backend/dev-mock.ts`); consider adding auth events to the `logUsage` allowlist.

**Risks accepted:**

- A revoked or stolen access token remains usable until it expires, at most one hour.
- Email verification and local verification depend on two project settings that code cannot enforce (setup checklist).
- Decisions on sign-out ordering and the 3a fallback rely on supabase-js behavior that can change between versions; the 3a, other-tab, and account-switch tests guard it.
- **Sign-up without verification:** anyone can register, or squat, a `@tcu.edu` address that isn't theirs until the release gate is met (`OI-ACCT-EMAIL-VERIFICATION`).
- **A registration that times out may still have created the account,** so sign-up POST-3 can't be guaranteed in 7c. A retry then reaches 7a, and the student can sign in with the same email and password, as the use case's systemic-failure note allows.
- **Sign-up 7a depends on the server's error code,** not on the SDK. The unit tests pin the mapping, and the integration PR checks it against the project.
- **Classroom rate limits:** a section registering from one network address can reach 7d (setup checklist).
- **A non-TCU account can be created by calling Supabase Auth directly** with the public key, bypassing sign-up 5b. Such an account gets no saved data: `requireUser`, the check that counts (8.2.5), refuses its tokens before anything is stored, and sign-up itself stores nothing in the application. A Supabase before-user-created hook that rejects other domains is a possible follow-up, and is needed before any feature trusts the account list itself.
- **A permanent provider error gets 7c's "try again" message** (for example `email_address_invalid`, or a password over the provider's length limit). The team accepted this until such errors are seen.

**Known limitations (from the review of #40):**

- **A timed-out sign-out can clear another tab's new session.** The 3a fallback removes every entry under the shared storage key when sign-out exceeds its 5 s deadline. If a student signs in in another tab during that window, the fallback removes the new session too, and that tab is signed out. Sign-in is disabled only in the tab that is signing out.
- **A sign-in from another tab is dropped while this tab's sign-out settles.** Every event except `SIGNED_OUT` is ignored during settling, including a genuine `SIGNED_IN` from another tab, so this tab stays on the sign-in page until the next auth event or a reload.
- **Each token with an unknown `kid` makes a JWKS fetch.** The SDK caches the key set, but a key ID that is not in the cache triggers a fresh fetch, so requests with made-up key IDs cost one signing-key fetch each (bounded by the 5 s timeout). Their tokens are still refused.

## Changes at build

Implemented on `feat/acct-sign-in` against supabase-js 2.119.2. Each item was checked against the SDK source and is covered by a test.

- **5xx during refresh** needs no wrapper conversion: the SDK already treats it as retryable (`authClient.test.ts`, 1c).
- **Local sign-out** clears storage before its network call in this version; the 3a fallback stays for a throw, lock wait, or timeout (`authClient.test.ts`, 3a).
- **`getClaims()` also falls back to `getUser()` for a missing or unknown `kid`**, not only for symmetric keys. `requireUser` rejects a missing `kid` and its client fetches only the JWKS (`requireUser.test.ts`).
- **Restore deadline, retry cooldown, and the 1b start-up signal**, described under `AuthProvider` above (`authClient.test.ts`, `AuthProvider.test.tsx`).
- **No logging in `requireUser`**, replacing the warnings planned in the design (developer decision).
- **Test fakes:** `src/features/auth/testAuthClient.ts` and `backend/auth/testTokens.ts` hold fabricated students and test-generated keys (8.2.10). Sign-out tests use a stand-in for `SavedCoach` until the chat branch is integrated.

### Password visibility controls

PasswordInput wraps the existing labelled input with an in-field eye button (type=button, Show/Hide label and pressed state). The input ref, autocomplete, validation/error associations, value and submit behavior are preserved. Each password/confirmation field has independent visibility, starts masked and remasks when cleared; visibility is transient component state and never stored or logged. SignIn.test.tsx and SignUp.test.tsx verify toggles, unchanged credentials, no accidental submit, independent confirmation and masking after failure.


### Required names and personalized Dashboard (Victor, December 1)

SignUp collects first/last names before email, trims both and requires 1–100 characters per name. It sends them through `authClient.signUp` as Supabase Auth `options.data.first_name`/`last_name`; no application table or migration is required. Dashboard uses the current AuthUser's firstName with a neutral fallback instead of hardcoded Alex.

RequireAuth gates existing accounts whose name profile is incomplete with CompleteProfile, including on a restored session. The form preserves inputs after failure and calls the auth-internal completeProfile method, which uses `supabase.auth.updateUser({ data: ... })` with the student's existing session. The client parses only bounded string names. Names are display metadata, never trusted for authorization; the verified UUID remains the sole owner key. A successful update persists with the Auth session and updates the greeting. An expired session ends access; sign-out/account switch unmounts the profile form. Late USER_UPDATED/TOKEN_REFRESHED events and save results cannot replace a different account or reauthenticate an anonymous one.

CompleteProfile.test.tsx covers the gate, trimmed save and greeting, required fields, retry with preserved input, named-session restoration, expired session and pending save after sign-out/account switch. authClient.test.ts uses the actual pinned SDK with replaced transport to cover signup metadata, update/persistence, provider errors and malformed/oversized names. These are automated acceptance checks; hosted manual acceptance remains pending. No backend deployment is required for this UI/metadata increment.
