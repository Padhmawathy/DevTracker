import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyStore, handleLocalRequest, type StoreData } from "../src/services/localStore.ts";
import { applyDoneTaps } from "../src/services/reminderActions.ts";
import { liveReminders, planReminders } from "../src/services/reminderPlan.ts";

const NOW = new Date(2026, 10, 18, 12, 0);
const tapAt = (day: number) => new Date(2026, 10, day, 17, 5).getTime();

function add(data: StoreData, extra: Record<string, unknown>) {
  const body = { title: "Water plants", notes: "", due_date: null, priority: "medium", status: "todo", job_id: null, ...extra };
  assert.equal(handleLocalRequest(data, { method: "POST", path: "/api/tasks", body }, NOW).status, 201);
}

test("Done ticks the task off at the time it was tapped", () => {
  const data = emptyStore();
  add(data, { remind_at: "2026-11-18T17:00" });
  assert.equal(applyDoneTaps(data, [{ taskId: 1, stamp: "2026-11-18T17:00", at: tapAt(18) }]), true);
  assert.equal(data.tasks[0].status, "done");
  assert.match(data.tasks[0].completed_at!, /^2026-11-18T17:05/);
  assert.deepEqual(liveReminders(data), {});
});

test("a tap for a re-timed or missing task changes nothing", () => {
  const data = emptyStore();
  add(data, { remind_at: "2026-11-20T09:00" });
  assert.equal(applyDoneTaps(data, [{ taskId: 1, stamp: "2026-11-18T17:00", at: tapAt(18) }]), false);
  assert.equal(applyDoneTaps(data, [{ taskId: 99, stamp: "x", at: tapAt(18) }]), false);
  assert.equal(data.tasks[0].status, "todo");
});

test("two days of Done on a repeating task, before the app was opened", () => {
  const data = emptyStore();
  add(data, { remind_at: "2026-11-18T17:00", repeat: "daily" });
  const stamp = "2026-11-18T17:00";
  applyDoneTaps(data, [{ taskId: 1, stamp, at: tapAt(19) }, { taskId: 1, stamp, at: tapAt(18) }]);
  assert.deepEqual(data.tasks.map((t) => t.status), ["done", "done", "todo"]);
  assert.equal(data.tasks[2].remind_at, "2026-11-20T17:00");
});

test("planned reminders say what they are for and whether Done is offered", () => {
  const data = emptyStore();
  add(data, { remind_at: "2026-11-18T17:00", repeat: "weekly", due_date: "2026-11-20" });
  const plan = planReminders(data, NOW);
  assert.equal(plan[0].key, "task:1");
  assert.equal(plan[0].stamp, liveReminders(data)["task:1"]);
  assert.equal(plan[0].canDone, false); // rings two days before it is due
  assert.equal(plan[1].canDone, true);
});
