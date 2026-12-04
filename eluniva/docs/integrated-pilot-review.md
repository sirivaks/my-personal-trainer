# ELU-27 integrated pilot review

The owner-only review is a fictional, browser-local build of the React application. Welcome and Home retain their existing design. Fitness and Nutrition are usable from the same account and app navigation.

## Review journeys

- **Fitness:** Start from the plan already shown in the Rowan demo. Open a session or choose any date using the calendar icon. Saved workouts are available from Fitness; creating one does not require a training plan. An account without a plan can set one up or create a workout. Confirm before adding a fictional programme; opening the preview does not change the existing schedule. When starting an imported workout, follow the authored stages, optionally record actual sets, reps and load, and pause, exit or stop from the existing controls. Reopening an unfinished imported session restores it paused; it does not record a completion.
- **Nutrition:** Stay in the diary for food actually eaten. Open Planned meals for the selected day's menu, portions and swaps. Edit the rotation and recipes separately. Swapping a menu item changes that date's plan only. Review and explicitly save an entry before it counts toward the diary.
- **Privacy:** Use fictional information only. Do not upload a personal programme, add real health data or sign in through the Sites review.

## Verification boundary

The private preview has no live Google sign-in or live Sheets writes. The unified planning data persists in the same browser by fictional account. The Sheets planning bridge is an injected mock with explicit fixture workbook and owner checks; it is not a cross-device feature. Live consent, two-device persistence, live recovery and retention, physical iPhone review, and separate personal-data approval remain release gates. The existing [Mac synthetic OAuth guide](founder-qa.md) tests a separate fictional workbook; it does not activate personal mode.
