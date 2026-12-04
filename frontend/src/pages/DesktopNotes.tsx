import { useEffect, useMemo, useRef, useState } from "react";
import { getNotes, type Note } from "../services/api";
import { Editor, EMPTY, heading, when, type Draft } from "./Notes";
import "./calendar.css";

/** Notes on desktop: the list on the left, the open note beside it. */
export default function DesktopNotes() {
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  // `session` changes when another note is opened, not when a new one gets its id.
  const [open, setOpen] = useState<{ session: number; id: number | null; initial: Draft } | null>(null);
  const sessions = useRef(0);

  useEffect(() => {
    let cancelled = false;
    getNotes()
      .then((list) => {
        if (!cancelled) {
          setNotes(list);
          setError("");
        }
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = notes ?? [];
    return q ? list.filter((n) => `${n.title}\n${n.body}`.toLowerCase().includes(q)) : list;
  }, [notes, query]);

  function show(initial: Draft) {
    setOpen({ session: ++sessions.current, id: initial.id, initial });
  }

  function saved(session: number, id: number) {
    setOpen((o) => (o && o.session === session ? { ...o, id } : o));
    setRefreshKey((k) => k + 1);
  }

  return (
    // One sheet: a narrow list and the page you are writing on.
    <div className="ui-card flex flex-col overflow-hidden !p-0 md:h-full md:flex-row">
      <aside className="flex max-h-[300px] min-h-0 shrink-0 flex-col border-b border-[var(--ui-hairline)] md:max-h-none md:w-[240px] md:border-b-0 md:border-r lg:w-[260px]">
        <div className="flex h-12 shrink-0 items-center gap-1 pl-4 pr-2">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search"
            aria-label="Search notes"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[var(--ui-tertiary)]"
          />
          <button
            type="button"
            onClick={() => show(EMPTY)}
            aria-label="New note"
            title="New note"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[var(--dx-heading)] hover:bg-[var(--ui-fill)]"
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
          </button>
        </div>

        {error && <p role="alert" className="px-4 pb-2 text-[13px] text-[var(--dx-danger)]">{error}</p>}

        <ul className="min-h-0 flex-1 space-y-px overflow-y-auto px-2 pb-2">
          {filtered.map((n) => (
            <li key={n.id}>
              <button
                type="button"
                onClick={() => {
                  if (open?.id !== n.id) show({ id: n.id, title: n.title, body: n.body, pinned: n.pinned, color: n.color });
                }}
                aria-current={open?.id === n.id || undefined}
                className={`flex w-full items-center gap-2 rounded-[8px] px-2 py-2 text-left ${open?.id === n.id ? "bg-[var(--ui-fill-strong)]" : "hover:bg-[var(--ui-fill)]"}`}
              >
                <span className="min-w-0 flex-1 truncate text-[13px]">{heading(n)}</span>
                <span className="shrink-0 text-[11px] tabular-nums text-[var(--ui-tertiary)]">
                  {n.pinned ? "Pinned" : when(n.updated_at)}
                </span>
              </button>
            </li>
          ))}
          {notes !== null && notes.length > 0 && filtered.length === 0 && (
            <li className="px-2 py-4 text-[13px] text-[var(--ui-tertiary)]">No matches</li>
          )}
        </ul>
      </aside>

      <div className="flex min-h-[420px] min-w-0 flex-1 flex-col md:min-h-0">
        {open ? (
          <Editor
            key={open.session}
            pane
            initial={open.initial}
            onSaved={(id) => saved(open.session, id)}
            onClose={() => {
              setOpen(null);
              setRefreshKey((k) => k + 1);
            }}
          />
        ) : (
          <button
            type="button"
            onClick={() => show(EMPTY)}
            className="flex-1 text-[14px] text-[var(--ui-tertiary)] hover:text-[var(--dx-heading)]"
          >
            {notes?.length === 0 ? "Write your first note" : "New note"}
          </button>
        )}
      </div>
    </div>
  );
}
