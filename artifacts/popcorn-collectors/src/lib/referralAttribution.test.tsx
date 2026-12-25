import { afterEach, describe, expect, it } from "vitest";
import {
  clearStoredReferralCode,
  persistReferralCodeFromSearch,
  REFERRAL_STORAGE_KEY,
  storedReferralCode,
} from "./referralAttribution";

afterEach(() => localStorage.clear());

describe("referral link attribution storage", () => {
  it("persists a referral code from the page URL", () => {
    persistReferralCodeFromSearch("?ref=JEREMY-4K7Q&utm_source=share");
    expect(localStorage.getItem(REFERRAL_STORAGE_KEY)).toBe("JEREMY-4K7Q");
    expect(storedReferralCode()).toBe("JEREMY-4K7Q");
  });

  it("does not overwrite a saved code when the page has no referral parameter", () => {
    localStorage.setItem(REFERRAL_STORAGE_KEY, "ALEX-5H2N");
    persistReferralCodeFromSearch("?utm_source=share");
    expect(storedReferralCode()).toBe("ALEX-5H2N");
  });

  it("clears the saved code after a profile is created", () => {
    localStorage.setItem(REFERRAL_STORAGE_KEY, "ALEX-5H2N");
    clearStoredReferralCode();
    expect(storedReferralCode()).toBeUndefined();
  });
});
