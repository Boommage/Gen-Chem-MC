# Login and saved-chat integration

**Updated:** November 30, 2026\
**Coordinator:** Victor\
**Branch:** `codex/auth-chat-integration`

This branch combines the chat branch at `0e8067f` and Zan's sign-in branch at `6653699`. It preserves both histories and account/chat requirements. It remains separate from main. On November 30 the owner requested remote API/storage testing and the integrated backend was deployed to the existing team Worker.

## What is connected

- `main.tsx` mounts the real Supabase AuthProvider; `App.tsx` protects the existing routes and supplies AccountMenu.
- The Worker composition uses the real `requireUser` and conversation handler. D1 ownership comes only from the verified Supabase subject.
- A 401 on saved JSON or image requests calls the provider's signOut, clears private UI state and aborts requests. Concurrent failures sign out once. An aborted or old-account failure cannot sign out the next student.
- Authentication-service and database 503s remain retryable without signing out. The student bearer survives the Vite proxy; the team token remains server-side.
- The authenticated sidebar footer stays visible below 760 px, making the same account menu available on phones.
- Coach history appears in the existing navigation sidebar, with a foldable Your chats list and a sidebar collapse/expand control. A generic SidebarContext supplies its DOM slot; the single chat-state hook stays in SavedCoach. Collapsing the sidebar does not discard the draft or cancel an in-flight turn.
- The new-chat screen centers the greeting and multiline composer in Neocortex's existing colors. Enter sends, Shift+Enter inserts a newline, and image upload, Thinking, Retry and math rendering use the existing feature paths.

The expected Supabase SDK dependency and pure `shared/tcuEmail.ts` addition are accepted in this coordinator integration. The shared interfaces remain unchanged.

## Daily team testing against the remote backend

Use one Supabase project for both the browser and verifier. Its URL and publishable key are public configuration; a Supabase secret/service-role key is unnecessary. Keep actual local values in ignored files and follow AGENTS.md: agents must not read those files.

In `gen-chem-mc/.env.local`, enter:

~~~dotenv
VITE_SUPABASE_URL=<project URL>
VITE_SUPABASE_PUBLISHABLE_KEY=<publishable key>
COACH_API_URL=https://neocortex-gemma-team.neocortexmc.workers.dev
COACH_API_TOKEN=<existing team Worker token>
~~~

From the repository root, update the integration branch and run only the frontend:

~~~bash
git fetch origin
git switch codex/auth-chat-integration
git pull --ff-only origin codex/auth-chat-integration
cd gen-chem-mc
npm ci
npm run dev
~~~

Open the Vite URL, normally `http://127.0.0.1:5173/coach`. A localhost frontend URL does not make the backend local: Vite forwards /api requests to the configured remote Worker. Supabase Auth, Gemma, D1 and R2 are remote in this mode. Teammates need their own confirmed test accounts and the existing team token, but no Cloudflare login, local API process, local migrations or .dev.vars. Only public Supabase settings receive a VITE_ prefix.

## Optional local backend development

Use this mode when deliberately testing a separate local D1/R2 copy. Change COACH_API_URL to `http://127.0.0.1:8787` and leave COACH_API_TOKEN empty.

In `gen-chem-mc/.dev.vars`, enter:

~~~dotenv
SUPABASE_URL=<same project URL>
SUPABASE_PUBLISHABLE_KEY=<same publishable key>
~~~

For local storage and real Gemma, from `gen-chem-mc`:

~~~bash
npm ci
npx wrangler d1 migrations apply DB --local
npm run dev:api
~~~

In a second terminal in that same directory:

~~~bash
npm run dev
~~~

Open the frontend URL, normally `http://127.0.0.1:5173/coach`, rather than port 8787. `dev` starts only Vite. The local Worker has local D1/R2 and a remote Workers AI binding, so its owner needs Cloudflare access for live Gemma.

For a local image smoke test, stop the API command and instead run:

~~~bash
npx wrangler dev --ip 127.0.0.1 --port 8787 --var CHAT_IMAGE_STORAGE_ENABLED:true
~~~

This enables the local R2 binding for that process; it does not change hosted configuration. Do not append another `--port` to `npm run dev:api`: its script already sets the port. For an alternate port, invoke Wrangler directly and match COACH_API_URL.

On Windows, use `npm.cmd`/`npx.cmd` when needed. Linux/macOS use `npm`/`npx`.

## Controlled test accounts

This increment includes sign-in and sign-out, with no sign-up or password-reset screen. An authorized project member creates confirmed test accounts in Supabase's Authentication → Users area. Use addresses the testers control under the approved TCU domain and keep passwords in the dashboard/sign-in form.

