# ASCEND · Body Leveling System

A phone-first weight-loss tracker with an original dark "hunter system" RPG theme. Daily quests (workout with photos, sets, reps and weights; meals; sleep; weigh-in), levels and ranks, and a penalty quest when you skip a workout.

- **Install on iPhone:** open the GitHub Pages site in Safari → Share → Add to Home Screen.
- All data stays on the phone (localStorage). Export/import a JSON backup from Settings.
- Workouts follow a push/pull week built around your rest days: every muscle group twice a week where the days allow, with 48 hours between. Exercises renew every two weeks; the main push, pull and hinge lifts stay.
- Plan math (Mifflin–St Jeor, 500 kcal deficit, safe-rate caps, calorie floors, protein targets, trend smoothing) follows the project's research doc. General guidance, not medical advice.

## Build and test
```
node build.js            # writes docs/ (served by GitHub Pages)
node test/engine.test.js # plan engine unit tests
node test/e2e.js         # Playwright walkthrough on an iPhone viewport
```

Exercise photos and steps: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (public domain, Unlicense).
