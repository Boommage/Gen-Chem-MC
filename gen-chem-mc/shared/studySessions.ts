export const STUDY_METHODS = ['Timed practice problems', 'Flashcards', 'Review notes', 'Teach it back'] as const

export interface ManualStudySession {
  id: string
  source: 'manual'
  method: string
  startedAt: string
  totalMs: number
}

export interface StudySession extends Omit<ManualStudySession, 'source'> {
  source: 'manual' | 'timer'
  endedAt?: string | null
  completed?: boolean | null
  plannedMs?: number | null
  focusIntervalMs?: number | null
  breakIntervalMs?: number | null
  focusMs: number | null
  breakMs: number | null
}

export function compareStudySessions(a: StudySession, b: StudySession) {
  return b.startedAt.localeCompare(a.startedAt) || b.id.localeCompare(a.id)
}
