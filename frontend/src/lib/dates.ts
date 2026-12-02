// Local-date helpers (YYYY-MM-DD in the user's time zone).

function toIso(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function todayIso(): string {
  return toIso(new Date());
}

export function shiftDay(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIso(d);
}

export function dayLabel(iso: string): string {
  const today = todayIso();
  if (iso === today) return "Today";
  if (iso === shiftDay(today, -1)) return "Yesterday";
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: iso.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
  }).format(new Date(`${iso}T00:00:00`));
}

/**
 * A sensible first value for a reminder field: 9:00 on a later due date,
 * otherwise the next full hour (never a time that has already passed).
 */
export function defaultReminder(dueDate?: string | null): string {
  if (dueDate && dueDate > todayIso()) return `${dueDate}T09:00`;
  const next = new Date();
  next.setHours(next.getHours() + 1, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}T${pad(next.getHours())}:00`;
}
