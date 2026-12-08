/**
 * The phone's background-reminder helper (frontend/src-tauri/android-extra).
 * Phone makers' battery managers hold back or delete the alarms of a closed
 * app, so DevTrack asks Android to leave it alone. Everything here is a no-op
 * off the phone, or in a build without the helper.
 */
import { IS_ANDROID } from "../lib/platform";
import type { DoneTap } from "./reminderActions";

interface Bridge {
  maker(): string;
  batteryUnrestricted(): boolean;
  requestBatteryExemption(): boolean;
  openAutostartSettings(): boolean;
  openAppSettings(): boolean;
  replacePlan?(json: string): boolean;
  doneTaps?(): string;
  clearDoneTaps?(json: string): void;
  repeatUntilDone?(): boolean;
  setRepeatUntilDone?(on: boolean): void;
  ringAt?(id: number, atMillis: number, title: string, body: string): boolean;
}

function bridge(): Bridge | null {
  if (!IS_ANDROID) return null;
  return (window as unknown as { DevTrackNative?: Bridge }).DevTrackNative ?? null;
}

/** null when it cannot be told (not on the phone, or an older build). */
export function batteryUnrestricted(): boolean | null {
  try {
    return bridge()?.batteryUnrestricted() ?? null;
  } catch {
    return null;
  }
}

export interface NativeAlarm {
  id: number;
  at: number;
  title: string;
  body: string;
  key: string;
  stamp: string;
  canDone: boolean;
}

/** "Done" buttons tapped on notifications and not yet applied to the data. */
export function doneTaps(): DoneTap[] {
  try {
    const text = bridge()?.doneTaps?.();
    return text ? (JSON.parse(text) as DoneTap[]) : [];
  } catch {
    return [];
  }
}

/** Forgets taps once they are saved. */
export function clearDoneTaps(taps: DoneTap[]): void {
  try {
    bridge()?.clearDoneTaps?.(JSON.stringify(taps));
  } catch {
    // They are ignored next time, as their tasks are already done.
  }
}

/** Whether task reminders ring again until acted on; null if this build can't. */
export function repeatUntilDone(): boolean | null {
  try {
    return bridge()?.repeatUntilDone?.() ?? null;
  } catch {
    return null;
  }
}

export function setRepeatUntilDone(on: boolean): void {
  try {
    bridge()?.setRepeatUntilDone?.(on);
  } catch {
    // The switch then shows the old value on the next visit.
  }
}

/**
 * Sets reminders as alarm-clock alarms, which Android fires on the second even
 * when the phone is idle. False when this build has no such helper (the caller
 * then schedules them through the notification plugin instead).
 */
export function replaceNativePlan(alarms: NativeAlarm[], live: Record<string, string>): boolean {
  try {
    const b = bridge();
    return typeof b?.replacePlan === "function" ? b.replacePlan(JSON.stringify({ alarms, live })) : false;
  } catch {
    return false;
  }
}

/** One reminder that a plan refresh leaves alone (the test button). False if unsupported. */
export function ringNativeAt(id: number, at: number, title: string, body: string): boolean {
  try {
    const b = bridge();
    return typeof b?.ringAt === "function" ? b.ringAt(id, at, title, body) : false;
  } catch {
    return false;
  }
}

/** Makers whose battery managers are known to delete the alarms of a closed app. */
const STRICT = ["vivo", "iqoo", "xiaomi", "redmi", "poco", "oppo", "realme", "oneplus", "huawei", "honor", "samsung", "tecno", "infinix"];

export function strictMaker(): boolean {
  try {
    const maker = bridge()?.maker() ?? "";
    return STRICT.some((m) => maker.includes(m));
  } catch {
    return false;
  }
}

export function requestBatteryExemption(): boolean {
  try {
    return bridge()?.requestBatteryExemption() ?? false;
  } catch {
    return false;
  }
}

export function openAutostartSettings(): boolean {
  try {
    return bridge()?.openAutostartSettings() ?? false;
  } catch {
    return false;
  }
}

const ASKED_KEY = "devtrack.battery-asked";

/**
 * Called when someone sets a reminder: shows Android's "allow background use"
 * dialog once, if it is still needed.
 */
export function askBatteryOnce(): void {
  try {
    if (batteryUnrestricted() !== false) return;
    if (localStorage.getItem(ASKED_KEY)) return;
    localStorage.setItem(ASKED_KEY, "1");
    requestBatteryExemption();
  } catch {
    // Not worth interrupting a reminder over.
  }
}
