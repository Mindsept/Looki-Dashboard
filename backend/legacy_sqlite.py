"""Local read-only API for LOOKi's fictional rehabilitation dataset."""

from __future__ import annotations

import json
import logging
import os
import sqlite3
import gzip
from contextlib import closing
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
DEFAULT_DB = ROOT / "looki.sqlite3"
SEED_FILE = ROOT / "seed.json"
SCHEMA_FILE = ROOT / "schema.sql"


def open_db(path: Path) -> sqlite3.Connection:
    connection = sqlite3.connect(path, timeout=10)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_database(path: Path, seed_file: Path = SEED_FILE) -> None:
    """Create the schema and seed only an empty database, preserving later edits."""
    path.parent.mkdir(parents=True, exist_ok=True)
    with closing(open_db(path)) as db:
        db.executescript(SCHEMA_FILE.read_text(encoding="utf-8"))
        if db.execute("SELECT COUNT(*) FROM patients").fetchone()[0]:
            return

        seed = json.loads(seed_file.read_text(encoding="utf-8"))
        with db:
            db.execute(
                "INSERT OR REPLACE INTO metadata(key, value) VALUES ('reference_date', ?)",
                (seed["referenceDate"],),
            )
            for patient in seed["patients"]:
                db.execute(
                    "INSERT INTO patients VALUES (?, ?, ?, ?, ?)",
                    (
                        patient["id"], patient["label"], patient["initials"],
                        patient["status"], patient.get("reviewAction"),
                    ),
                )
                for position, goal in enumerate(patient["goals"]):
                    db.execute(
                        "INSERT INTO goals VALUES (?, ?, ?, ?, ?, ?)",
                        (
                            goal["id"], patient["id"], goal["title"],
                            goal["status"], goal["observation"], position,
                        ),
                    )

            for journey in seed["journeys"]:
                db.execute(
                    "INSERT INTO journeys VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        journey["id"], journey["patientId"], journey["date"],
                        journey["context"], journey["routeId"], journey["routeName"],
                        journey["environment"], journey["durationMinutes"],
                        journey["distanceKm"], journey["automaticAssistances"],
                        journey["requestedAssistances"], journey["location"],
                    ),
                )
                for position, event in enumerate(journey["events"]):
                    db.execute(
                        "INSERT INTO journey_events VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
                        (
                            event["id"], journey["id"], event["category"],
                            event["offsetMinutes"], event["description"],
                            event["voice"], event.get("position"), position,
                        ),
                    )

            for session in seed["sessions"]:
                db.execute(
                    "INSERT INTO sessions VALUES (?, ?, ?, ?, ?, ?)",
                    (
                        session["id"], session["patientId"], session["date"],
                        session["objective"], session["observation"], session["status"],
                    ),
                )

            for observation in seed["functionalObservations"]:
                db.execute(
                    "INSERT INTO functional_observations VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    (
                        observation["id"], observation["patientId"],
                        observation["sessionId"], observation["date"],
                        observation["activity"], observation["routeId"],
                        int(observation["completed"]), observation["humanHelp"],
                        observation["difficulty"], observation["confidence"],
                        observation["patientFeedback"], observation["clinicianNote"],
                    ),
                )


