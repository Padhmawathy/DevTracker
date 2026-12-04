import { test } from "node:test";
import assert from "node:assert/strict";
import { buildWeek, streakLength } from "../src/lib/week.ts";
import { emptyStore, handleLocalRequest } from "../src/services/localStore.ts";
import type { Task } from "../src/services/api.ts";

const TODAY = "2026-12-04"; // a Friday

function task(id: number, patch: Partial<Task>): Task {
  return {
    id, title: `Task ${id}`, notes: null, due_date: null, priority: "none", status: "todo",
    job_id: null, job_name: null, job_color: null, job_emoji: null,
    created_at: "", updated_at: "", completed_at: null, ...patch,
  };
}

const done = (id: number, day: string, patch: Partial<Task> = {}) =>
  task(id, { status: "done", due_date: day, completed_at: `${day}T20:00:00`, ...patch });
const water = (id: number, day: string, patch: Partial<Task> = {}) => done(id, day, { title: "Water", ...patch });
const waiting = (due: string) => task(99, { title: "Water", repeat: "daily", due_date: due });

test("counts the week, the week before and a clear best day", () => {
  const week = buildWeek([done(1, "2026-12-01"), done(2, "2026-12-01"), done(3, "2026-12-03"), done(4, "2026-11-25")], TODAY);
  assert.equal(week.done, 3);
  assert.equal(week.lastWeek, 1);
  assert.equal(week.best?.date, "2026-12-01");
  assert.deepEqual(week.days.map((d) => d.done), [0, 0, 2, 0, 1, 0, 0]);
});

test("a tie has no best day", () => {
  assert.equal(buildWeek([done(1, "2026-12-01"), done(2, "2026-12-02")], TODAY).best, null);
});

test("a streak counts unbroken occurrences", () => {
  const history = [water(1, "2026-11-30"), water(2, "2026-12-02"), water(3, "2026-12-03")];
  assert.equal(streakLength(waiting(TODAY), history, TODAY), 2);
});

test("a missed or late occurrence ends the streak", () => {
  const history = [water(1, "2026-12-02"), water(2, "2026-12-03")];
  assert.equal(streakLength(waiting("2026-12-04"), history, "2026-12-05"), 0);
  const late = [water(1, "2026-12-02", { completed_at: "2026-12-03T09:00:00" }), water(2, "2026-12-03")];
  assert.equal(streakLength(waiting(TODAY), late, TODAY), 1);
});

test("ticking a daily task on the phone each day builds a streak", () => {
  const data = emptyStore();
  const send = (method: string, path: string, body: unknown, day: number) =>
    handleLocalRequest(data, { method, path, body }, new Date(2026, 11, day, 9, 0));
  const fields = { title: "Walk", notes: null, due_date: "2026-12-01", priority: "none", job_id: null, repeat: "daily" };
  send("POST", "/api/tasks", { ...fields, status: "todo" }, 1);
  for (const day of [1, 2, 3]) {
    const open = data.tasks.find((t) => t.status !== "done")!;
    send("PUT", `/api/tasks/${open.id}`, { ...fields, due_date: open.due_date, status: "done" }, day);
  }
  const tasks = data.tasks.map((t) => ({ ...t, job_name: null, job_color: null, job_emoji: null }));
  assert.deepEqual(buildWeek(tasks, TODAY).streaks.map((s) => [s.title, s.count]), [["Walk", 3]]);
});

test("overdue open tasks are carried over, oldest first", () => {
  const week = buildWeek([task(1, { due_date: "2026-12-02" }), task(2, { due_date: "2026-11-20" }), task(3, { due_date: TODAY })], TODAY);
  assert.deepEqual(week.carried.map((t) => t.id), [2, 1]);
});
