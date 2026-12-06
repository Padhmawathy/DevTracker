package com.padhmawathy.devtrack

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import org.json.JSONArray
import org.json.JSONObject

/**
 * Reminders scheduled as Android "alarm clock" alarms (what the Clock app uses).
 * Unlike the notification plugin's alarms, Android fires these on the second, even
 * in Doze, and phone makers' battery managers leave them alone.
 *
 * Every pending reminder is also kept in SharedPreferences so it can be set again
 * after a restart or an app update.
 */
object DevTrackAlarms {
    private const val PREFS = "devtrack_alarms"
    private const val KEY = "pending"
    private const val CHANNEL = "reminders"

    /** Ids at or above this belong to the planner; lower ones (the test reminder) are left alone. */
    const val PLANNED_MIN_ID = 1_000_000

    class Alarm(val id: Int, val at: Long, val title: String, val body: String)

    private fun alarmManager(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    private fun operation(context: Context, a: Alarm): PendingIntent {
        val intent = Intent(context, DevTrackAlarmReceiver::class.java)
            .putExtra("id", a.id).putExtra("title", a.title).putExtra("body", a.body)
        return PendingIntent.getBroadcast(context, a.id, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun openApp(context: Context): PendingIntent? {
        val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return null
        return PendingIntent.getActivity(context, 0, launch, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun set(context: Context, a: Alarm) {
        val info = AlarmManager.AlarmClockInfo(a.at, openApp(context))
        alarmManager(context).setAlarmClock(info, operation(context, a))
    }

    private fun cancel(context: Context, a: Alarm) {
        val pi = operation(context, a)
        alarmManager(context).cancel(pi)
        pi.cancel()
    }

    private fun load(context: Context): List<Alarm> {
        val text = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return emptyList()
        return try {
            val arr = JSONArray(text)
            (0 until arr.length()).map {
                val o = arr.getJSONObject(it)
                Alarm(o.getInt("id"), o.getLong("at"), o.getString("title"), o.getString("body"))
            }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun save(context: Context, alarms: List<Alarm>) {
        val arr = JSONArray()
        alarms.forEach {
            arr.put(JSONObject().put("id", it.id).put("at", it.at).put("title", it.title).put("body", it.body))
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, arr.toString()).apply()
    }

    /** Replaces every planned reminder with `plan`; other alarms (the test one) stay. */
    @Synchronized
    fun replacePlan(context: Context, plan: List<Alarm>) {
        val now = System.currentTimeMillis()
        val old = load(context)
        old.filter { it.id >= PLANNED_MIN_ID }.forEach { cancel(context, it) }
        val fresh = plan.filter { it.at > now }
        fresh.forEach { set(context, it) }
        save(context, old.filter { it.id < PLANNED_MIN_ID && it.at > now } + fresh)
    }

    /** One extra alarm that replace-plan does not touch: the "Send test reminder" button. */
    @Synchronized
    fun ringAt(context: Context, a: Alarm) {
        val keep = load(context).filter { it.id != a.id }
        set(context, a)
        save(context, keep + a)
    }

    /** Sets saved reminders again after a restart or an update; drops the ones already past. */
    @Synchronized
    fun restore(context: Context) {
        val now = System.currentTimeMillis()
        val live = load(context).filter { it.at > now }
        live.forEach { set(context, it) }
        save(context, live)
    }

    @Synchronized
    fun forget(context: Context, id: Int) {
        save(context, load(context).filter { it.id != id })
    }

    fun show(context: Context, id: Int, title: String, body: String, at: Long) {
        val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (!nm.areNotificationsEnabled()) return
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CHANNEL) == null) {
            val ch = NotificationChannel(CHANNEL, "Reminders", NotificationManager.IMPORTANCE_HIGH)
            ch.description = "Task and event reminders"
            ch.enableVibration(true)
            nm.createNotificationChannel(ch)
        }
        val icon = context.resources.getIdentifier("ic_transparent", "drawable", context.packageName)
            .takeIf { it != 0 } ?: android.R.drawable.ic_popup_reminder
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) Notification.Builder(context, CHANNEL)
        else Notification.Builder(context).setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL)
        val n = builder
            .setSmallIcon(icon)
            .setContentTitle(title)
            .setContentText(body)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setWhen(at)
            .setAutoCancel(true)
            .setContentIntent(openApp(context))
            .build()
        nm.notify(id, n)
    }
}

/** Rings when an alarm-clock reminder is due. */
class DevTrackAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getIntExtra("id", 0)
        DevTrackAlarms.show(
            context, id,
            intent.getStringExtra("title") ?: "Reminder",
            intent.getStringExtra("body") ?: "",
            System.currentTimeMillis(),
        )
        DevTrackAlarms.forget(context, id)
    }
}

/** Sets the saved reminders again after a restart or an app update. */
class DevTrackBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        DevTrackAlarms.restore(context)
    }
}
