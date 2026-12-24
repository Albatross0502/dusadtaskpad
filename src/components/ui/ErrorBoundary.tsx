import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { APP_NAME, COMPANY_NAME } from '../../constants/foundation';
import { appendClientError } from '../../utils/reliability';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  public override state: ErrorBoundaryState = {
    hasError: false,
    errorMessage: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'An unexpected rendering error occurred.',
    };
  }

  public override componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    // Log strictly in browser LocalStorage; no external error reporting is used.
    appendClientError({
      source: 'boundary',
      message: error.message || 'Unhandled React rendering error',
      detail: errorInfo.componentStack?.trim().split('\n').slice(0, 4).join(' | '),
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 16),
    });
  }

  private handleResetView = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  private handleReload = () => {
    window.location.reload();
  };

  public override render() {
    if (this.state.hasError) {
      return (
        <main className="flex min-h-screen items-center justify-center bg-[#EEF5F0] p-6 text-sage-900">
          <div
            role="alert"
            className="surface-card w-full max-w-lg overflow-hidden p-6 sm:p-8"
          >
            <div className="flex items-start gap-3">
              <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-status-danger/10 text-status-danger">
                <AlertTriangle className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-dusad-green-700">
                  {APP_NAME} · Recovery Mode
                </p>
                <h1 className="mt-1 font-display text-xl font-semibold text-sage-900">
                  Something went wrong on this screen
                </h1>
                <p className="mt-2 text-sm leading-relaxed text-sage-700">
                  Your saved browser-side demonstration data has not been cleared. You can try
                  returning to the screen or reloading the workspace.
                </p>
              </div>
            </div>

            {this.state.errorMessage && (
              <p className="mt-4 break-words rounded-lg border border-sage-300 bg-sage-100 px-3 py-2 font-mono text-xs text-sage-800">
                {this.state.errorMessage}
              </p>
            )}

            <div className="mt-6 flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={this.handleReload}
                className="btn-primary-elevated inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-sm font-semibold text-white transition-colors"
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                Reload Workspace
              </button>
              <button
                type="button"
                onClick={this.handleResetView}
                className="inline-flex min-h-10 items-center justify-center rounded-lg border border-sage-500 bg-white px-4 text-sm font-medium text-sage-800 transition-colors hover:bg-sage-100"
              >
                Try Again
              </button>
            </div>

            <p className="mt-5 text-[11px] text-sage-700">{COMPANY_NAME}</p>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
