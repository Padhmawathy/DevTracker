import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { shiftDay, todayIso } from "../lib/dates";
import { createCheckIn, deleteCheckIn, getDailyCheckIns, updateCheckIn, type DeveloperCheckIn } from "../services/api";
import "./calendar.css";

/** Work types start with these, then belong to the user: add, remove, rename by re-adding. */
const DEFAULT_TYPES = ["Coding", "Debugging", "Testing", "Research", "Creatives", "Other"];
const TYPES_KEY = "devtrack.checkin-types";
const MAX_TYPES = 16;
const MAX_TYPE_LENGTH = 24;

function loadTypes(): string[] {
  try {
    const raw = localStorage.getItem(TYPES_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = parsed.filter((t): t is string => typeof t === "string" && t.trim() !== "").slice(0, MAX_TYPES);
        if (clean.length) return clean;
      }
    }
  } catch {
    /* fall through to the defaults */
  }
  return DEFAULT_TYPES;
}

function saveTypes(types: string[]): void {
  try {
    localStorage.setItem(TYPES_KEY, JSON.stringify(types));
  } catch {
    /* the list still works for this session */
  }
}

/** The colours offered for a work type; any other can be picked too. */
const TYPE_COLORS = ["#0a84ff", "#ff453a", "#30d158", "#bf5af2", "#ff9f0a", "#40c8e0", "#ff375f", "#ffd60a"];
const NO_COLOR = "#98989f";
const COLORS_KEY = "devtrack.checkin-type-colors";
/** What the built-in types start with. A type the user adds gets what they choose. */
const STARTING_COLORS: Record<string, string> = {
  Coding: TYPE_COLORS[0],
  Debugging: TYPE_COLORS[1],
  Testing: TYPE_COLORS[2],
  Research: TYPE_COLORS[3],
  Creatives: TYPE_COLORS[4],
};

function loadColors(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(COLORS_KEY) ?? "{}");
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return Object.fromEntries(
        Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === "string" && /^#[0-9a-f]{6}$/i.test(e[1]))
      );
    }
  } catch {
    /* nothing chosen yet */
  }
  return {};
}

function saveColors(colors: Record<string, string>): void {
  try {
    localStorage.setItem(COLORS_KEY, JSON.stringify(colors));
  } catch {
    /* the colours still apply for this session */
  }
}

function ColorSwatches({ value, onPick, label }: { value: string | null; onPick: (color: string) => void; label: string }) {
  const custom = value !== null && value !== NO_COLOR && !TYPE_COLORS.includes(value);
  const ring = "shadow-[0_0_0_2px_var(--dx-raised),0_0_0_4px_var(--dx-heading)]";
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2.5">
      {[...TYPE_COLORS, NO_COLOR].map((c) => (
        <button
          key={c}
          type="button"
          aria-label={c === NO_COLOR ? "Grey" : `Colour ${c}`}
          aria-pressed={value === c}
          onClick={() => onPick(c)}
          className={`h-5 w-5 rounded-full ${value === c ? ring : ""}`}
          style={{ background: c }}
        />
      ))}
      <label
        title="Any other colour"
        className={`relative h-5 w-5 cursor-pointer rounded-full ${custom ? ring : ""}`}
        style={{ background: custom ? value : "conic-gradient(#ff453a, #ffd60a, #30d158, #40c8e0, #0a84ff, #bf5af2, #ff453a)" }}
      >
        <input
          type="color"
          aria-label="Any other colour"
          value={value ?? NO_COLOR}
          onChange={(e) => onPick(e.target.value)}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}

function timeLabel(createdAt: string): string {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return createdAt.slice(11, 16);
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit" }).format(d);
}

/** Sunday of the week containing `iso`. */
function weekStartOf(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return shiftDay(iso, -d.getDay());
}

function weekdayShort(iso: string): string {
  return new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(new Date(`${iso}T00:00:00`));
}

