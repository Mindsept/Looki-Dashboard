CREATE SCHEMA IF NOT EXISTS dashboard;
SET search_path TO dashboard, public;

CREATE TABLE settings (key text PRIMARY KEY, value jsonb NOT NULL);
CREATE TABLE principals (
  id uuid PRIMARY KEY, center_id text NOT NULL,
  role text NOT NULL CHECK (role IN ('clinician','reader','device')),
  name text NOT NULL, enabled boolean NOT NULL DEFAULT true
);
CREATE TABLE credentials (
  token_hash text PRIMARY KEY, principal_id uuid NOT NULL REFERENCES principals(id),
  expires_at timestamptz, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE patients (
  id uuid PRIMARY KEY, center_id text NOT NULL, label text NOT NULL,
  review_status text NOT NULL CHECK (review_status IN ('active','review')),
  review_reason text, source_mode text NOT NULL CHECK (source_mode IN ('real','simulated')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE patient_grants (
  principal_id uuid NOT NULL REFERENCES principals(id), patient_id uuid NOT NULL REFERENCES patients(id),
  PRIMARY KEY (principal_id,patient_id)
);
CREATE TABLE goals (
  id uuid PRIMARY KEY, patient_id uuid NOT NULL REFERENCES patients(id),
  title text NOT NULL, status text NOT NULL CHECK (status IN ('todo','progress','achieved')),
  priority integer NOT NULL CHECK (priority >= 0), note text NOT NULL,
  author_id uuid NOT NULL REFERENCES principals(id), version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE appointments (
  id uuid PRIMARY KEY, patient_id uuid NOT NULL REFERENCES patients(id), scheduled_at timestamptz NOT NULL,
  ended_at timestamptz, status text NOT NULL CHECK (status IN ('upcoming','completed','cancelled')),
  objective text NOT NULL, note text NOT NULL,
  author_id uuid NOT NULL REFERENCES principals(id), version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at >= scheduled_at),
  CHECK (status <> 'completed' OR ended_at IS NOT NULL)
);
CREATE TABLE routes (
  id uuid PRIMARY KEY, patient_id uuid NOT NULL REFERENCES patients(id), name text NOT NULL,
  version integer NOT NULL DEFAULT 1, direction text NOT NULL DEFAULT 'outbound'
);
CREATE TABLE assignments (
  vision_session_id uuid PRIMARY KEY, device_id uuid NOT NULL REFERENCES principals(id),
  patient_id uuid NOT NULL REFERENCES patients(id), source_instance_id text NOT NULL,
  valid_from timestamptz NOT NULL, valid_to timestamptz,
  CHECK (valid_to IS NULL OR valid_to > valid_from)
);
CREATE TABLE journeys (
  id uuid PRIMARY KEY, patient_id uuid NOT NULL REFERENCES patients(id), device_id uuid NOT NULL REFERENCES principals(id),
  started_at timestamptz NOT NULL, ended_at timestamptz,
  context text NOT NULL CHECK (context IN ('daily','session','unknown')),
  route_id uuid REFERENCES routes(id), environment text NOT NULL CHECK (environment IN ('familiar','new','unknown')),
  active_duration_seconds double precision CHECK (active_duration_seconds >= 0),
  distance_meters double precision CHECK (distance_meters >= 0),
  distance_method text NOT NULL DEFAULT 'unknown' CHECK (distance_method IN ('gps','unknown')),
  last_point_sequence integer CHECK (last_point_sequence >= 0),
  source_mode text NOT NULL CHECK (source_mode IN ('real','simulated','unknown')),
  vision_complete boolean NOT NULL DEFAULT false, requests_complete boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(), CHECK (ended_at IS NULL OR ended_at >= started_at)
);
CREATE TABLE journey_sessions (
  journey_id uuid NOT NULL REFERENCES journeys(id), vision_session_id uuid NOT NULL REFERENCES assignments(vision_session_id),
  PRIMARY KEY(journey_id,vision_session_id)
);
CREATE TABLE observations (
  id uuid PRIMARY KEY, patient_id uuid NOT NULL REFERENCES patients(id), appointment_id uuid NOT NULL REFERENCES appointments(id),
  goal_id uuid REFERENCES goals(id), journey_id uuid REFERENCES journeys(id), observed_at timestamptz NOT NULL,
  activity text NOT NULL, completed boolean,
  human_help text NOT NULL CHECK (human_help IN ('none','verbal','accompanied','unknown')),
  difficulty text NOT NULL CHECK (difficulty IN ('low','moderate','high','unknown')),
  confidence text NOT NULL CHECK (confidence IN ('low','moderate','high','unknown')),
  patient_feedback text NOT NULL, clinician_note text NOT NULL,
  author_id uuid NOT NULL REFERENCES principals(id), version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE points (
  id uuid PRIMARY KEY, journey_id uuid NOT NULL REFERENCES journeys(id), recorded_at timestamptz NOT NULL,
  sequence integer NOT NULL CHECK(sequence > 0), segment_id text NOT NULL,
  latitude double precision NOT NULL CHECK(latitude BETWEEN -90 AND 90),
  longitude double precision NOT NULL CHECK(longitude BETWEEN -180 AND 180),
  accuracy_meters double precision NOT NULL CHECK(accuracy_meters >= 0),
  received_at timestamptz NOT NULL DEFAULT now(), UNIQUE(journey_id, sequence)
);
CREATE TABLE activity_events (
  id uuid PRIMARY KEY, journey_id uuid REFERENCES journeys(id),
  kind text NOT NULL CHECK(kind IN ('alert_emitted','answer_persisted','assistance_requested','alert_playback','quality')),
  occurred_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(),
  source_instance_id text NOT NULL, source_event_id text NOT NULL,
  vision_session_id uuid NOT NULL REFERENCES assignments(vision_session_id), request_id uuid,
  simulated boolean, description text, distance_meters double precision CHECK(distance_meters >= 0), distance_source text,
  payload jsonb NOT NULL DEFAULT '{}', UNIQUE(source_instance_id, source_event_id, kind)
);
CREATE UNIQUE INDEX request_dedup ON activity_events(source_instance_id,vision_session_id,request_id,kind)
  WHERE request_id IS NOT NULL AND kind IN ('answer_persisted','assistance_requested');
CREATE TABLE tracking_records (
  device_id uuid NOT NULL REFERENCES principals(id), event_id uuid NOT NULL,
  journey_id uuid NOT NULL REFERENCES journeys(id), vision_session_id uuid NOT NULL REFERENCES assignments(vision_session_id),
  body jsonb NOT NULL, PRIMARY KEY(device_id,event_id)
);
CREATE TABLE batch_receipts (
  device_id uuid NOT NULL REFERENCES principals(id), batch_id uuid NOT NULL,
  body_hash text NOT NULL, receipt jsonb NOT NULL, PRIMARY KEY(device_id,batch_id)
);
CREATE TABLE idempotency (
  principal_id uuid NOT NULL REFERENCES principals(id), path text NOT NULL, key uuid NOT NULL,
  body_hash text NOT NULL, response jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(principal_id,path,key)
);
CREATE TABLE audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, principal_id uuid NOT NULL REFERENCES principals(id),
  resource_type text NOT NULL, resource_id uuid NOT NULL, action text NOT NULL,
  before_value jsonb, after_value jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE checkpoints (
  source_instance_id text NOT NULL, vision_session_id uuid NOT NULL REFERENCES assignments(vision_session_id),
  last_event_id bigint NOT NULL DEFAULT 0, updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(source_instance_id,vision_session_id)
);
CREATE TABLE quarantine (
  source_instance_id text NOT NULL, source_event_id text NOT NULL, vision_session_id uuid NOT NULL,
  reason text NOT NULL, payload jsonb NOT NULL, PRIMARY KEY(source_instance_id,source_event_id)
);
CREATE TABLE read_snapshots (
  id uuid PRIMARY KEY, principal_id uuid NOT NULL REFERENCES principals(id), filter_hash text NOT NULL,
  items jsonb NOT NULL, expires_at timestamptz NOT NULL
);
CREATE INDEX journeys_patient_date ON journeys(patient_id,started_at DESC,id);
CREATE INDEX appointments_patient_date ON appointments(patient_id,scheduled_at DESC,id);
CREATE INDEX observations_patient_date ON observations(patient_id,observed_at DESC,id);
CREATE INDEX goals_patient ON goals(patient_id,priority,id);
CREATE INDEX events_journey_date ON activity_events(journey_id,occurred_at,id);
CREATE INDEX points_journey_date ON points(journey_id,recorded_at,sequence,id);
CREATE INDEX snapshots_expiry ON read_snapshots(expires_at);
