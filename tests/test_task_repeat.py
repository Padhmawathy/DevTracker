import tempfile
import unittest
from datetime import date, datetime, timedelta
from pathlib import Path
from unittest.mock import MagicMock

from devtrack.models.repeat import next_repeat_date
from devtrack.reminders.task_reminders import TaskReminderLoop
from devtrack.storage.task_store import SQLiteTaskStore


class TestTaskRepeat(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.store = SQLiteTaskStore(Path(self.dir.name) / "devtrack.db")
        self.notifier = MagicMock()
        self.notifier.send_task_reminder.return_value = True
        self.loop = TaskReminderLoop(lambda: self.store, self.notifier)

    def test_next_dates(self):
        cases = [
            ("daily", date(2026, 11, 18), date(2026, 11, 19)),
            ("weekdays", date(2026, 11, 20), date(2026, 11, 23)),
            ("weekly", date(2026, 11, 18), date(2026, 11, 25)),
            ("monthly", date(2026, 12, 15), date(2027, 1, 15)),
            ("monthly", date(2026, 1, 31), date(2026, 3, 31)),
            ("yearly", date(2024, 2, 29), date(2028, 2, 29)),
        ]
        for repeat, start, expected in cases:
            self.assertEqual(next_repeat_date(start, repeat, start), expected)

    def test_open_repeating_task_rings_once_every_day(self):
        self.store.create_task(
            "Standup", remind_at="2026-12-02T10:00", repeat="daily"
        )
        for day in (2, 3, 4):
            self.loop.check_once(datetime(2026, 12, day, 9, 59))
            self.loop.check_once(datetime(2026, 12, day, 10, 0))
            self.loop.check_once(datetime(2026, 12, day, 10, 1))
        self.assertEqual(self.notifier.send_task_reminder.call_count, 3)

    def test_days_missed_while_closed_ring_only_once(self):
        self.store.create_task(
            "Standup", remind_at="2026-12-02T10:00", repeat="daily"
        )
        self.loop.check_once(datetime(2026, 12, 9, 11, 0))
        self.loop.check_once(datetime(2026, 12, 9, 11, 1))
        self.assertEqual(self.notifier.send_task_reminder.call_count, 1)

    def test_finishing_creates_the_next_one_once(self):
        yesterday = date.today() - timedelta(days=1)
        tomorrow = date.today() + timedelta(days=1)
        task = self.store.create_task(
            "Gym", due_date=yesterday,
            remind_at=f"{yesterday}T08:00", repeat="daily",
        )
        done = self.store.update_task(
            task["id"], "Gym", due_date=yesterday, status="done"
        )
        self.assertEqual(done["repeat"], "none")
        self.store.update_task(task["id"], "Gym", status="todo")
        self.store.update_task(task["id"], "Gym", status="done")

        tasks = self.store.list_tasks()
        self.assertEqual(len(tasks), 2)
        following = next(t for t in tasks if t["id"] != task["id"])
        self.assertEqual(following["due_date"], tomorrow.isoformat())
        self.assertEqual(following["remind_at"], f"{tomorrow}T08:00")
        self.assertEqual(following["repeat"], "daily")

    def test_update_keeps_repeat_and_rejects_unknown_values(self):
        task = self.store.create_task("Gym", repeat="weekly")
        self.assertEqual(
            self.store.update_task(task["id"], "Gym")["repeat"], "weekly"
        )
        with self.assertRaises(ValueError):
            self.store.update_task(task["id"], "Gym", repeat="hourly")


if __name__ == "__main__":
    unittest.main()
