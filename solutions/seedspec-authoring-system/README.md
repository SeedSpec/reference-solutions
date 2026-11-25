# SeedSpec Authoring System

This reference solution dogfoods SeedSpec to specify its own shared headless
authoring engine, CLI, and web workbench. The package captures the accepted
cross-frontend boundary; its adjacent `authoring/` directory records the
ongoing manual authorship session and is not distributable package content.

The current package also defines the next authoring-product boundary: probe
receiving-model priors, support deliberate clarification, expansion, and
contraction, and keep the authoring, inner implementation, and outer assurance
loops operationally distinct. These are realization requirements, not claims
that the current CLI already implements the complete workflow.

Inspect the current portable package without installing the CLI:

```bash
npx @seedspec/cli validate solutions/seedspec-authoring-system/seedspec
npx @seedspec/cli inspect solutions/seedspec-authoring-system/seedspec --json
```

The adjacent `authoring/` workspace remains historical evidence. Protocol 0.4
does not ship the earlier authoring command surface.
