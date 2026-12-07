import React, { Component, ErrorInfo, ReactNode } from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
  sectionName?: string;
  fallback?: ReactNode;
  onRetry?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    console.error(
      `[ErrorBoundary: ${this.props.sectionName || 'Component'}] Caught rendering error:`,
      error,
      errorInfo
    );
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: null });
    if (this.props.onRetry) {
      this.props.onRetry();
    }
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <div className="p-6 sm:p-8 bg-orange-50/50 rounded-3xl border border-orange-200/80 text-center my-4 max-w-xl mx-auto shadow-xs">
          <div className="w-12 h-12 bg-white rounded-2xl flex items-center justify-center text-[#FF6A00] mx-auto mb-3 shadow-xs border border-orange-100">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h3 className="font-heading font-extrabold text-sm sm:text-base text-[#171717]">
            {this.props.sectionName || 'This section'} is temporarily unavailable
          </h3>
          <p className="text-xs text-gray-500 mt-1 max-w-sm mx-auto">
            Our team has been notified. The rest of the store remains fully accessible.
          </p>
          <button
            onClick={this.handleReset}
            className="mt-4 px-4 py-2 rounded-xl text-xs font-bold text-white bg-atharvay-gradient shadow-xs hover:shadow inline-flex items-center gap-1.5 transition-all active:scale-95"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Try Again</span>
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
