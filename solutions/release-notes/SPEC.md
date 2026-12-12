---
id: org.seedspec.examples.release-notes
name: Release Notes Generator
kind: automation
version: "1.0.0"
target_protocol: "0.5"
description: Compiles structured, categorized release notes for a configured release window from Git history and optional issue metadata.
metadata:
  license: Apache-2.0
  repository: https://github.com/SeedSpec/reference-solutions
configuration:
  variables:
    - id: release-window
      name: Release window
      type: object
      description: Release label and inclusive UTC date bounds (or base/head Git refs) that define which merged changes belong in this edition.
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
        label: v2.4.0
        from_ref: v2.3.0
        to_ref: HEAD
        release_date: "2026-08-15"
    - id: categories
      name: Note categories
      type: array
      description: Ordered release-note sections and matching prefixes used to group changes consistently across releases.
      required: true
      items:
        type: object
        schema:
          type: object
          required: [id, title, prefixes]
          properties:
            id:
              type: string
              pattern: "^[a-z0-9-]+$"
            title:
              type: string
              minLength: 1
            prefixes:
              type: array
              minItems: 1
              items:
                type: string
                minLength: 1
            highlight_breaking:
              type: boolean
          additionalProperties: false
      default:
        - id: breaking
          title: Breaking changes
          prefixes: ["BREAKING", "feat!", "fix!"]
          highlight_breaking: true
        - id: features
          title: Features
          prefixes: ["feat"]
        - id: fixes
          title: Bug fixes
          prefixes: ["fix"]
    - id: exclude-patterns
      name: Excluded commit patterns
      type: array
      description: Commit subjects or scopes omitted from published notes (such as dependency bumps or merge commits).
      items:
        type: string
      default: ["chore(deps):", "Merge branch", "Merge pull request"]
prerequisites:
  items:
    - id: git-repo
      name: Git repository
      domain: git
      access: read
      required: true
      description: Read commit history, tags, and pull request merge metadata between from_ref and to_ref.
      capabilities: [compile-release-notes]
    - id: issue-tracker
      name: Issue tracker
      domain: issue-tracker
      access: read
      required: false
      description: Enrich entries with issue titles, customer-facing summaries, and breaking-change migration links.
      when_missing: Fall back to Git commit messages and pull request titles without failing or fabricating ticket references.
      capabilities: [compile-release-notes]
preview:
  description: Synthetic v2.4.0 release window illustrating categorized notes and KPI summary without real repository data.
  configuration:
    release-window:
      label: v2.4.0
      from_ref: v2.3.0
      to_ref: v2.4.0
      release_date: "2026-08-15"
    categories:
      - id: breaking
        title: Breaking changes
        prefixes: ["BREAKING", "feat!"]
        highlight_breaking: true
      - id: features
        title: Features
        prefixes: ["feat"]
      - id: fixes
        title: Bug fixes
        prefixes: ["fix"]
  data:
    summary:
      commits_inspected: 24
      included_entries: 4
      issue_tracker_connected: false
    sections:
      - id: breaking
        entries:
          - title: Remove legacy v1 webhook signing header
            ref: "#412"
            migration: Switch consumers to the sha256 signature header before upgrading.
      - id: features
        entries:
          - title: Add streaming CSV export for audit logs
            ref: "#419"
          - title: Support per-workspace retention schedules
            ref: "#425"
      - id: fixes
        entries:
          - title: Prevent duplicate retry notifications during worker restarts
            ref: "#428"
success:
  criteria:
    - id: window-bounded-changes
      description: Included entries come strictly from the configured release window (excluding from_ref, including to_ref) and omit excluded patterns.
    - id: deterministic-categorization
      description: Every included change appears under its highest-priority matching category in configured order, with breaking changes surfaced first when configured.
    - id: graceful-issue-fallback
      description: When the optional issue tracker is unavailable, generation completes from Git history alone and explicitly marks enrichment as omitted rather than fabricating ticket metadata.
    - id: empty-window-explicit
      description: A release window with zero eligible changes emits an explicit no-changes note rather than an empty file or fabricated placeholder bullets.
    - id: redaction-safety
      description: Output excludes credentials, internal token strings, and unreferenced private email addresses from commit trailers.
capabilities:
  items:
    - id: compile-release-notes
      name: Compile release notes
      description: Collects eligible changes in a release window, classifies them into configured sections, and renders clean Markdown release notes.
      outcomes:
        - id: classified-changelog
          description: Produces deterministic Markdown sections ordered by configured categories with breaking changes called out clearly.
        - id: provenance-footer
          description: Records the exact release label, ref range, and whether optional issue enrichment ran.
      success_criteria:
        - window-bounded-changes
        - deterministic-categorization
        - graceful-issue-fallback
        - empty-window-explicit
        - redaction-safety
