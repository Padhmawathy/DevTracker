import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import AppIcon from "./components/AppIcon";
import TabBar, { type TabKey } from "./components/TabBar";
import BackupSection from "./components/BackupSection";
import { HelpSection, RemindersSection } from "./components/MoreSections";
import MobileToday from "./pages/MobileToday";
import Tasks from "./pages/Tasks";
import MobileCalendar from "./pages/MobileCalendar";
import Notes from "./pages/Notes";
import { getThemePreference, setThemePreference, type ThemePreference } from "./theme";
import { useSwipeTabs } from "./lib/useSwipeTabs";
import { getDeveloperProfile, updateDeveloperProfile, type DeveloperProfile } from "./services/api";
import "./pages/calendar.css";

type Tab = TabKey;
const TAB_KEYS: Tab[] = ["today", "tasks", "calendar", "notes", "more"];

const TAB_KEY = "devtrack.mobile-tab";

function readTab(): Tab {
  try {
    const saved = localStorage.getItem(TAB_KEY);
    if (TAB_KEYS.includes(saved as Tab)) return saved as Tab;
  } catch {
    // ignore
  }
  return "today";
}

function NameRow() {
  const [profile, setProfile] = useState<DeveloperProfile | null>(null);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<"" | "saved" | "error">("");

  useEffect(() => {
    let cancelled = false;
    getDeveloperProfile()
      .then((p) => {
        if (cancelled) return;
        setProfile(p);
        setName(p.display_name);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  async function save() {
    if (!profile) return;
    const next = name.trim();
    if (next === profile.display_name) return;
    try {
      const saved = await updateDeveloperProfile({ ...profile, display_name: next });
      setProfile(saved);
      setName(saved.display_name);
      setStatus("saved");
      setTimeout(() => setStatus(""), 1800);
    } catch {
      setStatus("error");
    }
  }

  return (
    <label className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2">
      <span className="shrink-0 text-[15px]">Your name</span>
      <span className="flex min-w-0 items-center gap-2">
        {status === "saved" && <span className="text-[12px] text-[#30d158]">Saved</span>}
        {status === "error" && <span className="text-[12px] text-[var(--dx-danger)]">Couldn’t save</span>}
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => void save()}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
          placeholder="Add your name"
          maxLength={60}
          autoComplete="given-name"
          enterKeyHint="done"
          disabled={!profile}
          className="min-w-0 bg-transparent text-right text-[15px] text-[var(--ui-secondary)] outline-none placeholder:text-[var(--ui-tertiary)] focus:text-[var(--dx-heading)]"
        />
      </span>
    </label>
  );
}

function More() {
  const [theme, setTheme] = useState<ThemePreference>(getThemePreference());

  function choose(value: ThemePreference) {
    setTheme(value);
    setThemePreference(value);
  }

  return (
    <div className="cal space-y-6">
      <h1 className="text-[30px] font-bold leading-tight tracking-[-0.03em]">More</h1>

      <section className="ui-card divide-y divide-[var(--ui-hairline)]">
        <NameRow />
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-[15px]">Appearance</span>
          <div className="cal-segmented" role="group" aria-label="Appearance">
            {(["system", "light", "dark"] as ThemePreference[]).map((value) => (
              <button key={value} type="button" aria-pressed={theme === value} onClick={() => choose(value)}>
                {value[0].toUpperCase() + value.slice(1)}
              </button>
            ))}
          </div>
        </div>
      </section>

      <RemindersSection />

      <HelpSection />

      <BackupSection />

      <section className="ui-card p-5 text-center">
        <AppIcon size={56} className="mx-auto drop-shadow-[0_6px_14px_rgba(0,0,0,0.25)]" />
        <p className="mt-3 text-[17px] font-semibold">DevTrack</p>
        <p className="mx-auto mt-3 max-w-[280px] text-[13px] leading-relaxed text-[var(--ui-secondary)]">
          Your tasks, calendar and notes are stored only on this phone. Nothing is sent anywhere.
        </p>
      </section>
    </div>
  );
}

export default function MobileApp() {
  const [tab, setTab] = useState<Tab>(readTab);

  function open(next: Tab) {
    setTab(next);
    try {
      localStorage.setItem(TAB_KEY, next);
    } catch {
      // ignore
    }
    window.scrollTo({ top: 0 });
  }

  const page = useRef<HTMLElement>(null);
  const dragged = useRef(0);
  const leaving = useRef(false);
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const shift = (x: number) => ({ transform: `translateX(${x}px)` });

  /** The section follows the finger, with resistance where there is nowhere to go. */
  function drag(dx: number) {
    const el = page.current;
    if (!el || leaving.current || reducedMotion()) return;
    if (dx === 0) {
      el.style.transform = "";
      if (dragged.current) el.animate([shift(dragged.current), shift(0)], { duration: 220, easing: "ease-out" });
      dragged.current = 0;
      return;
    }
    const blocked = !TAB_KEYS[TAB_KEYS.indexOf(tab) + (dx < 0 ? 1 : -1)];
    dragged.current = blocked ? dx * 0.2 : dx;
    el.style.transform = shift(dragged.current).transform;
  }

  const swipe = useSwipeTabs((step) => {
    if (leaving.current) return;
    const next = TAB_KEYS[TAB_KEYS.indexOf(tab) + step];
    if (!next) return drag(0);
    const el = page.current;
    if (!el || reducedMotion()) return open(next);
    const width = window.innerWidth;
    // Carry the old section off from under the finger, then bring the next one in behind it.
    const leave = el.animate([shift(dragged.current), shift(-step * width)], { duration: 140, easing: "ease-in", fill: "forwards" });
    el.style.transform = "";
    dragged.current = 0;
    leaving.current = true;
    leave.onfinish = () => {
      leaving.current = false;
      // A section that slides in whole shouldn't also have its cards rising.
      el.dataset.swiped = "";
      flushSync(() => open(next));
      leave.cancel();
      el.animate([shift(step * width), shift(0)], { duration: 280, easing: "cubic-bezier(0.22, 1, 0.36, 1)" });
    };
  }, drag);

  return (
    <div className="dt-swipe min-h-screen overflow-x-clip text-[var(--dx-heading)]" {...swipe}>
      <main
        ref={page}
        className="mx-auto w-full max-w-[640px] px-4"
        style={{
          paddingTop: "calc(env(safe-area-inset-top) + 16px)",
          paddingBottom: "calc(env(safe-area-inset-bottom) + 116px)",
        }}
      >
        {tab === "today" && <MobileToday onOpen={open} />}
        {tab === "tasks" && (
          <>
            <h1 className="mb-4 text-[30px] font-bold leading-tight tracking-[-0.03em]">Tasks</h1>
            <Tasks />
          </>
        )}
        {tab === "calendar" && <MobileCalendar />}
        {tab === "notes" && <Notes />}
        {tab === "more" && <More />}
      </main>

      {/* Keeps scrolled content from showing behind the phone's clock and icons. */}
      <div
        aria-hidden="true"
        className="fixed inset-x-0 top-0 z-30"
        style={{ height: "env(safe-area-inset-top)", background: "var(--ui-page)" }}
      />

      <TabBar
        active={tab}
        onSelect={(next) => {
          delete page.current?.dataset.swiped;
          open(next);
        }}
      />
    </div>
  );
}
