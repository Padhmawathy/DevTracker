/** Turns the phone's tasks and events into a short work update to send to someone. */
import type { CalendarEvent, Task } from "../services/api";
import { shiftDay } from "./dates.ts";

export type UpdateRange = "today" | "week";

export interface UpdateOptions {
  range: UpdateRange;
  /** Today as "YYYY-MM-DD". */
  today: string;
  /** Limit the update to one client's tasks, or null for everything. */
  jobId: number | null;
  /** Calendar events to mention. */
  events: CalendarEvent[];
}

/** The first and last day covered. Weeks run Sunday to Saturday, as on desktop. */
export function updateSpan(range: UpdateRange, today: string): { start: string; end: string } {
  if (range === "today") return { start: today, end: today };
  const start = shiftDay(today, -new Date(`${today}T00:00:00`).getDay());
  return { start, end: shiftDay(start, 6) };
}

function longDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" }).format(new Date(`${iso}T00:00:00`));
}

/** The update as plain text, or "" when there is nothing to report. */
export function buildUpdate(tasks: Task[], { range, today, jobId, events }: UpdateOptions): string {
  const { start, end } = updateSpan(range, today);
  // "Next" looks one day ahead for a daily update, to the end of the week otherwise.
  const horizon = range === "today" ? shiftDay(today, 1) : end;
  const mine = jobId === null ? tasks : tasks.filter((t) => t.job_id === jobId);
  const open = mine.filter((t) => t.status !== "done");

  const done = mine
    .filter((t) => {
      const day = t.status === "done" ? t.completed_at?.slice(0, 10) : undefined;
      return day !== undefined && day >= start && day <= today;
    })
    .sort((a, b) => a.completed_at!.localeCompare(b.completed_at!));
  const overdue = open.filter((t) => t.due_date && t.due_date < today);
  const late = new Set(overdue.map((t) => t.id));
  const active = open.filter((t) => !late.has(t.id) && t.status === "in_progress");
  const next = open.filter((t) => !late.has(t.id) && t.status !== "in_progress" && t.due_date && t.due_date <= horizon);

  // Client names are only worth repeating when the update covers several.
  const line = (t: Task) => `• ${t.title}${jobId === null && t.job_name ? ` (${t.job_name})` : ""}`;
  const sections: [string, string[]][] = [
    ["Done", done.map(line)],
    ["In progress", active.map(line)],
    ["Next", next.map(line)],
    ["Overdue", overdue.map((t) => `${line(t)}, was due ${longDate(t.due_date!)}`)],
    ["Meetings and events", events.map((e) => `• ${e.title}${range === "week" ? `, ${longDate(e.date)}` : ""}`)],
  ];
  const body = sections.filter(([, lines]) => lines.length > 0).map(([title, lines]) => [title, ...lines].join("\n"));
  if (body.length === 0) return "";

  const client = jobId === null ? "" : (mine.find((t) => t.job_name)?.job_name ?? "");
  const when = range === "today" ? longDate(today) : `week of ${longDate(start)} – ${longDate(end)}`;
  return [`${client ? `${client} update` : "Update"}, ${when}`, ...body].join("\n\n");
}
