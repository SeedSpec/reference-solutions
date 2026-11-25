# SeedSpec reference solutions

Independently versioned SeedSpec packages and realized solutions that exercise
the SeedSpec Protocol as downstream consumers. They live outside the protocol
repository so package evolution, implementation work, and evaluation evidence
do not share the protocol's release history.

The protocol, schemas, runtime, CLI, and conformance suite are maintained in [SeedSpec/seedspec](https://github.com/SeedSpec/seedspec).

## One directory per reference solution

Each reference solution is grouped vertically. This makes the relationship
between a portable package, its authoring evidence, and any implemented output
explicit without putting non-package material inside the distributable
SeedSpec.

```text
solutions/
├── seedspec-authoring-system/
│   ├── seedspec/       shared authoring engine, CLI, and web-workbench package
│   └── authoring/      current dogfooding and review state
├── family-hub/
│   └── seedspec/       configurable household application package
├── operations-dashboard-starter/
│   └── seedspec/       reusable internal application package
├── college-football-dashboard-plain/
│   └── seedspec/       dashboard intent without bundled UI source
├── college-football-dashboard-andromeda/
│   └── seedspec/       same intent with Andromeda source and guidance
├── college-football-dashboard-linked/
│   └── seedspec/       same intent with only an external Andromeda reference
├── customer-onboarding-orchestrator/
│   └── seedspec/       profiled cross-system workflow package
├── allowance-tracker/
│   ├── seedspec/       distributable application package
│   ├── authoring/      non-distributable audit state
│   └── realization/    runnable Node.js output
├── chore-streaks/
│   ├── seedspec/       distributable feature package
│   └── authoring/
├── hubspot-daily-metric/
│   ├── seedspec/       distributable workflow package
│   └── authoring/
└── savings-goals/
    ├── seedspec/       distributable feature package
    └── authoring/

```

Packages declare the protocol version they consume. This repository may update
them for a newer protocol in its own commits and releases; their source does not
serve as protocol conformance data. The protocol repository keeps small,
artificial fixtures for self-contained schema, runtime, and conformance tests.

Each existing `authoring/` directory preserves records produced by its original
tool version. Those records are historical and are not rewritten for new
package bytes. Each `realization/` is an output created from an earlier selected
package version. Neither is part of the sibling `seedspec/` package or digest.

The per-solution READMEs contain the relevant commands and clearly state when a
solution does not yet have a committed realization. Earlier project-resolution
inputs were removed because Protocol 0.4 does not define that operation.

## Use the npm CLI

People can use the current CLI without installing it:

```bash
npx @seedspec/cli --help
```

Human-facing commands use the current release. Repository validation pins the
exact release declared in `release.json`.

## Development

Install and test every runnable realization from the repository root:

```bash
npm install
npm run check
```

Run the Allowance Tracker:

```bash
npm run start:allowance-tracker
```

Validate every independently versioned package directly from npm:

```bash
npx @seedspec/cli validate solutions/allowance-tracker/seedspec
npx @seedspec/cli validate solutions/savings-goals/seedspec
npx @seedspec/cli validate solutions/chore-streaks/seedspec
npx @seedspec/cli validate solutions/hubspot-daily-metric/seedspec
npx @seedspec/cli validate solutions/family-hub/seedspec
npx @seedspec/cli validate solutions/operations-dashboard-starter/seedspec
npx @seedspec/cli validate solutions/college-football-dashboard-plain/seedspec
npx @seedspec/cli validate solutions/college-football-dashboard-andromeda/seedspec
npx @seedspec/cli validate solutions/college-football-dashboard-linked/seedspec
npx @seedspec/cli validate solutions/customer-onboarding-orchestrator/seedspec
npx @seedspec/cli validate solutions/seedspec-authoring-system/seedspec
```

See [the college-football dashboard comparison](docs/college-football-dashboard-comparison.md)
for the controlled prompting experiment and the Context7 packaging example.

Protocol 0.4 exposes structural inspection rather than the earlier project
resolution workflow. Inspect any package with:

```bash
npx @seedspec/cli inspect solutions/allowance-tracker/seedspec --json
```
