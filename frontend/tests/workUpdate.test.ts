import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUpdate, updateSpan } from "../src/lib/workUpdate.ts";
import type { Task } from "../src/services/api.ts";

const TODAY = "2026-12-04"; // a Friday

function task(id: number, patch: Partial<Task>): Task {
  return {
    id, title: `Task ${id}`, notes: null, due_date: null, priority: "none", status: "todo",
    job_id: null, job_name: null, job_color: null, job_emoji: null,
    created_at: "", updated_at: "", completed_at: null, ...patch,
  };
}

const tasks = [
  task(1, { status: "done", completed_at: "2026-12-04T10:00:00", job_id: 7, job_name: "Acme" }),
  task(2, { status: "done", completed_at: "2026-12-01T10:00:00" }),
  task(3, { status: "in_progress" }),
  task(4, { due_date: "2026-12-05" }),
  task(5, { due_date: "2026-12-02", job_id: 7, job_name: "Acme" }),
  task(6, { status: "done", completed_at: "2026-11-20T10:00:00" }),
  task(7, { due_date: "2026-12-30" }),
];

test("weeks run Sunday to Saturday", () => {
  assert.deepEqual(updateSpan("week", TODAY), { start: "2026-11-29", end: "2026-12-05" });
});

test("a daily update lists today's work, what is next and what is late", () => {
  assert.equal(
    buildUpdate(tasks, { range: "today", today: TODAY, jobId: null, events: [] }),
    [
      "Update, 4 Dec",
      "Done\n• Task 1 (Acme)",
      "In progress\n• Task 3",
      "Next\n• Task 4",
      "Overdue\n• Task 5 (Acme), was due 2 Dec",
    ].join("\n\n"),
  );
});

test("a weekly update includes earlier days but not older weeks", () => {
  const text = buildUpdate(tasks, { range: "week", today: TODAY, jobId: null, events: [] });
  assert.match(text, /• Task 2/);
  assert.doesNotMatch(text, /Task 6|Task 7/);
});

test("a client update holds only that client's tasks", () => {
  assert.equal(
    buildUpdate(tasks, { range: "today", today: TODAY, jobId: 7, events: [] }),
    ["Acme update, 4 Dec", "Done\n• Task 1", "Overdue\n• Task 5, was due 2 Dec"].join("\n\n"),
  );
});

test("nothing to report gives an empty update", () => {
  assert.equal(buildUpdate([], { range: "today", today: TODAY, jobId: null, events: [] }), "");
});
