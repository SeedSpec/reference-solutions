# SeedSpec Reference Solutions

Independently versioned reference packages, runnable realizations, and trusted evaluators exercising **SeedSpec Protocol 0.6** packages, verified with the **SeedSpec 0.7.0** CLI, across single-file specs, remixes, multi-profile workflows, composed applications, multi-section directory packages, and multi-stage media pipelines.

The protocol specification, schemas, runtime, CLI, and conformance suite live in [SeedSpec/seedspec](https://github.com/SeedSpec/seedspec). Pre-0.5 legacy examples remain preserved under git tag `archive/pre-0.5`.

## Reference Lineup

Every package below targets Protocol `0.6`, passes `seedspec check --strict` with zero unanchored or unenforceable criteria, and demonstrates a distinct pattern without repeating prior solutions. The pinned SeedSpec 0.7.0 CLI validates them under 0.6 rules with the exact 0.6.3 schemas, so this lineup also shows that 0.7 tooling accepts 0.6 packages unchanged. None of them uses a 0.7 type or field yet; see [Migrating from 0.6 to 0.7](https://github.com/SeedSpec/seedspec/blob/main/docs/versioning.md#migrating-from-06-to-07).

| Solution | Format & Kind | What It Demonstrates | Runnable & Evaluated |
| --- | --- | --- | --- |
| [`release-notes`](solutions/release-notes/) | Single-file `SPEC.md` (`automation`) | Minimal zero-boilerplate package, inline `evaluation` module, stdin (`-`) parity | Spec only |
| [`release-notes-executive`](solutions/release-notes-executive/) | Single-file `SPEC.md` (`automation`) | Exact-digest remix provenance via `metadata.derived_from` pinning `release-notes@1.0.0` | Spec only |
| [`daily-metric-briefing`](solutions/daily-metric-briefing/) | Directory `seedspec/` (`workflow`) | Multi-profile hosting (`scheduled-worker`, `workflow-engine`), `POLICY.md`, DST/idempotency invariants, `project.yaml` | Yes (7/7 trusted checks) |
| [`allowance-tracker`](solutions/allowance-tracker/) | Directory `seedspec/` (`application`) | Optional `bundled_packages` (`chore-streaks`) pinned by SHA-256 digest, structured JSON Schema config, HTTP server + tests | Yes (5/5 trusted checks) |
| [`operations-dashboard`](solutions/operations-dashboard/) | Directory `seedspec/` (`application`) | External YAML sections (`configuration`, `prerequisites`, `success`, `tasks`) + clean `seedspec flatten --inline` round-trip | Spec only |
| [`video-production-pipeline`](solutions/video-production-pipeline/) | Directory `seedspec/` (`solution`) | Flagship multi-stage pipeline bundling `caption-engine` (included by default) + `brand-qa-auditor` (opt-in), 4 of the 8 Protocol 0.6 `context_modules` types (`PROFILE.md`, `POLICY.md`, `SKILL.md`, `EVAL.md`), resumable stage cache, fail-closed budget guard, review gates, provenance ledger | Yes (6/6 trusted checks) |

## Directory Structure

```text
solutions/
├── release-notes/
│   ├── SPEC.md                 single-file package
│   └── README.md
├── release-notes-executive/
│   ├── SPEC.md                 derived remix pinning release-notes digest
│   └── README.md
├── daily-metric-briefing/
│   ├── seedspec/               distributable workflow package
│   ├── realization/            runnable Node.js service + .seedspec/project.yaml
│   ├── evaluator/              external seedspec check --evaluate harness
│   └── README.md
├── allowance-tracker/
│   ├── seedspec/               application package bundling optional chore-streaks
│   ├── realization/            runnable Node.js app + .seedspec/project.yaml
│   ├── evaluator/              external seedspec check --evaluate harness
│   └── README.md
├── operations-dashboard/
│   ├── seedspec/               multi-section directory package (flattenable)
│   └── README.md
└── video-production-pipeline/
    ├── seedspec/               solution bundling caption-engine + optional brand-qa-auditor
    ├── realization/            runnable Node.js pipeline orchestrator + .seedspec/project.yaml
    ├── evaluator/              external seedspec check --evaluate harness
    └── README.md
```

Distributable packages (`SPEC.md` or `seedspec/`) never include `realization/`, `evaluator/`, or `.seedspec/project.yaml` state. Package versions (`1.0.0`, `2.0.0`) evolve independently from the protocol version (`0.6`).

## Quick Start

Use the CLI directly from npm without installing globally:

```bash
# Strict structural & coverage check on a single-file package
npx @seedspec/cli check --strict solutions/release-notes/SPEC.md

# Flatten a multi-section directory package into a single portable SPEC.md
npx @seedspec/cli flatten solutions/operations-dashboard/seedspec --inline

# Run trusted external evaluation against the video production pipeline realization
npx @seedspec/cli check solutions/video-production-pipeline/seedspec \
  --evaluate solutions/video-production-pipeline/evaluator/evaluate.mjs \
  --workspace solutions/video-production-pipeline/realization
```

## Development & Full Verification

Install workspace dependencies and run the full check suite (naming guard, all realization unit tests, strict checks on every package and bundled child, digest/remix/project-state parity, flatten round-trip, trusted evaluators, and a negative evaluator check):

```bash
npm install
npm run check
```

Start the Allowance Tracker web app locally:

```bash
npm run start:allowance-tracker
```
