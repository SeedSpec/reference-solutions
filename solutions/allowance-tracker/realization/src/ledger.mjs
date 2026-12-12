import { randomUUID } from "node:crypto";

function fail(code, message) {
  const error = new Error(message);
  error.code = code;
  throw error;
}

function roundAmount(value, decimalPlaces) {
  const factor = 10 ** decimalPlaces;
  return Math.round(value * factor) / factor;
}

export function createAllowanceStore({
  currency = { code: "USD", display_name: "dollars", decimal_places: 2 },
  policies = {
    child_access: "child-sign-in",
    approval_required: true,
    allow_zero_value: false,
    allow_negative_balances: false,
    balance_visibility: "child-own-balance"
  },
  streaks = null
} = {}) {
  const households = new Map();
  const actors = new Map();
  const chores = new Map();
  const assignments = new Map();
  const transactions = [];
  const earningByAssignment = new Map();
  const milestoneBonuses = new Set();

  function requireActor(actorId, householdId) {
    const actor = actors.get(actorId);
    if (!actor || actor.householdId !== householdId) {
      fail("FORBIDDEN_HOUSEHOLD", "Actor does not belong to this household");
    }
    if (actor.archived) {
      fail("ARCHIVED_ACTOR", "Archived actors cannot perform actions");
    }
    return actor;
  }

  function requireGuardian(actorId, householdId) {
    const actor = requireActor(actorId, householdId);
    if (actor.role !== "guardian") {
      fail("FORBIDDEN_ROLE", "Guardian role required");
    }
    return actor;
  }

  function computeBalance(childId) {
    const sum = transactions
      .filter((tx) => tx.childId === childId)
      .reduce((total, tx) => total + tx.amount, 0);
    return roundAmount(sum, currency.decimal_places);
  }

  function computeStreak(childId) {
    if (!streaks) return { current: 0, bonusCount: 0 };
    const approved = [...assignments.values()]
      .filter((item) => item.childId === childId && item.status === "approved")
      .sort((a, b) => a.approvedAt - b.approvedAt);
    const current = approved.length;
    const bonusCount = Math.floor(current / streaks.milestone_length);
    return { current, bonusCount };
  }

  function maybeAwardStreakBonus(householdId, childId, guardianId) {
    if (!streaks || !(streaks.bonus_amount > 0)) return null;
    const { current } = computeStreak(childId);
    if (current > 0 && current % streaks.milestone_length === 0) {
      const milestoneKey = `${childId}:streak:${current}`;
      if (milestoneBonuses.has(milestoneKey)) return null;
      milestoneBonuses.add(milestoneKey);
      const tx = Object.freeze({
        id: randomUUID(),
        householdId,
        childId,
        kind: "streak-bonus",
        amount: roundAmount(streaks.bonus_amount, currency.decimal_places),
        currency: currency.code,
        reason: `Chore streak milestone (${current} approved)`,
        actorId: guardianId,
        milestoneKey,
        createdAt: Date.now()
      });
      transactions.push(tx);
      return tx;
    }
    return null;
  }

  function recordEarning(assignment, amount, actorId) {
    if (earningByAssignment.has(assignment.id)) {
      return earningByAssignment.get(assignment.id);
    }
    const tx = Object.freeze({
      id: randomUUID(),
      householdId: assignment.householdId,
      childId: assignment.childId,
      kind: "earning",
      amount: roundAmount(amount, currency.decimal_places),
      currency: currency.code,
      reason: `Approved chore: ${assignment.choreTitle}`,
      actorId,
      assignmentId: assignment.id,
      createdAt: Date.now()
    });
    transactions.push(tx);
    earningByAssignment.set(assignment.id, tx);
    return tx;
  }

  return {
    createHousehold({ name, guardianName }) {
      const householdId = randomUUID();
      const guardianId = randomUUID();
      households.set(householdId, { id: householdId, name });
      actors.set(guardianId, {
        id: guardianId,
        householdId,
        name: guardianName,
        role: "guardian",
        archived: false
      });
      return { householdId, guardianId };
    },

    addChild({ householdId, guardianId, name }) {
      requireGuardian(guardianId, householdId);
      const childId = randomUUID();
      actors.set(childId, {
        id: childId,
        householdId,
        name,
        role: "child",
        archived: false
      });
      return childId;
    },

    createChore({ householdId, guardianId, title, instructions = "", reward }) {
      requireGuardian(guardianId, householdId);
      if (typeof reward !== "number" || reward < 0) fail("INVALID_REWARD", "Reward must be non-negative");
      if (reward === 0 && !policies.allow_zero_value) {
        fail("ZERO_VALUE_DISALLOWED", "Zero-value rewards are disabled by household policy");
      }
      const id = randomUUID();
      const chore = {
        id,
        householdId,
        title,
        instructions,
        reward: roundAmount(reward, currency.decimal_places),
        archived: false
      };
      chores.set(id, chore);
      return { ...chore };
    },

    updateChore({ householdId, guardianId, choreId, title, reward }) {
      requireGuardian(guardianId, householdId);
      const chore = chores.get(choreId);
      if (!chore || chore.householdId !== householdId) fail("NOT_FOUND", "Chore not found");
      if (reward !== undefined) {
        if (reward < 0) fail("INVALID_REWARD", "Reward must be non-negative");
        if (reward === 0 && !policies.allow_zero_value) {
          fail("ZERO_VALUE_DISALLOWED", "Zero-value rewards are disabled by household policy");
        }
        chore.reward = roundAmount(reward, currency.decimal_places);
      }
      if (title !== undefined) chore.title = title;
      return { ...chore };
    },

    archiveChore({ householdId, guardianId, choreId }) {
      requireGuardian(guardianId, householdId);
      const chore = chores.get(choreId);
      if (!chore || chore.householdId !== householdId) fail("NOT_FOUND", "Chore not found");
      chore.archived = true;
      return { ...chore };
    },

    assignChore({ householdId, guardianId, choreId, childId, dueDate = null }) {
      requireGuardian(guardianId, householdId);
      const chore = chores.get(choreId);
      if (!chore || chore.householdId !== householdId) fail("NOT_FOUND", "Chore not found");
      if (chore.archived) fail("ARCHIVED_CHORE", "Archived chores cannot create new assignments");
      const child = requireActor(childId, householdId);
      if (child.role !== "child") fail("INVALID_ACTOR", "Assignments must target a child");
      const id = randomUUID();
      const assignment = {
        id,
        householdId,
        choreId,
        choreTitle: chore.title,
        proposedReward: chore.reward,
        childId,
        dueDate,
        status: "available",
        feedback: null,
        approvedAt: null
      };
      assignments.set(id, assignment);
      return { ...assignment };
    },

    submitAssignment({ householdId, actorId, assignmentId }) {
      const actor = requireActor(actorId, householdId);
      const assignment = assignments.get(assignmentId);
      if (!assignment || assignment.householdId !== householdId) fail("NOT_FOUND", "Assignment not found");
      if (actor.role === "child") {
        if (policies.child_access !== "child-sign-in") {
          fail("FORBIDDEN_ROLE", "Child self-submission is disabled in parent-managed mode");
        }
        if (assignment.childId !== actor.id) {
          fail("FORBIDDEN_ASSIGNMENT", "Children can submit only their own assignments");
        }
      }
      if (!["available", "rejected"].includes(assignment.status)) {
        if (assignment.status === "approved") return { assignment: { ...assignment }, transaction: earningByAssignment.get(assignment.id) ?? null };
        fail("INVALID_STATE", `Cannot submit assignment in state ${assignment.status}`);
      }
      if (!policies.approval_required) {
        assignment.status = "approved";
        assignment.approvedAt = Date.now();
        const tx = recordEarning(assignment, assignment.proposedReward, actor.id);
        maybeAwardStreakBonus(householdId, assignment.childId, actor.id);
        return { assignment: { ...assignment }, transaction: tx };
      }
      assignment.status = "submitted";
      return { assignment: { ...assignment }, transaction: null };
    },

    approveAssignment({ householdId, guardianId, assignmentId, amount }) {
      requireGuardian(guardianId, householdId);
      const assignment = assignments.get(assignmentId);
      if (!assignment || assignment.householdId !== householdId) fail("NOT_FOUND", "Assignment not found");
      if (assignment.status === "approved") {
        return {
          assignment: { ...assignment },
          transaction: earningByAssignment.get(assignment.id),
          alreadyApproved: true
        };
      }
      if (assignment.status !== "submitted") {
        fail("INVALID_STATE", `Cannot approve assignment in state ${assignment.status}`);
      }
      const reward = amount ?? assignment.proposedReward;
      if (reward < 0) fail("INVALID_REWARD", "Approved reward must be non-negative");
      if (reward === 0 && !policies.allow_zero_value) {
        fail("ZERO_VALUE_DISALLOWED", "Zero-value rewards are disabled by household policy");
      }
      assignment.status = "approved";
      assignment.approvedAt = Date.now();
      const tx = recordEarning(assignment, reward, guardianId);
      const bonus = maybeAwardStreakBonus(householdId, assignment.childId, guardianId);
      return { assignment: { ...assignment }, transaction: tx, bonus, alreadyApproved: false };
    },

    rejectAssignment({ householdId, guardianId, assignmentId, feedback }) {
      requireGuardian(guardianId, householdId);
      const assignment = assignments.get(assignmentId);
      if (!assignment || assignment.householdId !== householdId) fail("NOT_FOUND", "Assignment not found");
      if (assignment.status !== "submitted") {
        fail("INVALID_STATE", `Cannot reject assignment in state ${assignment.status}`);
      }
      if (typeof feedback !== "string" || !feedback.trim()) {
        fail("FEEDBACK_REQUIRED", "Rejection requires non-empty feedback");
      }
      assignment.status = "rejected";
      assignment.feedback = feedback.trim();
      return { ...assignment };
    },

    createAdjustment({ householdId, guardianId, childId, amount, reason }) {
      requireGuardian(guardianId, householdId);
      const child = requireActor(childId, householdId);
      if (child.role !== "child") fail("INVALID_ACTOR", "Adjustments must target a child");
      if (typeof reason !== "string" || !reason.trim()) {
        fail("REASON_REQUIRED", "Balance adjustment requires a reason");
      }
      const rounded = roundAmount(amount, currency.decimal_places);
      const nextBalance = roundAmount(computeBalance(childId) + rounded, currency.decimal_places);
      if (nextBalance < 0 && !policies.allow_negative_balances) {
        fail("NEGATIVE_BALANCE_DISALLOWED", "Adjustment would make balance negative");
      }
      const tx = Object.freeze({
        id: randomUUID(),
        householdId,
        childId,
        kind: "adjustment",
        amount: rounded,
        currency: currency.code,
        reason: reason.trim(),
        actorId: guardianId,
        createdAt: Date.now()
      });
      transactions.push(tx);
      return tx;
    },

    getBalance({ householdId, actorId, childId }) {
      const actor = requireActor(actorId, householdId);
      const child = requireActor(childId, householdId);
      if (actor.role === "child") {
        if (actor.id !== child.id || policies.balance_visibility === "guardians-only") {
          fail("FORBIDDEN_BALANCE", "Actor is not permitted to view this balance");
        }
      }
      return {
        childId,
        balance: computeBalance(childId),
        currency: currency.code,
        streak: computeStreak(childId),
        transactions: transactions.filter((tx) => tx.childId === childId)
      };
    },

    getAssignment({ householdId, actorId, assignmentId }) {
      const actor = requireActor(actorId, householdId);
      const assignment = assignments.get(assignmentId);
      if (!assignment || assignment.householdId !== householdId) fail("NOT_FOUND", "Assignment not found");
      if (actor.role === "child" && assignment.childId !== actor.id) {
        fail("FORBIDDEN_ASSIGNMENT", "Children can inspect only their own assignments");
      }
      return { ...assignment };
    }
  };
}
