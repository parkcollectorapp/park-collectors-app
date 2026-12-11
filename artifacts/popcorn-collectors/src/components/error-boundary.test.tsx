import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { ErrorBoundary, type ErrorFallbackProps } from './error-boundary';

function BrokenChild(): never {
  throw new Error('private response details');
}

function QuietFallback(_props: ErrorFallbackProps) {
  return null;
}

describe('ErrorBoundary diagnostics', () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('shows safe component details without exposing the exception message', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <ErrorBoundary>
        <BrokenChild />
      </ErrorBoundary>,
    );

    fireEvent.click(screen.getByText('Technical details'));
    const details = screen.getByTestId('error-diagnostic-details');
    expect(details.textContent).toContain('Error type: Error');
    expect(details.textContent).toContain('BrokenChild');
    expect(details.textContent).not.toContain('private response details');
  });

  it('contains an optional background component failure without hiding its siblings', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    render(
      <>
        <ErrorBoundary FallbackComponent={QuietFallback}>
          <BrokenChild />
        </ErrorBoundary>
        <main>Collector app loaded</main>
      </>,
    );

    expect(screen.getByText('Collector app loaded').textContent).toBe('Collector app loaded');
    expect(screen.queryByText('Something went wrong')).toBeNull();
  });
});
