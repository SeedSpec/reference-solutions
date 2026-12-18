---
id: org.seedspec.examples.release-notes-executive
name: Executive Release Brief
kind: automation
version: "1.0.0"
target_protocol: "0.6"
description: Remixes Release Notes Generator into a concise customer- and leadership-ready release brief with impact tiers and zero internal engineering jargon.
metadata:
  license: Apache-2.0
  repository: https://github.com/SeedSpec/reference-solutions
  derived_from:
    id: org.seedspec.examples.release-notes
    version: "1.0.0"
    digest: sha256:f13d298ed059172cdae10d3e911f04c7e65e616fa591f7c1c121b10af6de9c9c
    url: https://github.com/SeedSpec/reference-solutions/blob/main/solutions/release-notes/SPEC.md
configuration:
  variables:
    - id: release-window
      name: Release window
      type: object
      description: Release label and ref bounds defining which merged changes are summarized in this executive brief.
      required: true
      schema:
        type: object
        required: [label, from_ref, to_ref]
        properties:
          label:
            type: string
            minLength: 1
          from_ref:
            type: string
            minLength: 1
          to_ref:
            type: string
            minLength: 1
          release_date:
            type: string
            format: date
        additionalProperties: false
      example:
        label: Q3 Platform Update
        from_ref: v2.3.0
        to_ref: v2.4.0
        release_date: "2026-08-15"
    - id: audience
      name: Target audience
      type: string
      description: Controls tone, abstraction level, and whether customer action callouts appear above the fold.
      required: true
      default: leadership
      options: [leadership, customer-advisory, public-changelog]
    - id: max-highlights
      name: Maximum headline highlights
      type: integer
      description: Caps top-level headline bullets so the brief stays scannable in under two minutes.
      default: 5
      schema:
        type: integer
        minimum: 1
        maximum: 10
prerequisites:
  items:
    - id: git-repo
      name: Git repository
      domain: git
      access: read
      required: true
      description: Read merged changes between from_ref and to_ref.
      capabilities: [compile-executive-brief]
    - id: issue-tracker
      name: Issue tracker
      domain: issue-tracker
      access: read
      required: false
      description: Pull customer-impact summaries and launch-tier tags from completed roadmap items.
      when_missing: Derive customer-facing summaries from Git history and pull request descriptions without inventing roadmap tags.
      capabilities: [compile-executive-brief]
preview:
  description: Synthetic Q3 leadership brief illustrating headline cap, customer action callout, and stripped engineering noise.
  configuration:
    release-window:
      label: Q3 Platform Update
      from_ref: v2.3.0
      to_ref: v2.4.0
      release_date: "2026-08-15"
    audience: leadership
    max-highlights: 3
  data:
    headlines:
      - impact: action-required
        summary: Legacy webhook header retired; integrations must migrate to SHA-256 signatures.
      - impact: capability
        summary: Audit logs now stream directly to CSV for enterprise compliance exports.
      - impact: reliability
        summary: Eliminated duplicate retry alerts during background worker restarts.
success:
  criteria:
    - id: headline-cap-enforced
      description: The top highlights section never exceeds max-highlights entries and always prioritizes action-required breaking changes first.
    - id: jargon-and-hash-free
      description: Output omits raw commit hashes, internal branch names, and uncontextualized ticket prefixes unless explicitly approved for internal use.
    - id: graceful-issue-fallback
      description: Missing issue-tracker access still produces a complete brief from Git history with explicit fallback provenance.
    - id: redaction-safety
      description: Output excludes credentials, internal token strings, and private email addresses.
capabilities:
  items:
    - id: compile-executive-brief
      name: Compile executive brief
      description: Distills a release window into an audience-calibrated executive summary with customer action callouts.
      outcomes:
        - id: scannable-brief
          description: Produces a bounded highlight list followed by customer-impact notes.
      success_criteria:
        - headline-cap-enforced
        - jargon-and-hash-free
        - graceful-issue-fallback
        - redaction-safety
tasks:
  items:
    - id: collect-and-prioritize
      instruction: Read eligible window changes from Git (and optional issue tracker), rank breaking changes and high-impact features first, and enforce max-highlights.
      capabilities: [compile-executive-brief]
      success_criteria: [headline-cap-enforced, graceful-issue-fallback]
    - id: rewrite-and-redact
      instruction: Rewrite technical subjects into audience-appropriate impact statements, strip commit SHAs and internal noise, and redact any secrets or emails.
      capabilities: [compile-executive-brief]
      success_criteria: [jargon-and-hash-free, redaction-safety]
context_modules:
  - id: executive-brief-evaluation
    type: evaluation
    description: Fixture checks for highlight cap enforcement, breaking-change priority, SHA/jargon stripping, issue-tracker fallback, and redaction.
    inline: |
      # Executive release brief evaluation

      1. **Cap and priority (`headline-cap-enforced`)**: Feed 9 feature commits and 2 breaking changes with `max-highlights: 3`. Assert the highlights section has exactly 3 items and includes both breaking changes first.
      2. **No raw SHAs or branch noise (`jargon-and-hash-free`)**: Feed commits containing 40-char SHAs, `Merge pull request #99 from org/fix-race`, and `refactor(core): internal cleanup`. Assert no commit SHA or merge-branch boilerplate appears in the brief.
      3. **Issue fallback (`graceful-issue-fallback`)**: Run without an issue-tracker connection; assert success and explicit fallback metadata.
      4. **Redaction (`redaction-safety`)**: Feed synthetic bearer tokens and private author emails; assert neither leaks into the rendered brief.
    applies_to:
      stages: [verification]
      capabilities: [compile-executive-brief]
      success_criteria:
        - headline-cap-enforced
        - jargon-and-hash-free
        - graceful-issue-fallback
        - redaction-safety
---
# Executive Release Brief

An adaptation of `org.seedspec.examples.release-notes` tailored for leadership reviews and customer updates where clarity and required actions matter more than commit-by-commit inventory.

## Headline cap and priority [success:headline-cap-enforced]

Open with an "At a glance" highlights list containing at most `max-highlights` items. Action-required breaking changes always appear first; remaining slots are filled by the highest-impact customer-facing capabilities and reliability fixes for the configured `audience`.

## Audience language and noise removal [success:jargon-and-hash-free]

Translate technical commit subjects into outcome-oriented language suited to `audience`. Strip raw commit SHAs, branch names, dependency bumps, and internal-only refactors that have no observable effect for the reader.

## Optional issue-tracker fallback [success:graceful-issue-fallback]

When `issue-tracker` is connected, prefer curated customer-facing roadmap summaries over raw commit titles. When unavailable, derive summaries strictly from Git history and mark roadmap enrichment as omitted without fabricating impact labels.

## Redaction and provenance [success:redaction-safety]

Apply the same secret and private-email redaction boundaries as the parent specification, and close with a short provenance note stating the release label, ref window, and enrichment mode.
