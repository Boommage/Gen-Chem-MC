ALTER TABLE study_sessions ADD COLUMN ended_at TEXT;
ALTER TABLE study_sessions ADD COLUMN completed INTEGER CHECK (completed IN (0, 1));
ALTER TABLE study_sessions ADD COLUMN planned_ms INTEGER CHECK (planned_ms > 0);
ALTER TABLE study_sessions ADD COLUMN focus_interval_ms INTEGER CHECK (focus_interval_ms > 0);
ALTER TABLE study_sessions ADD COLUMN break_interval_ms INTEGER CHECK (break_interval_ms > 0);