function dayNumber(iso: string): number {
  return new Date(`${iso}T00:00:00`).getDate();
}

function heading(iso: string, today: string): string {
  if (iso === today) return "Today";
  if (iso === shiftDay(today, -1)) return "Yesterday";
  return new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" }).format(new Date(`${iso}T00:00:00`));
}

function weekRange(days: string[]): string {
  const f = (iso: string, withYear: boolean) =>
    new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }).format(new Date(`${iso}T00:00:00`));
  return `${f(days[0], false)} – ${f(days[6], true)}`;
}

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={dir === "left" ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
    </svg>
  );
}

export default function CheckIns() {
  const today = todayIso();

  // Composer
  const [workDescription, setWorkDescription] = useState("");
  const [projectName, setProjectName] = useState("");
  const [types, setTypes] = useState<string[]>(loadTypes);
  const [category, setCategory] = useState<string>(() => loadTypes()[0]);
  const [editingTypes, setEditingTypes] = useState(false);
  const [addingType, setAddingType] = useState(false);
  const [newType, setNewType] = useState("");
  const [newColor, setNewColor] = useState<string | null>(null);
  const [colors, setColors] = useState(loadColors);
  const [saving, setSaving] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);

  // Editing or deleting an existing entry
  const [editing, setEditing] = useState<{ id: number; project: string; text: string; type: string } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<number | null>(null);

  // Week + day
  const [selectedDate, setSelectedDate] = useState(today);
  const [week, setWeek] = useState<Record<string, DeveloperCheckIn[]>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  const weekStart = weekStartOf(selectedDate);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => shiftDay(weekStart, i)), [weekStart]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    Promise.all(
      days.map(async (iso) => {
        if (iso > today) return [iso, [] as DeveloperCheckIn[]] as const;
        try {
          return [iso, (await getDailyCheckIns(iso)).checkins] as const;
        } catch {
          return [iso, null] as const;
        }
      })
    ).then((pairs) => {
      if (cancelled) return;
      const next: Record<string, DeveloperCheckIn[]> = {};
      for (const [iso, list] of pairs) next[iso] = list ?? [];
      setWeek(next);
      const selectedFailed = pairs.some(([iso, list]) => iso === selectedDate && list === null);
      if (selectedFailed) setError("Unable to load check-ins.");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [days, selectedDate, today, refreshKey]);

  const entries = useMemo(
    () => [...(week[selectedDate] ?? [])].sort((a, b) => b.created_at.localeCompare(a.created_at)),
    [week, selectedDate]
  );
  const projectsToday = new Set(entries.map((e) => e.project_name)).size;

  const recentProjects = useMemo(() => {
    const all = Object.values(week)
      .flat()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .map((c) => c.project_name);
    return Array.from(new Set(all)).slice(0, 6);
  }, [week]);

  function updateTypes(next: string[]) {
    setTypes(next);
    saveTypes(next);
  }

  const colorOf = (type: string) => colors[type] ?? STARTING_COLORS[type] ?? NO_COLOR;

  function setTypeColor(type: string, color: string) {
    const next = { ...colors, [type]: color };
    setColors(next);
    saveColors(next);
  }

  function closeNewType() {
    setNewType("");
    setNewColor(null);
    setAddingType(false);
  }

  function addType() {
    const name = newType.trim().slice(0, MAX_TYPE_LENGTH);
    if (!name || !newColor) return;
    const existing = types.find((t) => t.toLowerCase() === name.toLowerCase());
    if (!existing) {
      if (types.length >= MAX_TYPES) return;
      updateTypes([...types, name]);
    }
    setTypeColor(existing ?? name, newColor);
    setCategory(existing ?? name);
    closeNewType();
  }

  function removeType(name: string) {
    if (types.length <= 1) return;
    const next = types.filter((t) => t !== name);
    updateTypes(next);
    if (category === name) setCategory(next[0]);
  }

  async function saveEdit(event: FormEvent) {
    event.preventDefault();
    if (!editing || !editing.project.trim() || !editing.text.trim()) return;
    setError("");
    try {
      await updateCheckIn(editing.id, {
        project_name: editing.project.trim(),
        work_description: editing.text.trim(),
        category: editing.type,
      });
      setEditing(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function removeEntry(id: number) {
    setError("");
    try {
      await deleteCheckIn(id);
      setConfirmDelete(null);
      setRefreshKey((k) => k + 1);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const suggestions = recentProjects.filter(
    (p) => p.toLowerCase().includes(projectName.trim().toLowerCase()) && p !== projectName
  );

  const canSave = projectName.trim() !== "" && workDescription.trim() !== "" && !saving;

  const handleSubmit = useCallback(
    async (event?: FormEvent) => {
      event?.preventDefault();
      if (!canSave) return;
      setSaving(true);
      setError("");
      try {
        await createCheckIn({
          project_name: projectName.trim(),
          work_description: workDescription.trim(),
          category,
          blocker: null,
        });
        setWorkDescription("");
        // Keep the project: consecutive check-ins are usually for the same one.
        if (selectedDate !== today) setSelectedDate(today);
        else setRefreshKey((k) => k + 1);
      } catch {
        setError("Couldn’t save the check-in. Please try again.");
      } finally {
        setSaving(false);
      }
    },
    [canSave, category, projectName, selectedDate, today, workDescription]
  );

  const nextWeekDisabled = shiftDay(weekStart, 7) > today;
  const navBtn =
    "flex h-8 w-8 items-center justify-center rounded-full text-[var(--ui-secondary)] transition-colors hover:bg-[var(--ui-fill)] hover:text-[var(--dx-heading)] disabled:pointer-events-none disabled:opacity-30";

  return (
    <div className="cal mx-auto flex h-full min-h-0 max-w-[760px] flex-col gap-4">
      {/* Week strip */}
      <section aria-label="Week" className="ui-card shrink-0 p-3 sm:p-4">
        <div className="mb-2 flex items-center justify-between gap-3 px-1">
          <p className="text-[13px] font-medium text-[var(--ui-secondary)]">{weekRange(days)}</p>
          <div className="flex items-center gap-1">
            <button type="button" className={navBtn} onClick={() => setSelectedDate(shiftDay(weekStart, -7))} aria-label="Previous week">
              <Chevron dir="left" />
            </button>
            {selectedDate !== today && (
              <button type="button" onClick={() => setSelectedDate(today)} className="cal-link-btn px-1">
                Today
              </button>
            )}
            <button
              type="button"
              className={navBtn}
              onClick={() => {
                const next = shiftDay(weekStart, 7);
                setSelectedDate(next > today ? today : next);
              }}
              disabled={nextWeekDisabled}
              aria-label="Next week"
            >
              <Chevron dir="right" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-7 gap-1.5">
          {days.map((iso) => {
            const list = week[iso] ?? [];
            const future = iso > today;
            const selected = iso === selectedDate;
            return (
              <button
                key={iso}
                type="button"
                disabled={future}
                aria-pressed={selected}
                aria-label={`${heading(iso, today)}, ${list.length} ${list.length === 1 ? "entry" : "entries"}`}
                onClick={() => setSelectedDate(iso)}
                className={[
                  "flex flex-col items-center gap-0.5 rounded-[14px] py-2 transition-colors disabled:cursor-default disabled:opacity-30",
                  selected
                    ? "bg-[var(--ui-primary-bg)] text-[var(--ui-primary-fg)]"
                    : "text-[var(--dx-heading)] hover:bg-[var(--ui-fill)]",
                ].join(" ")}
              >
                <span className={`text-[11px] font-medium uppercase tracking-[0.04em] ${selected ? "opacity-70" : "text-[var(--ui-secondary)]"}`}>
                  {weekdayShort(iso)}
                </span>
                <span className="text-[17px] font-semibold leading-tight tabular-nums">{dayNumber(iso)}</span>
                <span
                  aria-hidden="true"
                  className="mt-0.5 h-[5px] w-[5px] rounded-full"
                  style={{ background: list.length ? "currentColor" : "transparent", opacity: list.length ? 1 : 0 }}
                />
              </button>
            );
          })}
        </div>
      </section>

      {/* Quick check-in */}
      <form onSubmit={handleSubmit} className="ui-card relative z-10 shrink-0 space-y-3 p-4 sm:p-5">
        <input
          value={workDescription}
          onChange={(e) => setWorkDescription(e.target.value)}
          maxLength={2000}
          placeholder="What are you working on?"
          aria-label="What are you working on?"
          className="block w-full bg-transparent text-[17px] font-medium text-[var(--dx-heading)] outline-none placeholder:text-[var(--ui-tertiary)]"
        />

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <input
              value={projectName}
              onChange={(e) => {
                setProjectName(e.target.value);
                setSuggestOpen(true);
              }}
              onFocus={() => setSuggestOpen(true)}
              onBlur={() => setSuggestOpen(false)}
              onKeyDown={(e) => e.key === "Escape" && setSuggestOpen(false)}
              maxLength={150}
              autoComplete="off"
              placeholder="Project"
              aria-label="Project name"
              className="h-8 w-[150px] rounded-full bg-[var(--ui-fill-strong)] px-3 text-[13px] font-medium text-[var(--dx-heading)] outline-none placeholder:text-[var(--ui-tertiary)] focus:shadow-[0_0_0_2px_var(--dx-accent)]"
            />
            {suggestOpen && suggestions.length > 0 && (
              <ul className="absolute left-0 top-10 z-20 w-[200px] rounded-[14px] bg-[var(--dx-raised)] p-1 shadow-[inset_0_0_0_0.5px_var(--ui-glass-edge),0_12px_32px_rgba(0,0,0,0.35)]">
                {suggestions.map((p) => (
                  <li key={p}>
                    <button
                      type="button"
                      // Keep focus in the field so the list does not close first.
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setProjectName(p);
                        setSuggestOpen(false);
                      }}
                      className="block w-full truncate rounded-[10px] px-3 py-1.5 text-left text-[13px] text-[var(--dx-heading)] hover:bg-[var(--ui-fill-strong)]"
                    >
                      {p}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {types.map((c) => (
            <span
              key={c}
              className={[
                "inline-flex h-8 items-center rounded-full text-[12px] font-medium transition-colors",
                category === c ? "bg-[var(--ui-fill-strong)] text-[var(--dx-heading)]" : "text-[var(--ui-secondary)] hover:bg-[var(--ui-fill)]",
              ].join(" ")}
            >
              <button
                type="button"
                aria-pressed={category === c}
                onClick={() => setCategory(c)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full pl-3 ${editingTypes && types.length > 1 ? "pr-1" : "pr-3"}`}
              >
                <span className="h-[7px] w-[7px] rounded-full" style={{ background: colorOf(c) }} aria-hidden="true" />
                {c}
              </button>
              {editingTypes && types.length > 1 && (
                <button
                  type="button"
                  onClick={() => removeType(c)}
                  aria-label={`Remove ${c}`}
                  className="mr-1 flex h-5 w-5 items-center justify-center rounded-full text-[14px] leading-none text-[var(--ui-secondary)] hover:bg-[var(--ui-fill-strong)] hover:text-[var(--dx-heading)]"
                >
                  ×
                </button>
              )}
            </span>
          ))}

          {!addingType && types.length < MAX_TYPES && (
            <button
              type="button"
              onClick={() => {
                setEditingTypes(false);
                setAddingType(true);
              }}
              aria-label="Add a work type"
              className="inline-flex h-8 items-center rounded-full px-3 text-[12px] font-medium text-[var(--dx-accent-text)] hover:bg-[var(--ui-fill)]"
            >
              + Type
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              closeNewType();
              setEditingTypes((v) => !v);
            }}
            className="cal-link-btn px-1 text-[12px]"
          >
            {editingTypes ? "Done" : "Edit types"}
          </button>

          <div className="ml-auto flex items-center gap-3">
            <button type="submit" disabled={!canSave} className="ui-btn-primary h-9 px-5 text-[13px]">
              {saving ? "Saving…" : "Check in"}
            </button>
          </div>
        </div>

        {addingType && (
          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--ui-hairline)] pt-3">
            <input
              value={newType}
              onChange={(e) => setNewType(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addType();
                } else if (e.key === "Escape") closeNewType();
              }}
              autoFocus
              maxLength={MAX_TYPE_LENGTH}
              placeholder="New type"
              aria-label="New work type"
              className="h-8 w-[130px] rounded-full bg-[var(--ui-fill-strong)] px-3 text-[12px] font-medium text-[var(--dx-heading)] outline-none placeholder:text-[var(--ui-tertiary)] focus:shadow-[0_0_0_2px_var(--dx-accent)]"
            />
            <ColorSwatches label="Colour for the new type" value={newColor} onPick={setNewColor} />
            <div className="ml-auto flex items-center gap-3">
              <button type="button" onClick={closeNewType} className="cal-link-btn text-[12px]">
                Cancel
              </button>
              <button type="button" onClick={addType} disabled={!newType.trim() || !newColor} className="ui-btn-primary h-8 px-4 text-[12px]">
                {newType.trim() && !newColor ? "Pick a colour" : "Add"}
              </button>
            </div>
          </div>
        )}

        {editingTypes && (
          <div className="flex flex-wrap items-center gap-3 border-t border-[var(--ui-hairline)] pt-3">
            <span className="text-[12px] font-medium text-[var(--ui-secondary)]">Colour for {category}</span>
            <ColorSwatches label={`Colour for ${category}`} value={colorOf(category)} onPick={(c) => setTypeColor(category, c)} />
            <span className="text-[12px] text-[var(--ui-tertiary)]">Select a type above to change another.</span>
          </div>
        )}

        {recentProjects.length > 0 && projectName.trim() === "" && !addingType && !editingTypes && (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-[var(--ui-hairline)] pt-3">
            <span className="mr-1 text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--ui-tertiary)]">Recent</span>
            {recentProjects.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setProjectName(p)}
                className="h-7 max-w-[180px] truncate rounded-full bg-[var(--ui-fill)] px-3 text-[12px] font-medium text-[var(--dx-body)] transition-colors hover:bg-[var(--ui-fill-strong)]"
              >
                {p}
              </button>
            ))}
          </div>
        )}
      </form>

      {/* The day: summary + timeline (scrolls inside) */}
      <section className="ui-card flex min-h-[280px] flex-1 flex-col overflow-hidden lg:min-h-0">
        <header className="flex shrink-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1 px-5 pt-4 pb-3">
          <h2 className="text-[22px] font-bold tracking-[-0.025em]">{heading(selectedDate, today)}</h2>
          <p className="text-[13px] tabular-nums text-[var(--ui-secondary)]">
            {entries.length} {entries.length === 1 ? "entry" : "entries"}
            {projectsToday > 0 && <> · {projectsToday} {projectsToday === 1 ? "project" : "projects"}</>}
          </p>
        </header>

        {error && (
          <p role="alert" className="shrink-0 px-5 pb-2 text-[13px] text-[var(--dx-danger)]">
            {error}
          </p>
        )}

        <div className="cal-scroll min-h-0 flex-1 px-5 pb-4">
          {loading && entries.length === 0 ? (
            <p className="py-6 text-[13px] text-[var(--ui-tertiary)]">Loading…</p>
          ) : entries.length === 0 ? (
            <div className="flex h-full min-h-[140px] flex-col items-center justify-center text-center">
              <p className="text-[15px] font-medium">No check-ins</p>
              <p className="mt-1 text-[13px] text-[var(--ui-secondary)]">
                {selectedDate === today ? "Write a quick note above to log what you’re doing." : "Nothing was logged on this day."}
              </p>
            </div>
          ) : (
            <ol>
              {entries.map((c, i) => (
                <li key={c.id} className="flex gap-3">
                  <time className="w-[58px] shrink-0 pt-[3px] text-right text-[12px] tabular-nums text-[var(--ui-tertiary)]">
                    {timeLabel(c.created_at)}
                  </time>
                  <div className="relative flex w-3 shrink-0 justify-center" aria-hidden="true">
                    {i < entries.length - 1 && <span className="absolute top-[14px] -bottom-[2px] w-px bg-[var(--ui-hairline)]" />}
                    <span className="relative mt-[7px] h-[8px] w-[8px] rounded-full" style={{ background: colorOf(c.category) }} />
                  </div>
                  {editing?.id === c.id ? (
                    <form onSubmit={saveEdit} className="mb-4 min-w-0 flex-1 space-y-2 rounded-[14px] bg-[var(--ui-fill)] p-3">
                      <input
                        autoFocus
                        value={editing.text}
                        onChange={(e) => setEditing({ ...editing, text: e.target.value })}
                        aria-label="What did you work on?"
                        className="ui-input"
                      />
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          value={editing.project}
                          onChange={(e) => setEditing({ ...editing, project: e.target.value })}
                          maxLength={150}
                          aria-label="Project name"
                          className="ui-input !w-[160px]"
                        />
                        <select
                          value={editing.type}
                          onChange={(e) => setEditing({ ...editing, type: e.target.value })}
                          aria-label="Work type"
                          className="ui-input !w-[150px]"
                        >
                          {Array.from(new Set([...types, editing.type])).map((t) => (
                            <option key={t} value={t}>{t}</option>
                          ))}
                        </select>
                        <div className="ml-auto flex items-center gap-3">
                          <button type="button" onClick={() => setEditing(null)} className="cal-link-btn">
                            Cancel
                          </button>
                          <button
                            type="submit"
                            disabled={!editing.text.trim() || !editing.project.trim()}
                            className="ui-btn-primary h-8 px-4 text-[13px]"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    </form>
                  ) : (
                    <div className="min-w-0 flex-1 pb-5">
                      <div className="flex items-baseline justify-between gap-3">
                        <p className="flex flex-wrap items-baseline gap-x-2 text-[14px]">
                          <span className="font-semibold text-[var(--dx-heading)]">{c.project_name}</span>
                          <span className="text-[12px] font-medium" style={{ color: `color-mix(in srgb, ${colorOf(c.category)} 90%, var(--dx-heading))` }}>
                            {c.category}
                          </span>
                        </p>
                        <div className="flex shrink-0 items-center gap-3">
                          {confirmDelete === c.id ? (
                            <>
                              <button type="button" onClick={() => void removeEntry(c.id)} className="cal-link-btn is-danger">
                                Confirm delete
                              </button>
                              <button type="button" onClick={() => setConfirmDelete(null)} className="cal-link-btn">
                                Keep
                              </button>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDelete(null);
                                  setEditing({ id: c.id, project: c.project_name, text: c.work_description, type: c.category });
                                }}
                                className="text-[13px] font-medium text-[var(--ui-secondary)] hover:text-[var(--dx-heading)]"
                              >
                                Edit
                              </button>
                              <button type="button" onClick={() => setConfirmDelete(c.id)} className="text-[13px] font-medium text-[var(--ui-secondary)] hover:text-[var(--dx-danger)]">
                                Delete
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                      <p className="mt-0.5 whitespace-pre-wrap text-[14px] leading-relaxed text-[var(--dx-body)]">{c.work_description}</p>
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