For a controlled test account, the dashboard's Create user form accepts an email/password and an individual auto-confirm option. It does not send a confirmation email. This is a test-account setup action, not a reason to disable the project's Confirm email requirement. See the [official dashboard implementation](https://github.com/supabase/supabase/blob/8fcd5e7f65669a7d02ccc6ea7f8a3946c80c0dfd/apps/studio/components/interfaces/Auth/Users/CreateUserModal.tsx).

The development project's public endpoints were checked on November 30: email sign-in enabled, automatic confirmation disabled, and ES256 public signing keys available. The one-hour access-token lifetime and actual test-account confirmation still need their project-owner checks; public keys alone do not establish those settings.

## Verification and rollout

### Remote deployment, November 30

- Deployed source/configuration: `7ad6c35` on `codex/auth-chat-integration`.
- Worker: `neocortex-gemma-team`, version `c1b8573b-853e-4a6c-831f-59eb2b0bbc39`.
- Remote D1 `neocortex-chat` received additive migration 0003; before applying it there were zero conversations, turns and attachments.
- The private Standard bucket `neocortex-chat-images` had zero objects/bytes before enablement, r2.dev disabled and no public domains. The team image flag is now enabled with the existing usage reservations and quotas.
- Public Supabase verification settings are in the team Wrangler environment. The existing TEAM_API_TOKEN secret was preserved and was not read or rotated.
- The configured frontend proxy reached remote /api/health with HTTP 200 and the expected Gemma model. The hosted conversation API refused unauthenticated, team-only and malformed-student-token requests with 401.
- Cron remains configured hourly. The previous Worker version for an operational rollback is `ec30bce0-985b-41f3-9ce6-7d99b4f385fb`; no rollback was performed. Migration 0003 is additive and the prior stateless code does not use its new tables.

Victor then reported successful signed-in text and image messages, refresh and reopening against the remote backend. A remote D1 metadata query confirmed one conversation, two completed turns, two user messages, two assistant replies, one attachment and one stored image object. Application reservations showed 110,159 uploaded bytes, one Class A operation and two Class B operations. An owner verification download from private R2 matched the stored 110,159-byte count and its temporary file was removed. That single owner download is outside the application's counters. Bucket aggregate metrics still showed zero at query time; the successful direct object read establishes presence independently of those delayed metrics.

This verifies one-account remote text/image persistence and retrieval. Two-real-account isolation, explicit sign-out/recovery and hourly retention execution remain separate acceptance checks.

Automated checks passed: 335 tests in 25 files, lint, backend TypeScript, frontend production build, and team Worker dry-run packaging. New integration tests exercise the actual AuthProvider with fake Auth transport and the deployed Worker composition with generated signing keys, real conversation SQL and isolated image storage. They cover login → history, student bearer propagation, 401 sign-out including images, 503 retry, pending-response abort, stale-account refusal, private image access and verified-owner isolation.

The local browser fixture showed the actual AccountMenu at 320 px and successfully signed out. Victor created a real test account and reported successful sign-in, a live response, and retained chat history after refresh in the initial local-storage test, then successful remote text/image persistence as recorded above. Refresh currently selects New chat; saved conversations remain in the history list. This does not claim completed two-account or retention tests.

Remaining before student rollout:

1. Complete explicit real-account follow-up, sign-out and second-account isolation checks. One-account remote text/image persistence and retrieval after refresh passed. Never paste tokens or passwords into evidence.
2. Confirm the project's token lifetime matches the account use case. Confirm admission/baseline policy: the previously required baseline gate is not implemented here, so this is a controlled test increment.
3. Complete the remaining hosted acceptance checks and broader student-admission review. Remote migrations, Supabase configuration, image enablement and deployment are now applied. The endpoint remains `neocortex-gemma-team`; teammates keep their existing team URL/token and add browser Supabase configuration.
4. Verify deployed private images, two-account refusals, recovery, usage controls and scheduled retention cleanup.

The test literals mentioned by PR #40's scanner alert are in a replaced Auth transport at `https://test-only.supabase.co` and a fake-client SignIn component test. No live credential is required or sent by those tests. The PR's historical scanner finding still needs normal reviewer disposition; no credentials or historical commits were changed by this integration.

The rollout and admission items remain Partial in traceability. No estimate, client approval, real-account test, deployment, or retention-run evidence is invented.

## This machine's isolated session

### VS Code preview mismatch

On November 30 the preview on port 5173 was verified to serve a frontend without AuthProvider. Victor's terminal screenshot identifies `C:\Users\GuyBe\Gen-Chem-MC-1\gen-chem-mc`, whose clone is on main at `f797f82`. Port 5177 serves this integration checkout with the real provider. Changing COACH_API_URL only changes where that frontend forwards API calls; it does not switch branches or add missing UI code.

In VS Code, use File → Open Folder and select `C:\Users\GuyBe\Documents\ChatGPT\MC Gen Chem\Auth-Chat-Integration`, then open `http://127.0.0.1:5177/coach` in the preview while this session runs. The source branch is `codex/auth-chat-integration`. This checkout now forwards to the deployed team Worker.

### Current remote test session

The local API/frontend processes from the earlier test were stopped. Victor entered the existing team token and remote URL privately in this checkout's ignored .env.local. The frontend was started on port 5177 with `npm run dev -- --port 5177`; its proxy health check confirmed the token works. No local Worker is required.

### Earlier local-storage test

The prepared checkout is `Auth-Chat-Integration`, beside the existing worktrees. Its ignored local files contain the supplied public Supabase configuration. To avoid the team's other running servers, its Vite process uses port 5177 and its API process uses port 8788, with matching proxy configuration. These ports are specific to this checkout.

The API was started with:

~~~bash
npx wrangler dev --ip 127.0.0.1 --port 8788 --var CHAT_IMAGE_STORAGE_ENABLED:true
~~~

The frontend was started with:

~~~bash
npm run dev -- --port 5177
~~~

It uses local D1/R2 with live Workers AI and Supabase Auth. It does not write the shared database or hosted R2 bucket. Stop each terminal with Ctrl+C when finished.
