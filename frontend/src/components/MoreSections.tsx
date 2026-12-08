/** The Reminders and Help sections of the phone app's More page. */
import { useEffect, useState } from "react";
import { IS_ANDROID } from "../lib/platform";
import { useBackClose } from "../lib/useBackClose";
import { batteryUnrestricted, openAutostartSettings, repeatUntilDone, requestBatteryExemption, setRepeatUntilDone, strictMaker } from "../services/nativeAndroid";
import { remindersAllowed, sendTestReminder } from "../services/reminders";

const row = "flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[15px]";
const heading = "px-1 text-[13px] font-semibold text-[var(--ui-secondary)]";
const SETTINGS_PATH = "Android Settings → Apps → DevTrack → Notifications";

export function RemindersSection() {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [battery, setBattery] = useState<boolean | null>(null);
  const [repeat, setRepeat] = useState<boolean | null>(repeatUntilDone);

  useEffect(() => {
    if (!IS_ANDROID) return;
    let cancelled = false;
    const check = () => {
      remindersAllowed().then((value) => !cancelled && setAllowed(value));
      setBattery(batteryUnrestricted());
    };
    check();
    // The person may come back from Android's settings with a new answer.
    document.addEventListener("visibilitychange", check);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", check);
    };
  }, []);

  async function test() {
    setBusy(true);
    setMessage("");
    try {
      const sent = await sendTestReminder();
      setAllowed(sent);
      setMessage(sent ? "It should arrive in about 5 seconds." : `Notifications are off. Turn them on in ${SETTINGS_PATH}.`);
    } catch {
      setMessage("Couldn’t send the test reminder.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-2">
      <h2 className={heading}>Reminders</h2>
      <div className="ui-card divide-y divide-[var(--ui-hairline)] overflow-hidden">
        <div className={row}>
          <span>Notifications</span>
          <span className={`text-[14px] ${allowed === false ? "text-[#ff9f0a]" : allowed ? "text-[#30d158]" : "text-[var(--ui-secondary)]"}`}>
            {!IS_ANDROID ? "On the phone only" : allowed === null ? "Checking…" : allowed ? "Allowed" : "Off"}
          </span>
        </div>
        {battery !== null && (
          <>
            <div className={row}>
              <span>Runs in background</span>
              <span className={`text-[14px] ${battery ? "text-[#30d158]" : "text-[#ff9f0a]"}`}>{battery ? "Allowed" : "Restricted"}</span>
            </div>
            {!battery && (
              <button type="button" onClick={() => { requestBatteryExemption(); }} className={`${row} font-medium text-[#4da3ff] active:bg-[var(--ui-fill)]`}>
                Allow background use
              </button>
            )}
            {strictMaker() && (
              <button type="button" onClick={() => { openAutostartSettings(); }} className={`${row} font-medium text-[#4da3ff] active:bg-[var(--ui-fill)]`}>
                Open autostart settings
              </button>
            )}
          </>
        )}
        {repeat !== null && (
          <label className={row}>
            <span>
              Repeat until done
              <span className="block text-[13px] text-[var(--ui-secondary)]">Tasks ring again every 10 minutes, up to 5 times</span>
            </span>
            <input
              type="checkbox"
              role="switch"
              checked={repeat}
              onChange={(e) => {
                setRepeatUntilDone(e.target.checked);
                setRepeat(e.target.checked);
              }}
              className="h-5 w-5 shrink-0 accent-[#30d158]"
            />
          </label>
        )}
        <button type="button" disabled={!IS_ANDROID || busy} onClick={() => void test()} className={`${row} font-medium text-[#4da3ff] active:bg-[var(--ui-fill)] disabled:opacity-50`}>
          Send test reminder
        </button>
      </div>
      {battery === false && (
        <p className="px-1 text-[13px] leading-relaxed text-[var(--ui-secondary)]">
          Without this, your phone can hold reminders back until you open DevTrack. On some phones also turn on autostart and keep DevTrack locked in recent apps.
        </p>
      )}
      {message && <p role="status" className="px-1 text-[13px] leading-relaxed text-[var(--ui-secondary)]">{message}</p>}
    </section>
  );
}

const GUIDE: [string, string[]][] = [
  ["Add a task", ["On Today, type in “Add a task for today” and tap Add.", "Or open Tasks, type the name and press Enter."]],
  ["Get a daily reminder", ["Open Tasks and type the name.", "Tap the bell, then turn Repeat on.", "Pick a time, tap Done and press Enter."]],
  ["From a notification", ["Tap Done to tick the task off, or snooze it for 10 minutes or 1 hour.", "Swipe it away to stop it repeating."]],
  ["Tick it off", ["Tap the circle when you’ve done it.", "A repeating task comes back for its next day. You can’t tick that one early."]],
  ["My week", ["Open it from Today to see what you finished, your streaks and what’s coming up."]],
  ["Calendar and Notes", ["Put appointments and birthdays in Calendar, and lists or ideas in Notes."]],
  ["No reminder?", [`Check that notifications are allowed in ${SETTINGS_PATH}.`, "If they arrive late, set DevTrack’s battery use to Unrestricted."]],
  ["Keep your data safe", ["Everything stays on this phone, so export a backup now and then."]],
];

function Guide({ onClose }: { onClose: () => void }) {
  useBackClose(true, onClose);
  return (
    <div role="dialog" aria-modal="true" aria-label="How to use DevTrack" className="dt-sheet fixed inset-0 z-50 flex flex-col bg-[var(--ui-page)]">
      <div className="mx-auto flex w-full max-w-[640px] items-center justify-between gap-3 px-4 pb-3" style={{ paddingTop: "calc(env(safe-area-inset-top) + 12px)" }}>
        <h2 className="text-[22px] font-bold tracking-[-0.02em]">How to use</h2>
        <button type="button" onClick={onClose} className="h-10 text-[15px] font-semibold text-[#4da3ff]">Done</button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto w-full max-w-[640px] space-y-3 px-4" style={{ paddingBottom: "calc(env(safe-area-inset-bottom) + 24px)" }}>
          {GUIDE.map(([title, steps]) => (
            <section key={title} className="ui-card p-4">
              <h3 className="text-[15px] font-semibold">{title}</h3>
              <ul className="mt-1.5 space-y-1.5 text-[14px] leading-relaxed text-[var(--ui-secondary)]">
                {steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

export function HelpSection() {
  const [open, setOpen] = useState(false);
  return (
    <section className="space-y-2">
      <h2 className={heading}>Help</h2>
      <button type="button" onClick={() => setOpen(true)} className={`ui-card ${row} active:bg-[var(--ui-fill)]`}>
        <span>How to use DevTrack</span>
        <span aria-hidden="true" className="text-[20px] text-[var(--ui-tertiary)]">›</span>
      </button>
      {open && <Guide onClose={() => setOpen(false)} />}
    </section>
  );
}
