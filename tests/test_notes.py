import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from fastapi.testclient import TestClient

from devtrack.api.main import app
from devtrack.storage.note_store import NoteNotFoundError, SQLiteNoteStore


class TestSQLiteNoteStore(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.store = SQLiteNoteStore(Path(self.tmp.name) / "notes.db")

    def tearDown(self):
        self.tmp.cleanup()

    def test_pinned_first_then_latest_edit(self):
        first = self.store.create_note(title="first")
        self.store.create_note(title="second")
        self.store.create_note(title="kept", pinned=True)
        self.store.update_note(first["id"], title="first", body="edited")
        titles = [n["title"] for n in self.store.list_notes()]
        self.assertEqual(titles, ["kept", "first", "second"])

    def test_empty_note_and_unknown_colour_are_refused(self):
        with self.assertRaises(ValueError):
            self.store.create_note(title="  ", body="\n")
        with self.assertRaises(ValueError):
            self.store.create_note(title="x", color="gold")

    def test_missing_note(self):
        with self.assertRaises(NoteNotFoundError):
            self.store.update_note(99, title="x")
        with self.assertRaises(NoteNotFoundError):
            self.store.delete_note(99)


class TestNoteApi(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        db = Path(self.tmp.name) / "notes.db"
        self.patch = patch(
            "devtrack.api.main.SQLiteNoteStore",
            lambda: SQLiteNoteStore(db),
        )
        self.patch.start()
        self.client = TestClient(app)

    def tearDown(self):
        self.patch.stop()
        self.tmp.cleanup()

    def test_create_edit_and_delete(self):
        created = self.client.post("/api/notes", json={"body": "Ideas"})
        self.assertEqual(created.status_code, 201)
        note_id = created.json()["id"]

        edited = self.client.put(
            f"/api/notes/{note_id}",
            json={"title": "List", "body": "Ideas", "color": "blue"},
        )
        self.assertEqual(edited.json()["color"], "blue")
        self.assertEqual(len(self.client.get("/api/notes").json()["notes"]), 1)

        self.client.post(f"/api/notes/{note_id}/delete", json={})
        self.assertEqual(self.client.get("/api/notes").json()["notes"], [])

    def test_errors(self):
        self.assertEqual(self.client.post("/api/notes", json={}).status_code, 422)
        missing = self.client.put("/api/notes/5", json={"title": "x"})
        self.assertEqual(missing.status_code, 404)


if __name__ == "__main__":
    unittest.main()
