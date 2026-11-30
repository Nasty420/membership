/**
 * Registration numbers are identifiers, never numeric values. The original
 * value remains the admin-entered display value; this form is only for exact,
 * case-insensitive matching and rate-limit accounting.
 */
export function normalizeRegistrationNumber(value: unknown): string {
  return String(value ?? "").trim().toUpperCase();
}

export function hasRegistrationNumber(value: unknown): boolean {
  const normalized = normalizeRegistrationNumber(value);
  return normalized.length > 0 && !/[\u0000-\u001F]/.test(normalized);
}
