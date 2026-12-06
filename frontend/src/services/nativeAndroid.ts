/**
 * The phone's background-reminder helper (frontend/src-tauri/android-extra).
 * Phone makers' battery managers hold back or delete the alarms of a closed
 * app, so DevTrack asks Android to leave it alone. Everything here is a no-op
 * off the phone, or in a build without the helper.
 */
import { IS_ANDROID } from "../lib/platform";

interface Bridge {
  maker(): string;
  batteryUnrestricted(): boolean;
  requestBatteryExemption(): boolean;
  openAutostartSettings(): boolean;
  openAppSettings(): boolean;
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
