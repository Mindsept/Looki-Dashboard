PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS metadata (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS patients (
  id TEXT PRIMARY KEY,
  label TEXT NOT NULL,
  initials TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('active', 'review')),
  review_action TEXT
);

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('todo', 'progress', 'achieved')),
  observation TEXT NOT NULL,
  position INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS journeys (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  context TEXT NOT NULL CHECK (context IN ('session', 'daily')),
  route_id TEXT NOT NULL,
  route_name TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('familiar', 'new')),
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes >= 0),
  distance_km REAL NOT NULL CHECK (distance_km >= 0),
  automatic_assistances INTEGER NOT NULL CHECK (automatic_assistances >= 0),
  requested_assistances INTEGER NOT NULL CHECK (requested_assistances >= 0),
  location TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS journey_events (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES journeys(id) ON DELETE CASCADE,
  category TEXT NOT NULL CHECK (category IN ('obstacle', 'entrance', 'landmark', 'other')),
  offset_minutes INTEGER NOT NULL CHECK (offset_minutes >= 0),
  description TEXT NOT NULL,
  voice TEXT NOT NULL,
  position_text TEXT,
  sort_order INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  objective TEXT NOT NULL,
  observation TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('upcoming', 'completed'))
);

CREATE TABLE IF NOT EXISTS functional_observations (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  activity TEXT NOT NULL,
  route_id TEXT NOT NULL,
  completed INTEGER NOT NULL CHECK (completed IN (0, 1)),
  human_help TEXT NOT NULL CHECK (human_help IN ('none', 'verbal', 'accompanied')),
  difficulty TEXT NOT NULL CHECK (difficulty IN ('low', 'moderate', 'high')),
  confidence TEXT NOT NULL CHECK (confidence IN ('low', 'moderate', 'high')),
  patient_feedback TEXT NOT NULL,
  clinician_note TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_goals_patient ON goals(patient_id, position);
CREATE INDEX IF NOT EXISTS idx_journeys_patient_date ON journeys(patient_id, date);
CREATE INDEX IF NOT EXISTS idx_events_journey ON journey_events(journey_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_sessions_patient_date ON sessions(patient_id, date);
CREATE INDEX IF NOT EXISTS idx_observations_patient_date ON functional_observations(patient_id, date);
