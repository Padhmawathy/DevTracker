/** The numbers behind "My week" in the phone app, worked out from tasks. */
import type { Repeat, Task } from "../services/api";
import { addDays, nextRepeatDate } from "../services/localStore.ts";
import { updateSpan } from "./workUpdate.ts";

export interface DayCount {
  date: string;
  done: number;
}

export interface Streak {
  id: number;
  title: string;
  repeat: Repeat;
  count: number;
}

export interface Week {
  /** Sunday to Saturday. */
  days: DayCount[];
  done: number;
  /** Finished in the whole of the week before. */
  lastWeek: number;
  /** The one day with the most finished (at least two), if there is a clear winner. */
  best: DayCount | null;
  streaks: Streak[];
  /** Open tasks whose due date has passed, oldest first. */
  carried: Task[];
}

const finishedOn = (t: Task) => (t.status === "done" ? t.completed_at?.slice(0, 10) : undefined);
const occurrence = (t: Task) => t.due_date ?? t.remind_at?.slice(0, 10) ?? finishedOn(t);

/**
 * How many times in a row a repeating task has been done on schedule.
 * Finishing one leaves a done copy behind, so the history is the done tasks of the
 * same name and client. A skipped date, or finishing only once the following one
 * had arrived, ends the run.
 */
export function streakLength(open: Task, tasks: Task[], today: string): number {
  const repeat = open.repeat ?? "none";
  let following = occurrence(open);
  if (repeat === "none" || !following) return 0;
  // The waiting occurrence has itself been missed.
  if (today >= nextRepeatDate(following, repeat)) return 0;

  const history = tasks
    .filter((t) => t.status === "done" && t.title === open.title && t.job_id === open.job_id && occurrence(t))
    .sort((a, b) => occurrence(b)!.localeCompare(occurrence(a)!));
  let count = 0;
  for (const t of history) {
    const date = occurrence(t)!;
    if (date >= following) continue;
    const expected = nextRepeatDate(date, repeat);
    if (expected !== following || finishedOn(t)! >= expected) break;
    count += 1;
    following = date;
  }
  return count;
}

export function buildWeek(tasks: Task[], today: string): Week {
  const { start } = updateSpan("week", today);
  const countOn = (date: string) => tasks.filter((t) => finishedOn(t) === date).length;
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, done: countOn(date) };
  });
  const top = Math.max(...days.map((d) => d.done));
  const leaders = days.filter((d) => d.done === top);

  return {
    days,
    done: days.reduce((sum, d) => sum + d.done, 0),
    lastWeek: Array.from({ length: 7 }, (_, i) => countOn(addDays(start, i - 7))).reduce((a, b) => a + b, 0),
    best: top >= 2 && leaders.length === 1 ? leaders[0] : null,
    streaks: tasks
      .filter((t) => t.status !== "done" && (t.repeat ?? "none") !== "none")
      .map((t) => ({ id: t.id, title: t.title, repeat: t.repeat!, count: streakLength(t, tasks, today) }))
      .filter((s) => s.count >= 2)
      .sort((a, b) => b.count - a.count),
    carried: tasks
      .filter((t) => t.status !== "done" && t.due_date && t.due_date < today)
      .sort((a, b) => a.due_date!.localeCompare(b.due_date!)),
  };
}
