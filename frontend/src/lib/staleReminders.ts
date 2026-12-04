/** Picks which already-shown notifications of repeating tasks can be cleared. */
import { REPEAT_TASK_ID_BASE, IDS_PER_TASK } from "../services/reminderPlan.ts";

export interface Shown {
  id: number;
  tag?: string | null;
  body?: string | null;
}

/** All but one notification of each repeating task, preferring to keep an "Overdue" one. */
export function staleReminders<T extends Shown>(shown: T[]): T[] {
  const kept = new Map<number, T>();
  const stale: T[] = [];
  for (const n of shown) {
    if (n.id < REPEAT_TASK_ID_BASE || n.id >= 1_000_000_000) continue;
    const task = Math.floor((n.id - REPEAT_TASK_ID_BASE) / IDS_PER_TASK);
    const current = kept.get(task);
    if (!current) kept.set(task, n);
    else if (n.body === "Overdue task" && current.body !== "Overdue task") {
      stale.push(current);
      kept.set(task, n);
    } else stale.push(n);
  }
  return stale;
}
