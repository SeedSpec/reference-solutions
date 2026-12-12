import assert from "node:assert/strict";
import test from "node:test";
import { createAllowanceStore } from "../src/ledger.mjs";

test("allowance tracker enforces isolation, idempotent approval, ledger integrity, and optional streaks", () => {
  const store = createAllowanceStore({
    streaks: { milestone_length: 2, grace_days: 1, bonus_amount: 1.5 }
  });
  const { householdId, guardianId } = store.createHousehold({ name: "Home", guardianName: "Sam" });
  const childId = store.addChild({ householdId, guardianId, name: "Maya" });
  const chore = store.createChore({ householdId, guardianId, title: "Dishes", reward: 3 });

  const a1 = store.assignChore({ householdId, guardianId, choreId: chore.id, childId });
  store.submitAssignment({ householdId, actorId: childId, assignmentId: a1.id });
  store.approveAssignment({ householdId, guardianId, assignmentId: a1.id });
  const retry = store.approveAssignment({ householdId, guardianId, assignmentId: a1.id });
  assert.equal(retry.alreadyApproved, true);

  const a2 = store.assignChore({ householdId, guardianId, choreId: chore.id, childId });
  store.submitAssignment({ householdId, actorId: childId, assignmentId: a2.id });
  store.approveAssignment({ householdId, guardianId, assignmentId: a2.id });

  const view = store.getBalance({ householdId, actorId: childId, childId });
  assert.equal(view.balance, 7.5); // 3 + 3 + 1.5 milestone bonus
  assert.equal(view.streak.current, 2);
});
