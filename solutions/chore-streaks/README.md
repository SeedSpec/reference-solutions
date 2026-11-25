# Chore Streaks

- `seedspec/` is a portable feature package for adding streak behavior to a
  compatible host.
- `authoring/` contains its non-distributable audit history.
- It has no standalone realization; the Allowance Tracker realization consumes
  this feature as an addition.

```bash
npx @seedspec/cli validate solutions/chore-streaks/seedspec
npx @seedspec/cli inspect solutions/chore-streaks/seedspec --json
```
