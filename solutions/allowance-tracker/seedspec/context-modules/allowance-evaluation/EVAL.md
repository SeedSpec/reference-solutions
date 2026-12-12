# Allowance Tracker Evaluation

Run these checks against the realization without modifying the package:

1. **`household-and-role-isolation`**:
   - Create two households (`h1`, `h2`) with guardians and children.
   - Assert a guardian in `h1` cannot read or approve assignments in `h2`.
   - Assert a child cannot create chores, approve their own submission, or post balance adjustments.
2. **`chore-assignment-independence`**:
   - Assign one chore (`Take out trash`, reward `3.00`) to two children (`c1`, `c2`).
   - Submit and approve `c1`'s assignment; assert `c2`'s assignment remains `available`.
   - Edit the chore reward to `5.00` and archive the chore; assert `c1`'s approved assignment still records `3.00` and creating a new assignment from the archived chore fails.
3. **`approval-and-rejection-lifecycle`**:
   - Submit an assignment with `approval_required: true`; assert child balance stays `0`.
   - Reject without feedback; assert rejection fails. Reject with feedback `"Missed the garage bin"`; assert status becomes `rejected`, then resubmit and approve.
   - Retry approval a second time on the same assignment; assert only **one** earning transaction exists and balance equals the single reward.
4. **`append-only-balance-accounting`**:
   - Assert balance equals exact sum of all transactions.
   - Post a compensating guardian adjustment with a reason; assert prior earning transactions remain untouched and total transaction count increases by 1.
   - Assert posting an adjustment without a reason fails.
5. **`policy-enforcement`**:
   - With `allow_zero_value: false`, assert creating a `0`-reward chore fails.
   - With `allow_negative_balances: false`, assert a negative adjustment exceeding current balance fails without mutating the ledger.
   - With `allow_negative_balances: true`, assert the same negative adjustment succeeds.
