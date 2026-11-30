export type RememberedAccount = {
  registrationNumber: string;
  displayName: string;
  profilePhotoUrl: string | null;
  lastUsedAt: string;
};

const KEY = "membership-portal.accounts.v1";
const MAX_ACCOUNTS = 8;

export function readRememberedAccounts(): RememberedAccount[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    if (!Array.isArray(value)) return [];
    return value.filter((row): row is RememberedAccount => Boolean(row) && typeof row.registrationNumber === "string" && typeof row.displayName === "string" && typeof row.lastUsedAt === "string").slice(0, MAX_ACCOUNTS);
  } catch {
    localStorage.removeItem(KEY);
    return [];
  }
}

export function rememberAccount(account: RememberedAccount) {
  const accounts = readRememberedAccounts().filter((item) => item.registrationNumber !== account.registrationNumber);
  localStorage.setItem(KEY, JSON.stringify([{ ...account, lastUsedAt: new Date().toISOString() }, ...accounts].slice(0, MAX_ACCOUNTS)));
}

export function forgetAccount(registrationNumber: string) {
  localStorage.setItem(KEY, JSON.stringify(readRememberedAccounts().filter((item) => item.registrationNumber !== registrationNumber)));
}

export function clearRememberedAccounts() {
  localStorage.removeItem(KEY);
}
