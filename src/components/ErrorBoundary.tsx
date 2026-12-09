import { Component, type ErrorInfo, type ReactNode } from 'react';
import { RefreshCw, ShieldAlert } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isPermissionError: boolean;
}

export class ErrorBoundary extends Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isPermissionError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    const raw = error?.message || 'An unexpected error occurred.';
    let friendly = raw;
    let isPermissionError = false;

    try {
      const parsed = JSON.parse(raw) as {
        error?: string;
        operationType?: string;
        path?: string;
      };
      if (parsed && typeof parsed.error === 'string') {
        isPermissionError = parsed.error.toLowerCase().includes('permission');
        friendly = isPermissionError
          ? 'Your private vault access rules blocked that request. If your partner recently unlinked or your session expired, please refresh or sign in again.'
          : parsed.error;
      }
    } catch {
      isPermissionError = raw.toLowerCase().includes('permission');
    }

    return {
      hasError: true,
      message: friendly,
      isPermissionError,
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Attune ErrorBoundary caught error:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-[#FAF8F5] text-[#1E242B] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white border border-[#E6E1D8] rounded-2xl p-8 space-y-5">
          <div className="flex items-center gap-2 text-xs font-medium text-[#8C3B3B]">
            <ShieldAlert className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              {this.state.isPermissionError
                ? 'Private Vault Access Guard'
                : 'Something interrupted this view'}
            </span>
          </div>
          <h1 className="font-editorial text-2xl font-medium text-[#1E242B]">
            Let’s pause and reconnect cleanly
          </h1>
          <p className="text-sm text-[#55606B] leading-relaxed">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#4A6B5D] text-white text-sm font-medium hover:bg-[#385347] inline-flex items-center gap-2"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Reload Attune</span>
          </button>
        </div>
      </div>
    );
  }
}