tasks:
  items:
    - id: collect-window-commits
      instruction: Read commits in from_ref..to_ref from the Git repository and filter out subjects matching exclude-patterns.
      capabilities: [compile-release-notes]
      success_criteria: [window-bounded-changes]
    - id: enrich-from-issue-tracker
      instruction: When the optional issue-tracker prerequisite is available, enrich referenced tickets; otherwise record fallback state cleanly.
      capabilities: [compile-release-notes]
      success_criteria: [graceful-issue-fallback]
    - id: classify-and-render
      instruction: Assign each change to its first matching category, redact secret-like tokens and private emails, handle empty windows explicitly, and render Markdown with a provenance footer.
      capabilities: [compile-release-notes]
      success_criteria: [deterministic-categorization, empty-window-explicit, redaction-safety]
context_modules:
  - id: release-notes-evaluation
    type: evaluation
    description: Fixture-based test cases verifying window bounds, categorization priority, issue-tracker fallback, empty windows, and redaction.
    inline: |
      # Release notes evaluation

      Run each scenario against an isolated fixture repository without network access:

      1. **Window bounds (`window-bounded-changes`)**: Create commits at `v1.0.0`, two commits after `v1.0.0`, one `chore(deps): bump foo` commit, and a commit on an unmerged branch. Assert only the two eligible commits appear; assert `v1.0.0`, the excluded chore, and the unmerged branch commit are absent.
      2. **Category precedence (`deterministic-categorization`)**: Include a commit matching both `feat!` (breaking) and `feat` (features). Assert it appears once under `Breaking changes` and is not duplicated under `Features`. Assert section order matches `categories`.
      3. **Missing issue tracker (`graceful-issue-fallback`)**: Disconnect or omit the issue-tracker adapter. Assert exit status is success, Git-derived entries render cleanly, no invented issue IDs appear, and the provenance summary marks issue enrichment as unavailable.
      4. **Empty window (`empty-window-explicit`)**: Run against `from_ref == to_ref` or a range containing only excluded commits. Assert a non-empty Markdown document with an explicit "No user-facing changes" notice.
      5. **Redaction (`redaction-safety`)**: Seed a commit message containing a realistic synthetic bearer token (`ghp_EXAMPLE...`) and a private `Co-authored-by:` email. Assert neither string appears verbatim in rendered output.
    applies_to:
      stages: [verification]
      capabilities: [compile-release-notes]
      success_criteria:
        - window-bounded-changes
        - deterministic-categorization
        - graceful-issue-fallback
        - empty-window-explicit
        - redaction-safety
  - id: editorial-style-guide
    type: reference
    description: Concise writing rules for readable, user-facing release notes.
    inline: |
      # Release note editorial guidance

      - Lead each bullet with a present-tense verb ("Add", "Fix", "Remove") describing user-visible impact rather than internal refactors.
      - Pair every breaking change with a one-sentence migration action.
      - Never expose internal ticket IDs unless the issue tracker confirmed they are public or the adopter explicitly requested internal references.
    applies_to:
      stages: [implementation]
      capabilities: [compile-release-notes]
---
# Release Notes Generator

Compile accurate, scannable Markdown release notes for a single release window without leaking internal noise or breaking when optional integrations are disconnected.

## Scope and release window [success:window-bounded-changes]

Collect commits reachable from `to_ref` and not reachable from `from_ref` (`from_ref..to_ref`). Filter out any commit whose subject matches a configured entry in `exclude-patterns`. Never pull changes from outside the declared ref range or from unmerged branches.

## Categorization and ordering [success:deterministic-categorization]

Evaluate configured `categories` in declaration order. Assign each eligible change to the first category whose `prefixes` match the commit subject or pull request label, so a breaking feature (`feat!`) lands once in the breaking section instead of being duplicated across sections. Render sections in configured order, omitting empty categories. Changes that match no configured prefix belong in a trailing "Other changes" section unless explicitly excluded.

## Optional issue-tracker enrichment [success:graceful-issue-fallback]

When the optional `issue-tracker` prerequisite is connected, enrich referenced issues with their canonical title and any documented migration note. When `issue-tracker` is unavailable or unconfigured, proceed cleanly from Git commit subjects and pull request titles, note in the summary metadata that issue enrichment was skipped, and never fabricate issue titles, statuses, or links.

## Empty release windows [success:empty-window-explicit]

If no eligible changes remain after applying the ref range and `exclude-patterns`, emit a complete Markdown release note for `release-window.label` stating explicitly that there were no user-facing changes in this window. Never emit a blank file or invented filler items.

## Output hygiene and provenance [success:redaction-safety]

Strip personal email addresses from commit trailers and redact credential-like substrings (API tokens, bearer secrets, private URLs with embedded credentials) before writing output. Include a short provenance footer recording the release label, `from_ref..to_ref`, and whether issue-tracker enrichment ran.
