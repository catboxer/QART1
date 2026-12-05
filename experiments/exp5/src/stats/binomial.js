import { erfApprox } from './common.js';

export function zFromBinom(k, n, p0 = 0.5) {
  if (!n) return 0;
  const mu = n * p0,
    sd = Math.sqrt(n * p0 * (1 - p0)) || 1;
  return (k - mu) / sd;
}
// Two-sided p-value from z
export function twoSidedP(z) {
  const phi = (x) => 0.5 * (1 + erfApprox(x / Math.SQRT2));
  return Math.max(0, Math.min(1, 2 * (1 - phi(Math.abs(z)))));
}