def read_snapshot(db: sqlite3.Connection) -> dict:
    """Return the persisted records in the shape expected by the React frontend."""
    goals_by_patient: dict[str, list[dict]] = {}
    for row in db.execute("SELECT * FROM goals ORDER BY patient_id, position"):
        goals_by_patient.setdefault(row["patient_id"], []).append({
            "id": row["id"], "title": row["title"], "status": row["status"],
            "observation": row["observation"],
        })

    patients = []
    for row in db.execute("SELECT * FROM patients ORDER BY id"):
        patient = {
            "id": row["id"], "label": row["label"], "initials": row["initials"],
            "status": row["status"], "goals": goals_by_patient.get(row["id"], []),
        }
        if row["review_action"] is not None:
            patient["reviewAction"] = row["review_action"]
        patients.append(patient)

    events_by_journey: dict[str, list[dict]] = {}
    for row in db.execute("SELECT * FROM journey_events ORDER BY journey_id, sort_order"):
        event = {
            "id": row["id"], "category": row["category"],
            "offsetMinutes": row["offset_minutes"],
            "description": row["description"], "voice": row["voice"],
        }
        if row["position_text"] is not None:
            event["position"] = row["position_text"]
        events_by_journey.setdefault(row["journey_id"], []).append(event)

    journeys = [{
        "id": row["id"], "patientId": row["patient_id"], "date": row["date"],
        "context": row["context"], "routeId": row["route_id"],
        "routeName": row["route_name"], "environment": row["environment"],
        "durationMinutes": row["duration_minutes"], "distanceKm": row["distance_km"],
        "automaticAssistances": row["automatic_assistances"],
        "requestedAssistances": row["requested_assistances"],
        "location": row["location"], "events": events_by_journey.get(row["id"], []),
    } for row in db.execute("SELECT * FROM journeys ORDER BY patient_id, date DESC")]

    sessions = [{
        "id": row["id"], "patientId": row["patient_id"], "date": row["date"],
        "objective": row["objective"], "observation": row["observation"],
        "status": row["status"],
    } for row in db.execute("SELECT * FROM sessions ORDER BY patient_id, date")]

    observations = [{
        "id": row["id"], "patientId": row["patient_id"],
        "sessionId": row["session_id"], "date": row["date"],
        "activity": row["activity"], "routeId": row["route_id"],
        "completed": bool(row["completed"]), "humanHelp": row["human_help"],
        "difficulty": row["difficulty"], "confidence": row["confidence"],
        "patientFeedback": row["patient_feedback"], "clinicianNote": row["clinician_note"],
    } for row in db.execute("SELECT * FROM functional_observations ORDER BY patient_id, date DESC")]

    reference = db.execute(
        "SELECT value FROM metadata WHERE key = 'reference_date'"
    ).fetchone()
    return {
        "source": "sqlite", "demo": True,
        "referenceDate": reference["value"] if reference else "",
        "patients": patients, "journeys": journeys, "sessions": sessions,
        "functionalObservations": observations,
    }


def make_handler(db_path: Path) -> type[BaseHTTPRequestHandler]:
    class Handler(BaseHTTPRequestHandler):
        def do_GET(self) -> None:
            path = urlsplit(self.path).path
            try:
                with closing(open_db(db_path)) as db:
                    if path == "/api/health":
                        db.execute("SELECT 1 FROM patients LIMIT 1").fetchone()
                        return self._json(200, {"status": "ok", "database": "sqlite"})
                    if path == "/api/bootstrap":
                        return self._json(200, read_snapshot(db))
            except sqlite3.Error:
                logging.exception("Database request failed")
                return self._json(500, {"error": "Base de données indisponible."})
            self._json(404, {"error": "Route inconnue."})

        def _json(self, status: int, payload: dict) -> None:
            body = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            compressed = "gzip" in self.headers.get("Accept-Encoding", "").lower()
            if compressed:
                body = gzip.compress(body, compresslevel=5)
            self.send_response(status)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            if compressed:
                self.send_header("Content-Encoding", "gzip")
            self.send_header("Content-Length", str(len(body)))
            self.send_header("Cache-Control", "no-store")
            self.send_header("X-Content-Type-Options", "nosniff")
            self.end_headers()
            try:
                for offset in range(0, len(body), 16_384):
                    self.wfile.write(body[offset:offset + 16_384])
                self.wfile.flush()
            except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
                pass

    return Handler


def main() -> None:
    db_path = Path(os.environ.get("LOOKI_DB_PATH", DEFAULT_DB)).expanduser().resolve()
    host = os.environ.get("LOOKI_API_HOST", "127.0.0.1")
    port = int(os.environ.get("LOOKI_API_PORT", "8001"))
    initialize_database(db_path)
    server = ThreadingHTTPServer((host, port), make_handler(db_path))
    print(f"LOOKi API disponible sur http://{host}:{port}/api/health", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
