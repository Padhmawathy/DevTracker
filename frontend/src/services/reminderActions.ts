/**
 * Applies the "Done" taps made on reminder notifications while the app was not
 * looking. Pure (no I/O) so it can be unit-tested; localBackend.ts runs it.
 */
import { handleLocalRequest, type StoreData } from "./localStore.ts";

export interface DoneTap {
  taskId: number;
  /** The task's remind_at when the notification was made. */
  stamp: string;
  /** When the button was tapped, epoch milliseconds. */
  at: number;
}

/**
 * Ticks off the tapped tasks, mutating `data`. Returns whether anything changed.
 * A tap is ignored when its task is gone, already done or has a new reminder.
 */
export function applyDoneTaps(data: StoreData, taps: DoneTap[]): boolean {
  // Finishing a repeating task creates the next one; alarms already set still
  // name the old one until the next sync, so later taps follow it forward.
  const successor = new Map<number, number>();
  let changed = false;
  for (const tap of [...taps].sort((a, b) => a.at - b.at)) {
    let id = tap.taskId;
    while (successor.has(id)) id = successor.get(id)!;
    const task = data.tasks.find((t) => t.id === id);
    if (!task || task.status === "done") continue;
    if (id === tap.taskId && task.remind_at !== tap.stamp) continue;
    const nextId = data.next_id.tasks;
    const result = handleLocalRequest(
      data,
      { method: "PUT", path: `/api/tasks/${id}`, body: { ...task, status: "done" } },
      new Date(tap.at),
    );
    if (!result.changed) continue;
    changed = true;
    if (data.next_id.tasks > nextId) successor.set(id, nextId);
  }
  return changed;
}
