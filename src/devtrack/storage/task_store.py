import sqlite3
from contextlib import closing, contextmanager
from datetime import date, datetime
from pathlib import Path

from devtrack.config.paths import get_data_path
from devtrack.models.repeat import REPEATS, next_repeat_date
from devtrack.storage.job_store import JobNotFoundError, SQLiteJobStore

TASK_STATUSES = ("todo", "in_progress", "done")
TASK_PRIORITIES = ("none", "low", "medium", "high")
MAX_TITLE_LENGTH = 200
MAX_NOTES_LENGTH = 4000
REMIND_FORMAT = "%Y-%m-%dT%H:%M"
# Anything outside this is a mistyped year, and repeats cannot walk from it.
YEARS = range(2000, 2101)
# "Leave it as it is" for updates (reminder and repeat).
_KEEP = object()


class TaskNotFoundError(LookupError):
    pass


class SQLiteTaskStore:
    """Stores tasks, optionally linked to a job from the job calendar."""

    def __init__(self, db_path=None):
        self.db_path = (
            Path(db_path)
            if db_path is not None
            else get_data_path("devtrack.db")
        )
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        # Tasks reference jobs, so make sure the jobs table exists first.
        SQLiteJobStore(self.db_path)
        self._create_tables()

    @contextmanager
    def _connect(self):
        with closing(sqlite3.connect(self.db_path)) as connection:
            connection.row_factory = sqlite3.Row
            connection.execute("PRAGMA foreign_keys = ON")
            with connection:
                yield connection

    def _create_tables(self):
        with self._connect() as connection:
            connection.execute(
                """
                CREATE TABLE IF NOT EXISTS tasks (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    title TEXT NOT NULL,
                    notes TEXT,
                    due_date TEXT,
                    priority TEXT NOT NULL DEFAULT 'none',
                    status TEXT NOT NULL DEFAULT 'todo',
                    job_id INTEGER
                        REFERENCES jobs(id) ON DELETE SET NULL,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    completed_at TEXT
                )
                """
            )
            connection.execute(
                """
                CREATE INDEX IF NOT EXISTS idx_tasks_status_due
                ON tasks(status, due_date)
                """
            )
            # v0.1.9: reminders. reminded_for records which reminder time has
            # already rung, so changing the time arms it again.
            columns = {
                row["name"]
                for row in connection.execute("PRAGMA table_info(tasks)")
            }
            # v0.1.11: repeating tasks.
            for column in ("remind_at", "reminded_for", "repeat"):
                if column not in columns:
                    connection.execute(
                        f"ALTER TABLE tasks ADD COLUMN {column} TEXT"
                    )

    # ---------------- validation ----------------

    @staticmethod
    def _validate(title, notes, due_date, priority, status):
        if not title or not title.strip():
            raise ValueError("Task title is required.")
        if len(title.strip()) > MAX_TITLE_LENGTH:
            raise ValueError("Task title is too long.")
        if notes and len(notes) > MAX_NOTES_LENGTH:
            raise ValueError("Task notes are too long.")
        if due_date is not None and not isinstance(due_date, date):
            raise ValueError("Due date must be a date.")
        if due_date is not None and due_date.year not in YEARS:
            raise ValueError("Check the year of the due date.")
        if priority not in TASK_PRIORITIES:
            raise ValueError("Priority must be none, low, medium or high.")
        if status not in TASK_STATUSES:
            raise ValueError("Status must be todo, in_progress or done.")

    @staticmethod
    def _ensure_job(connection, job_id):
        if job_id is None:
            return
        row = connection.execute(
            "SELECT 1 FROM jobs WHERE id = ?", (job_id,)
        ).fetchone()
        if row is None:
            raise JobNotFoundError(job_id)

    @staticmethod
    def _validate_reminder(remind_at):
        if remind_at is None:
            return None
        try:
            moment = datetime.strptime(remind_at, REMIND_FORMAT)
        except (TypeError, ValueError):
            raise ValueError("Reminder must be a date and time.") from None
        if moment.year not in YEARS:
            raise ValueError("Check the year of the reminder.")
        return moment.strftime(REMIND_FORMAT)

    @staticmethod
    def _validate_repeat(repeat):
        if repeat not in REPEATS:
            raise ValueError("Unknown repeat.")
        return repeat

    # ---------------- repeats ----------------

    @staticmethod
    def _latest_occurrence(remind_at, repeat, now):
        """The most recent time, up to `now`, that this reminder falls on."""
        if repeat == "none":
            return remind_at
        first = datetime.strptime(remind_at, REMIND_FORMAT)
        latest = first.date()
        while True:
            following = next_repeat_date(first.date(), repeat, latest)
            if datetime.combine(following, first.time()) > now:
                return datetime.combine(latest, first.time()).strftime(
                    REMIND_FORMAT
                )
            latest = following

    @staticmethod
    def _create_next(connection, task_id, repeat, now):
        """Copy a just-finished repeating task onto its next date."""
        task = connection.execute(
            "SELECT * FROM tasks WHERE id = ?", (task_id,)
        ).fetchone()
        remind = (
            datetime.strptime(task["remind_at"], REMIND_FORMAT)
            if task["remind_at"]
            else None
        )
        if task["due_date"]:
            start = date.fromisoformat(task["due_date"])
        else:
            start = remind.date() if remind else now.date()

        # An overdue task moves past today instead of onto a missed date.
        due = next_repeat_date(start, repeat, start)
        while due <= now.date():
            due = next_repeat_date(start, repeat, due)

        if remind:
            anchor = remind.date() + (due - start)
            day = anchor
            while datetime.combine(day, remind.time()) <= now:
                day = next_repeat_date(anchor, repeat, day)
            remind = datetime.combine(day, remind.time())

        connection.execute(
            """
            INSERT INTO tasks (
                title, notes, due_date, priority, status, job_id,
                created_at, updated_at, remind_at, repeat
            )
            VALUES (?, ?, ?, ?, 'todo', ?, ?, ?, ?, ?)
            """,
            (
                task["title"],
                task["notes"],
                due.isoformat(),
                task["priority"],
                task["job_id"],
                now.isoformat(),
                now.isoformat(),
                remind.strftime(REMIND_FORMAT) if remind else None,
                repeat,
            ),
        )

    # ---------------- reminders ----------------

    def due_reminders(self, now):
        """Open tasks whose reminder time has arrived and not yet rung.

        For a repeating task, remind_at is the latest occurrence, so it rings
        again each time even while the task is still open.
        """
        with self._connect() as connection:
            rows = connection.execute(
                """
                SELECT id, title, due_date, remind_at, repeat, reminded_for
                FROM tasks
                WHERE remind_at IS NOT NULL
                  AND remind_at <= ?
                  AND status != 'done'
                ORDER BY remind_at, id
                """,
                (now.strftime(REMIND_FORMAT),),
            ).fetchall()
        due = []
        for row in rows:
            occurrence = self._latest_occurrence(
                row["remind_at"], row["repeat"] or "none", now
            )
            if row["reminded_for"] != occurrence:
                due.append({
                    "id": row["id"],
                    "title": row["title"],
                    "due_date": row["due_date"],
                    "remind_at": occurrence,
                })
        return sorted(due, key=lambda task: (task["remind_at"], task["id"]))

    def mark_reminded(self, task_id, remind_at):
        with self._connect() as connection:
            connection.execute(
                "UPDATE tasks SET reminded_for = ? WHERE id = ?",
                (remind_at, task_id),
            )

    # ---------------- queries ----------------

    _SELECT = """
        SELECT tasks.*, jobs.name AS job_name, jobs.color AS job_color,
               jobs.emoji AS job_emoji
        FROM tasks
        LEFT JOIN jobs ON jobs.id = tasks.job_id
    """

    def list_tasks(self):
        # Open tasks first; within them, dated tasks by due date, then
        # higher priority; completed tasks newest first.
        query = self._SELECT + """
            ORDER BY
                CASE tasks.status WHEN 'done' THEN 1 ELSE 0 END,
                CASE WHEN tasks.status = 'done' THEN tasks.completed_at END DESC,
                CASE WHEN tasks.due_date IS NULL THEN 1 ELSE 0 END,
                tasks.due_date,
                CASE tasks.priority
                    WHEN 'high' THEN 0 WHEN 'medium' THEN 1
                    WHEN 'low' THEN 2 ELSE 3 END,
                tasks.id
        """
        with self._connect() as connection:
            rows = connection.execute(query).fetchall()
        return [self._row(row) for row in rows]

    def get_task(self, task_id):
        with self._connect() as connection:
            row = connection.execute(
                self._SELECT + " WHERE tasks.id = ?", (task_id,)
            ).fetchone()
        if row is None:
            raise TaskNotFoundError(task_id)
        return self._row(row)

    # ---------------- writes ----------------

    def create_task(
        self, title, notes=None, due_date=None, priority="none",
        status="todo", job_id=None, remind_at=None, repeat="none",
    ):
        self._validate(title, notes, due_date, priority, status)
        remind_at = self._validate_reminder(remind_at)
        repeat = self._validate_repeat(repeat)
        now = datetime.now().isoformat()
        with self._connect() as connection:
            self._ensure_job(connection, job_id)
            cursor = connection.execute(
                """
                INSERT INTO tasks (
                    title, notes, due_date, priority, status, job_id,
                    created_at, updated_at, completed_at, remind_at, repeat
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    title.strip(),
                    (notes or "").strip() or None,
                    due_date.isoformat() if due_date else None,
                    priority,
                    status,
                    job_id,
                    now,
                    now,
                    now if status == "done" else None,
                    remind_at,
                    repeat,
                ),
            )
        return self.get_task(cursor.lastrowid)

    def update_task(
        self, task_id, title, notes=None, due_date=None, priority="none",
        status="todo", job_id=None, remind_at=_KEEP, repeat=_KEEP,
    ):
        self._validate(title, notes, due_date, priority, status)
        if remind_at is not _KEEP:
            remind_at = self._validate_reminder(remind_at)
        if repeat is not _KEEP:
            repeat = self._validate_repeat(repeat)
        moment = datetime.now()
        now = moment.isoformat()
        with self._connect() as connection:
            self._ensure_job(connection, job_id)
            existing = connection.execute(
                "SELECT status, completed_at, remind_at, repeat FROM tasks"
                " WHERE id = ?",
                (task_id,),
            ).fetchone()
            if existing is None:
                raise TaskNotFoundError(task_id)

            # Keep the original completion time when a done task is edited.
            if status != "done":
                completed_at = None
            elif existing["status"] == "done":
                completed_at = existing["completed_at"] or now
            else:
                completed_at = now

            if remind_at is _KEEP:
                remind_at = existing["remind_at"]
            if repeat is _KEEP:
                repeat = existing["repeat"] or "none"

            connection.execute(
                """
                UPDATE tasks
                SET title = ?, notes = ?, due_date = ?, priority = ?,
                    status = ?, job_id = ?, updated_at = ?, completed_at = ?,
                    remind_at = ?, repeat = ?
                WHERE id = ?
                """,
                (
                    title.strip(),
                    (notes or "").strip() or None,
                    due_date.isoformat() if due_date else None,
                    priority,
                    status,
                    job_id,
                    now,
                    completed_at,
                    remind_at,
                    repeat,
                    task_id,
                ),
            )
            just_completed = status == "done" and existing["status"] != "done"
            if just_completed and repeat != "none":
                self._create_next(connection, task_id, repeat, moment)
                # The finished one stops repeating, so re-ticking it
                # cannot create a duplicate.
                connection.execute(
                    "UPDATE tasks SET repeat = 'none' WHERE id = ?",
                    (task_id,),
                )
        return self.get_task(task_id)

    def delete_task(self, task_id):
        with self._connect() as connection:
            cursor = connection.execute(
                "DELETE FROM tasks WHERE id = ?", (task_id,)
            )
        if cursor.rowcount == 0:
            raise TaskNotFoundError(task_id)

    @staticmethod
    def _row(row):
        return {
            "id": row["id"],
            "title": row["title"],
            "notes": row["notes"],
            "due_date": row["due_date"],
            "priority": row["priority"],
            "status": row["status"],
            "job_id": row["job_id"],
            "job_name": row["job_name"],
            "job_color": row["job_color"],
            "job_emoji": row["job_emoji"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
            "completed_at": row["completed_at"],
            "remind_at": row["remind_at"],
            "repeat": row["repeat"] or "none",
        }
