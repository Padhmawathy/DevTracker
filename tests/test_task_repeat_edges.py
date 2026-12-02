import tempfile
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import MagicMock, patch

from devtrack.reminders.task_reminders import TaskReminderLoop
from devtrack.storage.task_store import SQLiteTaskStore


def frozen(moment):
    """Fix the task store's idea of the current time."""

    class Frozen(datetime):
        @classmethod
        def now(cls, tz=None):
            return moment

    return patch("devtrack.storage.task_store.datetime", Frozen)


class TestTaskRepeatEdges(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.store = SQLiteTaskStore(Path(self.dir.name) / "devtrack.db")
        self.notifier = MagicMock()
        self.notifier.send_task_reminder.return_value = True
        self.loop = TaskReminderLoop(lambda: self.store, self.notifier)

    def finish(self, now, due=None, remind=None, repeat="daily"):
        """Create a task, tick it off at `now`, return the copy it creates."""
        due = date.fromisoformat(due) if due else None
        task = self.store.create_task(
            "T", due_date=due, remind_at=remind, repeat=repeat
        )
        with frozen(datetime.fromisoformat(now)):
            self.store.update_task(
                task["id"], "T", due_date=due, status="done"
            )
        others = [t for t in self.store.list_tasks() if t["id"] != task["id"]]
        self.assertEqual(len(others), 1)
        return others[0]["due_date"], others[0]["remind_at"]

    def test_year_end(self):
        self.assertEqual(
            self.finish("2026-12-31T20:00", "2026-12-31", "2026-12-31T18:00"),
            ("2027-01-01", "2027-01-01T18:00"),
        )

    def test_finished_before_the_reminder_that_day(self):
        self.assertEqual(
            self.finish("2026-12-03T07:00", "2026-12-03", "2026-12-03T18:00"),
            ("2026-12-04", "2026-12-04T18:00"),
        )

    def test_finished_early(self):
        self.assertEqual(
            self.finish("2026-12-03T07:00", "2026-12-10", "2026-12-10T18:00"),
            ("2026-12-11", "2026-12-11T18:00"),
        )

    def test_no_due_date_and_old_reminder(self):
        self.assertEqual(
            self.finish("2026-12-03T07:00", None, "2026-11-01T18:00"),
            ("2026-12-04", "2026-12-04T18:00"),
        )

    def test_no_due_date_and_no_reminder(self):
        self.assertEqual(self.finish("2026-12-03T07:00"), ("2026-12-04", None))

    def test_reminder_the_day_before_it_is_due(self):
        self.assertEqual(
            self.finish("2026-12-03T20:00", "2026-12-04", "2026-12-03T18:00"),
            ("2026-12-05", "2026-12-04T18:00"),
        )

    def test_overdue_weekly_keeps_its_weekday(self):
        self.assertEqual(
            self.finish(
                "2026-12-03T07:00", "2026-11-16", "2026-11-16T09:00", "weekly"
            ),
            ("2026-12-07", "2026-12-07T09:00"),
        )

    def test_switching_repeat_off_stops_it(self):
        task = self.store.create_task(
            "T", remind_at="2026-12-03T10:00", repeat="daily"
        )
        self.loop.check_once(datetime(2026, 12, 3, 10, 0))
        self.store.update_task(task["id"], "T", repeat="none")
        self.loop.check_once(datetime(2026, 12, 4, 10, 0))
        self.assertEqual(self.notifier.send_task_reminder.call_count, 1)

    def test_nothing_before_the_first_date(self):
        self.store.create_task(
            "T", remind_at="2026-12-10T10:00", repeat="daily"
        )
        self.loop.check_once(datetime(2026, 12, 9, 10, 0))
        self.notifier.send_task_reminder.assert_not_called()

    def test_a_mistyped_year_is_rejected(self):
        with self.assertRaisesRegex(ValueError, "year of the reminder"):
            self.store.create_task("T", remind_at="0202-12-03T10:00")
        for year in (202, 9999):
            with self.assertRaisesRegex(ValueError, "year of the due date"):
                self.store.create_task("T", due_date=date(year, 12, 31))
        self.assertEqual(self.store.list_tasks(), [])


if __name__ == "__main__":
    unittest.main()
