export const REFERRAL_STORAGE_KEY = "park-collectors-ref";

export function persistReferralCodeFromSearch(search: string): void {
  try {
    const code = new URLSearchParams(search).get("ref")?.trim();
    if (code) window.localStorage.setItem(REFERRAL_STORAGE_KEY, code);
  } catch {
    // Referral tracking is optional and must not interrupt app startup.
  }
}

export function storedReferralCode(): string | undefined {
  try {
    return window.localStorage.getItem(REFERRAL_STORAGE_KEY)?.trim() || undefined;
  } catch {
    return undefined;
  }
}

export function clearStoredReferralCode(): void {
  try {
    window.localStorage.removeItem(REFERRAL_STORAGE_KEY);
  } catch {
    // A blocked storage API should not prevent profile creation.
  }
}
