---
id: org.seedspec.examples.allowance-tracker
name: Allowance Tracker
kind: application
version: "2.0.0"
target_protocol: "0.5"
description: Household chore assignment, guardian approval, and append-only allowance accounting with optional chore streaks bundled as a composable child package.
metadata:
  license: Apache-2.0
  repository: https://github.com/SeedSpec/reference-solutions
configuration:
  variables:
    - id: currency
      name: Household allowance unit
      type: object
      description: Unit code, display label, and decimal precision used consistently for every chore reward and ledger transaction in a household.
      required: true
      schema:
        type: object
        required: [code, display_name, decimal_places]
        properties:
          code:
            type: string
            pattern: "^[A-Z0-9_-]{1,12}$"
          display_name:
            type: string
            minLength: 1
          decimal_places:
            type: integer
            minimum: 0
            maximum: 4
        additionalProperties: false
      default:
        code: USD
        display_name: dollars
        decimal_places: 2
    - id: policies
      name: Household workflow policies
      type: object
      description: Controls whether children sign in independently, whether submissions require guardian approval, and whether zero-value chores or negative balances are permitted.
      required: true
      schema:
        type: object
        required: [child_access, approval_required, allow_zero_value, allow_negative_balances]
        properties:
          child_access:
            enum: [parent-managed, child-sign-in]
          approval_required:
            type: boolean
          allow_zero_value:
            type: boolean
          allow_negative_balances:
            type: boolean
          balance_visibility:
            enum: [guardians-only, child-own-balance]
        additionalProperties: false
      default:
        child_access: child-sign-in
        approval_required: true
        allow_zero_value: false
        allow_negative_balances: false
        balance_visibility: child-own-balance
    - id: recurring-allowance
      name: Recurring base allowance
      type: object
      description: Optional scheduled base allowance paid to each active child independently of chore completion.
      schema:
        type: object
        required: [enabled, cadence]
        properties:
          enabled:
            type: boolean
          cadence:
            enum: [weekly, biweekly, monthly]
          amount:
            type: number
            minimum: 0
        additionalProperties: false
      default:
        enabled: true
        cadence: weekly
        amount: 5
preview:
  description: Synthetic two-child household illustrating pending guardian review and derived ledger balances.
  configuration:
    currency:
      code: USD
      display_name: dollars
      decimal_places: 2
    policies:
      child_access: child-sign-in
      approval_required: true
      allow_zero_value: false
      allow_negative_balances: false
      balance_visibility: child-own-balance
  data:
    household: Sample Family
    children:
      - name: Maya
        balance: 14.5
        pending_review: 1
      - name: Leo
        balance: 9.0
        pending_review: 0
success:
  criteria:
    - id: household-and-role-isolation
      description: Actors can only read or mutate records inside their own active household, and children cannot manage chores, approvals, or adjustments.
    - id: chore-assignment-independence
      description: Assigning one chore to two children creates independent assignments, and editing or archiving a chore never mutates historical assignments.
    - id: approval-and-rejection-lifecycle
      description: With approval required, submission creates no earning until approved; rejection requires feedback and allows resubmission; concurrent or retried approvals create at most one earning transaction.
    - id: append-only-balance-accounting
      description: A child's displayed balance always equals the sum of their immutable transactions; corrections add attributed compensating adjustments rather than mutating history.
    - id: policy-enforcement
      description: Zero-value chore rewards and adjustments that would drive a balance below zero are rejected unless explicitly permitted by policies.
capabilities:
  items:
    - id: manage-chores
      name: Manage chores and assignments
      description: Defines reusable chores, assigns independent occurrences to children, and tracks submission, approval, rejection, and archival states.
      outcomes:
        - id: tracked-assignments
          description: Every assignment belongs to one household and one child with an explicit state lifecycle.
      success_criteria: [household-and-role-isolation, chore-assignment-independence, approval-and-rejection-lifecycle]
    - id: account-allowance
      name: Append-only allowance ledger
      description: Derives balances strictly from immutable earning and adjustment transactions governed by household policy.
      outcomes:
        - id: trustworthy-balance
          description: Every balance change is traceable to an approved assignment or attributed guardian adjustment.
      success_criteria: [append-only-balance-accounting, policy-enforcement]
