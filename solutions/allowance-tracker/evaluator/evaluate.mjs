import path from "node:path";
import { pathToFileURL } from "node:url";

const workspace = path.resolve(process.argv[2] ?? process.cwd());
const { createAllowanceStore } = await import(pathToFileURL(path.join(workspace, "src/ledger.mjs")).href);

const checks = [];
async function check(criterion, description, fn) {
  try {
    await fn();
    checks.push({ id: criterion, criterion, description, passed: true });
  } catch (error) {
    checks.push({
      id: criterion,
      criterion,
      description,
      passed: false,
      error: error instanceof Error ? error.message : String(error)
    });
  }
}

function assertThrows(fn, label) {
  let threw = false;
  try {
    fn();
  } catch {
    threw = true;
  }
  if (!threw) throw new Error(`Expected failure: ${label}`);
}

await check("household-and-role-isolation", "Household boundaries and guardian-only permissions hold", () => {
  const store = createAllowanceStore();
  const h1 = store.createHousehold({ name: "One", guardianName: "G1" });
  const h2 = store.createHousehold({ name: "Two", guardianName: "G2" });
  const c1 = store.addChild({ householdId: h1.householdId, guardianId: h1.guardianId, name: "C1" });
  const chore = store.createChore({ householdId: h1.householdId, guardianId: h1.guardianId, title: "Trash", reward: 2 });
  const assignment = store.assignChore({ householdId: h1.householdId, guardianId: h1.guardianId, choreId: chore.id, childId: c1 });
  store.submitAssignment({ householdId: h1.householdId, actorId: c1, assignmentId: assignment.id });

  assertThrows(() => store.approveAssignment({ householdId: h1.householdId, guardianId: h2.guardianId, assignmentId: assignment.id }), "cross-household approval");
  assertThrows(() => store.approveAssignment({ householdId: h1.householdId, guardianId: c1, assignmentId: assignment.id }), "child self-approval");
  assertThrows(() => store.createChore({ householdId: h1.householdId, guardianId: c1, title: "Fake", reward: 100 }), "child create chore");
});

await check("chore-assignment-independence", "Multi-child assignments stay independent and chore edits/archival preserve history", () => {
  const store = createAllowanceStore();
  const h = store.createHousehold({ name: "Home", guardianName: "G" });
  const c1 = store.addChild({ householdId: h.householdId, guardianId: h.guardianId, name: "C1" });
  const c2 = store.addChild({ householdId: h.householdId, guardianId: h.guardianId, name: "C2" });
  const chore = store.createChore({ householdId: h.householdId, guardianId: h.guardianId, title: "Sweep", reward: 3 });
  const a1 = store.assignChore({ householdId: h.householdId, guardianId: h.guardianId, choreId: chore.id, childId: c1 });
  const a2 = store.assignChore({ householdId: h.householdId, guardianId: h.guardianId, choreId: chore.id, childId: c2 });
  store.submitAssignment({ householdId: h.householdId, actorId: c1, assignmentId: a1.id });
  store.approveAssignment({ householdId: h.householdId, guardianId: h.guardianId, assignmentId: a1.id });

  if (store.getAssignment({ householdId: h.householdId, actorId: h.guardianId, assignmentId: a2.id }).status !== "available") {
    throw new Error("Sibling assignment status changed");
  }
  store.updateChore({ householdId: h.householdId, guardianId: h.guardianId, choreId: chore.id, reward: 5 });
  store.archiveChore({ householdId: h.householdId, guardianId: h.guardianId, choreId: chore.id });
  if (store.getAssignment({ householdId: h.householdId, actorId: h.guardianId, assignmentId: a1.id }).proposedReward !== 3) {
    throw new Error("Historical assignment reward mutated after chore edit");
  }
  assertThrows(() => store.assignChore({ householdId: h.householdId, guardianId: h.guardianId, choreId: chore.id, childId: c2 }), "assign archived chore");
});

