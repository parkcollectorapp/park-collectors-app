import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { ErrorBoundary } from './error-boundary';

function BrokenChild(): never {
  throw new Error('private response details');
}

describe('ErrorBoundary diagnostics', () => {
  afterEach(() => {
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
});
