import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyStore, handleLocalRequest } from "../src/services/localStore.ts";
import { planReminders } from "../src/services/reminderPlan.ts";

const task = (o: Record<string, unknown> = {}) => ({ title: "T", notes: null, due_date: null, priority: "none", status: "todo", job_id: null, ...o });

/** Create a task, tick it off at `now`, return the copy it creates. */
function finish(now: string, due: string | null, remind: string | null, repeat = "daily") {
  const data = emptyStore();
  const at = new Date(now);
  handleLocalRequest(data, { method: "POST", path: "/api/tasks", body: task({ due_date: due, remind_at: remind, repeat }) }, at);
  handleLocalRequest(data, { method: "PUT", path: "/api/tasks/1", body: task({ due_date: due, status: "done" }) }, at);
  assert.equal(data.tasks.length, 2);
  return [data.tasks[1].due_date, data.tasks[1].remind_at];
}

// The same cases as tests/test_task_repeat_edges.py: laptop and phone must agree.
test("finishing at awkward moments", () => {
  assert.deepEqual(finish("2026-12-31T20:00", "2026-12-31", "2026-12-31T18:00"), ["2027-01-01", "2027-01-01T18:00"]);
  assert.deepEqual(finish("2026-12-03T07:00", "2026-12-03", "2026-12-03T18:00"), ["2026-12-04", "2026-12-04T18:00"]);
  assert.deepEqual(finish("2026-12-03T07:00", "2026-12-10", "2026-12-10T18:00"), ["2026-12-11", "2026-12-11T18:00"]);
  assert.deepEqual(finish("2026-12-03T07:00", null, "2026-11-01T18:00"), ["2026-12-04", "2026-12-04T18:00"]);
  assert.deepEqual(finish("2026-12-03T07:00", null, null), ["2026-12-04", null]);
  assert.deepEqual(finish("2026-12-03T20:00", "2026-12-04", "2026-12-03T18:00"), ["2026-12-05", "2026-12-04T18:00"]);
  assert.deepEqual(finish("2026-12-03T07:00", "2026-11-16", "2026-11-16T09:00", "weekly"), ["2026-12-07", "2026-12-07T09:00"]);
});

function plan(remind: string, now: Date, count = 1) {
  const data = emptyStore();
  for (let i = 0; i < count; i++) {
    handleLocalRequest(data, { method: "POST", path: "/api/tasks", body: task({ remind_at: remind, repeat: "daily" }) }, now);
  }
  return planReminders(data, now);
}

test("phone schedule: start date, exact time, year end", () => {
  assert.equal(plan("2026-12-10T10:00", new Date(2026, 11, 3, 12))[0].at.getDate(), 10);
  assert.equal(plan("2026-12-03T10:00", new Date(2026, 11, 3, 10))[0].at.getDate(), 4);
  const yearEnd = plan("2026-12-30T10:00", new Date(2026, 11, 30, 12));
  assert.deepEqual(yearEnd.slice(0, 2).map((p) => [p.at.getFullYear(), p.at.getDate()]), [[2026, 31], [2027, 1]]);
});

test("phone schedule: many daily tasks stay within the cap with unique ids", () => {
  const many = plan("2026-12-03T18:00", new Date(2026, 11, 3, 12), 40);
  assert.equal(many.length, 200);
  assert.equal(new Set(many.map((p) => p.id)).size, 200);
});

test("a mistyped year is rejected", () => {
  const data = emptyStore();
  const create = (o: Record<string, unknown>) => handleLocalRequest(data, { method: "POST", path: "/api/tasks", body: task(o) }, new Date());
  assert.equal(create({ remind_at: "0202-12-03T18:00", repeat: "daily" }).status, 422);
  assert.equal(create({ due_date: "9999-12-31", repeat: "daily" }).status, 422);
  assert.equal(create({ due_date: "2100-12-31" }).status, 201);
  assert.equal(data.tasks.length, 1);
});
