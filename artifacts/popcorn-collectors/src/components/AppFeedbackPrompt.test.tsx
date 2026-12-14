import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { HTMLAttributes, ReactNode } from "react";

const mocks = vi.hoisted(() => ({
  auth: { isLoaded: true, isSignedIn: true },
  profile: { data: { id: "member-1" } as { id: string } | undefined },
  status: { data: { shouldPrompt: true } as { shouldPrompt: boolean } | undefined },
  submit: vi.fn(),
  dismiss: vi.fn(),
}));

vi.mock("@clerk/react", () => ({ useAuth: () => mocks.auth }));
vi.mock("@workspace/api-client-react", () => ({
  getGetAppFeedbackStatusQueryKey: () => ["/app-feedback/status"],
  getGetMyProfileQueryKey: () => ["/my-profile"],
  useGetMyProfile: () => mocks.profile,
  useGetAppFeedbackStatus: () => mocks.status,
  useSubmitAppFeedback: () => ({ mutate: mocks.submit, isPending: false }),
  useDismissAppFeedbackPrompt: () => ({ mutate: mocks.dismiss, isPending: false }),
}));
vi.mock("@/components/ui/dialog", () => ({
  Dialog: ({ open, children, onOpenChange }: { open: boolean; children: ReactNode; onOpenChange: (open: boolean) => void }) =>
    open ? <div role="dialog">{children}<button type="button" aria-label="Close" onClick={() => onOpenChange(false)}>Close</button></div> : null,
  DialogContent: ({ children, ...props }: HTMLAttributes<HTMLDivElement>) => <div {...props}>{children}</div>,
  DialogTitle: ({ children, ...props }: HTMLAttributes<HTMLHeadingElement>) => <h2 {...props}>{children}</h2>,
  DialogDescription: ({ children, ...props }: HTMLAttributes<HTMLParagraphElement>) => <p {...props}>{children}</p>,
}));

import { AppFeedbackPrompt } from "./AppFeedbackPrompt";

const renderPrompt = () => render(
  <QueryClientProvider client={new QueryClient()}><AppFeedbackPrompt /></QueryClientProvider>,
);

afterEach(cleanup);
beforeEach(() => {
  mocks.auth = { isLoaded: true, isSignedIn: true };
  mocks.profile = { data: { id: "member-1" } };
  mocks.status = { data: { shouldPrompt: true } };
  mocks.submit.mockReset().mockImplementation((_input, options) => options.onSuccess());
  mocks.dismiss.mockReset().mockImplementation((_input, options) => options.onSuccess());
});

describe("AppFeedbackPrompt", () => {
  it("shows the one-time survey only to signed-in members with a profile", () => {
    renderPrompt();
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("What do you like about the app?")).toBeTruthy();
    expect(screen.getByText("What do you dislike or find frustrating?")).toBeTruthy();
    expect(screen.getByText("What would you improve?")).toBeTruthy();

    cleanup();
    mocks.auth.isSignedIn = false;
    renderPrompt();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("requires a rating and sends the rating with all three feedback prompts", () => {
    renderPrompt();
    const submit = screen.getByRole("button", { name: "Send feedback" }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "4 out of 5 stars" }));
    fireEvent.change(screen.getByLabelText("What do you like about the app?"), { target: { value: "The catalog" } });
    fireEvent.change(screen.getByLabelText("What would you improve?"), { target: { value: "Faster search" } });
    expect(submit.disabled).toBe(false);
    fireEvent.click(submit);
    expect(mocks.submit.mock.calls[0][0]).toEqual({ data: {
      rating: 4, likes: "The catalog", dislikes: "", improvements: "Faster search",
    } });
    expect(screen.getByText("Your feedback is in")).toBeTruthy();
  });

  it("records the skip choice and closes the survey", () => {
    renderPrompt();
    fireEvent.click(screen.getByRole("button", { name: "Skip this survey" }));
    expect(mocks.dismiss).toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the form open and shows the server error when submission fails", () => {
    mocks.submit.mockImplementation((_input, options) => options.onError({ data: { error: "Try again later." } }));
    renderPrompt();
    fireEvent.click(screen.getByRole("button", { name: "5 out of 5 stars" }));
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(screen.getByRole("alert").textContent).toBe("Try again later.");
    expect(screen.getByRole("dialog")).toBeTruthy();
  });
});
