# SeedSpec Reference Solutions

Keep each reference solution under `solutions/<name>/`:

- Single-file solutions place their distributable package at `solutions/<name>/SPEC.md`.
- Multi-file solutions place their distributable package under `solutions/<name>/seedspec/` (entry point `SPEC.md`).
- When a solution includes a runnable implementation, place it in `solutions/<name>/realization/` (with portable adopter state in `realization/.seedspec/project.yaml` using a relative `package.path: ../seedspec`).
- When a solution includes an independent verification harness for `seedspec check --evaluate`, place it in `solutions/<name>/evaluator/evaluate.mjs`.

Never copy `realization/`, `evaluator/`, or `.seedspec/project.yaml` into a distributable `seedspec/` directory. Keep package versions independent of the protocol version; do not rewrite package versions merely to match a protocol release.

Human-facing README instructions should use the friendly current-release form `npx @seedspec/cli ...` without `--yes` or an exact version. Automated validation (`scripts/validate-seeds.mjs`) pins the exact CLI release declared in `release.json` (or `SEEDSPEC_CLI_BIN` in CI).

Run `npm run check` from the repository root before committing changes. Reference solutions consume the protocol and must remain host- and runtime-agnostic; protocol schemas, runtime behavior, CLI behavior, and conformance fixtures belong in `SeedSpec/seedspec`.
