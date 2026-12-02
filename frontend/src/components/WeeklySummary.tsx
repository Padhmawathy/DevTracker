import { useEffect, useState } from "react";
import { shiftDay, todayIso } from "../lib/dates";
import { getDailyCheckIns, getWorkEntries, type DeveloperCheckIn, type WorkEntry } from "../services/api";

interface ClientTotal {
  name: string;
  hours: number;
  items: number;
}

function shortDate(iso: string): string {
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(new Date(`${iso}T00:00:00`));
}

const hoursLabel = (h: number) => `${Number(h.toFixed(2))}h`;
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function byClient(entries: WorkEntry[]): ClientTotal[] {
  const totals = new Map<string, ClientTotal>();
  for (const e of entries) {
    if (e.status !== "done") continue;
    const t = totals.get(e.job_name) ?? { name: e.job_name, hours: 0, items: 0 };
    t.hours += e.hours ?? 0;
    t.items += 1;
    totals.set(e.job_name, t);
  }
  return [...totals.values()].sort((a, b) => b.hours - a.hours || b.items - a.items);
}

function byType(checkins: DeveloperCheckIn[]): [string, number][] {
  const totals = new Map<string, number>();
  for (const c of checkins) totals.set(c.category, (totals.get(c.category) ?? 0) + 1);
  return [...totals.entries()].sort((a, b) => b[1] - a[1]);
}

/** The Sunday-to-Saturday week around `date`: hours per client, check-ins per work type. */
export default function WeeklySummary({ date }: { date: string }) {
  const start = shiftDay(date, -new Date(`${date}T00:00:00`).getDay());
  const end = shiftDay(start, 6);

  const [data, setData] = useState<{ clients: ClientTotal[]; types: [string, number][] } | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setFailed(false);
    setCopied("");
    const today = todayIso();
    const days = Array.from({ length: 7 }, (_, i) => shiftDay(start, i)).filter((d) => d <= today);
    Promise.all([getWorkEntries(start, end), Promise.all(days.map((d) => getDailyCheckIns(d)))])
      .then(([entries, checkinDays]) => {
        if (cancelled) return;
        setData({ clients: byClient(entries), types: byType(checkinDays.flatMap((d) => d.checkins)) });
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [start, end]);

  const range = `${shortDate(start)} – ${shortDate(end)}`;
  const empty = data && data.clients.length === 0 && data.types.length === 0;

  async function copy() {
    if (!data) return;
    const lines = [`Week of ${range}`, ""];
    if (data.clients.length) {
      lines.push("Time per client:");
      for (const c of data.clients) lines.push(`- ${c.name}: ${hoursLabel(c.hours)} (${plural(c.items, "item", "items")})`);
      lines.push("");
    }
    if (data.types.length) {
      lines.push("Check-ins by work type:");
      for (const [type, count] of data.types) lines.push(`- ${type}: ${count}`);
    }
    try {
      await navigator.clipboard.writeText(lines.join("\n").trim());
      setCopied("Copied");
    } catch {
      setCopied("Couldn’t copy");
    }
  }

  const column = (title: string, rows: [string, string][], none: string) => (
    <div className="min-w-0">
      <p className="mb-2 text-[12px] text-[var(--ui-secondary)]">{title}</p>
      {rows.length === 0 ? (
        <p className="text-[13px] text-[var(--ui-tertiary)]">{none}</p>
      ) : (
        <ul className="space-y-1.5">
          {rows.map(([name, value]) => (
            <li key={name} className="flex items-baseline justify-between gap-4 text-[14px]">
              <span className="truncate">{name}</span>
              <span className="shrink-0 tabular-nums text-[var(--ui-secondary)]">{value}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <section className="ui-card px-5 py-4" aria-label="Weekly summary">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-[15px] font-semibold">
          Week <span className="ml-1 text-[13px] font-normal text-[var(--ui-secondary)]">{range}</span>
        </h2>
        <button type="button" onClick={() => void copy()} disabled={!data || !!empty} className="ui-btn h-8 px-4 text-[13px] disabled:opacity-40">
          {copied || "Copy summary"}
        </button>
      </div>
      {failed ? (
        <p role="alert" className="text-[13px] text-[var(--dx-danger)]">Unable to load the week.</p>
      ) : !data ? (
        <p className="text-[13px] text-[var(--ui-tertiary)]">Loading…</p>
      ) : (
        <div className="grid gap-5 sm:grid-cols-2">
          {column("Time per client", data.clients.map((c) => [c.name, `${hoursLabel(c.hours)} · ${plural(c.items, "item", "items")}`]), "No finished calendar entries.")}
          {column("Check-ins by work type", data.types.map(([t, n]) => [t, String(n)]), "No check-ins.")}
        </div>
      )}
    </section>
  );
}
