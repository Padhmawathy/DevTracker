import { useEffect, useState, type FormEvent } from "react";
import {
  createTask,
  getDeveloperProfile,
  getNotes,
  getTasks,
  getEvents,
  getJobs,
  updateTask,
  type Note,
  type Task,
  type CalendarEvent,
  type EventColor,
} from "../services/api";
import JobMark from "../components/JobMark";
import UpdateSheet from "../components/UpdateSheet";
import WeekSheet from "../components/WeekSheet";
import { buildWeek } from "../lib/week";
import { shiftDay, todayIso } from "../lib/dates";
import { effectiveDue } from "../lib/repeat";

const EVENT_COLOR: Record<EventColor, string> = {
  blue: "#0a84ff", green: "#30d158", orange: "#ff9f0a", red: "#ff453a",
  purple: "#bf5af2", pink: "#ff375f", teal: "#40c8e0", graphite: "#8e8e93",
};

function clock(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(new Date(2000, 0, 1, h, m));
}

/** Progress ring in the style of the app icon. */
function Ring({ done, total }: { done: number; total: number }) {
  const r = 26;
  const c = 2 * Math.PI * r;
  const fraction = total > 0 ? done / total : 0;
  return (
    <svg width="68" height="68" viewBox="0 0 68 68" aria-hidden="true" className="shrink-0">
      <circle cx="34" cy="34" r={r} fill="none" stroke="var(--ui-fill-strong)" strokeWidth="8" />
      <circle
        cx="34"
        cy="34"
        r={r}
        fill="none"
        stroke="#30d158"
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${fraction * c} ${c}`}
        transform="rotate(-90 34 34)"
        style={{ transition: "stroke-dasharray 600ms ease-out" }}
      />
      {total > 0 && done === total && (
        <path d="M25 35l6 6 12-13" fill="none" stroke="#30d158" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

function payload(task: Task, status: Task["status"]) {
  return {
    title: task.title,
    notes: task.notes,
    due_date: task.due_date,
    priority: task.priority,
    status,
    job_id: task.job_id,
    repeat: task.repeat ?? "none",
  };
}

export default function MobileToday({ onOpen }: { onOpen: (tab: "tasks" | "calendar" | "notes") => void }) {
  const today = todayIso();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [notes, setNotes] = useState<Note[]>([]);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const reload = () => setRefreshKey((k) => k + 1);
  const [ticked, setTicked] = useState<Task | null>(null);
  const [writing, setWriting] = useState(false);
  const [hasClients, setHasClients] = useState(false);
  const [reviewing, setReviewing] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getTasks(), getEvents(today, today), getNotes(), getDeveloperProfile(), getJobs()])
      .then(([t, e, c, p, j]) => {
        if (cancelled) return;
        setName(p.display_name.trim());
        setTasks(t);
        setHasClients(j.some((job) => job.status === "active"));
        setEvents(e);
        setNotes(c.slice(0, 3));
        setError("");
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [today, refreshKey]);

  // Due today or overdue and still open, plus what was finished today.
  const open = tasks.filter((t) => t.status !== "done" && (effectiveDue(t) ?? "9999") <= today);
  const doneToday = tasks.filter((t) => t.status === "done" && t.completed_at?.slice(0, 10) === today);
  const total = open.length + doneToday.length;
  const week = buildWeek(tasks, today);
  // The copy that finishing a repeating task has just created.
  const upNext =
    ticked && (ticked.repeat ?? "none") !== "none"
      ? tasks.find((t) => t.id !== ticked.id && t.status !== "done" && t.title === ticked.title && t.job_id === ticked.job_id && (t.repeat ?? "none") !== "none")
      : undefined;
  const upNextDay = upNext ? effectiveDue(upNext) : null;

  async function toggle(task: Task) {
    try {
      await updateTask(task.id, payload(task, task.status === "done" ? "todo" : "done"));
      setTicked(task.status === "done" ? null : task);
      setError("");
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function quickAdd(event: FormEvent) {
    event.preventDefault();
    const value = title.trim();
    if (!value) return;
    try {
      await createTask({ title: value, notes: null, due_date: today, priority: "none", status: "todo", job_id: null });
      setTitle("");
      reload();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const dateLabel = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(new Date());

  return (
    <div className="space-y-5">
      <header>
        <p className="text-[13px] font-medium text-[var(--ui-secondary)]">{dateLabel}</p>
        <h1 className="mt-0.5 text-[30px] font-bold leading-tight tracking-[-0.03em]">{name ? `${greeting}, ${name}` : greeting}</h1>
      </header>

      {error && <p role="alert" className="text-[13px] text-[var(--dx-danger)]">{error}</p>}

      <section className="ui-card flex items-center gap-4 p-4">
        <Ring done={doneToday.length} total={total} />
        <div className="min-w-0">
          <p className="text-[22px] font-semibold leading-none tracking-[-0.02em] tabular-nums">
            {doneToday.length}
            <span className="text-[15px] font-normal text-[var(--ui-secondary)]"> of {total} done</span>
          </p>
          <p className="mt-1.5 text-[13px] text-[var(--ui-secondary)]">
            {total === 0
              ? "Nothing due today."
              : open.length === 0
                ? "All done for today 🎉"
                : `${open.length} to go`}
          </p>
        </div>
      </section>

      <button type="button" onClick={() => setReviewing(true)} className="ui-card flex w-full items-center justify-between gap-3 p-4 text-left">
        <span>
          <span className="block text-[15px] font-semibold">My week</span>
          <span className="mt-0.5 block text-[13px] text-[var(--ui-secondary)]">
            {week.done} done{week.streaks.length > 0 && ` · 🔥 ${week.streaks[0].title}, ${week.streaks[0].count} in a row`}
          </span>
        </span>
        <span aria-hidden="true" className="text-[20px] text-[var(--ui-tertiary)]">›</span>
      </button>
      {reviewing && <WeekSheet tasks={tasks} today={today} onChanged={reload} onClose={() => setReviewing(false)} />}

      {/* Reporting to someone only makes sense for people who keep clients. */}
      {hasClients && (
        <button type="button" onClick={() => setWriting(true)} className="ui-btn-primary h-12 w-full text-[16px]">
          Write my update
        </button>
      )}
      {writing && <UpdateSheet tasks={tasks} today={today} onClose={() => setWriting(false)} />}

      <form onSubmit={quickAdd} className="ui-card flex items-center gap-2 p-2 pl-4">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task for today"
          aria-label="New task for today"
          maxLength={200}
          className="h-10 min-w-0 flex-1 bg-transparent text-[15px] outline-none placeholder:text-[var(--ui-tertiary)]"
        />
        <button type="submit" disabled={!title.trim()} className="ui-btn-primary h-10 px-4">Add</button>
      </form>

      <section className="ui-card p-2">
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <h2 className="text-[15px] font-semibold">Due today</h2>
          <button type="button" onClick={() => onOpen("tasks")} className="text-[13px] font-medium text-[var(--dx-accent-text)]">All tasks</button>
        </div>
        {open.length === 0 && doneToday.length === 0 ? (
          <p className="px-3 pb-3 pt-1 text-[14px] text-[var(--ui-secondary)]">No tasks due. Enjoy the calm.</p>
        ) : (
          <ul>
            {[...open, ...doneToday].map((task) => {
              const done = task.status === "done";
              const overdue = !done && !!task.due_date && task.due_date < today;
              return (
                <li key={task.id}>
                  <button
                    type="button"
                    onClick={() => void toggle(task)}
                    aria-pressed={done}
                    className="flex min-h-[48px] w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left active:bg-[var(--ui-fill)]"
                  >
                    <span
                      aria-hidden="true"
                      className={`${done && ticked?.id === task.id ? "dt-pop " : ""}flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border-[1.5px] ${
                        done ? "border-[#30d158] bg-[#30d158] text-white" : "border-[var(--ui-tertiary)]"
                      }`}
                    >
                      {done && (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round"><path d="m5 12 4.5 4.5L19 7" /></svg>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-[15px] ${done ? "text-[var(--ui-tertiary)] line-through" : ""}`}>{task.title}</span>
                      {(overdue || task.job_name) && (
                        <span className="mt-0.5 flex items-center gap-1.5 text-[12px] text-[var(--ui-secondary)]">
                          {overdue && <span className="text-[var(--dx-danger)]">Overdue</span>}
                          {task.job_name && (
                            <>
                              <JobMark color={task.job_color} emoji={task.job_emoji} size="xs" />
                              <span className="truncate">{task.job_name}</span>
                            </>
                          )}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {upNext && (
        <div role="status" className="dt-rise rounded-[18px] bg-[#30d158]/15 p-4">
          <p className="text-[12px] font-medium text-[var(--dx-success)]">Next one is ready</p>
          <p className="mt-1.5 truncate text-[15px]">{upNext.title}</p>
          {upNextDay && (
            <p className="mt-0.5 text-[12px] text-[var(--ui-secondary)]">
              {upNextDay === shiftDay(today, 1)
                ? "Tomorrow"
                : new Intl.DateTimeFormat(undefined, { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${upNextDay}T00:00:00`))}
              {upNext.remind_at && `, ${clock(upNext.remind_at.slice(11, 16))}`}
            </p>
          )}
        </div>
      )}

      <section className="ui-card p-2">
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <h2 className="text-[15px] font-semibold">On the calendar</h2>
          <button type="button" onClick={() => onOpen("calendar")} className="text-[13px] font-medium text-[var(--dx-accent-text)]">Calendar</button>
        </div>
        {events.length === 0 ? (
          <p className="px-3 pb-3 pt-1 text-[14px] text-[var(--ui-secondary)]">No events today.</p>
        ) : (
          <ul>
            {events.map((e) => (
              <li key={e.id}>
                <button type="button" onClick={() => onOpen("calendar")} className="flex min-h-[48px] w-full items-stretch gap-3 rounded-[10px] px-3 py-2 text-left active:bg-[var(--ui-fill)]">
                  <span className="w-[4px] shrink-0 rounded-full" style={{ background: EVENT_COLOR[e.color] }} aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px]">{e.title}</span>
                    <span className="mt-0.5 block truncate text-[12px] text-[var(--ui-secondary)]">
                      {e.start_time ? `${clock(e.start_time)}${e.end_time ? ` – ${clock(e.end_time)}` : ""}` : "All day"}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="ui-card p-2">
        <div className="flex items-center justify-between px-3 pb-1 pt-2">
          <h2 className="text-[15px] font-semibold">Notes</h2>
          <button type="button" onClick={() => onOpen("notes")} className="text-[13px] font-medium text-[var(--dx-accent-text)]">
            {notes.length ? "All notes" : "New"}
          </button>
        </div>
        {notes.length === 0 ? (
          <p className="px-3 pb-3 pt-1 text-[14px] text-[var(--ui-secondary)]">Jot down ideas and lists in Notes.</p>
        ) : (
          <ul>
            {notes.map((n) => (
              <li key={n.id}>
                <button type="button" onClick={() => onOpen("notes")} className="flex min-h-[48px] w-full items-center gap-2 rounded-[10px] px-3 py-2 text-left active:bg-[var(--ui-fill)]">
                  {n.pinned && <span aria-label="Pinned" className="text-[13px]">📌</span>}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px]">{n.title.trim() || n.body.trim().split(/\r?\n/)[0]}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
