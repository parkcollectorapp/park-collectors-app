import {
  Component,
  type ComponentType,
  type ErrorInfo,
  type ReactNode,
  useState,
} from 'react';

export interface ErrorFallbackProps {
  error: Error;
  componentStack: string;
  resetError: () => void;
}

interface ErrorBoundaryProps {
  children: ReactNode;
  FallbackComponent?: ComponentType<ErrorFallbackProps>;
  /** Changing this clears a caught error. Pass the route to recover on navigation. */
  resetKey?: unknown;
}

interface ErrorBoundaryState {
  error: Error | null;
  componentStack: string;
}

function toError(value: unknown): Error {
  if (value instanceof Error) {
    return value;
  }
  if (typeof value === 'string') {
    return new Error(value);
  }
  try {
    return new Error(JSON.stringify(value));
  } catch {
    return new Error(String(value));
  }
}

function DefaultFallback({ error, componentStack, resetError }: ErrorFallbackProps) {
  const [copied, setCopied] = useState(false);
  const errorType = /^[A-Za-z][A-Za-z0-9]{0,39}$/.test(error.name) ? error.name : 'Error';
  const diagnosticDetails = [
    `Error type: ${errorType}`,
    componentStack.trim(),
  ].filter(Boolean).join('\n');

  const copyDiagnostics = async () => {
    try {
      await navigator.clipboard.writeText(diagnosticDetails);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-gray-50 p-6">
      <div className="max-w-lg w-full text-center">
        <h1 className="text-xl font-semibold text-gray-900">
          Something went wrong
        </h1>
        <p className="mt-2 text-sm text-gray-600">
          This part of the app hit an error. The rest of the app is still
          running.
        </p>
        {/* Dev only: messages can carry API responses and other internals. */}
        {import.meta.env.DEV ? (
          <pre className="mt-4 overflow-x-auto rounded bg-gray-100 p-3 text-left text-xs text-gray-800">
            {error.message || String(error)}
          </pre>
        ) : null}
        <button
          type="button"
          onClick={resetError}
          className="mt-4 rounded bg-gray-900 px-4 py-2 text-sm text-white hover:bg-gray-700"
        >
          Try again
        </button>
        <details className="mt-4 text-left">
          <summary className="cursor-pointer text-sm text-gray-600">
            Technical details
          </summary>
          <pre
            className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-gray-100 p-3 text-left text-xs text-gray-800"
            data-testid="error-diagnostic-details"
          >
            {diagnosticDetails || 'No component details were captured.'}
          </pre>
          <button
            type="button"
            onClick={() => void copyDiagnostics()}
            className="mt-2 rounded border border-gray-300 px-3 py-2 text-sm text-gray-700"
          >
            {copied ? 'Copied' : 'Copy technical details'}
          </button>
        </details>
      </div>
    </div>
  );
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  state: ErrorBoundaryState = { error: null, componentStack: '' };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: toError(error), componentStack: '' };
  }

  componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error(
      'ErrorBoundary caught an error:',
      toError(error),
      info.componentStack,
    );
    this.setState({ componentStack: info.componentStack ?? '' });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (
      this.state.error !== null &&
      prevProps.resetKey !== this.props.resetKey
    ) {
      this.resetError();
    }
  }

  resetError = (): void => {
    this.setState({ error: null, componentStack: '' });
  };

  render(): ReactNode {
    const { error } = this.state;
    if (error === null) {
      return this.props.children;
    }
    const Fallback = this.props.FallbackComponent ?? DefaultFallback;
    return (
      <Fallback
        error={error}
        componentStack={this.state.componentStack}
        resetError={this.resetError}
      />
    );
  }
}
