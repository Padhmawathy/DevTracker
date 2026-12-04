# DevTrack user guide: "One day with DevTrack"

GOAL: a first-time user can set a daily reminder after one viewing.
OUTPUT: HyperFrames, 1080 x 1920, 30 fps.
TIME: 44 s, 7 scenes. No voiceover. Sound effects only (no music source available).
LOOK: solid grounds from the app icon (blue #0a5bd0, green #12763a, orange #b25a00, graphite end),
one oversized ring per ground; the app's dark UI in a 760 x 1380 phone; Geist 700 titles 84 px, 38 px subtitles.
OBJECTS: phone, lock-screen notification, task field, bell, Repeat switch, tick circle, progress ring, week bars.
MOTION: enter power4.out 0.5 s; switches and notification back.out; scene change is a 0.5 s circle wipe from the tap point.
SHOTS: hook (notification drops) > add (type, bell) > time (Repeat, 9:00 PM) > tick (ring fills, next day)
> week (bars, streak) > plan (event, note) > end (icon, "Add a task. Pick a time.").
SOURCE: app screens rebuilt from branch feature/mobile-week-reminders, with sample data.
BANNED: glow, particles, gradients, glass cards, bullet slides, docked logo, real personal task names.
QA: every title readable at phone width; taps land on their controls; no text clipped in the phone.
