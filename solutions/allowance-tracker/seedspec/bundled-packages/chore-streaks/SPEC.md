---
id: org.seedspec.examples.chore-streaks
name: Chore Streaks
kind: feature
version: "1.0.0"
target_protocol: "0.5"
description: Tracks consecutive approved completion streaks per child and awards optional milestone bonuses without altering base chore accounting.
metadata:
  license: Apache-2.0
configuration:
  variables:
    - id: streak-policy
      name: Streak policy
      type: object
      description: Milestone length, grace days, and optional bonus reward awarded when a child reaches a streak milestone.
      required: true
      schema:
        type: object
        required: [milestone_length, grace_days, bonus_amount]
        properties:
          milestone_length:
            type: integer
            minimum: 2
            maximum: 30
          grace_days:
            type: integer
            minimum: 0
            maximum: 3
          bonus_amount:
            type: number
            minimum: 0
        additionalProperties: false
      default:
        milestone_length: 5
        grace_days: 1
        bonus_amount: 2
success:
  criteria:
    - id: approved-only-streaks
      description: Only approved completions advance a streak; submitted, rejected, or cancelled assignments never increment streak counts.
    - id: idempotent-milestone-bonus
      description: Reaching a milestone creates at most one bonus transaction per milestone threshold and never duplicates on retry.
capabilities:
  items:
    - id: track-streaks
      name: Track chore streaks
      description: Computes consecutive approved completion streaks with configured grace days and emits idempotent milestone bonus adjustments.
      success_criteria: [approved-only-streaks, idempotent-milestone-bonus]
tasks:
  items:
    - id: compute-streak-and-bonus
      instruction: Calculate consecutive approved assignments per child respecting grace_days and award one idempotent bonus transaction per reached milestone_length multiple.
      capabilities: [track-streaks]
      success_criteria: [approved-only-streaks, idempotent-milestone-bonus]
context_modules:
  - id: streak-evaluation
    type: evaluation
    description: Verification checks for approved-only progression, grace-day continuity, and idempotent milestone bonuses.
    inline: |
      # Chore Streaks evaluation

      1. **Approved-only progression (`approved-only-streaks`)**: Submit and reject an assignment; assert streak count stays 0. Approve two consecutive assignments within `grace_days`; assert streak count equals 2.
      2. **Idempotent milestone bonus (`idempotent-milestone-bonus`)**: Approve `milestone_length` consecutive assignments and re-evaluate the streak; assert exactly one bonus transaction is recorded for that milestone.
    applies_to:
      stages: [verification]
      success_criteria: [approved-only-streaks, idempotent-milestone-bonus]
---
# Chore Streaks

An optional companion feature that recognizes consistent follow-through without coupling streak incentives to core chore approval logic.

## Approved-only progression [success:approved-only-streaks]

A child's streak advances only on approved assignments ordered by due or completion date. Submitted, rejected, or cancelled assignments never increment the streak. A gap within `streak-policy.grace_days` preserves the streak; a longer gap resets the active streak to zero while preserving historical streak records.

## Idempotent milestone bonuses [success:idempotent-milestone-bonus]

Whenever a child's streak reaches a multiple of `streak-policy.milestone_length` and `bonus_amount` is greater than zero, record one attributed bonus transaction referencing that milestone key. Recomputing or retrying streak evaluation must never award the same milestone bonus twice.
