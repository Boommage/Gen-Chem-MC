import type { AuthUser } from '../shared/auth.ts'
import type { WorkerEnv } from './env.ts'
import { failure } from './http.ts'
import legacyCoach from './model.ts'
import { cleanupConversations } from './conversations/cleanup.ts'
import { handleConversations } from './conversations/routes.ts'
import { requireUser } from './auth/requireUser.ts'
import { handleStudySessions } from './studySessions.ts'

export interface AppHandlers {
  requireUser(request: Request, env: WorkerEnv): Promise<AuthUser | Response>
  handleConversations(request: Request, env: WorkerEnv, user: AuthUser): Promise<Response>
}

// Explicit handlers support isolated tests. The deployed composition below
// always verifies the student's Supabase token before accessing saved data.
export function createAppHandler(handlers?: AppHandlers) {
  return {
    async scheduled(_controller: ScheduledController, env: WorkerEnv) {
      await cleanupConversations(env)
    },
    async fetch(request: Request, env: WorkerEnv): Promise<Response> {
      const path = new URL(request.url).pathname
      if (path === '/api/coach' || path === '/api/health') return legacyCoach.fetch(request, env)
      const studySessionId = /^\/api\/study-sessions\/([^/]+)$/.exec(path)?.[1]
      const studyLog = path === '/api/study-sessions' || studySessionId !== undefined
      if (!studyLog && path !== '/api/conversations' && !path.startsWith('/api/conversations/')) {
        return failure('NOT_FOUND', 'This endpoint does not exist.', 404)
      }
      if (env.TEAM_API_TOKEN && request.headers.get('X-Team-Token') !== env.TEAM_API_TOKEN) {
        return failure('UNAUTHORIZED', 'The team access token is missing or incorrect.', 401)
      }
      const authorization = request.headers.get('Authorization')
      if (!authorization?.startsWith('Bearer ') || !authorization.slice(7).trim()
        || (env.TEAM_API_TOKEN && authorization === `Bearer ${env.TEAM_API_TOKEN}`)) {
        return failure('UNAUTHORIZED', (studyLog ? 'Sign in to access your study log.' : 'Sign in to access saved conversations.'), 401)
      }
      if (!handlers) return failure('AUTH_NOT_CONFIGURED', (studyLog ? 'The study log is not available yet.' : 'Saved conversations are not available yet.'), 503)
      let user: AuthUser | Response
      try {
        user = await handlers.requireUser(request, env)
      } catch {
        return failure('AUTH_UNAVAILABLE', 'Sign-in could not be checked. Please retry.', 503)
      }
      if (user instanceof Response) return user
      try {
        return studyLog ? await handleStudySessions(request, env, user, studySessionId) : await handlers.handleConversations(request, env, user)
      } catch {
        return studyLog
          ? failure('STUDY_LOG_UNAVAILABLE', 'The study log is unavailable. Please retry.', 503)
          : failure('CONVERSATIONS_UNAVAILABLE', 'Saved conversations are unavailable. Please retry.', 503)
      }
    },
  }
}

export default createAppHandler({ requireUser, handleConversations })