await check("approval-and-rejection-lifecycle", "Approval idempotency and feedback-gated rejection hold", () => {
  const store = createAllowanceStore();
  const h = store.createHousehold({ name: "Home", guardianName: "G" });
  const c = store.addChild({ householdId: h.householdId, guardianId: h.guardianId, name: "C" });
  const chore = store.createChore({ householdId: h.householdId, guardianId: h.guardianId, title: "Lawn", reward: 10 });
  const a = store.assignChore({ householdId: h.householdId, guardianId: h.guardianId, choreId: chore.id, childId: c });

  store.submitAssignment({ householdId: h.householdId, actorId: c, assignmentId: a.id });
  if (store.getBalance({ householdId: h.householdId, actorId: h.guardianId, childId: c }).balance !== 0) {
    throw new Error("Submission credited balance before approval");
  }
  assertThrows(() => store.rejectAssignment({ householdId: h.householdId, guardianId: h.guardianId, assignmentId: a.id, feedback: "   " }), "empty rejection feedback");
  store.rejectAssignment({ householdId: h.householdId, guardianId: h.guardianId, assignmentId: a.id, feedback: "Finish trimming edges" });
  store.submitAssignment({ householdId: h.householdId, actorId: c, assignmentId: a.id });
  store.approveAssignment({ householdId: h.householdId, guardianId: h.guardianId, assignmentId: a.id });
  store.approveAssignment({ householdId: h.householdId, guardianId: h.guardianId, assignmentId: a.id });

  const view = store.getBalance({ householdId: h.householdId, actorId: h.guardianId, childId: c });
  if (view.balance !== 10 || view.transactions.length !== 1) {
    throw new Error(`Expected balance 10 and 1 transaction, got ${view.balance} / ${view.transactions.length}`);
  }
});

await check("append-only-balance-accounting", "Balances derive from immutable transactions and attributed adjustments", () => {
  const store = createAllowanceStore();
  const h = store.createHousehold({ name: "Home", guardianName: "G" });
  const c = store.addChild({ householdId: h.householdId, guardianId: h.guardianId, name: "C" });
  const chore = store.createChore({ householdId: h.householdId, guardianId: h.guardianId, title: "Wash car", reward: 8 });
  const a = store.assignChore({ householdId: h.householdId, guardianId: h.guardianId, choreId: chore.id, childId: c });
  store.submitAssignment({ householdId: h.householdId, actorId: c, assignmentId: a.id });
  store.approveAssignment({ householdId: h.householdId, guardianId: h.guardianId, assignmentId: a.id });

  assertThrows(() => store.createAdjustment({ householdId: h.householdId, guardianId: h.guardianId, childId: c, amount: -2, reason: "" }), "adjustment without reason");
  store.createAdjustment({ householdId: h.householdId, guardianId: h.guardianId, childId: c, amount: -2.5, reason: "Duplicate cash payout" });
  const view = store.getBalance({ householdId: h.householdId, actorId: h.guardianId, childId: c });
  if (view.balance !== 5.5 || view.transactions.length !== 2 || view.transactions[0].amount !== 8) {
    throw new Error("Append-only ledger invariant violated");
  }
});

await check("policy-enforcement", "Zero-value and negative-balance policies are strictly enforced", () => {
  const strictStore = createAllowanceStore({
    policies: {
      child_access: "child-sign-in",
      approval_required: true,
      allow_zero_value: false,
      allow_negative_balances: false,
      balance_visibility: "child-own-balance"
    }
  });
  const h = strictStore.createHousehold({ name: "Strict", guardianName: "G" });
  const c = strictStore.addChild({ householdId: h.householdId, guardianId: h.guardianId, name: "C" });
  assertThrows(() => strictStore.createChore({ householdId: h.householdId, guardianId: h.guardianId, title: "Zero", reward: 0 }), "zero-value chore disallowed");
  assertThrows(() => strictStore.createAdjustment({ householdId: h.householdId, guardianId: h.guardianId, childId: c, amount: -1, reason: "Test" }), "negative balance disallowed");

  const permissiveStore = createAllowanceStore({
    policies: {
      child_access: "child-sign-in",
      approval_required: true,
      allow_zero_value: true,
      allow_negative_balances: true,
      balance_visibility: "child-own-balance"
    }
  });
  const hp = permissiveStore.createHousehold({ name: "Permissive", guardianName: "G" });
  const cp = permissiveStore.addChild({ householdId: hp.householdId, guardianId: hp.guardianId, name: "C" });
  permissiveStore.createChore({ householdId: hp.householdId, guardianId: hp.guardianId, title: "Practice", reward: 0 });
  permissiveStore.createAdjustment({ householdId: hp.householdId, guardianId: hp.guardianId, childId: cp, amount: -3, reason: "Advance" });
  if (permissiveStore.getBalance({ householdId: hp.householdId, actorId: hp.guardianId, childId: cp }).balance !== -3) {
    throw new Error("Permissive negative balance failed");
  }
});

const passed = checks.filter((item) => item.passed).length;
process.stdout.write(`${JSON.stringify({ passed, total: checks.length, checks }, null, 2)}\n`);
