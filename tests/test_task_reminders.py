import tempfile
import unittest
from datetime import datetime
from pathlib import Path
from unittest.mock import MagicMock

from devtrack.models.checkin import DeveloperCheckIn
from devtrack.reminders.notifier import _plain
from devtrack.reminders.task_reminders import TaskReminderLoop
from devtrack.storage.checkin_store import SQLiteCheckInStore
from devtrack.storage.task_store import SQLiteTaskStore


class TestTaskReminders(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.path = Path(self.dir.name) / "devtrack.db"
        self.store = SQLiteTaskStore(self.path)
        self.notifier = MagicMock()
        self.notifier.send_task_reminder.return_value = True
        self.loop = TaskReminderLoop(lambda: self.store, self.notifier)

    def test_rings_once_and_again_after_the_time_changes(self):
        task = self.store.create_task("Call", remind_at="2026-12-02T10:00")
        self.loop.check_once(datetime(2026, 12, 2, 9, 59))
        self.notifier.send_task_reminder.assert_not_called()
        self.loop.check_once(datetime(2026, 12, 2, 10, 0))
        self.loop.check_once(datetime(2026, 12, 2, 10, 1))
        self.assertEqual(self.notifier.send_task_reminder.call_count, 1)
        self.store.update_task(task["id"], "Call", remind_at="2026-12-02T11:00")
        self.loop.check_once(datetime(2026, 12, 2, 11, 0))
        self.assertEqual(self.notifier.send_task_reminder.call_count, 2)

    def test_update_without_reminder_keeps_it(self):
        task = self.store.create_task("Call", remind_at="2026-12-02T10:00")
        updated = self.store.update_task(task["id"], "Call back")
        self.assertEqual(updated["remind_at"], "2026-12-02T10:00")

    def test_done_and_very_old_reminders_stay_quiet(self):
        self.store.create_task("Done", status="done", remind_at="2026-12-02T10:00")
        self.store.create_task("Old", remind_at="2026-11-01T10:00")
        self.loop.check_once(datetime(2026, 12, 2, 12, 0))
        self.notifier.send_task_reminder.assert_not_called()

    def test_failed_send_is_retried(self):
        self.store.create_task("Call", remind_at="2026-12-02T10:00")
        self.notifier.send_task_reminder.return_value = False
        self.loop.check_once(datetime(2026, 12, 2, 10, 0))
        self.loop.check_once(datetime(2026, 12, 2, 10, 1))
        self.assertEqual(self.notifier.send_task_reminder.call_count, 2)

    def test_toast_text_cannot_run_powershell(self):
        cleaned = _plain("$(calc) `x`")
        self.assertNotIn("$", cleaned)
        self.assertNotIn("`", cleaned)

    def test_checkin_update_and_delete(self):
        store = SQLiteCheckInStore(self.path)
        key = store.save(DeveloperCheckIn(
            project_name="a", work_description="b", category="Other"
        ))
        updated = store.update_checkin(key, "c", "d", "Testing")
        self.assertEqual(updated["project_name"], "c")
        self.assertTrue(store.delete_checkin(key))
        self.assertFalse(store.delete_checkin(key))
        self.assertIsNone(store.update_checkin(key, "c", "d", "Testing"))


if __name__ == "__main__":
    unittest.main()
