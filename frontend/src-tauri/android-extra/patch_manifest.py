"""Adds DevTrack's extra Android permission and alarm receivers to the generated manifest."""
import sys

path = sys.argv[1]
text = open(path, encoding="utf-8").read()

permission = '<uses-permission android:name="android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS" />'
receivers = """    <receiver android:name="com.padhmawathy.devtrack.DevTrackAlarmReceiver" android:exported="false" />
    <receiver android:name="com.padhmawathy.devtrack.DevTrackActionReceiver" android:exported="false" />
    <receiver android:name="com.padhmawathy.devtrack.DevTrackBootReceiver" android:exported="false">
      <intent-filter>
        <action android:name="android.intent.action.BOOT_COMPLETED" />
        <action android:name="android.intent.action.MY_PACKAGE_REPLACED" />
      </intent-filter>
    </receiver>
  </application>"""

if text.count("<application") != 1 or text.count("</application>") != 1:
    sys.exit("unexpected manifest layout")
text = text.replace("<application", permission + "\n    <application", 1)
text = text.replace("</application>", receivers, 1)
open(path, "w", encoding="utf-8").write(text)
