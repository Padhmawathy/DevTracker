"""Rings task reminders on the laptop and Mac while DevTrack is running."""

import logging
from datetime import datetime, timedelta

from devtrack.reminders.notifier import create_notifier
from devtrack.storage.task_store import REMIND_FORMAT, SQLiteTaskStore

CHECK_SECONDS = 20
# A reminder missed while the app was closed still rings if it is this recent.
LATE_LIMIT = timedelta(hours=24)


class TaskReminderLoop:
    def __init__(self, store_factory=SQLiteTaskStore, notifier=None):
        self.store_factory = store_factory
        self.notifier = notifier or create_notifier()

    def check_once(self, now=None):
        now = now or datetime.now()
        store = self.store_factory()
        for task in store.due_reminders(now):
            due_at = datetime.strptime(task["remind_at"], REMIND_FORMAT)
            if now - due_at <= LATE_LIMIT:
                overdue = (
                    task["due_date"] is not None
                    and task["due_date"] < now.date().isoformat()
                )
                sent = self.notifier.send_task_reminder(
                    task["title"],
                    "Overdue task" if overdue else "Task reminder",
                )
                if not sent:
                    continue  # try again on the next pass
            store.mark_reminded(task["id"], task["remind_at"])

    def run(self, stop_event):
        while True:
            try:
                self.check_once()
            except Exception:
                logging.exception("[DEVTRACK] Task reminder check failed")
            if stop_event.wait(CHECK_SECONDS):
                return
