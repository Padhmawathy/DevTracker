"""Repeat rules for tasks; mirrors nextRepeatDate in the phone app."""

from datetime import date, timedelta

REPEATS = ("none", "daily", "weekdays", "weekly", "monthly", "yearly")


def next_repeat_date(anchor, repeat, current):
    """The date after `current` in a series that started on `anchor`.

    Monthly and yearly keep the anchor's day and skip months without it.
    """
    if repeat == "daily":
        return current + timedelta(days=1)
    if repeat == "weekdays":
        following = current + timedelta(days=1)
        while following.weekday() >= 5:
            following += timedelta(days=1)
        return following
    if repeat == "weekly":
        return current + timedelta(days=7)
    if repeat not in ("monthly", "yearly"):
        raise ValueError("Unknown repeat.")

    year, month = current.year, current.month
    while True:
        if repeat == "monthly":
            year, month = year + month // 12, month % 12 + 1
        else:
            year, month = year + 1, anchor.month
        try:
            return date(year, month, anchor.day)
        except ValueError:
            if year >= date.max.year:
                raise
