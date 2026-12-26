// Two small, standard formulas. Both are checked against known values in test/stats.test.js.
export const Z95 = 1.959963985;
export const Z999 = 3.290526731;

/** Wilson interval for `wins` out of `n`. Behaves well near 0% and 100%, unlike the textbook one. */
export function wilson(wins, n, z = Z95) {
  if (n === 0) return [0, 1];
  const p = wins / n;
  const z2 = z * z;
  const mid = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z / (1 + z2 / n)) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return [Math.max(0, mid - half), Math.min(1, mid + half)];
}

/** Newcombe interval for the change from one proportion to another: b minus a. */
export function change(a, b, z = Z95) {
  const pa = a.wins / a.n;
  const pb = b.wins / b.n;
  const [la, ua] = wilson(a.wins, a.n, z);
  const [lb, ub] = wilson(b.wins, b.n, z);
  const d = pb - pa;
  return {
    change: d,
    low: d - Math.sqrt((pb - lb) ** 2 + (ua - pa) ** 2),
    high: d + Math.sqrt((ub - pb) ** 2 + (pa - la) ** 2),
  };
}
