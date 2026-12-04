import sqlite3
from contextlib import closing, contextmanager
from datetime import datetime, timezone
from pathlib import Path

from devtrack.config.paths import get_data_path

NOTE_COLORS = ("none", "yellow", "green", "blue", "pink", "purple")
MAX_TITLE_LENGTH = 200
MAX_BODY_LENGTH = 20000


class NoteNotFoundError(LookupError):
    pass


class SQLiteNoteStore:
    """Stores free-form notes. The rules match the phone app's."""

    def __init__(self, db_path=None):
        self.db_path = (
            Path(db_path)
            if db_path is not None
            else get_data_path("devtrack.db")
        )
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS notes (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    body TEXT NOT NULL,
                    pinned INTEGER NOT NULL DEFAULT 0,
                    color TEXT NOT NULL DEFAULT 'none',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                )
                """
            )

    @contextmanager
    def _connect(self):
        with closing(sqlite3.connect(self.db_path)) as connection:
            connection.row_factory = sqlite3.Row
            with connection:
                yield connection

    @staticmethod
    def _clean(title, body, pinned, color):
        title = (title or "").strip()
        body = (body or "").rstrip()
        if not title and not body:
            raise ValueError("A note needs a title or some text.")
        if len(title) > MAX_TITLE_LENGTH:
            raise ValueError("Title is too long.")
        if len(body) > MAX_BODY_LENGTH:
            raise ValueError("Note is too long.")
        if color not in NOTE_COLORS:
            raise ValueError("Unknown note colour.")
        return title, body, int(bool(pinned)), color

    @staticmethod
    def _now():
        return datetime.now(timezone.utc).isoformat()

    def list_notes(self):
        """Pinned first, then most recently edited."""
        with self._connect() as connection:
            rows = connection.execute(
                "SELECT * FROM notes"
                " ORDER BY pinned DESC, updated_at DESC, id DESC"
            ).fetchall()
        return [self._row(row) for row in rows]

    def get_note(self, note_id):
        with self._connect() as connection:
            row = connection.execute(
                "SELECT * FROM notes WHERE id = ?", (note_id,)
            ).fetchone()
        if row is None:
            raise NoteNotFoundError(note_id)
        return self._row(row)

    def create_note(self, title="", body="", pinned=False, color="none"):
        values = self._clean(title, body, pinned, color)
        now = self._now()
        with self._connect() as connection:
            cursor = connection.execute(
                "INSERT INTO notes"
                " (title, body, pinned, color, created_at, updated_at)"
                " VALUES (?, ?, ?, ?, ?, ?)",
                (*values, now, now),
            )
        return self.get_note(cursor.lastrowid)

    def update_note(self, note_id, title="", body="", pinned=False, color="none"):
        values = self._clean(title, body, pinned, color)
        with self._connect() as connection:
            cursor = connection.execute(
                "UPDATE notes SET title = ?, body = ?, pinned = ?,"
                " color = ?, updated_at = ? WHERE id = ?",
                (*values, self._now(), note_id),
            )
        if cursor.rowcount == 0:
            raise NoteNotFoundError(note_id)
        return self.get_note(note_id)

    def delete_note(self, note_id):
        with self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM notes WHERE id = ?", (note_id,)
            )
        if cursor.rowcount == 0:
            raise NoteNotFoundError(note_id)

    @staticmethod
    def _row(row):
        return {
            "id": row["id"],
            "title": row["title"],
            "body": row["body"],
            "pinned": bool(row["pinned"]),
            "color": row["color"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }
