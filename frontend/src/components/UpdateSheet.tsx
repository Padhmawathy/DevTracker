import { useEffect, useRef, useState } from "react";
import { getEvents, type CalendarEvent, type Task } from "../services/api";
import { useBackClose } from "../lib/useBackClose";
import { buildUpdate, updateSpan, type UpdateRange } from "../lib/workUpdate";
import "../pages/calendar.css";

/** Full-screen panel (phone app) that writes a work update ready to paste anywhere. */
export default function UpdateSheet({ tasks, today, onClose }: { tasks: Task[]; today: string; onClose: () => void }) {
  const [range, setRange] = useState<UpdateRange>("today");
  const [jobId, setJobId] = useState<number | null>(null);
  const [withEvents, setWithEvents] = useState(false);
  const [loaded, setLoaded] = useState<{ range: UpdateRange; events: CalendarEvent[] } | null>(null);
  const [edited, setEdited] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const field = useRef<HTMLTextAreaElement>(null);
  useBackClose(true, onClose);

  useEffect(() => {
    let cancelled = false;
    if (!withEvents) return;
    getEvents(updateSpan(range, today).start, today)
      .then((events) => !cancelled && setLoaded({ range, events }))
      .catch(() => !cancelled && setStatus("Couldn’t load events."));
    return () => {
      cancelled = true;
    };
  }, [range, today, withEvents]);

  // Ignore events still loaded for the other period.
  const events = withEvents && loaded?.range === range ? loaded.events : [];

  const clients = [...new Map(tasks.filter((t) => t.job_id !== null).map((t) => [t.job_id!, t.job_name ?? ""])).entries()]
    .sort((a, b) => a[1].localeCompare(b[1]));
  // Events don't belong to a client, so they are left out of a client's update.
  const written = buildUpdate(tasks, { range, today, jobId, events: jobId === null ? events : [] });
  const text = edited ?? written;

  /** Changing what the update covers rewrites it, replacing any hand edits. */
  function change(apply: () => void) {
    apply();
    setEdited(null);
    setStatus("");
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setStatus("Copied. Paste it into any chat or email.");
    } catch {
      field.current?.select();
      setStatus("Couldn’t copy. The text is selected, so copy it from the menu.");
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Write my update"
      className="cal dt-sheet fixed inset-0 z-50 bg-[var(--ui-page)]"
    >
      <div
        className="mx-auto flex h-full w-full max-w-[640px] flex-col gap-3 px-4"
        style={{
          paddingTop: "calc(env(safe-area-inset-top) + 12px)",
          paddingBottom: "calc(env(safe-area-inset-bottom) + 16px)",
        }}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-[22px] font-bold tracking-[-0.02em]">My update</h2>
          <button type="button" onClick={onClose} className="h-10 text-[15px] font-semibold text-[var(--dx-accent-text)]">Done</button>
        </div>

        <div className="cal-segmented self-start" role="group" aria-label="Period">
          {([["today", "Today"], ["week", "This week"]] as [UpdateRange, string][]).map(([value, label]) => (
            <button key={value} type="button" aria-pressed={range === value} onClick={() => change(() => setRange(value))}>
              {label}
            </button>
          ))}
        </div>

        <div className="ui-card divide-y divide-[var(--ui-hairline)]">
          {clients.length > 0 && (
            <label className="flex h-12 items-center justify-between gap-3 px-4 text-[15px]">
              Client
              <select
                value={jobId ?? ""}
                onChange={(e) => change(() => setJobId(e.target.value ? Number(e.target.value) : null))}
                className="min-w-0 bg-transparent text-right text-[15px] text-[var(--ui-secondary)] outline-none"
              >
                <option value="">Everyone</option>
                {clients.map(([id, name]) => (
                  <option key={id} value={id}>{name}</option>
                ))}
              </select>
            </label>
          )}
          {jobId === null && (
            <label className="flex h-12 items-center justify-between px-4 text-[15px]">
              Include calendar events
              <input type="checkbox" className="ui-switch" checked={withEvents} onChange={(e) => change(() => setWithEvents(e.target.checked))} />
            </label>
          )}
        </div>

        <textarea
          ref={field}
          value={text}
          onChange={(e) => {
            setEdited(e.target.value);
            setStatus("");
          }}
          aria-label="Update text"
          placeholder="Nothing to report yet. Finish a task or set a due date and it shows up here."
          className="ui-card min-h-0 flex-1 resize-none p-4 text-[15px] leading-relaxed outline-none placeholder:text-[var(--ui-tertiary)]"
        />

        <p role="status" className="min-h-[18px] text-center text-[13px] text-[var(--ui-secondary)]">{status}</p>
        <button type="button" onClick={() => void copy()} disabled={!text.trim()} className="ui-btn-primary h-12 w-full text-[16px] disabled:opacity-40">
          Copy update
        </button>
      </div>
    </div>
  );
}
