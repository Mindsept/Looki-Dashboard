SET search_path TO dashboard, public;

ALTER TABLE principals DROP CONSTRAINT principals_role_check;
ALTER TABLE principals ADD CHECK (role IN ('clinician','reader','device','centres_service'));
CREATE TABLE center_contexts (
  center_id text PRIMARY KEY, document jsonb NOT NULL,
  imported_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE vision_sources (
  source_instance_id text PRIMARY KEY, journal_instance_id uuid NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE checkpoints
  ADD COLUMN latest_event_id bigint,
  ADD COLUMN final_event_id bigint,
  ADD COLUMN audio_transition_history_complete boolean,
  ADD COLUMN history_status text NOT NULL DEFAULT 'unknown'
    CHECK (history_status IN ('unknown','available','purged','source_mismatch')),
  ADD COLUMN watermark_at timestamptz,
  ADD COLUMN last_error text;
ALTER TABLE activity_events DROP CONSTRAINT activity_events_kind_check;
ALTER TABLE activity_events ADD CHECK (kind IN (
  'alert_emitted','answer_persisted','assistance_requested','alert_playback','quality',
  'assistance_generation','assistance_playback'
));
CREATE TABLE lio_requests (
  source_instance_id text NOT NULL, vision_session_id uuid NOT NULL REFERENCES assignments(vision_session_id),
  request_id uuid NOT NULL, requested_at timestamptz NOT NULL, simulated boolean,
  admission_event_id bigint NOT NULL,
  generation_status text NOT NULL DEFAULT 'accepted'
    CHECK (generation_status IN ('accepted','generating','completed','failed','cancelled','unavailable')),
  generation_event_id bigint NOT NULL DEFAULT 0,
  playback jsonb, playback_event_id bigint NOT NULL DEFAULT 0,
  PRIMARY KEY(source_instance_id,vision_session_id,request_id)
);