tasks:
  items:
    - id: implement-household-access
      instruction: Enforce household boundaries, active/archived participant status, and guardian-vs-child permissions across all operations.
      capabilities: [manage-chores, account-allowance]
      success_criteria: [household-and-role-isolation]
    - id: implement-chore-lifecycle
      instruction: Implement chore creation, editing, archival, independent child assignment, submission, idempotent approval, and feedback-gated rejection/resubmission.
      capabilities: [manage-chores]
      success_criteria: [chore-assignment-independence, approval-and-rejection-lifecycle]
    - id: implement-ledger-and-policies
      instruction: Derive balances strictly from append-only transactions and enforce allow_zero_value and allow_negative_balances policies.
      capabilities: [account-allowance]
      success_criteria: [append-only-balance-accounting, policy-enforcement]
context_modules:
  - id: allowance-evaluation
    type: evaluation
    description: Observable test scenarios covering household isolation, assignment independence, concurrent approval idempotency, ledger integrity, and policy enforcement.
    path: context-modules/allowance-evaluation/EVAL.md
    applies_to:
      stages: [verification]
      success_criteria:
        - household-and-role-isolation
        - chore-assignment-independence
        - approval-and-rejection-lifecycle
        - append-only-balance-accounting
        - policy-enforcement
bundled_packages:
  - id: org.seedspec.examples.chore-streaks
    version: "1.0.0"
    digest: sha256:e78c7ba62a04d88a299f704eadb67a1b9c7d34fc5ca9e6c5fa91874bb1973bb2
    path: bundled-packages/chore-streaks/SPEC.md
    optional: true
---
# Allowance Tracker

Help a household make chore expectations visible, review completed work fairly, and maintain an allowance balance that guardians and children can trust. The specification tracks allowance units only; real-money custody and payment rails are out of scope.

## Households and permissions [success:household-and-role-isolation]

Every household isolates its own actors, chores, assignments, and ledger transactions. An actor can never read or modify another household's records. Guardians manage participants, chores, assignments, approvals, and balance adjustments. Children may inspect their own assignments (and their own balance when `policies.balance_visibility` is `child-own-balance`) and submit their own assignments when `policies.child_access` is `child-sign-in`; they cannot approve work, alter chores, or create adjustments. Archived participants preserve historical attribution but cannot act or receive new assignments.

## Chores and independent assignments [success:chore-assignment-independence]

A guardian defines a chore with a title, optional instructions, and a non-negative suggested reward. Assigning the same chore to two children produces two independent assignment occurrences; submitting or approving one never affects the other. Editing a chore changes future assignments only and never rewrites submitted, approved, or rejected historical occurrences. Archiving a chore blocks new assignments while keeping historical references readable.

## Submission, approval, and rejection [success:approval-and-rejection-lifecycle]

Assignments move through `available -> submitted -> approved`, `submitted -> rejected -> submitted`, or `available|rejected -> cancelled`.

- When `policies.approval_required` is `true`, submitting an assignment creates no earning until a guardian approves it.
- Approving a submitted assignment atomically creates **exactly one** earning transaction linked to that assignment. Retrying approval or racing two concurrent guardian approvals must produce only one transaction.
- Rejecting a submitted assignment requires non-empty feedback and returns the assignment to `rejected`, allowing the child or guardian to resubmit.
- When `policies.approval_required` is `false`, submission atomically approves the assignment and records one earning transaction.

## Append-only allowance accounting [success:append-only-balance-accounting]

A child's displayed balance is always computed as the exact sum of their immutable transactions rounded to `currency.decimal_places`. Approved earning transactions are never silently edited or deleted; guardians correct mistakes by recording an attributed compensating adjustment with a required reason.

## Policy enforcement [success:policy-enforcement]

A chore or approved reward amount of `0` is rejected unless `policies.allow_zero_value` is `true`. Any negative adjustment that would reduce a child's balance below `0` fails unless `policies.allow_negative_balances` is `true`. Configuration changes apply prospectively and never rewrite prior transactions.

## Optional chore streaks

Adopters who want consecutive-completion milestones can enable the optional bundled child package `org.seedspec.examples.chore-streaks` in project state without modifying this package's bytes or core accounting invariants.
