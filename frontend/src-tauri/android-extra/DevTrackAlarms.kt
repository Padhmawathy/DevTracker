package com.padhmawathy.devtrack

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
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
 *
 * Notifications carry Done and Snooze buttons. A snooze, or a repeat of an
 * ignored reminder, is a "follow-up": one per task or event, stored apart from
 * the plan so that refreshing the plan does not lose it.
 */
object DevTrackAlarms {
    private const val PREFS = "devtrack_alarms"
    private const val KEY = "pending"
    private const val FOLLOW = "followups"
    private const val DONE = "done_taps"
    private const val REPEAT = "repeat_until_done"
    private const val RANG = "rang_days"
    private const val CHANNEL = "reminders"

    /** Ids at or above this belong to the planner; lower ones (the test reminder) are left alone. */
    const val PLANNED_MIN_ID = 1_000_000

    /** How often, and how many times, an ignored task reminder rings again. */
    private const val REPEAT_MINUTES = 10
    private const val MAX_REPEATS = 5

    /**
     * `key` is "task:5", "event:3" or "test". `repeat` counts the rings after the
     * first one; a snooze is a follow-up with `repeat` 0.
     */
    data class Alarm(
        val id: Int,
        val at: Long,
        val title: String,
        val body: String,
        val key: String = "",
        val stamp: String = "",
        val canDone: Boolean = false,
        val repeat: Int = 0,
    ) {
        fun toJson(): JSONObject = JSONObject()
            .put("id", id).put("at", at).put("title", title).put("body", body)
            .put("key", key).put("stamp", stamp).put("canDone", canDone).put("repeat", repeat)

        fun putInto(intent: Intent): Intent = intent.putExtra("alarm", toJson().toString())

        companion object {
            /** Reads saved alarms too, including ones from before the buttons existed. */
            fun fromJson(o: JSONObject) = Alarm(
                o.getInt("id"), o.getLong("at"), o.getString("title"), o.getString("body"),
                o.optString("key"), o.optString("stamp"), o.optBoolean("canDone"), o.optInt("repeat"),
            )

            fun from(intent: Intent): Alarm? = try {
                intent.getStringExtra("alarm")?.let { fromJson(JSONObject(it)) }
            } catch (_: Exception) {
                null
            }
        }
    }

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun notifications(context: Context) =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

