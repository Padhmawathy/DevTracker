import { useEffect, useState } from "react";
import { getEvents, updateTask, type CalendarEvent, type Repeat, type Task } from "../services/api";
import { shiftDay } from "../lib/dates";
import { useBackClose } from "../lib/useBackClose";
import { buildWeek } from "../lib/week";

const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(undefined, options).format(new Date(`${iso}T00:00:00`));

function streakLabel(repeat: Repeat, count: number): string {
  const unit: Partial<Record<Repeat, string>> = { daily: "days", weekdays: "weekdays", weekly: "weeks", monthly: "months", yearly: "years" };
  return `${count} ${unit[repeat] ?? "times"} in a row`;
}

const SHOWN = 8;

/** Full-screen panel (phone app): what got done, streaks, what's coming and what slipped. */
export default function WeekSheet({ tasks, today, onChanged, onClose }: {
  tasks: Task[];
  today: string;
  onChanged: () => void;
  onClose: () => void;
}) {
  const [events, setEvents] = useState<CalendarEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useBackClose(true, onClose);

  useEffect(() => {
    let cancelled = false;
    getEvents(shiftDay(today, 1), shiftDay(today, 7))
      .then((list) => !cancelled && setEvents(list))
      .catch(() => !cancelled && setError("Couldn’t load events."));
    return () => {
      cancelled = true;
    };
  }, [today]);

  const week = buildWeek(tasks, today);
  const most = Math.max(1, ...week.days.map((d) => d.done));
  const upcoming = [
    ...events.map((e) => ({ key: `e${e.id}-${e.date}`, date: e.date, title: e.title })),
    ...tasks
      .filter((t) => t.status !== "done" && t.due_date && t.due_date > today && t.due_date <= shiftDay(today, 7))
      .map((t) => ({ key: `t${t.id}`, date: t.due_date!, title: t.title })),
  ].sort((a, b) => a.date.localeCompare(b.date));
  // Moving a repeating task would shift its whole schedule, so those stay put.
  const movable = week.carried.filter((t) => (t.repeat ?? "none") === "none");

  async function moveToTomorrow(list: Task[]) {
    setBusy(true);
    setError("");
    try {
      for (const t of list) {
        await updateTask(t.id, {
          title: t.title,
          notes: t.notes,
          due_date: shiftDay(today, 1),
          priority: t.priority,
          status: t.status,
          job_id: t.job_id,
          repeat: t.repeat ?? "none",
        });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      onChanged();
    }
  }

  const heading = (text: string) => <h3 className="mb-2 text-[15px] font-semibold">{text}</h3>;

  return (
    <div role="dialog" aria-modal="true" aria-label="My week" className="dt-sheet fixed inset-0 z-50 flex flex-col bg-[var(--ui-page)]">
      <div className="mx-auto flex w-full max-w-[640px] items-center justify-between px-4 pb-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
        <h2 className="text-[22px] font-bold tracking-[-0.02em]">My week</h2>
        <button type="button" onClick={onClose} className="h-10 text-[15px] font-semibold text-[var(--dx-accent-text)]">Done</button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-[640px] space-y-4 px-4" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 24px)" }}>
          {error && <p role="alert" className="text-[13px] text-[var(--dx-danger)]">{error}</p>}

          <section className="ui-card p-4">
            <p className="text-[22px] font-semibold leading-tight tracking-[-0.02em]">
              {week.done === 0 ? "A fresh week" : `You got ${week.done} ${week.done === 1 ? "thing" : "things"} done`}
            </p>
            <p className="mt-1 text-[13px] text-[var(--ui-secondary)]">
              {week.best
                ? `${format(week.best.date, { weekday: "long" })} was your strongest day.`
                : week.done === 0
                  ? "Tick off a task and it shows up here."
                  : "Keep it going."}
              {week.lastWeek > 0 && ` Last week: ${week.lastWeek}.`}
            </p>
            <ul className="mt-4 grid grid-cols-7 gap-2">
              {week.days.map((d, i) => (
                <li key={d.date} aria-label={`${format(d.date, { weekday: "long" })}: ${d.done} done`} className="flex flex-col items-center gap-1">
                  <span className="text-[12px] tabular-nums text-[var(--ui-secondary)]">{d.done || ""}</span>
                  <span className="flex h-16 w-full items-end overflow-hidden rounded-[6px] bg-[var(--ui-fill)]">
                    <span className="dt-bar block w-full rounded-[6px] bg-[#30d158]" style={{ height: `${(d.done / most) * 100}%`, animationDelay: `${0.25 + i * 0.1}s` }} />
                  </span>
                  <span className={`text-[11px] ${d.date === today ? "font-bold" : "text-[var(--ui-secondary)]"}`}>{format(d.date, { weekday: "narrow" })}</span>
                </li>
              ))}
            </ul>
          </section>

          <section className="ui-card dt-rise p-4" style={{ animationDelay: "0.8s" }}>
            {heading("Streaks")}
            {week.streaks.length === 0 ? (
              <p className="text-[14px] text-[var(--ui-secondary)]">Finish a repeating task twice in a row to start a streak.</p>
            ) : (
              <ul className="space-y-2">
                {week.streaks.map((s) => (
                  <li key={s.id} className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span className="truncate">🔥 {s.title}</span>
                    <span className="shrink-0 text-[13px] text-[var(--ui-secondary)]">{streakLabel(s.repeat, s.count)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="ui-card p-4">
            {heading("Coming up")}
            {upcoming.length === 0 ? (
              <p className="text-[14px] text-[var(--ui-secondary)]">Nothing planned for the next 7 days.</p>
            ) : (
              <ul className="space-y-2">
                {upcoming.slice(0, SHOWN).map((item) => (
                  <li key={item.key} className="flex items-baseline justify-between gap-3 text-[15px]">
                    <span className="truncate">{item.title}</span>
                    <span className="shrink-0 text-[13px] text-[var(--ui-secondary)]">{format(item.date, { weekday: "short", day: "numeric", month: "short" })}</span>
                  </li>
                ))}
              </ul>
            )}
            {upcoming.length > SHOWN && <p className="mt-2 text-[13px] text-[var(--ui-secondary)]">and {upcoming.length - SHOWN} more</p>}
          </section>

          {week.carried.length > 0 && (
            <section className="ui-card p-4">
              {heading("Carried over")}
              <ul className="divide-y divide-[var(--ui-hairline)]">
                {week.carried.map((t) => (
                  <li key={t.id} className="flex min-h-[48px] items-center justify-between gap-3 py-1">
                    <span className="min-w-0">
                      <span className="block truncate text-[15px]">{t.title}</span>
                      <span className="block text-[12px] text-[var(--ui-secondary)]">
                        Was due {format(t.due_date!, { day: "numeric", month: "short" })}
                        {(t.repeat ?? "none") !== "none" && " · repeats"}
                      </span>
                    </span>
                    {(t.repeat ?? "none") === "none" && (
                      <button type="button" disabled={busy} onClick={() => void moveToTomorrow([t])} className="h-10 shrink-0 text-[13px] font-medium text-[var(--dx-accent-text)] disabled:opacity-40">
                        Tomorrow
                      </button>
                    )}
                  </li>
                ))}
              </ul>
              {movable.length > 1 && (
                <button type="button" disabled={busy} onClick={() => void moveToTomorrow(movable)} className="ui-btn-primary mt-3 h-11 w-full disabled:opacity-40">
                  Move {movable.length} to tomorrow
                </button>
              )}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
