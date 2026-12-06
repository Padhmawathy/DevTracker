import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import {
  createTask,
  deleteTask,
  getJobs,
  getTasks,
  updateTask,
  type Job,
  type Task,
  type TaskPayload,
  type Repeat,
  type TaskPriority,
  type TaskStatus,
} from "../services/api";
import JobMark from "../components/JobMark";
import { IS_MOBILE } from "../lib/platform";
import { dailyReminder, effectiveDue } from "../lib/repeat";
import { useBackClose } from "../lib/useBackClose";
import { defaultReminder } from "../lib/dates";
import { ensureNotificationPermission } from "../services/reminders";
import { askBatteryOnce } from "../services/nativeAndroid";
import { BellIcon, ListBadge, PriorityFlag, RepeatIcon } from "../components/TaskIcons";
import "./calendar.css";

type SmartList = "today" | "scheduled" | "all" | "completed";
type ListKey = SmartList | `job:${number}`;

const SMART_LISTS: { key: SmartList; label: string; color: string; icon: string }[] = [
  { key: "today", label: "Today", color: "#0a84ff", icon: "M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4" },
  { key: "scheduled", label: "Scheduled", color: "#ff453a", icon: "M4 9h16M8 3v4M16 3v4M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1Z" },
  { key: "all", label: "All", color: "#636366", icon: "M4 13l2.5-7h11L20 13M4 13v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5M4 13h4.5a3.5 3.5 0 0 0 7 0H20" },
  { key: "completed", label: "Completed", color: "#30d158", icon: "m5 12 4.5 4.5L19 7" },
];

// The phone keeps to the essentials: "All" already covers what is scheduled.
const shownLists = IS_MOBILE ? SMART_LISTS.filter((l) => l.key !== "scheduled") : SMART_LISTS;

const PRIORITIES: { value: TaskPriority; label: string }[] = [
  { value: "none", label: "None" },
  { value: "low", label: "Low" },
  { value: "medium", label: "Medium" },
  { value: "high", label: "High" },
];

