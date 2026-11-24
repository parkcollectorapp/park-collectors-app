import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({
  identify: vi.fn(),
  bucketMutate: vi.fn(),
  referenceMutate: vi.fn(),
  invalidate: vi.fn(),
  owned: [] as Array<{ id: string }>,
  referenceOwned: [] as Array<{ itemId: string; owned: boolean }>,
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidate }),
}));
vi.mock("@workspace/api-client-react", () => ({
  identifyCatalogPhoto: mocks.identify,
  useGetMyShelf: () => ({ data: { owned: mocks.owned } }),
  useGetMyReferenceCollection: () => ({ data: mocks.referenceOwned }),
  useUpdateBucketState: () => ({ mutate: mocks.bucketMutate }),
  useSetReferenceCollectionItem: () => ({ mutate: mocks.referenceMutate }),
  getGetBucketsQueryKey: () => ["buckets"],
  getGetMyReferenceCollectionQueryKey: () => ["reference-collection"],
  getGetMyShelfQueryKey: () => ["shelf"],
}));

import { CatalogPhotoFinder } from "./CatalogPhotoFinder";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  mocks.identify.mockReset();
  mocks.bucketMutate.mockReset();
  mocks.referenceMutate.mockReset();
  mocks.invalidate.mockReset();
  mocks.owned = [];
  mocks.referenceOwned = [];
});

describe("catalog photo finder", () => {
  it("shows photo-match suggestions but waits for the member to add one", async () => {
    mocks.identify.mockResolvedValue({
      message: "Review these suggestions.",
      matches: [{
        id: "42", kind: "bucket", category: "buckets", name: "Casey Jr. Circus Train",
        year: 2019, context: "Magic Kingdom", imageUrl: null, reason: "Train shape and whistle match.",
      }],
    });
    vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({
      width: 800, height: 600, close: vi.fn(),
    }));
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(callback => callback(new Blob(["photo"], { type: "image/jpeg" })));
    vi.stubGlobal("FileReader", class {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = "data:image/jpeg;base64,/9j/2Q==";
        this.onload?.();
      }
    });

    render(<CatalogPhotoFinder category="buckets" />);
    fireEvent.click(screen.getByTestId("button-identify-photo"));
    fireEvent.change(screen.getByLabelText("Take or choose an item photo"), {
      target: { files: [new File(["photo"], "casey.jpg", { type: "image/jpeg" })] },
    });

    expect(await screen.findByText("Casey Jr. Circus Train")).toBeTruthy();
    expect(mocks.identify).toHaveBeenCalledWith({
      imageData: "data:image/jpeg;base64,/9j/2Q==",
      contentType: "image/jpeg",
      category: "buckets",
    });
    expect(mocks.bucketMutate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(mocks.bucketMutate).toHaveBeenCalledWith(
      { id: "42", data: { owned: true } },
      expect.objectContaining({ onSuccess: expect.any(Function) }),
    );
    mocks.bucketMutate.mock.calls[0][1].onSuccess();
    await waitFor(() => expect(screen.getByRole("button", { name: "Added" })).toBeTruthy());
    expect(mocks.invalidate).toHaveBeenCalled();
  });
});
