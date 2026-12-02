CREATE TABLE study_sessions (
  owner_id TEXT NOT NULL CHECK (length(owner_id) > 0),
  id TEXT NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('manual', 'timer')),
  method TEXT NOT NULL CHECK (length(trim(method)) > 0),
  started_at TEXT NOT NULL,
  total_ms INTEGER NOT NULL CHECK (typeof(total_ms) = 'integer' AND total_ms >= 0),
  focus_ms INTEGER,
  break_ms INTEGER,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (owner_id, id),
  CHECK (
    (source = 'manual' AND total_ms > 0 AND total_ms % 60000 = 0 AND focus_ms IS NULL AND break_ms IS NULL)
    OR (source = 'timer' AND typeof(focus_ms) = 'integer' AND typeof(break_ms) = 'integer'
      AND focus_ms >= 0 AND break_ms >= 0 AND total_ms = focus_ms + break_ms)
  )
);

CREATE INDEX study_sessions_by_owner_start
  ON study_sessions (owner_id, started_at DESC, id DESC);
