import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { BucketBuyingChecklist } from "./BucketBuyingChecklist";

beforeEach(() => window.localStorage.clear());
afterEach(cleanup);

describe("BucketBuyingChecklist", () => {
  it("checks items and restores saved progress for the same bucket", () => {
    const props = { bucketId: "airou", items: ["Inspect the strap", "Check the moving parts"] };
    const first = render(<BucketBuyingChecklist {...props} />);
    const strap = screen.getByRole("checkbox", { name: "Inspect the strap" }) as HTMLInputElement;
    fireEvent.click(strap);
    expect(strap.checked).toBe(true);
    expect(screen.getByText("1 of 2 checked")).toBeTruthy();
    first.unmount();

    render(<BucketBuyingChecklist {...props} />);
    expect((screen.getByRole("checkbox", { name: "Inspect the strap" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("checkbox", { name: "Check the moving parts" }) as HTMLInputElement).checked).toBe(false);
  });

  it("keeps checklist progress separate for different buckets", () => {
    const first = render(<BucketBuyingChecklist bucketId="airou" items={["Inspect the strap"]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Inspect the strap" }));
    first.unmount();

    render(<BucketBuyingChecklist bucketId="other-bucket" items={["Inspect the strap"]} />);
    expect((screen.getByRole("checkbox", { name: "Inspect the strap" }) as HTMLInputElement).checked).toBe(false);
  });
});
