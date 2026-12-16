/** Rules for online checkout, the same on web and mobile. The server enforces them again. */
export const toPaise = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.round(n * 100) : NaN;
};
export const fromPaise = (p) => (p / 100).toFixed(2);

/** Why a part payment of `amount` is refused, or null. `money` formats for the message. */
export function partialAmountError(amount, balance, minPartial, money) {
  const chosen = toPaise(amount);
  const balancePaise = toPaise(balance);
  if (!Number.isFinite(chosen) || chosen <= 0) return 'Enter an amount';
  if (chosen > balancePaise) return `Cannot exceed the balance of ${money(balance)}`;
  if (chosen < toPaise(minPartial ?? 100) && chosen < balancePaise) {
    return `Minimum partial payment is ${money(minPartial ?? 100)}`;
  }
  if (String(amount).split('.')[1]?.length > 2) return 'Use at most two decimal places';
  return null;
}

/** What to tell the payer about an attempt the server has checked with the provider. */
export function attemptResult(attempt) {
  const status = attempt?.status;
  if (status === 'SUCCEEDED') return { kind: 'success', attempt };
  if (status === 'FAILED') {
    return { kind: 'failed', attempt, message: attempt.failureReason || 'The payment did not go through. No money was taken for this attempt.' };
  }
  if (status === 'MISMATCH') {
    return { kind: 'error', attempt, message: 'The payment amount did not match this invoice, so it was not applied. Please contact the hostel.' };
  }
  return { kind: 'pending', attempt, message: 'Your payment was submitted but the bank has not confirmed it yet. It will be applied automatically once confirmed.' };
}
