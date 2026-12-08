package com.padhmawathy.devtrack

import android.app.Activity
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.webkit.JavascriptInterface
import org.json.JSONObject
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Lets the app ask Android to keep its reminders running in the background.
 * Without this, phone makers' battery managers (Vivo/iQOO, Xiaomi, Oppo, ...)
 * hold back or delete the alarms of an app that is not open.
 * Exposed to the page as window.DevTrackNative.
 */
class DevTrackNative(private val activity: Activity) {
    private val pkg: String get() = activity.packageName

    @JavascriptInterface
    fun maker(): String = Build.MANUFACTURER.lowercase()

    /** True when Android lets DevTrack run without battery restrictions. */
    @JavascriptInterface
    fun batteryUnrestricted(): Boolean {
        val pm = activity.getSystemService(Context.POWER_SERVICE) as PowerManager
        return pm.isIgnoringBatteryOptimizations(pkg)
    }

    /** Shows Android's own "Allow DevTrack to run in the background?" dialog. */
    @JavascriptInterface
    fun requestBatteryExemption(): Boolean {
        val direct = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$pkg"))
        val list = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)
        return launch(direct) || launch(list) || openAppSettings()
    }

    /** The phone maker's "autostart / background activity" screen, else DevTrack's app info. */
    @JavascriptInterface
    fun openAutostartSettings(): Boolean {
        val screens = listOf(
            "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
            "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
            "com.iqoo.secure" to "com.iqoo.secure.safeguard.PurviewTabActivity",
            "com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.startupapp.StartupAppListActivity",
            "com.oplus.safecenter" to "com.oplus.safecenter.startupapp.StartupAppListActivity",
            "com.oneplus.security" to "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.samsung.android.lool" to "com.samsung.android.sm.ui.battery.BatteryActivity",
        )
        for ((p, c) in screens) {
            if (launch(Intent().setComponent(ComponentName(p, c)))) return true
        }
        return openAppSettings()
    }

    @JavascriptInterface
    fun openAppSettings(): Boolean =
        launch(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$pkg")))

    /**
     * Replaces every planned reminder with the given plan, as alarm-clock alarms.
     * `json` is {"alarms":[{"id":n,"at":epochMillis,"title":"..","body":"..","key":"task:5",
     * "stamp":"..","canDone":bool}, ...],"live":{"task:5":"stamp", ...}}. False if it could not be set.
     */
    @JavascriptInterface
    fun replacePlan(json: String): Boolean = try {
        val root = JSONObject(json)
        val arr = root.getJSONArray("alarms")
        val plan = (0 until arr.length()).map { DevTrackAlarms.Alarm.fromJson(arr.getJSONObject(it)) }
        val liveJson = root.getJSONObject("live")
        val live = liveJson.keys().asSequence().associateWith { liveJson.getString(it) }
        DevTrackAlarms.replacePlan(activity.applicationContext, plan, live)
        true
    } catch (_: Exception) {
        false
    }

    /** A single reminder (the test button), left alone when the plan is replaced. */
    @JavascriptInterface
    fun ringAt(id: Int, atMillis: Long, title: String, body: String): Boolean = try {
        DevTrackAlarms.ringAt(activity.applicationContext, DevTrackAlarms.Alarm(id, atMillis, title, body, "test"))
        true
    } catch (_: Exception) {
        false
    }

    /** "Done" taps not yet saved, as [{"taskId":n,"stamp":"..","at":epochMillis}, ...]. */
    @JavascriptInterface
    fun doneTaps(): String = DevTrackAlarms.doneTaps(activity.applicationContext)

    @JavascriptInterface
    fun clearDoneTaps(json: String) = DevTrackAlarms.clearDoneTaps(activity.applicationContext, json)

    @JavascriptInterface
    fun repeatUntilDone(): Boolean = DevTrackAlarms.repeatUntilDone(activity.applicationContext)

    @JavascriptInterface
    fun setRepeatUntilDone(on: Boolean) = DevTrackAlarms.setRepeatUntilDone(activity.applicationContext, on)

    /** Opens a screen; false if this phone has no such screen. Runs on the UI thread and waits. */
    private fun launch(intent: Intent): Boolean {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        var opened = false
        val done = CountDownLatch(1)
        activity.runOnUiThread {
            try {
                activity.startActivity(intent)
                opened = true
            } catch (_: Exception) {
                // ActivityNotFoundException, or a screen the phone does not let apps open.
            } finally {
                done.countDown()
            }
        }
        done.await(2, TimeUnit.SECONDS)
        return opened
    }
}
