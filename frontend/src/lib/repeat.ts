/** Date rules for repeating tasks on the phone. */
import type { Repeat } from "../services/api";

interface Dated {
  due_date: string | null;
  remind_at?: string | null;
  repeat?: Repeat;
}

/** The day a task belongs to: its due date, or for a repeating task without one, its reminder's day. */
export function effectiveDue(task: Dated): string | null {
  if (task.due_date) return task.due_date;
  return task.repeat && task.repeat !== "none" ? (task.remind_at?.slice(0, 10) ?? null) : null;
}

/**
 * The first reminder of a daily task when only a time ("HH:MM") is picked: today,
 * or tomorrow if that time has passed, and never before a later due date.
 */
export function dailyReminder(time: string, dueDate: string | null, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const passed = time <= `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const next = iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (passed ? 1 : 0)));
  return `${dueDate && dueDate > iso(now) ? dueDate : next}T${time}`;
}