const STATUSES: { value: TaskStatus; label: string }[] = [
  { value: "todo", label: "To do" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
];

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

function dueLabel(due: string, today: string): { text: string; overdue: boolean } {
  if (due === today) return { text: "Today", overdue: false };
  if (due === addDays(today, 1)) return { text: "Tomorrow", overdue: false };
  if (due === addDays(today, -1)) return { text: "Yesterday", overdue: true };
  const text = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(
    new Date(`${due}T00:00:00`)
  );
  return { text, overdue: due < today };
}

/** Due today or earlier. The phone also counts daily tasks that only have a reminder. */
function isDue(task: Task, today: string): boolean {
  const day = IS_MOBILE ? effectiveDue(task) : task.due_date;
  return !!day && day <= today;
}

type Draft = {
  title: string;
  notes: string;
  due_date: string;
  priority: TaskPriority;
  status: TaskStatus;
  job_id: string;
  /** "YYYY-MM-DDTHH:MM" or "". */
  remind_at: string;
  repeat: Repeat;
};

/** Older tasks and phone backups can carry other repeats; show them as they are. */
const REPEAT_LABELS: Record<Repeat, string> = {
  none: "Every day",
  daily: "Every day",
  weekdays: "Every weekday",
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};

/** On the phone a daily reminder is just a time; the date looks after itself. */
const timeOnly = (repeat: Repeat) => IS_MOBILE && repeat === "daily";

/** The reminder to keep when Repeat is switched: on the phone, the next time that clock time comes round. */
function reminderFor(repeat: Repeat, remindAt: string, dueDate: string | null): string {
  return timeOnly(repeat) && remindAt ? dailyReminder(remindAt.slice(11, 16), dueDate || null) : remindAt;
}

/** A date and time, or only a time for a daily reminder on the phone. */
function RemindInput({ value, repeat, dueDate, onChange, className }: {
  value: string;
  repeat: Repeat;
  dueDate: string | null;
  onChange: (value: string) => void;
  className: string;
}) {
  const short = timeOnly(repeat);
  return (
    <input
      type={short ? "time" : "datetime-local"}
      value={short ? value.slice(11, 16) : value}
      onChange={(e) => {
        const next = e.target.value;
        onChange(short ? (next ? dailyReminder(next.slice(0, 5), dueDate) : "") : next.slice(0, 16));
      }}
      className={className}
      aria-label={short ? "Remind me every day at" : "Remind me at"}
    />
  );
}

/** A task either repeats (daily) or it doesn't: one switch. */
function RepeatRow({ value, onChange }: { value: Repeat; onChange: (repeat: Repeat) => void }) {
  return (
    <label className="cal-row cursor-pointer">
      <span className="cal-row-label">Repeat</span>
      <span className="min-w-0 flex-1 text-[14px]">{REPEAT_LABELS[value]}</span>
      <input
        type="checkbox"
        role="switch"
        className="ui-switch"
        checked={value !== "none"}
        onChange={(e) => onChange(e.target.checked ? "daily" : "none")}
        aria-label={`Repeat ${REPEAT_LABELS[value].toLowerCase()}`}
      />
    </label>
  );
}

function toDraft(task: Task): Draft {
  return {
    title: task.title,
    notes: task.notes ?? "",
    due_date: task.due_date ?? "",
    priority: task.priority,
    status: task.status,
    job_id: task.job_id == null ? "" : String(task.job_id),
    remind_at: task.remind_at ?? "",
    repeat: task.repeat ?? "none",
  };
}

function draftToPayload(draft: Draft): TaskPayload {
  return {
    title: draft.title.trim(),
    notes: draft.notes.trim() || null,
    due_date: draft.due_date || null,
    priority: draft.priority,
    status: draft.status,
    job_id: draft.job_id ? Number(draft.job_id) : null,
    remind_at: draft.remind_at || null,
    repeat: draft.repeat,
  };
}

function taskToPayload(task: Task, overrides: Partial<TaskPayload> = {}): TaskPayload {
  return {
    title: task.title,
    notes: task.notes,
    due_date: task.due_date,
    priority: task.priority,
    status: task.status,
    job_id: task.job_id,
    remind_at: task.remind_at ?? null,
    repeat: task.repeat ?? "none",
    ...overrides,
  };
}

export default function Tasks() {
  const today = toIso(new Date());
  const [tasks, setTasks] = useState<Task[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const [listKey, setListKey] = useState<ListKey>("today");
  const [showCompleted, setShowCompleted] = useState(false);
  const [quickTitle, setQuickTitle] = useState("");
  // An optional reminder set while the task is being created.
  const [quickRemind, setQuickRemind] = useState("");
  const [quickRemindOpen, setQuickRemindOpen] = useState(false);
  const [quickRepeat, setQuickRepeat] = useState<Repeat>("none");
  const [adding, setAdding] = useState(false);

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);

  const quickRef = useRef<HTMLInputElement | null>(null);
  const quickFormRef = useRef<HTMLFormElement | null>(null);

  // Tapping anywhere else closes the reminder options; the chosen time is kept.
  useEffect(() => {
    if (!quickRemindOpen) return;
    function closeOutside(e: PointerEvent) {
      if (!quickFormRef.current?.contains(e.target as Node)) setQuickRemindOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [quickRemindOpen]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      try {
        const [taskList, jobList] = await Promise.all([getTasks(), getJobs()]);
        if (cancelled) return;
        setTasks(taskList);
        setJobs(jobList);
      } catch (err) {
        if (!cancelled) setError((err as Error).message || "Unable to load tasks.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const activeJobs = useMemo(() => jobs.filter((j) => j.status === "active"), [jobs]);

  const open = useMemo(() => tasks.filter((t) => t.status !== "done"), [tasks]);

  const counts = useMemo(() => {
    const byJob = new Map<number, number>();
    for (const t of open) {
      if (t.job_id != null) byJob.set(t.job_id, (byJob.get(t.job_id) ?? 0) + 1);
    }
    return {
      today: open.filter((t) => isDue(t, today)).length,
      scheduled: open.filter((t) => t.due_date).length,
      all: open.length,
      completed: tasks.length - open.length,
      byJob,
    };
  }, [open, tasks.length, today]);

  const jobFilter = listKey.startsWith("job:") ? Number(listKey.slice(4)) : null;

  const { visible, completedInList } = useMemo(() => {
    switch (listKey) {
      case "today":
        return { visible: open.filter((t) => isDue(t, today)), completedInList: [] };
      case "scheduled":
        return { visible: open.filter((t) => t.due_date), completedInList: [] };
      case "all":
        return { visible: open, completedInList: [] };
      case "completed":
        return { visible: tasks.filter((t) => t.status === "done"), completedInList: [] };
      default:
        return {
          visible: open.filter((t) => t.job_id === jobFilter),
          completedInList: tasks.filter((t) => t.status === "done" && t.job_id === jobFilter),
        };
    }
  }, [listKey, open, tasks, today, jobFilter]);

  const selectedTask = tasks.find((t) => t.id === selectedId) ?? null;
  const currentJob = jobFilter != null ? jobs.find((j) => j.id === jobFilter) : undefined;
  const smart = SMART_LISTS.find((l) => l.key === listKey);
  const listTitle = smart?.label ?? currentJob?.name ?? "Tasks";
  // Smart lists tick in their own colour; client lists stay grey.
  const listColor = smart?.color ?? (currentJob ? "#8e8e93" : "#0a84ff");

  const dirty =
    !!selectedTask && !!draft &&
    JSON.stringify(draftToPayload(draft)) !== JSON.stringify(taskToPayload(selectedTask));

  function selectTask(task: Task | null) {
    setSelectedId(task?.id ?? null);
    setDraft(task ? toDraft(task) : null);
  }

  function chooseList(key: ListKey) {
    setListKey(key);
    setShowCompleted(false);
    selectTask(null);
  }

  function replaceTask(updated: Task) {
    setTasks((current) => current.map((t) => (t.id === updated.id ? updated : t)));
  }

  async function handleQuickAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const title = quickTitle.trim();
    if (!title || listKey === "completed") return;
    setAdding(true);
    setError("");
    try {
      const remind = quickRemind;
      const allowed = !remind || (await ensureNotificationPermission());
      if (remind && allowed) askBatteryOnce();
      const created = await createTask({
        title,
        notes: null,
        due_date: listKey === "today" ? today : null,
        priority: "none",
        status: "todo",
        job_id: jobFilter,
        remind_at: remind || null,
        repeat: quickRepeat,
      });
      setTasks((current) => [...current, created]);
      setQuickTitle("");
      setQuickRemind("");
      setQuickRepeat("none");
      setQuickRemindOpen(false);
      if (!allowed) {
        setError("Saved, but notifications are off for DevTrack, so the reminder won’t ring. Turn them on in Android Settings → Apps → DevTrack.");
      }
      quickRef.current?.focus();
      setRefreshKey((k) => k + 1); // re-sort from the server
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setAdding(false);
    }
  }

  async function toggleDone(task: Task) {
    setError("");
    const status: TaskStatus = task.status === "done" ? "todo" : "done";
    try {
      const updated = await updateTask(task.id, taskToPayload(task, { status }));
      replaceTask(updated);
      if (selectedId === task.id) setDraft(toDraft(updated));
      if (status === "done" && task.repeat && task.repeat !== "none") setRefreshKey((k) => k + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedTask || !draft) return;
    if (!draft.title.trim()) {
      setError("Task title is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const allowed = !draft.remind_at || (await ensureNotificationPermission());
      if (draft.remind_at && allowed) askBatteryOnce();
      const updated = await updateTask(selectedTask.id, draftToPayload(draft));
      replaceTask(updated);
      selectTask(null); // saved: close the editor
      setRefreshKey((k) => k + 1);
      if (!allowed) {
        setError("Saved, but notifications are off for DevTrack, so the reminder won’t ring. Turn them on in Android Settings → Apps → DevTrack.");
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!selectedTask) return;
    setError("");
    try {
      await deleteTask(selectedTask.id);
      setTasks((current) => current.filter((t) => t.id !== selectedTask.id));
      selectTask(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const editorJobs = jobs.filter((j) => j.status === "active" || String(j.id) === draft?.job_id);

  function renderRow(task: Task) {
    const done = task.status === "done";
    const due = task.due_date ? dueLabel(task.due_date, today) : null;
    const selected = task.id === selectedId;
    return (
      <li key={task.id}>
        <div
          className={[
            "flex items-start gap-3 rounded-[10px] px-3 py-2.5 transition-colors",
            selected ? "bg-[var(--dx-accent-soft)]" : "hover:bg-[var(--ui-fill)]",
          ].join(" ")}
        >
          <button
            type="button"
            role="checkbox"
            aria-checked={done}
            aria-label={done ? `Mark "${task.title}" as not done` : `Complete "${task.title}"`}
            onClick={() => void toggleDone(task)}
            className="mt-[1px] flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full transition-colors"
            style={{
              boxShadow: `inset 0 0 0 1.5px ${done ? listColor : "var(--ui-tertiary)"}`,
              backgroundColor: done ? listColor : "transparent",
            }}
          >
            {done && (
              <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="m5 12 4.5 4.5L19 7" />
              </svg>
            )}
          </button>

          <button type="button" onClick={() => selectTask(task)} className="min-w-0 flex-1 text-left">
            <p className={`text-[14px] leading-snug ${done ? "text-[var(--ui-tertiary)] line-through" : "text-[var(--dx-heading)]"}`}>
              {task.priority !== "none" && !done && (
                <span className="mr-1.5">
                  <PriorityFlag priority={task.priority} />
                </span>
              )}
              {task.title}
            </p>
            {(due || task.job_name || task.status === "in_progress" || task.notes || (task.remind_at && !done) || (task.repeat && task.repeat !== "none" && !done)) && (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[12px] text-[var(--ui-secondary)]">
                {task.status === "in_progress" && (
                  <span className="font-medium text-[var(--dx-accent-text)]">In progress</span>
                )}
                {task.repeat && task.repeat !== "none" && !done && <RepeatIcon size={13} label="Repeats" />}
                {task.remind_at && !done && <BellIcon size={13} label="Has a reminder" />}
                {due && (
                  <span className={due.overdue && !done ? "text-[var(--dx-danger)]" : ""}>{due.text}</span>
                )}
                {task.job_name && (
                  <span className="inline-flex items-center gap-1">
                    <JobMark color={task.job_color} emoji={task.job_emoji} size="xs" />
                    {task.job_name}
                  </span>
                )}
                {task.notes && <span className="truncate">{task.notes.split("\n")[0]}</span>}
              </p>
            )}
          </button>
        </div>
      </li>
    );
  }

  const detailsOpen = !!selectedTask && !!draft;
  const detailsRef = useRef<HTMLElement | null>(null);
  useBackClose(detailsOpen, () => selectTask(null));

  // On narrow screens the details sit below the list: bring them into view.
  useEffect(() => {
    if (selectedId !== null && window.innerWidth < 1024) {
      detailsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [selectedId]);

  return (
    <div className="cal tasks-colors flex flex-col gap-4 lg:h-full">
      {error && (
        <div role="alert" className="flex shrink-0 items-center gap-3 px-1 text-[13px] text-[var(--dx-danger)]">
          <span className="flex-1">{error}</span>
          <button type="button" className="cal-link-btn" onClick={() => setError("")}>Dismiss</button>
        </div>
      )}

      <div
        className={[
          "grid grid-cols-[minmax(0,1fr)] gap-6 lg:min-h-0 lg:flex-1",
          detailsOpen
            ? "lg:grid-cols-[200px_minmax(0,1fr)_320px]"
            : "lg:grid-cols-[200px_minmax(0,1fr)]",
        ].join(" ")}
      >
        {/* ---------------- Lists ---------------- */}
        <nav aria-label="Task lists" className="cal-scroll flex gap-1 overflow-x-auto lg:min-h-0 lg:flex-col lg:overflow-x-hidden">
          {shownLists.map((list) => (
            <ListButton
              key={list.key}
              active={listKey === list.key}
              onClick={() => chooseList(list.key)}
              color={list.color}
              icon={list.icon}
              label={list.label}
              count={counts[list.key]}
            />
          ))}

          {activeJobs.length > 0 && (
            <>
              <p className="hidden px-2.5 pb-1 pt-5 text-[12px] font-medium text-[var(--ui-tertiary)] lg:block">Clients</p>
              <span className="mx-1 w-px shrink-0 self-stretch bg-[var(--ui-hairline)] lg:hidden" aria-hidden="true" />
              {activeJobs.map((job) => (
                <ListButton
                  key={job.id}
                  active={listKey === `job:${job.id}`}
                  onClick={() => chooseList(`job:${job.id}`)}
                  color={job.color}
                  emoji={job.emoji}
                  label={job.name}
                  count={counts.byJob.get(job.id) ?? 0}
                />
              ))}
            </>
          )}
        </nav>

        {/* ---------------- Task list ---------------- */}
        <section className="cal-card flex min-h-[360px] flex-col p-4 lg:min-h-0">
          <header className="flex shrink-0 items-baseline justify-between gap-3 px-2 pb-2">
            <h2 className="text-[22px] font-bold tracking-[-0.025em]">{listTitle}</h2>
            <span className="text-[15px] tabular-nums text-[var(--ui-tertiary)]">{visible.length}</span>
          </header>

          {listKey !== "completed" && (
            <form ref={quickFormRef} onSubmit={handleQuickAdd} className="mb-1 shrink-0 rounded-[10px] px-3 py-2 focus-within:bg-[var(--ui-fill)]">
             <div className="flex items-center gap-3">
              <span
                className="flex h-[20px] w-[20px] shrink-0 items-center justify-center rounded-full text-[15px] leading-none text-[var(--ui-tertiary)] shadow-[inset_0_0_0_1.5px_var(--ui-tertiary)]"
                aria-hidden="true"
              >
                +
              </span>
              <input
                ref={quickRef}
                value={quickTitle}
                onChange={(e) => setQuickTitle(e.target.value)}
                maxLength={200}
                disabled={adding}
                placeholder={listKey === "today" ? "New task for today" : currentJob ? `New task for ${currentJob.name}` : "New task"}
                aria-label="New task title"
                className="cal-field !py-1"
              />
              {(
                <button
                  type="button"
                  aria-label={quickRemind ? "Change reminder" : "Add a reminder"}
                  aria-pressed={quickRemindOpen || !!quickRemind}
                  onClick={() => {
                    if (!quickRemind) setQuickRemind(defaultReminder(listKey === "today" ? today : null));
                    setQuickRemindOpen((open) => !open);
                  }}
                  className={`shrink-0 ${quickRemind ? "text-[var(--dx-accent-text)]" : "text-[var(--ui-tertiary)]"}`}
                >
                  <BellIcon size={18} />
                </button>
              )}
             </div>
             {quickRemindOpen && (
              <div className="mt-2 space-y-2">
                {timeOnly(quickRepeat) && (
                  <label className="dt-time dt-rise">
                    Pick a time
                    <RemindInput
                      value={quickRemind}
                      repeat={quickRepeat}
                      dueDate={listKey === "today" ? today : null}
                      onChange={setQuickRemind}
                      className=""
                    />
                  </label>
                )}
                <div className="cal-group">
                  {!timeOnly(quickRepeat) && (
                    <label className="cal-row">
                      <span className="sr-only">Remind me at</span>
                      <RemindInput
                        value={quickRemind}
                        repeat={quickRepeat}
                        dueDate={listKey === "today" ? today : null}
                        onChange={setQuickRemind}
                        className="cal-field"
                      />
                    </label>
                  )}
                  <RepeatRow
                    value={quickRepeat}
                    onChange={(repeat) => {
                      setQuickRepeat(repeat);
                      setQuickRemind(reminderFor(repeat, quickRemind, listKey === "today" ? today : null));
                    }}
                  />
                </div>
                <div className="flex items-center justify-between px-1">
                  <button
                    type="button"
                    className="cal-link-btn"
                    onClick={() => {
                      setQuickRemind("");
                      setQuickRepeat("none");
                      setQuickRemindOpen(false);
                    }}
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    className="cal-pill cal-pill-primary"
                    onClick={() => {
                      setQuickRemindOpen(false);
                      quickRef.current?.focus();
                    }}
                  >
                    Done
                  </button>
                </div>
                {IS_MOBILE && <p className="text-center text-[12px] text-[var(--ui-secondary)]">Then press Enter to add it</p>}
              </div>
             )}
            </form>
          )}

          <div className="cal-scroll -mx-1 min-h-0 flex-1 px-1">
            {loading && tasks.length === 0 ? (
              <p className="px-3 py-6 text-[13px] text-[var(--ui-tertiary)]">Loading…</p>
            ) : visible.length === 0 ? (
              <div className="flex h-full min-h-[160px] flex-col items-center justify-center text-center">
                <p className="text-[14px] text-[var(--ui-tertiary)]">
                  {listKey === "completed" ? "No completed tasks" : "All clear"}
                </p>
              </div>
            ) : (
              <ul className="space-y-px">{visible.map(renderRow)}</ul>
            )}

            {completedInList.length > 0 && (
              <div className="mt-3 px-3">
                <button type="button" className="cal-link-btn" onClick={() => setShowCompleted((v) => !v)}>
                  {showCompleted ? "Hide" : "Show"} {completedInList.length} completed
                </button>
                {showCompleted && <ul className="-mx-3 mt-2 space-y-px">{completedInList.map(renderRow)}</ul>}
              </div>
            )}
          </div>
        </section>

        {/* ---------------- Details (only when a task is selected) ---------------- */}
        {detailsOpen && selectedTask && draft && (
          <aside ref={detailsRef} className="cal-card flex scroll-mt-4 flex-col p-5 lg:min-h-0">
            <form onSubmit={handleSave} className="flex min-h-0 flex-1 flex-col gap-4">
              <div className="flex shrink-0 items-center justify-between">
                <button type="button" className="cal-link-btn is-danger" onClick={() => void handleDelete()}>
                  Delete
                </button>
                <button type="button" className="cal-icon-btn" onClick={() => selectTask(null)} aria-label="Close details">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                    <path d="M6 6l12 12M18 6 6 18" />
                  </svg>
                </button>
              </div>

              <div className="cal-scroll -mr-2 min-h-0 flex-1 space-y-4 pr-2">
                <div className="cal-group">
                  <label className="cal-row">
                    <span className="sr-only">Title</span>
                    <input
                      value={draft.title}
                      onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                      maxLength={200}
                      required
                      className="cal-field text-[15px] font-semibold"
                    />
                  </label>
                  <label className="cal-row !items-start">
                    <span className="sr-only">Notes</span>
                    <textarea
                      rows={3}
                      maxLength={4000}
                      value={draft.notes}
                      onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                      placeholder="Notes"
                      className="cal-field"
                    />
                  </label>
                </div>

                <div className="cal-group">
                  <label className="cal-row">
                    <span className="cal-row-label">Due</span>
                    <input
                      type="date"
                      value={draft.due_date}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          due_date: e.target.value,
                          remind_at: reminderFor(draft.repeat, draft.remind_at, e.target.value),
                        })
                      }
                      className="cal-field"
                    />
                    {draft.due_date && (
                      <button type="button" className="cal-link-btn shrink-0" onClick={() => setDraft({ ...draft, due_date: "" })}>
                        Clear
                      </button>
                    )}
                  </label>
                  {(
                    <label className="cal-row">
                      <span className="cal-row-label">Remind</span>
                      <RemindInput
                        value={draft.remind_at}
                        repeat={draft.repeat}
                        dueDate={draft.due_date}
                        onChange={(remind_at) => setDraft({ ...draft, remind_at })}
                        className="cal-field min-w-0 flex-1 !text-[13px]"
                      />
                      {draft.remind_at ? (
                        <button type="button" aria-label="Clear reminder" className="shrink-0 text-[16px] leading-none text-[var(--ui-secondary)] hover:text-[var(--dx-heading)]" onClick={() => setDraft({ ...draft, remind_at: "" })}>
                          ×
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="cal-link-btn shrink-0"
                          onClick={() => setDraft({ ...draft, remind_at: reminderFor(draft.repeat, defaultReminder(draft.due_date), draft.due_date) })}
                        >
                          Add
                        </button>
                      )}
                    </label>
                  )}
                  <RepeatRow
                    value={draft.repeat}
                    onChange={(repeat) =>
                      setDraft({
                        ...draft,
                        repeat,
                        // A repeat needs a time to ring at.
                        remind_at: reminderFor(
                          repeat,
                          repeat !== "none" && !draft.remind_at ? defaultReminder(draft.due_date) : draft.remind_at,
                          draft.due_date,
                        ),
                      })
                    }
                  />
                  {(editorJobs.length > 0 || draft.job_id !== "") && (
                  <label className="cal-row">
                    <span className="cal-row-label">Client</span>
                    <select value={draft.job_id} onChange={(e) => setDraft({ ...draft, job_id: e.target.value })} className="cal-field">
                      <option value="">None</option>
                      {editorJobs.map((job) => (
                        <option key={job.id} value={job.id}>{job.name}</option>
                      ))}
                    </select>
                  </label>
                  )}
                  <label className="cal-row">
                    <span className="cal-row-label">Priority</span>
                    <select
                      value={draft.priority}
                      onChange={(e) => setDraft({ ...draft, priority: e.target.value as TaskPriority })}
                      className="cal-field"
                    >
                      {PRIORITIES.map((p) => (
                        <option key={p.value} value={p.value}>{p.label}</option>
                      ))}
                    </select>
                  </label>
                  {!IS_MOBILE && (
                    <label className="cal-row">
                      <span className="cal-row-label">Status</span>
                      <select
                        value={draft.status}
                        onChange={(e) => setDraft({ ...draft, status: e.target.value as TaskStatus })}
                        className="cal-field"
                      >
                        {STATUSES.map((s) => (
                          <option key={s.value} value={s.value}>{s.label}</option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 justify-end gap-2">
                {dirty ? (
                  <>
                    <button key="revert" type="button" className="cal-pill" onClick={() => setDraft(toDraft(selectedTask))}>
                      Revert
                    </button>
                    <button key="save" type="submit" disabled={saving} className="cal-pill cal-pill-primary">
                      {saving ? "Saving…" : "Save"}
                    </button>
                  </>
                ) : (
                  <button key="done" type="button" className="cal-pill cal-pill-primary" onClick={() => selectTask(null)}>
                    Done
                  </button>
                )}
              </div>
            </form>
          </aside>
        )}
      </div>
    </div>
  );
}

function ListButton({
  active, onClick, color, emoji, icon, label, count,
}: {
  active: boolean;
  onClick: () => void;
  color: string;
  emoji?: string | null;
  icon?: string;
  label: string;
  count: number;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "true" : undefined}
      className={[
        `dt-list-btn ${icon ? "dt-list-smart" : ""}`,
        "flex h-9 shrink-0 items-center gap-2.5 rounded-[8px] px-2.5 text-left text-[14px] transition-colors lg:w-full",
        active ? "bg-[var(--ui-fill-strong)] font-medium text-[var(--dx-heading)]" : "text-[var(--dx-body)] hover:bg-[var(--ui-fill)]",
      ].join(" ")}
    >
      {icon ? (
        <ListBadge d={icon} color={color} />
      ) : (
        <span className="flex w-4 shrink-0 justify-center">
          <JobMark color={color} emoji={emoji} size="sm" />
        </span>
      )}
      <span className="dt-list-label min-w-0 flex-1 truncate">{label}</span>
      {count > 0 && <span className="text-[12px] tabular-nums text-[var(--ui-tertiary)]">{count}</span>}
    </button>
  );
}
