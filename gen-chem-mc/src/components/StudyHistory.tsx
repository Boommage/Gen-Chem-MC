import type { StudySession } from '../../shared/studySessions'
export default function StudyHistory({ sessions, error, saving, retry }: {
  sessions: StudySession[]; error: string; saving: boolean; retry(): void
}) {
  return <section className="study-history" aria-label="Study session history">
    <h2>Study history</h2>
    {saving && <p role="status">Syncing study history…</p>}
    {error && <div role="alert"><p>{error}</p><button type="button" onClick={retry}>Retry study history</button></div>}
    {!saving && !error && sessions.length === 0 && <p>No study sessions yet.</p>}
    <ol>{sessions.map(session => <li key={session.id}>
      <strong>{session.method}</strong>
      <span>{session.source === 'manual' ? 'Logged session' : session.completed === true ? 'Completed' : 'Ended early'}</span>
      <span>Started: {new Date(session.startedAt).toLocaleString()}</span>
      {session.endedAt && <span>Ended: {new Date(session.endedAt).toLocaleString()}</span>}
      <span>{Math.round(session.totalMs / 1000)} sec total</span>
      {session.source === 'timer' && session.plannedMs != null && <span>
        Planned: {session.plannedMs / 60_000} min · Focus: {(session.focusIntervalMs ?? 0) / 60_000} min · Break: {(session.breakIntervalMs ?? 0) / 60_000} min
      </span>}
    </li>)}</ol>
  </section>
}
