/**
 * The phone app's floating tab bar: plain words, with the active one in a
 * tinted pill of its own colour (taken from the app icon's palette).
 */
export type TabKey = "today" | "tasks" | "calendar" | "notes" | "more";

const TABS: { key: TabKey; label: string; color: string }[] = [
  { key: "today", label: "Today", color: "#4da3ff" },
  { key: "tasks", label: "Tasks", color: "#30d158" },
  { key: "calendar", label: "Calendar", color: "#ff6961" },
  { key: "notes", label: "Notes", color: "#ffd60a" },
  { key: "more", label: "More", color: "#bf5af2" },
];

export default function TabBar({ active, onSelect }: { active: TabKey; onSelect: (tab: TabKey) => void }) {
  return (
    <nav
      aria-label="Sections"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3"
      style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 10px)" }}
    >
      <ul
        className="pointer-events-auto mx-auto flex max-w-[520px] items-center justify-between rounded-full border border-[var(--ui-hairline)] p-2 shadow-[0_10px_30px_rgba(0,0,0,0.28)] backdrop-blur-2xl"
        style={{ background: "color-mix(in srgb, var(--dx-surface) 82%, transparent)" }}
      >
        {TABS.map(({ key, label, color }) => {
          const isActive = key === active;
          return (
            <li key={key} className="flex min-w-0 justify-center">
              <button
                type="button"
                onClick={() => onSelect(key)}
                aria-current={isActive ? "page" : undefined}
                className={`h-12 rounded-full px-3 text-[14px] leading-none active:scale-[0.94] ${isActive ? "font-bold" : "font-medium"}`}
                style={{
                  color: isActive ? color : "var(--ui-secondary)",
                  background: isActive ? `color-mix(in srgb, ${color} 18%, transparent)` : "transparent",
                  // Yellow text is hard to read on light backgrounds, so deepen it a little.
                  ...(isActive && key === "notes" ? { color: "color-mix(in srgb, #ffd60a 70%, var(--dx-heading))" } : {}),
                  transition: "background-color 220ms ease, color 220ms ease, transform 120ms ease",
                }}
              >
                {label}
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
