import { useEffect, useState } from "react";
import AppList from "../components/AppList";
import DateNav from "../components/DateNav";
import WeeklySummary from "../components/WeeklySummary";
import { todayIso } from "../lib/dates";
import { formatDuration } from "../lib/duration";
import { apiFetch, getDailyReport, type DailySummary } from "../services/api";

const TOP_APPS = 5;

export default function Reports() {
  const [selectedDate, setSelectedDate] = useState(todayIso());
  const [report, setReport] = useState<DailySummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showAllApps, setShowAllApps] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function loadReport() {
      setLoading(true);
      setError("");
      setShowAllApps(false);
      try {
        const data = await getDailyReport(selectedDate);
        if (!cancelled) setReport(data);
      } catch {
        if (!cancelled) {
          setReport(null);
          setError("Unable to load the report.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void loadReport();
    return () => {
      cancelled = true;
    };
  }, [selectedDate]);

  async function downloadMarkdown() {
    if (loading || !report) return;
    try {
      setError("");
      const response = await apiFetch(`/api/reports/${encodeURIComponent(selectedDate)}/download`);
      if (!response.ok) throw new Error(`Report download failed: ${response.status}`);

      const markdown = await response.text();
      const head = markdown.trimStart();
      if (head.startsWith("<!doctype html") || head.startsWith("<html")) {
        throw new Error("The server returned HTML instead of Markdown.");
      }

      const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = `${selectedDate}.md`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to export the report.");
    }
  }

  const applications = report
    ? Object.entries(report.application_usage).sort((a, b) => b[1] - a[1])
    : [];
  const visibleApps = showAllApps ? applications : applications.slice(0, TOP_APPS);
  const projects = report ? Object.entries(report.projects) : [];

  const counted = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

  const empty = report && report.total_tracked_seconds === 0 && projects.length === 0;

  return (
    <div className="mx-auto max-w-[880px] space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateNav value={selectedDate} onChange={setSelectedDate} />
        <button
          type="button"
          disabled={loading || !report}
          onClick={() => void downloadMarkdown()}
          className="cal-link-btn disabled:opacity-40"
        >
          Export
        </button>
      </div>

      {error && (
        <p role="alert" className="px-1 text-[13px] text-[var(--dx-danger)]">
          {error}
        </p>
      )}

      {loading ? (
        <p className="px-1 text-[13px] text-[var(--ui-tertiary)]">Loading…</p>
      ) : !report ? null : empty ? (
        <div className="py-16 text-center">
          <p className="text-[15px] font-medium">Nothing recorded</p>
          <p className="mt-1 text-[13px] text-[var(--ui-secondary)]">
            There’s no tracked activity or check-ins for this day.
          </p>
        </div>
      ) : (
        <>
          <section className="ui-card flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 p-5">
            <p className="text-[34px] font-semibold leading-none tracking-[-0.035em] tabular-nums">
              {formatDuration(report.total_tracked_seconds)}
              <span className="ml-2 text-[15px] font-normal tracking-normal text-[var(--ui-secondary)]">tracked</span>
            </p>
            <p className="text-[13px] text-[var(--ui-secondary)]">
              {counted(report.checkin_count, "check-in")}  ·  {counted(projects.length, "project")}
            </p>
          </section>

          {applications.length > 0 && (
            <section>
              <h2 className="mb-2 px-1 text-[13px] font-medium text-[var(--ui-secondary)]">Apps</h2>
              <div className="ui-card px-5 py-1.5">
                <AppList apps={visibleApps} />
                {applications.length > TOP_APPS && (
                  <button
                    type="button"
                    onClick={() => setShowAllApps((v) => !v)}
                    className="w-full border-t border-[var(--ui-hairline)] py-2.5 text-left text-[13px] font-medium text-[var(--dx-accent-text)] hover:opacity-75"
                  >
                    {showAllApps ? "Show less" : `Show all ${applications.length}`}
                  </button>
                )}
              </div>
            </section>
          )}

          {projects.length > 0 && (
            <section>
              <h2 className="mb-2 px-1 text-[13px] font-medium text-[var(--ui-secondary)]">Projects</h2>
              <div className="ui-card divide-y divide-[var(--ui-hairline)] !p-0">
                {projects.map(([name, details]) => (
                  <article key={name} className="px-5 py-4">
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-[15px] font-semibold">{name}</span>
                      <span className="text-[12px] text-[var(--ui-secondary)]">{details.categories.join(" · ")}</span>
                    </p>
                    <ul className="mt-2 space-y-1.5">
                      {details.work.map((item, index) => (
                        <li key={index} className="flex gap-2.5 text-[14px] leading-relaxed text-[var(--dx-body)]">
                          <span className="mt-[9px] h-1 w-1 shrink-0 rounded-full bg-[var(--ui-tertiary)]" />
                          <span className="whitespace-pre-wrap">{item}</span>
                        </li>
                      ))}
                    </ul>
                  </article>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <WeeklySummary date={selectedDate} />
    </div>
  );
}
