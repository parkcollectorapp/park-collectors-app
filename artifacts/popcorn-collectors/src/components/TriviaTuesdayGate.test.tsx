import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TriviaTuesdayGate } from './TriviaTuesdayGate';

describe('Trivia Tuesday gate', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-17T16:00:00.000Z'));
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('requires a guess, links Casey Jr., and does not reveal the answer', () => {
    render(<TriviaTuesdayGate />);
    expect(screen.getByTestId('dialog-trivia-tuesday')).toBeTruthy();
    expect(screen.getByText(/what’s special about the whistle/i)).toBeTruthy();
    expect(screen.getByTestId('link-casey-catalog').getAttribute('href')).toBe('/bucket/92');
    expect((screen.getByTestId('button-trivia-submit') as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByLabelText(/it pops out/i));
    expect((screen.getByTestId('button-trivia-submit') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('button-trivia-submit'));

    expect(screen.getByText(/answer drops tomorrow/i)).toBeTruthy();
    expect(screen.queryByText(/that is correct|the answer is/i)).toBeNull();
    fireEvent.click(screen.getByTestId('button-trivia-continue'));
    expect(screen.queryByTestId('dialog-trivia-tuesday')).toBeNull();
  });

  it('prompts again when the app is opened again on the same Tuesday', () => {
    const { unmount } = render(<TriviaTuesdayGate />);
    fireEvent.click(screen.getByLabelText(/it lights up/i));
    fireEvent.click(screen.getByTestId('button-trivia-submit'));
    fireEvent.click(screen.getByTestId('button-trivia-continue'));
    expect(screen.queryByTestId('dialog-trivia-tuesday')).toBeNull();
    unmount();
    render(<TriviaTuesdayGate />);
    expect(screen.getByTestId('dialog-trivia-tuesday')).toBeTruthy();
  });

  it('does not show the one-day prompt after Tuesday', () => {
    vi.setSystemTime(new Date('2026-11-18T16:00:00.000Z'));
    render(<TriviaTuesdayGate />);
    expect(screen.queryByTestId('dialog-trivia-tuesday')).toBeNull();
  });
});
