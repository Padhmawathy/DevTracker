/**
 * Schedules task and event reminders as Android notifications.
 * Every sync cancels the reminders DevTrack scheduled before and schedules the
 * current plan, so edits, deletes and completed tasks are always reflected.
 */
import { IS_ANDROID } from "../lib/platform";
import { staleReminders } from "../lib/staleReminders";
import type { StoreData } from "./localStore";
import { replaceNativePlan, ringNativeAt } from "./nativeAndroid";
import { isOurReminderId, liveReminders, planReminders } from "./reminderPlan";

const CHANNEL_ID = "reminders";
let channelReady = false;
let running: Promise<void> = Promise.resolve();

/**
 * Asks Android directly whether notifications are allowed. The plugin's
 * isPermissionGranted() answers from a browser-style copy taken when the page
 * loaded, which goes stale (and can read "denied" before the first prompt), so
 * it is not trusted here.
 */
async function permissionGranted(): Promise<boolean> {
  const { invoke } = await import("@tauri-apps/api/core");
  return (await invoke<boolean | null>("plugin:notification|is_permission_granted")) === true;
}

/** Asks for notification permission (shown once by Android). Returns whether granted. */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (!IS_ANDROID) return true;
  try {
    if (await permissionGranted()) return true;
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("plugin:notification|request_permission");
    return await permissionGranted();
  } catch (err) {
    console.warn("[DevTrack] notification permission check failed", err);
    return false;
  }
}

async function ensureChannel(): Promise<void> {
  const n = await import("@tauri-apps/plugin-notification");
  if (!channelReady) {
    await n.createChannel({
      id: CHANNEL_ID,
      name: "Reminders",
      description: "Task and event reminders",
      importance: n.Importance.High,
      visibility: n.Visibility.Private,
      vibration: true,
    });
    channelReady = true;
  }
}

/** Whether Android currently lets DevTrack show notifications. */
export async function remindersAllowed(): Promise<boolean> {
  try {
    return await permissionGranted();
  } catch {
    return false;
  }
}

/** Below the ids the planner owns, so a refresh of reminders never cancels it. */
const TEST_ID = 999;

/** Schedules a reminder a few seconds from now, the same way real ones are. False if not allowed. */
export async function sendTestReminder(): Promise<boolean> {
  if (!(await ensureNotificationPermission())) return false;
  await ensureChannel();
  if (ringNativeAt(TEST_ID, Date.now() + 5000, "Test reminder", "Reminders are working.")) return true;
  const { Schedule } = await import("@tauri-apps/plugin-notification");
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("plugin:notification|notify", {
    options: {
      id: TEST_ID,
      channelId: CHANNEL_ID,
      title: "Test reminder",
      body: "Reminders are working.",
      schedule: Schedule.at(new Date(Date.now() + 5000), false, true),
    },
  });
  return true;
}

async function sync(data: StoreData): Promise<void> {
  const n = await import("@tauri-apps/plugin-notification");
  if (!(await permissionGranted())) return;
  await ensureChannel();

  // Older notifications of a repeating task only pile up: keep one.
  try {
    const stale = staleReminders(await n.active());
    // An empty list would clear every notification, so only call with something to remove.
    if (stale.length) await n.removeActive(stale.map(({ id, tag }) => ({ id, tag: tag ?? undefined })));
  } catch (err) {
    console.warn("[DevTrack] could not tidy notifications", err);
  }

  const ours = (await n.pending()).map((p) => p.id).filter(isOurReminderId);
  if (ours.length) await n.cancel(ours);

  const plan = planReminders(data, new Date());
  // Preferred: alarm-clock alarms, which fire on the second and survive phone battery managers.
  if (replaceNativePlan(plan.map((r) => ({ ...r, at: r.at.getTime() })), liveReminders(data))) return;

  // Fallback (a build without the helper): the notification plugin's alarms. Sent
  // through the plugin command (not sendNotification) so a failure is reported
  // here instead of vanishing as an unhandled rejection.
  const { invoke } = await import("@tauri-apps/api/core");
  for (const r of plan) {
    try {
      await invoke("plugin:notification|notify", {
        options: {
          id: r.id,
          channelId: CHANNEL_ID,
          title: r.title,
          body: r.body,
          schedule: n.Schedule.at(r.at, false, true),
        },
      });
    } catch (err) {
      console.warn("[DevTrack] could not schedule reminder", r.id, err);
    }
  }
}

/** Refreshes scheduled reminders from the given data (Android only, never throws). */
export function syncReminders(data: StoreData): void {
  if (!IS_ANDROID) return;
  const snapshot = structuredClone(data);
  running = running
    .then(() => sync(snapshot))
    .catch((err) => console.warn("[DevTrack] reminder sync failed", err));
}
