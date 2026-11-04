import json
import gzip
import sys
import tempfile
import threading
import unittest
from contextlib import closing
from pathlib import Path
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from http.server import ThreadingHTTPServer

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from legacy_sqlite import initialize_database, make_handler, open_db, read_snapshot  # noqa: E402


class ApiTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.db_path = Path(self.temp.name) / "test.sqlite3"
        initialize_database(self.db_path)
        self.server = ThreadingHTTPServer(("127.0.0.1", 0), make_handler(self.db_path))
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.base = f"http://127.0.0.1:{self.server.server_port}"

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=2)
        self.temp.cleanup()

    def get_json(self, path):
        with urlopen(self.base + path, timeout=10) as response:
            return response.status, json.load(response)

    def test_bootstrap_serves_persisted_related_records(self):
        status, payload = self.get_json("/api/bootstrap")
        self.assertEqual(status, 200)
        self.assertEqual(payload["source"], "sqlite")
        self.assertEqual(len(payload["patients"]), 6)
        self.assertEqual(len(payload["journeys"]), 40)
        self.assertEqual(len(payload["sessions"]), 18)
        self.assertEqual(len(payload["functionalObservations"]), 12)
        self.assertEqual(len(payload["patients"][0]["goals"]), 3)
        self.assertGreater(len(payload["journeys"][0]["events"]), 0)

    def test_database_changes_reach_api_and_are_not_overwritten(self):
        with closing(open_db(self.db_path)) as db:
            with db:
                db.execute("UPDATE patients SET label = ? WHERE id = ?", ("Patient modifié en DB", "p024"))
        initialize_database(self.db_path)
        _, payload = self.get_json("/api/bootstrap")
        patient = next(item for item in payload["patients"] if item["id"] == "p024")
        self.assertEqual(patient["label"], "Patient modifié en DB")

    def test_browser_can_receive_compressed_snapshot(self):
        request = Request(self.base + "/api/bootstrap", headers={"Accept-Encoding": "gzip"})
        with urlopen(request, timeout=10) as response:
            self.assertEqual(response.headers["Content-Encoding"], "gzip")
            payload = json.loads(gzip.decompress(response.read()))
        self.assertEqual(len(payload["patients"]), 6)

    def test_health_and_unknown_route(self):
        status, payload = self.get_json("/api/health")
        self.assertEqual((status, payload["database"]), (200, "sqlite"))
        with self.assertRaises(HTTPError) as error:
            self.get_json("/api/unknown")
        self.assertEqual(error.exception.code, 404)

    def test_database_enforces_patient_relations(self):
        with closing(open_db(self.db_path)) as db:
            self.assertEqual(db.execute("PRAGMA foreign_key_check").fetchall(), [])
            snapshot = read_snapshot(db)
        patient_ids = {patient["id"] for patient in snapshot["patients"]}
        self.assertTrue(all(journey["patientId"] in patient_ids for journey in snapshot["journeys"]))


if __name__ == "__main__":
    unittest.main()
