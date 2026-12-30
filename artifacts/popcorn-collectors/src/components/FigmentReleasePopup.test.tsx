import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  auth: { isLoaded: true, isSignedIn: true, userId: "user_1" as string | null },
}));

vi.mock("@clerk/react", () => ({ useAuth: () => mocks.auth }));

import { FigmentReleasePopup } from "./FigmentReleasePopup";

const SEEN_KEY = "park-collectors:figment-fota-2027-popup:v1:user_1";

function setToday(isoUtc: string) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(isoUtc));
}

beforeEach(() => {
  window.localStorage.clear();
  mocks.auth = { isLoaded: true, isSignedIn: true, userId: "user_1" };
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("FigmentReleasePopup", () => {
  it("shows the preorder announcement to a signed-in user on Dec 30, 2026 ET", () => {
    setToday("2026-12-30T15:00:00Z"); // 10:00 AM ET, Dec 30
    render(<FigmentReleasePopup />);
    expect(screen.getByTestId("dialog-figment-release")).toBeTruthy();
    expect(screen.getByText("The Figment Popcorn Bucket Is Here!")).toBeTruthy();
    expect(screen.getByText(/taking preorders now/i)).toBeTruthy();
    const cta = screen.getByTestId("link-figment-preorder");
    expect(cta.getAttribute("href")).toBe("/bucket/auto-buckets-ad49a9a8c716b177887fe6d7");
    // Seen flag is written at show time so it never re-pops.
    expect(window.localStorage.getItem(SEEN_KEY)).toBe("1");
  });

  it("still shows late on Dec 30 ET (early Dec 31 UTC)", () => {
    setToday("2026-12-31T04:30:00Z"); // 11:30 PM ET, Dec 30
    render(<FigmentReleasePopup />);
    expect(screen.getByTestId("dialog-figment-release")).toBeTruthy();
  });

  it("does not show on Dec 31, 2026 ET — the date gate expires on its own", () => {
    setToday("2026-12-31T15:00:00Z"); // 10:00 AM ET, Dec 31
    render(<FigmentReleasePopup />);
    expect(screen.queryByTestId("dialog-figment-release")).toBeNull();
  });

  it("does not show on Dec 29, 2026 ET — the day before the gate opens", () => {
    setToday("2026-12-29T15:00:00Z"); // 10:00 AM ET, Dec 29
    render(<FigmentReleasePopup />);
    expect(screen.queryByTestId("dialog-figment-release")).toBeNull();
  });

  it("does not show to signed-out visitors", () => {
    setToday("2026-12-30T15:00:00Z");
    mocks.auth = { isLoaded: true, isSignedIn: false, userId: null };
    render(<FigmentReleasePopup />);
    expect(screen.queryByTestId("dialog-figment-release")).toBeNull();
  });

  it("shows only once per user — a second mount after dismissal stays closed", () => {
    setToday("2026-12-30T15:00:00Z");
    const first = render(<FigmentReleasePopup />);
    fireEvent.click(screen.getByTestId("button-figment-dismiss"));
    expect(screen.queryByTestId("dialog-figment-release")).toBeNull();
    first.unmount();
    render(<FigmentReleasePopup />);
    expect(screen.queryByTestId("dialog-figment-release")).toBeNull();
  });

  it("tracks the seen flag per user, not per device", () => {
    setToday("2026-12-30T15:00:00Z");
    window.localStorage.setItem(SEEN_KEY, "1");
    mocks.auth = { isLoaded: true, isSignedIn: true, userId: "user_2" };
    render(<FigmentReleasePopup />);
    expect(screen.getByTestId("dialog-figment-release")).toBeTruthy();
  });
});
