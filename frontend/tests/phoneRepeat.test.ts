import { test } from "node:test";
import assert from "node:assert/strict";
import { dailyReminder, effectiveDue } from "../src/lib/repeat.ts";
import { staleReminders } from "../src/lib/staleReminders.ts";
import { emptyStore, handleLocalRequest } from "../src/services/localStore.ts";

const NOW = new Date(2026, 11, 4, 9, 0); // 4 Dec, 9 AM

const fields = { title: "Walk", notes: null, due_date: null as string | null, priority: "none", job_id: null, repeat: "daily", status: "todo", remind_at: "2026-12-04T08:00" };

function setup(patch: Partial<typeof fields> = {}) {
  const data = emptyStore();
  const send = (method: string, path: string, body: unknown) => handleLocalRequest(data, { method, path, body }, NOW);
  send("POST", "/api/tasks", { ...fields, ...patch });
  const tick = (id: number) => send("PUT", `/api/tasks/${id}`, { ...fields, ...patch, status: "done" });
  return { data, tick };
}

test("a time alone means today, or tomorrow once it has passed", () => {
  assert.equal(dailyReminder("20:00", null, NOW), "2026-12-04T20:00");
  assert.equal(dailyReminder("08:00", null, NOW), "2026-12-05T08:00");
  assert.equal(dailyReminder("20:00", "2026-12-10", NOW), "2026-12-10T20:00");
});

test("a repeating task without a due date belongs to its reminder's day", () => {
  assert.equal(effectiveDue(fields as never), "2026-12-04");
  assert.equal(effectiveDue({ due_date: null, remind_at: "2026-12-04T08:00", repeat: "none" }), null);
});

test("an empty due date stays empty after ticking", () => {
  const { data, tick } = setup();
  assert.equal(tick(1).status, 200);
  const next = data.tasks.find((t) => t.status !== "done")!;
  assert.equal(next.due_date, null);
  assert.equal(next.remind_at, "2026-12-05T08:00");
});

test("a repeating task cannot be ticked before its day", () => {
  for (const patch of [{ due_date: "2026-12-06" }, { remind_at: "2026-12-05T08:00" }]) {
    const { data, tick } = setup(patch);
    assert.equal(tick(1).status, 422);
    assert.equal(data.tasks.length, 1);
  }
});

test("one-off tasks can still be finished early", () => {
  const { tick } = setup({ repeat: "none", due_date: "2026-12-20" });
  assert.equal(tick(1).status, 200);
});

test("only one shown notification per repeating task is kept", () => {
  const shown = [
    { id: 500_000_100, body: "Task reminder" },
    { id: 500_000_101, body: "Overdue task" },
    { id: 500_000_102, body: "Task reminder" },
    { id: 500_000_200, body: "Task reminder" },
    { id: 1_000_001, body: "Task reminder" },
  ];
  assert.deepEqual(staleReminders(shown).map((n) => n.id), [500_000_100, 500_000_102]);
});