    private fun alarmManager(context: Context) = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    private fun operation(context: Context, a: Alarm): PendingIntent {
        val intent = a.putInto(Intent(context, DevTrackAlarmReceiver::class.java))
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

    private fun load(context: Context, name: String = KEY): List<Alarm> {
        val text = prefs(context).getString(name, null) ?: return emptyList()
        return try {
            val arr = JSONArray(text)
            (0 until arr.length()).map { Alarm.fromJson(arr.getJSONObject(it)) }
        } catch (_: Exception) {
            emptyList()
        }
    }

    private fun save(context: Context, alarms: List<Alarm>, name: String = KEY) {
        val arr = JSONArray()
        alarms.forEach { arr.put(it.toJson()) }
        prefs(context).edit().putString(name, arr.toString()).apply()
    }

    /** The key is part of the intent's data, so each follow-up is its own alarm. */
    private fun followOperation(context: Context, a: Alarm): PendingIntent {
        val intent = a.putInto(Intent(context, DevTrackAlarmReceiver::class.java))
            .setData(Uri.parse("devtrack://follow/${a.key}"))
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    private fun setFollowUp(context: Context, a: Alarm) {
        alarmManager(context).setAlarmClock(AlarmManager.AlarmClockInfo(a.at, openApp(context)), followOperation(context, a))
    }

    private fun dropFollowUps(context: Context, drop: (Alarm) -> Boolean) {
        val (gone, keep) = load(context, FOLLOW).partition(drop)
        if (gone.isEmpty()) return
        gone.forEach { alarmManager(context).cancel(followOperation(context, it)) }
        save(context, keep, FOLLOW)
    }

    private fun followUp(context: Context, a: Alarm) {
        dropFollowUps(context) { it.key == a.key }
        setFollowUp(context, a)
        save(context, load(context, FOLLOW) + a, FOLLOW)
    }

    /**
     * Task reminders are per day: once a task has rung and was not finished, its
     * reminders on later days stay silent. `rang` maps "task:5|<setting>" to the
     * day it rang; finishing or re-timing the task changes the setting, which
     * clears the entry (see replacePlan), and a "Done" tap clears it at once.
     */
    private fun rangDays(context: Context): JSONObject = try {
        JSONObject(prefs(context).getString(RANG, null) ?: "{}")
    } catch (_: Exception) {
        JSONObject()
    }

    private fun mark(a: Alarm) = "${a.key}|${a.stamp}"

    private fun dayOf(millis: Long): String =
        java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date(millis))

    /** True if this task already rang on an earlier day and is still not done. */
    private fun missedEarlierDay(context: Context, a: Alarm): Boolean {
        if (!a.key.startsWith("task:") || a.stamp.isEmpty()) return false
        val days = rangDays(context)
        val today = dayOf(a.at)
        val before = days.optString(mark(a), "")
        if (before.isEmpty()) {
            days.put(mark(a), today)
            prefs(context).edit().putString(RANG, days.toString()).apply()
            return false
        }
        return before < today
    }

    /** A reminder is due: show it and, if asked to, set it to ring again. */
    @Synchronized
    fun ring(context: Context, a: Alarm, followed: Boolean) {
        if (followed) save(context, load(context, FOLLOW).filter { it.key != a.key }, FOLLOW)
        else {
            forget(context, a.id)
            // An earlier day's reminder went unanswered: do not nag on following days.
            if (missedEarlierDay(context, a)) return
        }
        show(context, a)
        if (repeatUntilDone(context) && a.key.startsWith("task:") && a.repeat < MAX_REPEATS) {
            val next = System.currentTimeMillis() + REPEAT_MINUTES * 60_000L
            followUp(context, a.copy(at = next, repeat = a.repeat + 1))
        }
    }

    /** Takes the notification away and rings it again in `minutes`. */
    @Synchronized
    fun snooze(context: Context, a: Alarm, minutes: Int) {
        notifications(context).cancel(a.id)
        followUp(context, a.copy(at = System.currentTimeMillis() + minutes * 60_000L, repeat = 0))
    }

    /** The data belongs to the app, so a "Done" tap is kept until the app saves it. */
    @Synchronized
    fun done(context: Context, a: Alarm) {
        notifications(context).cancel(a.id)
        dropFollowUps(context) { it.key == a.key }
        val days = rangDays(context)
        if (days.remove(mark(a)) != null) prefs(context).edit().putString(RANG, days.toString()).apply()
        val taskId = a.key.removePrefix("task:").toIntOrNull() ?: return
        val taps = JSONArray(doneTaps(context))
        taps.put(JSONObject().put("taskId", taskId).put("stamp", a.stamp).put("at", System.currentTimeMillis()))
        prefs(context).edit().putString(DONE, taps.toString()).apply()
    }

    /** The notification was swiped away: stop ringing about it. */
    @Synchronized
    fun dismissed(context: Context, a: Alarm) {
        dropFollowUps(context) { it.key == a.key }
    }

    @Synchronized
    fun stopRepeats(context: Context) {
        dropFollowUps(context) { it.repeat > 0 }
    }

    @Synchronized
    fun doneTaps(context: Context): String = prefs(context).getString(DONE, null) ?: "[]"

    /** Removes the saved taps, leaving any made since they were read. */
    @Synchronized
    fun clearDoneTaps(context: Context, json: String) {
        fun name(o: JSONObject) = "${o.getInt("taskId")}@${o.getLong("at")}"
        val saved = JSONArray(json)
        val applied = (0 until saved.length()).map { name(saved.getJSONObject(it)) }.toSet()
        val all = JSONArray(doneTaps(context))
        val left = JSONArray()
        for (i in 0 until all.length()) {
            val o = all.getJSONObject(i)
            if (name(o) !in applied) left.put(o)
        }
        prefs(context).edit().putString(DONE, left.toString()).apply()
    }

    fun repeatUntilDone(context: Context): Boolean = prefs(context).getBoolean(REPEAT, false)

    @Synchronized
    fun setRepeatUntilDone(context: Context, on: Boolean) {
        prefs(context).edit().putBoolean(REPEAT, on).apply()
        if (!on) stopRepeats(context)
    }

    /**
     * Replaces every planned reminder with `plan`; other alarms (the test one) stay.
     * `wanted` maps every task and event still wanting reminders to its stamp.
     */
    @Synchronized
    fun replacePlan(context: Context, plan: List<Alarm>, wanted: Map<String, String>) {
        // Ticked off, deleted or re-timed in the app: forget its snooze.
        dropFollowUps(context) { it.key != "test" && wanted[it.key] != it.stamp }
        // Finished, deleted or re-timed tasks start fresh.
        val days = rangDays(context)
        val stale = days.keys().asSequence().filter { m ->
            val key = m.substringBefore('|')
            wanted[key] != m.substringAfter('|')
        }.toList()
        if (stale.isNotEmpty()) {
            stale.forEach { days.remove(it) }
            prefs(context).edit().putString(RANG, days.toString()).apply()
        }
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
        // A snooze that ran out while the phone was off rings now.
        val follow = load(context, FOLLOW).filter { it.repeat == 0 || it.at > now }
        follow.forEach { setFollowUp(context, it) }
        save(context, follow, FOLLOW)
    }

    @Synchronized
    fun forget(context: Context, id: Int) {
        save(context, load(context).filter { it.id != id })
    }

    private fun action(context: Context, a: Alarm, name: String): PendingIntent {
        val intent = a.putInto(Intent(context, DevTrackActionReceiver::class.java))
            .setAction(name)
            .setData(Uri.parse("devtrack://notification/${a.id}"))
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }

    @Suppress("DEPRECATION")
    private fun button(context: Context, a: Alarm, icon: Int, label: String, name: String): Notification.Action =
        Notification.Action.Builder(icon, label, action(context, a, name)).build()

    private fun show(context: Context, a: Alarm) {
        val nm = notifications(context)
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
        builder
            .setSmallIcon(icon)
            .setContentTitle(a.title)
            .setContentText(a.body)
            .setCategory(Notification.CATEGORY_REMINDER)
            .setVisibility(Notification.VISIBILITY_PRIVATE)
            .setWhen(System.currentTimeMillis())
            .setAutoCancel(true)
            .setContentIntent(openApp(context))
        // Reminders saved by an older version have no key, so no buttons.
        if (a.key.isNotEmpty()) {
            if (a.canDone) builder.addAction(button(context, a, icon, "Done", DevTrackActionReceiver.DONE))
            builder
                .addAction(button(context, a, icon, "10 min", DevTrackActionReceiver.SNOOZE_SHORT))
                .addAction(button(context, a, icon, "1 hour", DevTrackActionReceiver.SNOOZE_LONG))
                .setDeleteIntent(action(context, a, DevTrackActionReceiver.DISMISS))
        }
        nm.notify(a.id, builder.build())
    }
}

/** Rings when an alarm-clock reminder, or its follow-up, is due. */
class DevTrackAlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        // Alarms set by the previous version carry plain extras instead.
        val alarm = DevTrackAlarms.Alarm.from(intent) ?: DevTrackAlarms.Alarm(
            intent.getIntExtra("id", 0),
            System.currentTimeMillis(),
            intent.getStringExtra("title") ?: "Reminder",
            intent.getStringExtra("body") ?: "",
        )
        DevTrackAlarms.ring(context, alarm, followed = intent.data != null)
    }
}

/** Handles the buttons on a reminder notification, and swiping it away. */
class DevTrackActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val alarm = DevTrackAlarms.Alarm.from(intent) ?: return
        when (intent.action) {
            DONE -> DevTrackAlarms.done(context, alarm)
            SNOOZE_SHORT -> DevTrackAlarms.snooze(context, alarm, 10)
            SNOOZE_LONG -> DevTrackAlarms.snooze(context, alarm, 60)
            DISMISS -> DevTrackAlarms.dismissed(context, alarm)
        }
    }

    companion object {
        const val DONE = "done"
        const val SNOOZE_SHORT = "snooze_short"
        const val SNOOZE_LONG = "snooze_long"
        const val DISMISS = "dismiss"
    }
}

/** Sets the saved reminders again after a restart or an app update. */
class DevTrackBootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        DevTrackAlarms.restore(context)
    }
}
